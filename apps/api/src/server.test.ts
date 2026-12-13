import { describe, expect, it } from "vitest";
import { buildServer } from "./server";

describe("api health endpoints", () => {
  it("reports liveness with the deployed version", async () => {
    const app = buildServer({ version: "abc1234", checkDb: async () => true });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", version: "abc1234" });
  });

  it("returns 503 when the database is unreachable", async () => {
    const app = buildServer({ version: "x", checkDb: async () => false });
    const res = await app.inject({ method: "GET", url: "/ready" });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ db: false });
  });

  it("returns 200 when the database answers", async () => {
    const app = buildServer({ version: "x", checkDb: async () => true });
    const res = await app.inject({ method: "GET", url: "/ready" });
    expect(res.statusCode).toBe(200);
  });
});
