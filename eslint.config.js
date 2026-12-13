import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/migrations/**", ".local-pg/**", "research_notes/**", "reports/**", "**/next-env.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { process: "readonly", console: "readonly", URL: "readonly", fetch: "readonly", AbortSignal: "readonly", atob: "readonly", btoa: "readonly", setInterval: "readonly", clearInterval: "readonly", globalThis: "readonly" } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-restricted-syntax": [
        "error",
        { selector: "Literal[value=/sk-ant-|sk_live_|rk_live_/]", message: "Never hardcode secrets; use environment variables." },
      ],
    },
  },
  // This file defines the secret pattern itself.
  { files: ["eslint.config.js"], rules: { "no-restricted-syntax": "off" } },
);
