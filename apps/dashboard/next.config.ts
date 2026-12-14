import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@livearte/db", "@livearte/config", "@livearte/core", "@livearte/integrations"],
  // Sending the sign-in email (only the Gmail module is imported).
  serverExternalPackages: ["nodemailer"],
  poweredByHeader: false,
  // Type safety is enforced by `pnpm typecheck` in CI, not during `next build`.
  typescript: { ignoreBuildErrors: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default config;
