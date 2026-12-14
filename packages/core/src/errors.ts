/** A business rule refused an action. Agents receive the message as their tool result. */
export class PolicyError extends Error {
  constructor(
    readonly code: "APPROVAL_REQUIRED" | "NOT_AUTONOMOUS" | "BUDGET_EXCEEDED" | "SUPPRESSED" | "DEPOSIT_REQUIRED" | "AGENT_PAUSED" | "UNFUNDED"
    | "BALANCE_REQUIRED" | "NOT_ALLOWED",
    message: string,
  ) {
    super(message);
    this.name = "PolicyError";
  }
}

/** A state machine refused a transition. */
export class TransitionError extends Error {
  constructor(
    readonly machine: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(`${machine}: cannot move from "${from}" to "${to}"`);
    this.name = "TransitionError";
  }
}

export class NotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} not found`);
    this.name = "NotFoundError";
  }
}

/** True when Postgres raised one of our guard triggers. */
export function isDbGuardError(err: unknown, kind: "APPROVAL_REQUIRED" | "GUARD" = "GUARD"): boolean {
  const msg = err instanceof Error ? `${err.message} ${(err as { cause?: Error }).cause?.message ?? ""}` : String(err);
  return msg.includes(kind === "APPROVAL_REQUIRED" ? "LIVEARTE_APPROVAL_REQUIRED" : "LIVEARTE_");
}
