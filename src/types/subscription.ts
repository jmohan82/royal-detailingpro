/** Paid add-ons a business can switch on. Billing, customers, services, dashboard, expenses and
 * settings are in the base plan and always on. */
export const moduleKeys = ["offers", "loyalty", "referrals", "reminders", "reports", "extraStaff"] as const;

export type ModuleKey = (typeof moduleKeys)[number];

export type SubscriptionStatus = "trial" | "active" | "past_due" | "suspended";

/**
 * subscriptions/{businessId}: the business's plan. Only the server (Admin SDK) writes it, so a
 * business can't switch on add-ons it hasn't paid for. A business with no subscription doc gets the
 * base plan only and can't save bills.
 */
export interface Subscription {
  status: SubscriptionStatus;
  /** Switched-on add-ons. A missing key is off. */
  modules: Partial<Record<ModuleKey, boolean>>;
  /** Most staff logins (active or not) the business can have, admins included. */
  staffLimit: number;
  /** End of the free trial (ms since epoch), when status is "trial". */
  trialEndsAt?: number;
  /** End of the paid period (ms since epoch), for showing renewal dates. */
  currentPeriodEnd?: number;
  updatedAt: number;
}

export const MODULE_CATALOG: { key: ModuleKey; label: string; description: string }[] = [
  { key: "offers", label: "Offers & prepaid passes", description: "Sell packages like 5 washes for the price of 4." },
  { key: "loyalty", label: "Loyalty points", description: "Points on every bill, redeemed for free services." },
  { key: "referrals", label: "Refer a friend", description: "Reward customers who bring in new customers." },
  { key: "reminders", label: "Service reminders", description: "WhatsApp reminders when a service is due." },
  { key: "reports", label: "Reports & ledger", description: "Sales, expense and offer reports, and the cash ledger." },
  { key: "extraStaff", label: "Extra staff logins", description: "More logins with custom page access." },
];
