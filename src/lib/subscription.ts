import type { ModuleKey, Subscription } from "@/types/subscription";

/** Logins included in the base plan. The "extraStaff" add-on raises this via staffLimit. */
export const BASE_STAFF_LIMIT = 2;

/** True while the business can work normally: a paid plan, a payment retry, or an unexpired trial.
 * Mirrors isSubscriptionLive() in firestore.rules. */
export function isSubscriptionLive(subscription: Subscription | null | undefined, nowMs: number): boolean {
  if (!subscription) return false;
  if (subscription.status === "active" || subscription.status === "past_due") return true;
  if (subscription.status === "trial") return (subscription.trialEndsAt ?? 0) > nowMs;
  return false;
}

/** Whether an add-on is usable right now. Mirrors hasModule() in firestore.rules. */
export function hasModule(
  subscription: Subscription | null | undefined,
  module: ModuleKey,
  nowMs: number,
): boolean {
  return isSubscriptionLive(subscription, nowMs) && subscription?.modules?.[module] === true;
}

export function staffLimit(subscription: Subscription | null | undefined): number {
  return subscription?.staffLimit ?? BASE_STAFF_LIMIT;
}
