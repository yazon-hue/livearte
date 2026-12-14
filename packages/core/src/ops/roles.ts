import { PolicyError } from "../errors";

/**
 * Who is acting. Every change records an actor: "owner:…" for the signed-in owner on the
 * dashboard, "agent:…" for an agent, "webhook:…" and "system:…" for automatic events.
 */
export type Role = "owner" | "agent" | "system";

export function roleOf(actor: string): Role {
  if (actor === "owner" || actor.startsWith("owner:")) return "owner";
  if (actor.startsWith("agent:")) return "agent";
  return "system";
}

/**
 * Owner-only commands (rules, prices, claims, agent switches, approving answers) refuse anyone
 * else, so an agent can read the rules but never change them, whatever its prompt says.
 */
export function assertOwner(actor: string, what: string): void {
  if (roleOf(actor) !== "owner") throw new PolicyError("NOT_ALLOWED", `Only the owner can ${what}`);
}
