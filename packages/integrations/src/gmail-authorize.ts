/**
 * One-off setup, run on your own computer: lets the system send email from GMAIL_USER through the
 * Gmail API, then copies GMAIL_REFRESH_TOKEN to the clipboard for you to paste into Railway.
 *
 *   pnpm gmail:authorize
 *   (or, where pnpm won't run: node node_modules/tsx/dist/cli.mjs packages/integrations/src/gmail-authorize.ts)
 *   Add --show to print the token in the terminal instead of copying it.
 *
 * It takes GMAIL_USER, GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET from .env or the shell, and asks
 * for any that are missing. It opens Google's consent page and catches Google's answer on this
 * computer only (127.0.0.1). It asks for "send email" and nothing else: it can't read, delete or
 * change your mail. Run it again any time to replace the token; removing access in your Google
 * Account stops it at once.
 */
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { exec, spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { GMAIL_SEND_SCOPE } from "./messaging";

async function ask(name: string, question: string, fallback?: string): Promise<string> {
  const known = process.env[name];
  if (known) return known.trim();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(question)).trim() || fallback || "";
  rl.close();
  if (!answer) {
    console.error(`${name} is needed. Run this again.`);
    process.exit(1);
  }
  return answer;
}

/** The token goes to the clipboard, so it never sits on screen or in a terminal log. */
function copyToClipboard(text: string): Promise<boolean> {
  const cmd = process.platform === "win32" ? ["clip"] : process.platform === "darwin" ? ["pbcopy"] : ["xclip", "-selection", "clipboard"];
  return new Promise((resolve) => {
    const child = spawn(cmd[0]!, cmd.slice(1), { stdio: ["pipe", "ignore", "ignore"] });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
    child.stdin.end(text);
  });
}

const user = await ask("GMAIL_USER", "Gmail address to send from [livearte.net@gmail.com]: ", "livearte.net@gmail.com");
const clientId = await ask("GMAIL_CLIENT_ID", "Paste the OAuth client ID: ");
const clientSecret = await ask("GMAIL_CLIENT_SECRET", "Paste the OAuth client secret: ");

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(16).toString("hex");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname !== "/callback") return void res.writeHead(404).end();
  const done = (text: string, code = 0) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end(text);
    server.close();
    process.exitCode = code;
  };
  if (url.searchParams.get("state") !== state) return done("This answer didn't come from this run. Start again.", 1);
  const code = url.searchParams.get("code");
  if (!code) return done(`Google didn't give access (${url.searchParams.get("error") ?? "no code"}). Start again.`, 1);

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: verifier }),
  });
  const tokens = (await tokenRes.json()) as { refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!tokenRes.ok || !tokens.refresh_token) return done(`Google refused: ${tokens.error ?? tokenRes.status}. Start again.`, 1);
  if (!tokens.scope?.split(" ").includes(GMAIL_SEND_SCOPE)) return done("The 'send email' box wasn't ticked on Google's page. Start again and tick it.", 1);

  // The ID token says which account agreed. It came straight from Google over HTTPS, so its
  // contents can be read without checking the signature.
  const email = tokens.id_token ? (JSON.parse(Buffer.from(tokens.id_token.split(".")[1]!, "base64url").toString()) as { email?: string }).email : undefined;
  if (email?.toLowerCase() !== user.toLowerCase()) {
    return done(`You agreed as ${email ?? "an unknown account"}, not ${user}. Start again and choose ${user}.`, 1);
  }

  done("Done. Go back to the terminal window.");
  if (process.argv.includes("--show")) {
    console.log(`\nAccess granted for ${email}. Add this as GMAIL_REFRESH_TOKEN on the worker AND the dashboard, then close this window:\n`);
    console.log(tokens.refresh_token);
  } else if (await copyToClipboard(tokens.refresh_token)) {
    console.log(`\nAccess granted for ${email}. The refresh token is now on your clipboard.`);
    console.log("In Railway, paste it as GMAIL_REFRESH_TOKEN on the worker AND the dashboard.");
  } else {
    console.log(`\nAccess granted for ${email}. Copying failed, so here it is. Add it as GMAIL_REFRESH_TOKEN on the worker AND the dashboard:\n`);
    console.log(tokens.refresh_token);
  }
  console.log("Keep it secret: with it and the client secret, anyone can send email as this address.");
});

let redirectUri = "";
server.listen(0, "127.0.0.1", () => {
  const { port } = server.address() as { port: number };
  redirectUri = `http://127.0.0.1:${port}/callback`;
  const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  consent.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${GMAIL_SEND_SCOPE}`,
    access_type: "offline",
    prompt: "consent",
    login_hint: user,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  console.log(`Opening Google's consent page. Choose ${user}. If no browser opens, paste this address into one:\n\n${consent}\n`);
  const opener = process.platform === "win32" ? `start "" "${consent}"` : process.platform === "darwin" ? `open "${consent}"` : `xdg-open "${consent}"`;
  exec(opener, () => undefined);
});
