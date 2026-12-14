import nodemailer from "nodemailer";
import { MissingIntegrationError } from "./cloudflare";

export { MissingIntegrationError };

export interface EmailSender {
  send(msg: { to: string; subject: string; text: string; idempotencyKey: string }): Promise<{ messageId: string }>;
}
export interface OwnerNotifier {
  notify(text: string): Promise<void>;
}

/**
 * Gmail (free) over SMTP with an app password. Sends as the business address, so replies come
 * back to the same inbox. Gmail allows about 500 messages a day, far above what M4 needs.
 */
export function gmailSender(): EmailSender {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user) throw new MissingIntegrationError("GMAIL_USER", "sending email to customers from your Gmail address");
  if (!pass) throw new MissingIntegrationError("GMAIL_APP_PASSWORD", "sending email to customers from your Gmail address");
  const from = `${process.env.EMAIL_FROM_NAME ?? "Livearte"} <${user}>`;
  const transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  return {
    async send(msg) {
      const info = await transport.sendMail({
        from,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        // Stable per outbox item, so a retried send threads instead of looking like a new email.
        messageId: `<${msg.idempotencyKey.replace(/[^A-Za-z0-9.-]/g, "-")}@livearte.mail>`,
      });
      return { messageId: info.messageId };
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
