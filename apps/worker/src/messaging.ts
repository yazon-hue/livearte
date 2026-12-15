import type { Db } from "@livearte/db";
import { composeCustomerEmail, ownerAlertText, type EmailContext, type OutboxHandler } from "@livearte/core";
import { gmailSender, MissingIntegrationError, telegramNotifier, type EmailSender, type OwnerNotifier } from "@livearte/integrations";

export const CUSTOMER_EMAIL_KINDS = [
  "email.quote",
  "email.deposit_received",
  "email.approval_lapsed",
  "email.reminder",
  "email.details_received",
  "email.review_ready",
  "email.changes_over_limit",
  "email.balance_due",
  "email.site_live",
  "email.changes_live",
  "email.domain_dns",
  "email.domain_active",
  "email.care_started",
  "email.care_ended",
  "email.site_down",
  "email.site_recovered",
  "email.ticket_reply",
  "email.ticket_received",
  "email.portal_link",
  "email.enquiry_received",
] as const;

/**
 * Outbox delivery. A channel without its credentials gets no handler, so its messages wait
 * as "pending" in the outbox (and on the dashboard) instead of being marked sent.
 */
export function outboxHandlers(db: Db, ch: { email?: EmailSender; notify?: OwnerNotifier; ctx: EmailContext }): Record<string, OutboxHandler> {
  const handlers: Record<string, OutboxHandler> = {};
  if (ch.email) {
    const sender = ch.email;
    for (const kind of CUSTOMER_EMAIL_KINDS)
      handlers[kind] = async (payload, { idempotencyKey }) => {
        const msg = await composeCustomerEmail(db, kind, payload, ch.ctx);
        await sender.send({ ...msg, idempotencyKey });
      };
  }
  if (ch.notify) {
    const notifier = ch.notify;
    handlers["notify.owner"] = async (payload) => notifier.notify(ownerAlertText(payload));
  }
  return handlers;
}

/** Build the real channels from the environment, listing what's missing rather than faking it. */
export function productionChannels(portalUrl: string | undefined): { email?: EmailSender; notify?: OwnerNotifier; missing: MissingIntegrationError[] } {
  const missing: MissingIntegrationError[] = [];
  const attempt = <T>(make: () => T): T | undefined => {
    try {
      return make();
    } catch (err) {
      if (err instanceof MissingIntegrationError) missing.push(err);
      else throw err;
      return undefined;
    }
  };
  let email = attempt(gmailSender);
  if (email && !portalUrl) {
    missing.push(new MissingIntegrationError("PUBLIC_PORTAL_URL", "links to the customer portal in quote emails"));
    email = undefined;
  }
  return { email, notify: attempt(() => telegramNotifier()), missing };
}
