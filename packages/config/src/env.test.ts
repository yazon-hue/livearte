import { describe, expect, it } from "vitest";
import { baseEnvSchema, loadEnv } from "./env";
import { pingHeartbeat } from "./heartbeat";

describe("loadEnv", () => {
  it("parses valid settings and applies defaults", () => {
    const env = loadEnv(baseEnvSchema, { DATABASE_URL: "postgres://u:p@localhost:5432/db" });
    expect(env.NODE_ENV).toBe("development");
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.SENTRY_DSN).toBeUndefined();
  });

  it("refuses to start without a database URL", () => {
    expect(() => loadEnv(baseEnvSchema, {})).toThrow(/DATABASE_URL/);
  });

  it("treats an empty Sentry DSN as unset", () => {
    const env = loadEnv(baseEnvSchema, { DATABASE_URL: "postgres://localhost/db", SENTRY_DSN: "" });
    expect(env.SENTRY_DSN).toBeUndefined();
  });
});

describe("pingHeartbeat", () => {
  it("does nothing without a URL", async () => {
    expect(await pingHeartbeat(undefined)).toBe(false);
  });

  it("never throws when the monitor is unreachable", async () => {
    const failing = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    expect(await pingHeartbeat("https://example.invalid/hb", failing)).toBe(false);
  });
});
