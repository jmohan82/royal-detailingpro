import { computeExpiryDate } from "@/lib/offers";
import { endOfDayMs } from "@/lib/timezone";
import type { BusinessProfile, LoyaltyReward, LoyaltySettings } from "@/types/business";
import type { Customer } from "@/types/customer";

export const DEFAULT_RUPEES_PER_POINT = 10;
export const DEFAULT_POINTS_EXPIRY_MONTHS = 12;

/** Suggested reward levels shown in Settings before the owner has set any. */
export const SUGGESTED_REWARDS: { name: string; points: number }[] = [
  { name: "Free bike wash", points: 50 },
  { name: "Free car wash", points: 100 },
  { name: "Free wheel balancing", points: 150 },
  { name: "Free wheel alignment", points: 250 },
];

/** The business's loyalty settings with defaults filled in. Off until the owner turns it on. */
export function loyaltySettings(profile: Pick<BusinessProfile, "loyalty"> | null | undefined): LoyaltySettings {
  const loyalty = profile?.loyalty;
  return {
    enabled: loyalty?.enabled === true,
    rupeesPerPoint:
      typeof loyalty?.rupeesPerPoint === "number" && loyalty.rupeesPerPoint > 0
        ? loyalty.rupeesPerPoint
        : DEFAULT_RUPEES_PER_POINT,
    expiryMonths:
      typeof loyalty?.expiryMonths === "number" && loyalty.expiryMonths >= 1
        ? Math.round(loyalty.expiryMonths)
        : DEFAULT_POINTS_EXPIRY_MONTHS,
    rewards: loyalty?.rewards ?? {},
  };
}

/** Reward levels, cheapest first. */
export function sortedRewards(settings: LoyaltySettings): LoyaltyReward[] {
  return Object.values(settings.rewards).sort((a, b) => a.points - b.points || a.name.localeCompare(b.name));
}

/**
 * Points the customer can use right now. Points expire together when the customer hasn't earned
 * any for the expiry period (each paid visit pushes the expiry date out again).
 */
export function availablePoints(
  customer: Pick<Customer, "loyaltyPoints" | "loyaltyExpiresAtMs"> | null | undefined,
  nowMs: number,
): number {
  if (!customer?.loyaltyPoints || !customer.loyaltyExpiresAtMs) return 0;
  return customer.loyaltyExpiresAtMs >= nowMs ? customer.loyaltyPoints : 0;
}

interface EarnLine {
  price: number;
  quantity: number;
  redeemedEntitlementId?: string;
  loyaltyRewardId?: string;
}

/**
 * Points this bill earns: 1 point per `rupeesPerPoint` actually paid. Services covered by a pass
 * (free washes, referral rewards, percent-off referral visits) and loyalty rewards earn nothing.
 */
export function pointsEarned(lines: EarnLine[], grandTotal: number, rupeesPerPoint: number): number {
  const notEarning = lines
    .filter((line) => line.redeemedEntitlementId || line.loyaltyRewardId)
    .reduce((sum, line) => sum + line.price * line.quantity, 0);
  const earnable = Math.max(0, grandTotal - notEarning);
  return Math.max(0, Math.floor(earnable / rupeesPerPoint));
}

/** When points earned today expire: the end of the last day of the expiry period. */
export function pointsExpiryMs(todayIso: string, expiryMonths: number, timeZone: string): number {
  return endOfDayMs(computeExpiryDate(todayIso, expiryMonths, "months"), timeZone);
}
