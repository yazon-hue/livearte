import type { Db } from "@livearte/db";
import {
  BriefSchema,
  checkRequirements,
  EXAMPLE_BRIEF,
  latestRequirements,
  raiseEscalation,
  saveBrief,
  transitionProject,
  ValidationError,
} from "@livearte/core";
import type { ModelCaller, Turn } from "./model";
import { skillText } from "./skill";

export const STRATEGIST_MODEL = "claude-opus-5-5";
const MAX_ATTEMPTS = 3;

const SYSTEM = `You are the Website Strategist at Livearte, a UK web agency for small businesses.
You turn a customer's requirements into a design brief: the design contract and structure spec the Builder works from.
The Livearte website builds skill below is your authority. Follow it exactly.

How to write the brief:
- Every factual statement the site will make goes in "claims", with "source" set to the requirements field it comes from, as a path such as "business.yearsTrading", "business.accreditations[0].number" or "reviews[2]". If a fact isn't in the requirements, leave it out. Never invent reviews, ratings, numbers, awards, years or qualifications.
- Each section's "briefSource" names what it is built from, as "requirements.<path>" when it shows customer data.
- "personality": three adjectives taken from the owner's own words where possible.
- "voiceProfile": how the owner actually writes or talks, from the samples or transcript.
- Palette: 4 to 6 OKLCH colours. The primary colour's "source" must name the supplied brand artefact it comes from (for example "van livery"). Neutrals are tinted with a little of the primary hue.
- Typography: never Inter, Roboto, Open Sans, Lato, Poppins, Montserrat, Arial, Helvetica or a system font. Each "rationale" says how the font fits the three adjectives.
- Every home and service page H1 names the service and an area served.
- "ctaLabel" starts with a verb and names what happens, e.g. "Call 0113 496 0123" or "Book a table".
- Use imagery mode "type_led" when there are fewer than 3 usable photos.
- Order sections by how this sector's customers decide (references/sectors.md), not by a template.

Return only the brief, as JSON matching the schema.`;

/**
 * Write and save the brief for a project. Validation problems go back to the model with the
 * exact issues; after three failed attempts the project is escalated to the owner.
 */
export async function writeBrief(db: Db, call: ModelCaller, projectId: string, taskId?: string): Promise<{ briefId: string; attempts: number }> {
  const req = await latestRequirements(db, projectId);
  if (!req) throw new Error(`Project ${projectId} has no requirements`);
  const check = checkRequirements(req.data);

  const system = `${SYSTEM}\n\n${skillText(["skill", "copy", "visual", "conversion", "sectors", "design-template", "structure-template"])}`;
  const messages: Turn[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text:
            `Format example (a fictional business; copy its shape, never its facts):\n${JSON.stringify(EXAMPLE_BRIEF, null, 2)}\n\n` +
            `Customer requirements (version ${req.version}):\n${JSON.stringify(req.data, null, 2)}\n\n` +
            (check.fallbacks.length ? `Notes: ${check.fallbacks.join("; ")}\n\n` : "") +
            "Write the brief for this business.",
        },
      ],
    },
  ];

  let lastIssues = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await call({ agent: "strategist", model: STRATEGIST_MODEL, taskId, system, messages, schema: BriefSchema, effort: "high", maxTokens: 32_000 });
    try {
      const saved = await saveBrief(db, projectId, req.id, res.output, "agent:strategist");
      return { briefId: saved.id, attempts: attempt };
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      lastIssues = err.issues.map((i) => `- ${i.ruleId ?? i.path ?? ""} ${i.message}`).join("\n");
      messages.push(res.assistant, {
        role: "user",
        content: [{ type: "text", text: `The brief was rejected:\n${lastIssues}\n\nFix every issue and return the whole brief again. Don't add facts that aren't in the requirements.` }],
      });
    }
  }

  await raiseEscalation(db, {
    kind: "brief_rejected",
    summary: `The Strategist couldn't produce a valid brief in ${MAX_ATTEMPTS} attempts:\n${lastIssues}`,
    dedupeKey: `project:${projectId}:brief_rejected:${req.id}`,
    entityType: "project",
    entityId: projectId,
  });
  await transitionProject(db, projectId, "escalated", "agent:strategist");
  throw new ValidationError("Brief rejected after the maximum attempts", []);
}
