import type { BusinessProfile } from "@/types/business";
import type { Offer } from "@/types/offer";

/** The bill fields the referral reward is matched against. */
interface RewardLine {
  type: string;
  itemId?: string;
  price: number;
  quantity: number;
  redeemedEntitlementId?: string;
}

/**
 * The offers that can be given as referral rewards (e.g. "Free car wash", "Free bike wash").
 * Older profiles stored a single `referralRewardOfferId`; it still counts until settings are saved.
 */
export function referralRewardOfferIds(
  profile: Pick<BusinessProfile, "referralRewardOfferIds" | "referralRewardOfferId"> | null | undefined,
): string[] {
  if (!profile) return [];
  if (Array.isArray(profile.referralRewardOfferIds)) return profile.referralRewardOfferIds;
  return profile.referralRewardOfferId ? [profile.referralRewardOfferId] : [];
}

/** How much of the wash the referral reward covers: 100 = a free wash, 50 = 50% off. */
export function referralRewardPercent(
  profile: Pick<BusinessProfile, "referralRewardPercent"> | null | undefined,
): number {
  const percent = profile?.referralRewardPercent;
  return typeof percent === "number" && percent >= 1 && percent <= 100 ? Math.round(percent) : 100;
}

/**
 * The reward the referrer earns for this bill: the reward offer that covers the service the new
 * customer actually paid for. A paid car wash earns the car-wash reward, a paid bike wash the
 * bike-wash reward. If the bill has several matching services, the most expensive one decides.
 * Returns null when no paid service on the bill is covered by any reward offer.
 */
export function pickReferralReward(
  rewardOffers: Offer[],
  lines: RewardLine[],
): { offer: Offer; itemId: string } | null {
  let best: { offer: Offer; itemId: string; amount: number } | null = null;
  for (const line of lines) {
    if (line.type !== "service" || !line.itemId || line.redeemedEntitlementId) continue;
    const amount = line.price * line.quantity;
    if (amount <= 0 || (best && amount <= best.amount)) continue;
    const offer = rewardOffers.find((candidate) => candidate.eligibleItemIds.includes(line.itemId as string));
    if (offer) best = { offer, itemId: line.itemId, amount };
  }
  return best ? { offer: best.offer, itemId: best.itemId } : null;
}
