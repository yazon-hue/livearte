import MailComposer from "nodemailer/lib/mail-composer";
import { MissingIntegrationError } from "./cloudflare";

export { MissingIntegrationError };

export interface EmailSender {
  send(msg: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<{ messageId: string }>;
}
export interface OwnerNotifier {
  notify(text: string): Promise<void>;
}

const GMAIL_PURPOSE = "sending email to customers from your Gmail address";
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

/**
 * Gmail (free) through the Gmail API over HTTPS. Railway blocks outgoing SMTP (ports 25, 465
 * and 587) on its Trial and Hobby plans, so the app password route can't connect from there.
 * Sends as the business address, so sent mail and replies stay in the same Gmail account.
 * Gmail allows about 500 messages a day, far above what's needed.
 *
 * GMAIL_REFRESH_TOKEN comes from `pnpm gmail:authorize`, run once on your own computer. None of
 * the three secrets ever appears in an error or a log line.
 */
export function gmailSender(fetchImpl: typeof fetch = fetch): EmailSender {
  const user = process.env.GMAIL_USER;
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  if (!user) throw new MissingIntegrationError("GMAIL_USER", GMAIL_PURPOSE);
  if (!clientId) throw new MissingIntegrationError("GMAIL_CLIENT_ID", GMAIL_PURPOSE);
  if (!clientSecret) throw new MissingIntegrationError("GMAIL_CLIENT_SECRET", GMAIL_PURPOSE);
  if (!refreshToken) throw new MissingIntegrationError("GMAIL_REFRESH_TOKEN", GMAIL_PURPOSE);
  const from = `${process.env.EMAIL_FROM_NAME ?? "Livearte"} <${user}>`;
  const hide = (s: string) => [clientSecret, refreshToken].reduce((t, v) => t.replaceAll(v, "[hidden]"), s);

  let cached: { token: string; until: number } | undefined;
  async function accessToken(): Promise<string> {
    if (cached && Date.now() < cached.until) return cached.token;
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId!, client_secret: clientSecret!, refresh_token: refreshToken!, grant_type: "refresh_token" }),
    });
    const body = await res.text();
    if (!res.ok) {
      const revoked = body.includes("invalid_grant");
      throw new Error(
        revoked
          ? "Gmail access has expired or was removed. Run `pnpm gmail:authorize` again and replace GMAIL_REFRESH_TOKEN."
          : `Google refused the Gmail sign-in: ${res.status} ${hide(body).slice(0, 300)}`,
      );
    }
    const data = JSON.parse(body) as { access_token: string; expires_in: number };
    // Renew a minute early so a token never expires mid-send.
    cached = { token: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
    return cached.token;
  }

  return {
    async send(msg) {
      // Stable per outbox item, so a retried send threads instead of looking like a new email.
      const messageId = `<${msg.idempotencyKey.replace(/[^A-Za-z0-9.-]/g, "-")}@livearte.mail>`;
      const mime = await new MailComposer({ from, to: msg.to, subject: msg.subject, text: msg.text, messageId }).compile().build();
      const res = await fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
        body: JSON.stringify({ raw: mime.toString("base64url") }),
      });
      if (!res.ok) throw new Error(`Gmail refused the email: ${res.status} ${hide(await res.text()).slice(0, 300)}`);
      return { messageId };
    },
  };
}

/** Telegram bot messages to your phone. The token never appears in logs or errors. */
export function telegramNotifier(fetchImpl: typeof fetch = fetch): OwnerNotifier {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token) throw new MissingIntegrationError("TELEGRAM_BOT_TOKEN", "alerts to your phone through Telegram");
  if (!chatId) throw new MissingIntegrationError("TELEGRAM_CHAT_ID", "alerts to your phone through Telegram");
  return {
    async notify(text) {
      const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true }),
      });
      if (!res.ok) {
        const body = (await res.text()).replaceAll(token, "[token]").slice(0, 300);
        throw new Error(`Telegram refused the message: ${res.status} ${body}`);
      }
    },
  };
}
