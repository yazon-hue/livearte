import formbody from "@fastify/formbody";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Db } from "@livearte/db";
import { optOut } from "@livearte/core";
import { esc, page } from "./html";

/**
 * Opting out of outreach (PECR and UK GDPR Article 21): one click from an email, or a code typed
 * from a letter. It works without signing in, takes effect at once and is never undone by the
 * system. Unknown links get the same answer, so the page reveals nothing about who we wrote to.
 */
export function registerOptOut(app: FastifyInstance, db: Db): void {
  app.register(async (scope) => {
    await scope.register(formbody);
    // Mail clients' one-click unsubscribe (RFC 8058) may post multipart; the body isn't needed.
    scope.addContentTypeParser("multipart/form-data", (_req, _payload, done) => done(null, {}));
    scope.addHook("onSend", async (_req, reply) => {
      reply.header("Cache-Control", "no-store");
      reply.header("Referrer-Policy", "no-referrer");
      reply.header("X-Frame-Options", "DENY");
      reply.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    });
    const html = (reply: FastifyReply, status: number, title: string, body: string) => reply.code(status).type("text/html; charset=utf-8").send(page(title, body));
    const done = (reply: FastifyReply) =>
      html(reply, 200, "You won't hear from us again", `<h1>Done: you won't hear from us again</h1><p>We've removed your details from our outreach for good. Sorry for the bother.</p>`);

    scope.get<{ Params: { id: string } }>("/u/:id", async (req, reply) =>
      html(
        reply,
        200,
        "Stop emails",
        `<h1>Stop emails from Livearte?</h1><p>Press the button and we won't email or write to your business again.</p>
<form method="post" action="/u/${esc(req.params.id)}"><button type="submit">Stop all contact</button></form>`,
      ),
    );
    scope.post<{ Params: { id: string } }>("/u/:id", async (req, reply) => {
      await optOut(db, { messageId: req.params.id }, "link");
      return done(reply);
    });

    const stopForm = (error?: string) => `<h1>Stop letters from Livearte</h1>
${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
<form method="post" action="/stop"><label for="code">The code printed at the bottom of our letter</label>
<input type="text" id="code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" required>
<p><button type="submit">Stop all contact</button></p></form>
<p class="note">No code? Write to us at the address on the letter and we'll remove you.</p>`;
    scope.get("/stop", async (_req, reply) => html(reply, 200, "Stop letters", stopForm()));
    scope.post<{ Body: { code?: string } }>("/stop", async (req, reply) => {
      const code = String(req.body?.code ?? "").trim();
      const r = code ? await optOut(db, { stopCode: code }, "letter_code") : { ok: false };
      if (!r.ok) return html(reply, 422, "Stop letters", stopForm("We couldn't find that code. Check it against the letter (it's 8 letters and numbers)."));
      return done(reply);
    });
  });
}
