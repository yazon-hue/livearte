import pino from "pino";

export type Logger = pino.Logger;

/** Structured JSON logs (Railway collects stdout). Secrets are redacted by key name. */
export function createLogger(service: string, level = "info"): Logger {
  return pino({
    level,
    base: { service },
    redact: {
      paths: [
        "*.password",
        "*.apiKey",
        "*.token",
        "*.authorization",
        "*.DATABASE_URL",
        "headers.authorization",
        "headers.cookie",
      ],
      censor: "[redacted]",
    },
  });
}
