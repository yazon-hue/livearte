import { z } from "zod";

/** Settings every service needs. Services extend this with their own fields. */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
  DATABASE_URL: z.string().url(),
  SENTRY_DSN: z.string().url().optional().or(z.literal("").transform(() => undefined)),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

/**
 * Validate environment variables at startup. A service with missing or malformed
 * settings must refuse to start rather than fail later at runtime.
 */
export function loadEnv<S extends z.ZodTypeAny>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i: z.ZodIssue) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
