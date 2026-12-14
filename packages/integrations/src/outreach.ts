import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { MissingIntegrationError } from "./cloudflare";

/**
 * Outreach channels (M6). Cold email goes from a separate mailbox on a separate domain, never
 * the business Gmail, so spam complaints can't affect customer email. Letters are printed and
 * posted by Stannp (PECR doesn't cover post, so sole traders can get one).
 */

/* ───────────────────────────── Outreach mailbox ───────────────────────────── */

export interface OutreachMailer {
  /** The mailbox address; Message-IDs use its domain so replies can be matched. */
  address: string;
  send(m: { to: string; subject: string; text: string; messageId: string; unsubscribeUrl: string | null; inReplyTo?: string | null; references?: string[] }): Promise<{ messageId: string }>;
}

function outreachCreds(purpose: string) {
  const user = process.env.OUTREACH_SMTP_USER;
  const pass = process.env.OUTREACH_SMTP_PASSWORD;
  if (!user) throw new MissingIntegrationError("OUTREACH_SMTP_USER", purpose);
  if (!pass) throw new MissingIntegrationError("OUTREACH_SMTP_PASSWORD", purpose);
  return { user, pass };
}

/** Google Workspace (or any SMTP) mailbox on the outreach domain, with an app password. */
export function outreachMailer(): OutreachMailer {
  const { user, pass } = outreachCreds("sending outreach email from the separate outreach mailbox");
  const transport = nodemailer.createTransport({ host: process.env.OUTREACH_SMTP_HOST ?? "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  const from = `${process.env.OUTREACH_FROM_NAME ?? "Vincent Reineke"} <${user}>`;
  return {
    address: user,
    async send(m) {
      const info = await transport.sendMail({
        from,
        to: m.to,
        subject: m.subject,
        text: m.text,
        messageId: m.messageId,
        // Answers stay in the same thread in their mail app.
        ...(m.inReplyTo ? { inReplyTo: m.inReplyTo, references: [...(m.references ?? []), m.inReplyTo] } : {}),
        headers: m.unsubscribeUrl
          ? {
              // One-click unsubscribe (RFC 8058), which Gmail and Yahoo require of bulk senders.
              "List-Unsubscribe": `<${m.unsubscribeUrl}>, <mailto:${user}?subject=stop>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : { "List-Unsubscribe": `<mailto:${user}?subject=stop>` },
      });
      return { messageId: info.messageId };
    },
  };
}

/** A message read from the outreach mailbox, in the shape core's reply handling expects. */
export interface MailboxMessage {
  messageId: string;
  inReplyTo: string | null;
  references: string[];
  from: string;
  subject: string | null;
  text: string;
  receivedAt: Date;
  autoSubmitted: boolean;
  isDeliveryReport: boolean;
  failedRecipient: string | null;
}

export interface OutreachInbox {
  /** Hands each unread message to `handle`; it's marked read only once `handle` succeeds. */
  poll(handle: (m: MailboxMessage) => Promise<void>, max?: number): Promise<number>;
}

export function outreachInbox(): OutreachInbox {
  const { user, pass } = outreachCreds("reading replies, bounces and opt-outs in the outreach mailbox");
  return {
    async poll(handle, max = 50) {
      const client = new ImapFlow({ host: process.env.OUTREACH_IMAP_HOST ?? "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
      await client.connect();
      let n = 0;
      const lock = await client.getMailboxLock("INBOX");
      try {
        const uids = ((await client.search({ seen: false }, { uid: true })) || []).slice(0, max);
        for (const uid of uids) {
          const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
          if (!msg || !msg.source) continue;
          const parsed = await simpleParser(msg.source);
          const header = (k: string) => {
            const v = parsed.headers.get(k);
            return typeof v === "string" ? v : v && typeof v === "object" && "value" in v ? String((v as { value: unknown }).value) : "";
          };
          const contentType = header("content-type").toLowerCase();
          const attachmentsText = parsed.attachments.map((a) => (a.contentType.startsWith("message/") || a.contentType.startsWith("text/") ? a.content.toString("utf8") : "")).join("\n");
          const isReport = contentType.includes("multipart/report") || parsed.attachments.some((a) => a.contentType === "message/delivery-status");
          const failed =
            /(?:Final|Original)-Recipient:\s*rfc822;\s*([^\s<>]+@[^\s<>]+)/i.exec(attachmentsText)?.[1] ??
            /wasn't delivered to\s+([^\s<>]+@[^\s<>]+)/i.exec(parsed.text ?? "")?.[1] ??
            null;
          const auto = header("auto-submitted").toLowerCase();
          const refs = parsed.references ? (Array.isArray(parsed.references) ? parsed.references : [parsed.references]) : [];
          await handle({
            messageId: parsed.messageId ?? `<uid-${uid}@${user.split("@")[1]}>`,
            inReplyTo: parsed.inReplyTo ?? null,
            references: refs,
            from: parsed.from?.value[0]?.address ?? "unknown@unknown",
            subject: parsed.subject ?? null,
            text: (parsed.text ?? "").slice(0, 20_000),
            receivedAt: parsed.date ?? new Date(),
            autoSubmitted: (auto !== "" && auto !== "no") || Boolean(header("x-autoreply") || header("x-autorespond")) || /auto_reply/i.test(header("precedence")),
            isDeliveryReport: isReport,
            failedRecipient: failed ? failed.toLowerCase() : null,
          });
          await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
          n++;
        }
      } finally {
        lock.release();
        await client.logout().catch(() => undefined);
      }
      return n;
    },
  };
}

/* ───────────────────────────── Letters (Stannp) ───────────────────────────── */

export interface LetterRecipient {
  company: string;
  addressLines: string[];
  town: string | null;
  postcode: string;
}

export interface LetterService {
  /** Print and post one letter (a PDF, first page with the address area clear). test: preview only, no charge. */
  send(l: { recipient: LetterRecipient; pdf: Buffer; idempotencyKey: string; test: boolean }): Promise<{ id: string; costPence: number; previewUrl: string | null }>;
}

export function stannpLetters(fetchImpl: typeof fetch = fetch): LetterService {
  const key = process.env.STANNP_API_KEY;
  if (!key) throw new MissingIntegrationError("STANNP_API_KEY", "posting letters to sole traders (who can't be emailed under PECR)");
  const auth = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
  return {
    async send(l) {
      const form = new FormData();
      form.set("test", l.test ? "true" : "false");
      form.set("recipient[company]", l.recipient.company.slice(0, 100));
      const [a1, a2, a3] = l.recipient.addressLines;
      form.set("recipient[address1]", a1 ?? "");
      if (a2) form.set("recipient[address2]", a2);
      if (a3) form.set("recipient[address3]", a3);
      // Stannp's docs name this field both city and town; send both.
      form.set("recipient[city]", l.recipient.town ?? "");
      form.set("recipient[town]", l.recipient.town ?? "");
      form.set("recipient[postcode]", l.recipient.postcode);
      form.set("recipient[country]", "GB");
      form.set("duplex", "false");
      form.set("clearzone", "true");
      // An address Royal Mail can't verify isn't posted (and isn't charged).
      form.set("post_unverified", "false");
      form.set("tags", "livearte-outreach");
      form.set("file", new Blob([new Uint8Array(l.pdf)], { type: "application/pdf" }), "letter.pdf");
      const res = await fetchImpl("https://api-eu1.stannp.com/v1/letters/create", {
        method: "POST",
        headers: { authorization: auth, "x-idempotency-key": l.idempotencyKey },
        body: form,
        signal: AbortSignal.timeout(60_000),
      });
      const body = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string; data?: { id?: number | string; cost?: string | number; pdf?: string } };
      if (!res.ok && res.status !== 409) throw new Error(`Stannp ${res.status}: ${String(body.error ?? "").replaceAll(key, "[key]").slice(0, 200)}`);
      if (!body.success || !body.data?.id) throw new Error(`Stannp refused the letter: ${String(body.error ?? "no id returned").slice(0, 200)}`);
      const cost = Math.round(Number(body.data.cost ?? 0) * 100);
      return { id: String(body.data.id), costPence: Number.isFinite(cost) ? cost : 0, previewUrl: body.data.pdf ?? null };
    },
  };
}
