import Stripe from "stripe";
import type { DB } from "./db.ts";
import { now } from "./db.ts";

export const PRICE_LOOKUP_KEY = "focus_premium_monthly";
export const PRICE_CENTS = 499;

export interface BillingConfig {
  secretKey: string;
  webhookSecret: string;
  publicUrl: string;
}

/** Converte il secondo Unix di Stripe in millisecondi. */
const ms = (s: number | null | undefined) => (typeof s === "number" ? s * 1000 : null);

export class Billing {
  stripe: Stripe | null;
  cfg: BillingConfig;
  private priceId: string | null = null;

  constructor(cfg: BillingConfig) {
    this.cfg = cfg;
    // La verifica dei webhook funziona anche senza chiave API (serve solo il segreto del webhook).
    this.stripe = new Stripe(cfg.secretKey || "sk_test_placeholder");
  }

  get configured() {
    return Boolean(this.cfg.secretKey);
  }

  get testMode() {
    return !this.cfg.secretKey || this.cfg.secretKey.startsWith("sk_test_") || this.cfg.secretKey.startsWith("rk_test_");
  }

  /** Trova (o crea, la prima volta) il prezzo ricorrente da 4,99 €/mese. */
  async ensurePrice(): Promise<string> {
    if (this.priceId) return this.priceId;
    const s = this.stripe!;
    const found = await s.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], active: true, limit: 1 });
    if (found.data[0]) return (this.priceId = found.data[0].id);
    const product = await s.products.create({
      name: "Focus Premium",
      description: "Pianificazione intelligente, analisi settimanale, coach di studio, automazioni, temi e sincronizzazione cloud.",
    });
    const price = await s.prices.create({
      product: product.id,
      currency: "eur",
      unit_amount: PRICE_CENTS,
      recurring: { interval: "month" },
      lookup_key: PRICE_LOOKUP_KEY,
      nickname: "Focus Premium mensile",
    });
    return (this.priceId = price.id);
  }

  async ensureCustomer(db: DB, user: { id: number; username: string; display_name: string; stripe_customer_id: string | null }) {
    if (user.stripe_customer_id) return user.stripe_customer_id;
    const c = await this.stripe!.customers.create({
      name: user.display_name,
      metadata: { focus_user_id: String(user.id), focus_username: user.username },
    });
    await db.run("UPDATE users SET stripe_customer_id = ? WHERE id = ?", c.id, user.id);
    return c.id;
  }

  async createCheckout(db: DB, user: { id: number; username: string; display_name: string; stripe_customer_id: string | null }) {
    const price = await this.ensurePrice();
    const customer = await this.ensureCustomer(db, user);
    const session = await this.stripe!.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: String(user.id),
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { focus_user_id: String(user.id) } },
      metadata: { focus_user_id: String(user.id) },
      locale: "it",
      allow_promotion_codes: true,
      success_url: `${this.cfg.publicUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.cfg.publicUrl}/billing/cancelled`,
    });
    return session.url!;
  }

  async createPortal(customerId: string) {
    const p = await this.stripe!.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${this.cfg.publicUrl}/billing/portal-done`,
      locale: "it",
    });
    return p.url;
  }

  async setCancelAtPeriodEnd(subId: string, cancel: boolean) {
    return this.stripe!.subscriptions.update(subId, { cancel_at_period_end: cancel });
  }

  /** Verifica la firma del webhook: senza firma valida l'evento viene rifiutato. */
  verify(raw: Buffer, signature: string | undefined): Stripe.Event {
    if (!this.cfg.webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET non configurato");
    if (!signature) throw new Error("Firma Stripe mancante");
    return this.stripe!.webhooks.constructEvent(raw, signature, this.cfg.webhookSecret);
  }
}

// ---------- Applicazione degli eventi al database ----------

async function userIdFor(db: DB, customerId: string | null | undefined, metaUserId?: string | null): Promise<number | null> {
  if (metaUserId && /^\d+$/.test(metaUserId)) {
    const u = await db.get<{ id: number }>("SELECT id FROM users WHERE id = ?", Number(metaUserId));
    if (u) {
      if (customerId) await db.run("UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ?", customerId, u.id);
      return u.id;
    }
  }
  if (customerId) {
    const u = await db.get<{ id: number }>("SELECT id FROM users WHERE stripe_customer_id = ?", customerId);
    if (u) return u.id;
  }
  return null;
}

function idOf(x: unknown): string | null {
  if (!x) return null;
  if (typeof x === "string") return x;
  if (typeof x === "object" && x && "id" in x) return String((x as { id: string }).id);
  return null;
}

async function upsertSubscription(db: DB, sub: Stripe.Subscription): Promise<number | null> {
  const userId = await userIdFor(db, idOf(sub.customer), sub.metadata?.focus_user_id);
  if (!userId) return null;
  const item = sub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  // Nelle versioni recenti dell'API il periodo è sull'elemento dell'abbonamento.
  const periodEnd = ms((sub as unknown as { current_period_end?: number }).current_period_end ?? item?.current_period_end);
  const amount = item?.price?.unit_amount ?? 499;
  const t = now();
  await db.run(
    `INSERT INTO subscriptions(id, user_id, status, price_id, amount_cents, current_period_end, cancel_at_period_end, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status=excluded.status, price_id=excluded.price_id, amount_cents=excluded.amount_cents,
       current_period_end=excluded.current_period_end, cancel_at_period_end=excluded.cancel_at_period_end, updated_at=excluded.updated_at`,
    sub.id, userId, sub.status, item?.price?.id ?? null, amount, periodEnd, sub.cancel_at_period_end ? 1 : 0, ms(sub.created) ?? t, t,
  );
  return userId;
}

function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const legacy = (inv as unknown as { subscription?: unknown }).subscription;
  const modern = (inv as unknown as { parent?: { subscription_details?: { subscription?: unknown } } }).parent?.subscription_details?.subscription;
  return idOf(legacy ?? modern);
}

export interface ApplyResult {
  duplicate: boolean;
  handled: boolean;
  userId: number | null;
}

/**
 * Applica un evento Stripe GIÀ VERIFICATO. Idempotente: lo stesso evento non viene mai applicato due volte.
 * Se qualcosa fallisce, l'evento non viene segnato e Stripe lo rimanda.
 */
export async function applyStripeEvent(db: DB, event: Stripe.Event): Promise<ApplyResult> {
  const claim = await db.run("INSERT OR IGNORE INTO stripe_events(id, type, received_at) VALUES (?, ?, ?)", event.id, event.type, now());
  if (claim.changes === 0) return { duplicate: true, handled: false, userId: null };

  let handled = true;
  let userId: number | null = null;
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        userId = await userIdFor(db, idOf(s.customer), s.client_reference_id ?? s.metadata?.focus_user_id);
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        userId = await upsertSubscription(db, event.data.object as Stripe.Subscription);
        break;
      case "invoice.paid":
      case "invoice.payment_succeeded":
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice;
        userId = await userIdFor(db, idOf(inv.customer));
        const subId = invoiceSubscriptionId(inv);
        const failed = event.type === "invoice.payment_failed";
        const amount = failed ? inv.amount_due : inv.amount_paid;
        await db.run(
          `INSERT INTO payments(id, user_id, subscription_id, amount_cents, currency, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET status = excluded.status, amount_cents = excluded.amount_cents`,
          inv.id ?? event.id, userId, subId, amount ?? 0, inv.currency ?? "eur", failed ? "failed" : "paid", ms(inv.created) ?? now(),
        );
        if (subId) {
          if (failed) {
            // Pagamento fallito: tolleranza (past_due) finché Stripe non chiude l'abbonamento.
            await db.run("UPDATE subscriptions SET status = 'past_due', updated_at = ? WHERE id = ? AND status IN ('active','trialing')", now(), subId);
          } else {
            // Rinnovo riuscito: si riattiva e si allunga il periodo.
            const end = ms(inv.lines?.data?.[0]?.period?.end);
            await db.run(
              "UPDATE subscriptions SET status = CASE WHEN status IN ('past_due','incomplete') THEN 'active' ELSE status END, current_period_end = COALESCE(?, current_period_end), updated_at = ? WHERE id = ?",
              end, now(), subId,
            );
          }
        }
        break;
      }
      default:
        handled = false;
    }
  } catch (e) {
    await db.run("DELETE FROM stripe_events WHERE id = ?", event.id);
    throw e;
  }
  return { duplicate: false, handled, userId };
}
