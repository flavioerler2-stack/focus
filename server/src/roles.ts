import type { DB } from "./db.ts";

export type StoredRole = "free" | "friends" | "founder";
export type EffectiveRole = "free" | "premium" | "friends" | "founder";

/** Stati Stripe che danno accesso Premium. past_due = periodo di tolleranza dopo un pagamento fallito. */
export const PREMIUM_STATUSES = ["active", "trialing", "past_due"];

/**
 * Pagamenti attivi? Se no (predefinito), Focus è gratis: tutte le funzioni sono sbloccate per tutti.
 * I ruoli Founder e Friends restano, con i loro badge e il pannello del Founder.
 */
export function paymentsEnabled() {
  return process.env.PAYMENTS_ENABLED === "true";
}

export interface SubscriptionRow {
  id: string;
  user_id: number;
  status: string;
  amount_cents: number;
  current_period_end: number | null;
  cancel_at_period_end: number;
  created_at: number;
  updated_at: number;
}

export async function activeSubscription(db: DB, userId: number): Promise<SubscriptionRow | null> {
  const row = await db.get<SubscriptionRow>(
    `SELECT * FROM subscriptions WHERE user_id = ? AND status IN (${PREMIUM_STATUSES.map(() => "?").join(",")})
     ORDER BY updated_at DESC LIMIT 1`,
    userId,
    ...PREMIUM_STATUSES,
  );
  return row ?? null;
}

export async function latestSubscription(db: DB, userId: number): Promise<SubscriptionRow | null> {
  return (await db.get<SubscriptionRow>("SELECT * FROM subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1", userId)) ?? null;
}

/** Il ruolo effettivo è sempre calcolato dal server: Founder > Friends > Premium (abbonamento) > Free. */
export async function effectiveRole(db: DB, user: { id: number; role: StoredRole }): Promise<EffectiveRole> {
  if (user.role === "founder") return "founder";
  if (user.role === "friends") return "friends";
  return (await activeSubscription(db, user.id)) ? "premium" : "free";
}

export function hasPremium(role: EffectiveRole) {
  return !paymentsEnabled() || role !== "free";
}

export const PREMIUM_FEATURES = [
  "smart_planner",
  "weekly_review",
  "study_coach",
  "advanced_stats",
  "automations",
  "custom_themes",
  "cloud_sync",
] as const;

export function entitlements(role: EffectiveRole) {
  return {
    premium: hasPremium(role),
    admin: role === "founder",
    features: hasPremium(role) ? [...PREMIUM_FEATURES] : [],
  };
}
