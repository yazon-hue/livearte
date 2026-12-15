import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { EXAMPLE_BRIEF } from "@livearte/core";
import { builderIds, builderOutcomeRubric, builderTask, downloadOutput, driveSession, parseOutOfScope } from "./builder";
import { MissingCredentialError } from "./model";

/** Test double for the Managed Agents session API: replays scripted event streams. */
function fakeClient(streams: (unknown[] | Error)[], status: { status: string; outcome_evaluations?: { result: string }[] } = { status: "idle" }) {
  const sent: unknown[] = [];
  const sessions = {
    events: {
      stream: async () => {
        const next = streams.shift() ?? [];
        return {
          controller: { abort: () => undefined },
          async *[Symbol.asyncIterator]() {
            if (next instanceof Error) throw next;
            for (const e of next) yield e;
          },
        };
      },
      send: async (_id: string, body: { events: unknown[] }) => {
        sent.push(...body.events);
      },
    },
    retrieve: async () => status,
  };
  const client = { withOptions: () => ({ beta: { sessions } }) } as unknown as Anthropic;
  return { client, sent };
}

const kickoff = { type: "user.define_outcome", description: "x", rubric: { type: "text", content: "y" } } as unknown as Anthropic.Beta.Sessions.BetaManagedAgentsEventParams;

describe("Builder session driver", () => {
  it("returns the grader's verdict when the turn ends", async () => {
    const { client, sent } = fakeClient([[
      { type: "span.outcome_evaluation_end", result: "needs_revision" },
      { type: "span.outcome_evaluation_end", result: "satisfied" },
      { type: "session.status_idle", stop_reason: { type: "end_turn" } },
    ]]);
    expect(await driveSession(client, "sesn_1", kickoff)).toBe("satisfied");
    expect(sent).toEqual([kickoff]);
  });

  it("denies every call that waits for approval, since nobody is watching", async () => {
    const { client, sent } = fakeClient([[
      { type: "agent.tool_use", id: "t1", evaluated_permission: "ask" },
      { type: "agent.tool_use", id: "t2", evaluated_permission: "allow" },
      { type: "session.status_idle", stop_reason: { type: "requires_action" } },
      { type: "span.outcome_evaluation_end", result: "satisfied" },
      { type: "session.status_idle", stop_reason: { type: "end_turn" } },
    ]]);
    await driveSession(client, "s", kickoff);
    expect(sent).toContainEqual({ type: "user.tool_confirmation", tool_use_id: "t1", result: "deny" });
    expect(sent).not.toContainEqual(expect.objectContaining({ tool_use_id: "t2" }));
  });

  it("stops at the spend cap", async () => {
    const { client } = fakeClient([[{ type: "session.status_idle", stop_reason: { type: "budget_reached" } }]]);
    expect(await driveSession(client, "s", kickoff)).toBe("budget_reached");
  });

  it("reconnects after a dropped stream without re-sending the kickoff", async () => {
    const { client, sent } = fakeClient(
      [new Anthropic.APIError(503, undefined, "unavailable", new Headers()), [{ type: "span.outcome_evaluation_end", result: "satisfied" }, { type: "session.status_idle", stop_reason: { type: "end_turn" } }]],
      { status: "running" },
    );
    expect(await driveSession(client, "s", kickoff)).toBe("satisfied");
    expect(sent.filter((e) => e === kickoff)).toHaveLength(1);
  }, 10_000);
});

describe("Builder setup", () => {
  it("the outcome rubric carries the brief's pages, CTA and the skill's blockers", () => {
    const r = builderOutcomeRubric(EXAMPLE_BRIEF);
    expect(r).toContain('"Call 0113 496 0123"');
    expect(r).toContain("R1:");
    expect(r).toContain("livearte-qa.mjs dist");
  });

  it("refuses to start without provisioned IDs", () => {
    const saved = { a: process.env.BUILDER_AGENT_ID, e: process.env.BUILDER_ENVIRONMENT_ID };
    delete process.env.BUILDER_AGENT_ID;
    try {
      expect(() => builderIds()).toThrow(MissingCredentialError);
    } finally {
      if (saved.a !== undefined) process.env.BUILDER_AGENT_ID = saved.a;
    }
  });
});

describe("builder tasks for fixes and changes", () => {
  it("a change starts from the reviewed source and lists what it declines", () => {
    const t = builderTask({ revision: { round: 1 }, previousSource: "/tmp/x" });
    expect(t).toContain("revision-request.json");
    expect(t).toContain("current-source.tar.gz");
    expect(t).toContain("out-of-scope.json");
    expect(builderTask({ fixQaRunId: "q" })).toContain("qa-findings.json");
    expect(builderTask({})).toContain("brief.json");
  });

  it("only short strings survive from out-of-scope.json", () => {
    expect(parseOutOfScope('["A new gallery page", 3, "", "x"]')).toEqual(["A new gallery page", "x"]);
    expect(parseOutOfScope("not json")).toEqual([]);
    expect(parseOutOfScope('{"a":1}')).toEqual([]);
    expect(parseOutOfScope(JSON.stringify(Array(30).fill("y".repeat(500))))).toHaveLength(20);
  });
});

describe("downloading the Builder's outputs", () => {
  const file = (id: string, filename: string, at: string) => ({ id, filename, created_at: at, downloadable: true });
  const fake = (list: ReturnType<typeof file>[], gone: string[]) => {
    const asked: string[] = [];
    const client = {
      beta: {
        files: {
          list: async function* () {
            yield* list;
          },
          download: async (id: string) => {
            asked.push(id);
            if (gone.includes(id)) throw new Anthropic.NotFoundError(404, {}, `File ${id} not found`, new Headers());
            return new Response(id);
          },
        },
      },
    } as unknown as Anthropic;
    return { client, asked };
  };

  it("takes the newest copy of a file the session wrote more than once", async () => {
    const { client, asked } = fake([file("old", "site.tar.gz", "2026-12-15T17:30:00Z"), file("new", "site.tar.gz", "2026-12-15T17:38:00Z")], []);
    expect(await (await downloadOutput(client, "sesn_1", "site.tar.gz"))!.text()).toBe("new");
    expect(asked).toEqual(["new"]);
  });

  it("moves on to the next copy when one has been replaced (404)", async () => {
    const { client, asked } = fake([file("a", "site.tar.gz", "2026-12-15T17:30:00Z"), file("b", "site.tar.gz", "2026-12-15T17:38:00Z")], ["b"]);
    expect(await (await downloadOutput(client, "sesn_1", "site.tar.gz"))!.text()).toBe("a");
    expect(asked).toEqual(["b", "a"]);
  });

  it("returns nothing for a file the session never wrote", async () => {
    const { client } = fake([file("a", "site.tar.gz", "2026-12-15T17:30:00Z")], []);
    expect(await downloadOutput(client, "sesn_1", "handoff.md")).toBeUndefined();
  });
});
