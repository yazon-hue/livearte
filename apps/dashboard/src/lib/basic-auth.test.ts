import { describe, expect, it } from "vitest";
import { checkBasicAuth } from "./basic-auth";

const PASS = "a-long-random-password-123";
const header = (u: string, p: string) => `Basic ${btoa(`${u}:${p}`)}`;

describe("dashboard basic auth", () => {
  it("accepts the right credentials", () => {
    expect(checkBasicAuth(header("owner", PASS), "owner", PASS)).toBe(true);
  });

  it("rejects a wrong password or user", () => {
    expect(checkBasicAuth(header("owner", "wrong-password-xxxxxx"), "owner", PASS)).toBe(false);
    expect(checkBasicAuth(header("admin", PASS), "owner", PASS)).toBe(false);
  });

  it("fails closed when no password is configured", () => {
    expect(checkBasicAuth(header("owner", ""), "owner", undefined)).toBe(false);
    expect(checkBasicAuth(header("owner", "short"), "owner", "short")).toBe(false);
  });

  it("rejects missing or malformed headers", () => {
    expect(checkBasicAuth(null, "owner", PASS)).toBe(false);
    expect(checkBasicAuth("Bearer x", "owner", PASS)).toBe(false);
    expect(checkBasicAuth("Basic !!!notbase64", "owner", PASS)).toBe(false);
  });
});
