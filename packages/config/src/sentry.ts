import * as Sentry from "@sentry/node";

let enabled = false;

/** Enable error reporting when a DSN is configured; a no-op otherwise. */
export function initSentry(opts: { dsn?: string | undefined; service: string; environment: string }): boolean {
  if (!opts.dsn) return false;
  Sentry.init({
    dsn: opts.dsn,
    environment: opts.environment,
    initialScope: { tags: { service: opts.service } },
    tracesSampleRate: 0,
  });
  enabled = true;
  return true;
}

export function captureError(err: unknown, context?: Record<string, unknown>): void {
  if (!enabled) return;
  Sentry.captureException(err, context ? { extra: context } : undefined);
}
