"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useBusinessProfile } from "@/hooks/use-business-profile";
import { useReferrals } from "@/hooks/use-referrals";
import { formatIsoDateShort } from "@/lib/date";
import { referralRewardOfferIds, referralRewardPercent } from "@/lib/referrals";
import { saveReferralRewardPercent, saveReferralRewards } from "@/services/business-service";
import { useAuthStore } from "@/store/auth-store";
import type { Offer } from "@/types/offer";

const RECENT_LIMIT = 20;
const PERCENT_CHOICES = [100, 90, 80, 75, 70, 60, 50, 40, 30, 25, 20, 10];

interface ReferralRewardCardProps {
  offers: Offer[];
}

/**
 * Refer a friend: pick the reward offers (e.g. "Free car wash", "Free bike wash"). The referrer gets
 * the one that covers the service their friend paid for on the first bill. Also lists the referrals
 * recorded so far.
 */
export function ReferralRewardCard({ offers }: ReferralRewardCardProps) {
  const user = useAuthStore((state) => state.user);
  const { profile } = useBusinessProfile(user?.businessId);
  const { referrals, loading, error } = useReferrals(user?.businessId);
  const [saving, setSaving] = useState(false);

  const rewardOfferIds = referralRewardOfferIds(profile);
  const rewardPercent = referralRewardPercent(profile);

  async function handlePercentChange(percent: number) {
    if (!user) return;
    setSaving(true);
    try {
      await saveReferralRewardPercent(user.businessId, percent);
      toast.success(percent === 100 ? "Referrers now get a free wash" : `Referrers now get ${percent}% off a wash`);
    } catch {
      toast.error("Couldn't save the referral reward. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(offerId: string) {
    if (!user) return;
    const next = rewardOfferIds.includes(offerId)
      ? rewardOfferIds.filter((id) => id !== offerId)
      : [...rewardOfferIds, offerId];
    setSaving(true);
    try {
      await saveReferralRewards(user.businessId, next);
      toast.success(next.length > 0 ? "Referral rewards saved" : "Referral rewards turned off");
    } catch {
      toast.error("Couldn't save the referral reward. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Refer a Friend</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          When you bill a new customer, enter who referred them. The referrer gets the reward below
          that covers what the new customer paid for: a car wash earns the car wash reward, a bike
          wash the bike wash reward. Only a brand-new customer with a car you haven&apos;t seen before
          counts, and each customer can be referred only once.
        </p>

        <div className="flex flex-col gap-2">
          <label htmlFor="referral-percent" className="text-sm font-medium">
            Reward value
          </label>
          <select
            id="referral-percent"
            value={rewardPercent}
            disabled={saving || !profile}
            onChange={(event) => handlePercentChange(Number(event.target.value))}
            className="h-12 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {PERCENT_CHOICES.map((percent) => (
              <option key={percent} value={percent}>
                {percent === 100 ? "Full wash free (100%)" : `${percent}% off the wash`}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Applies to referrals saved from now on. Rewards already given keep their value.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Rewards for the referrer</p>
          {offers.length === 0 && (
            <p className="text-xs text-muted-foreground">Create an offer first.</p>
          )}
          {offers.map((offer) => (
            <label key={offer.id} className="flex items-start gap-3 rounded-md border px-3 py-2">
              <Checkbox
                checked={rewardOfferIds.includes(offer.id)}
                disabled={saving || !profile}
                onCheckedChange={() => toggle(offer.id)}
                className="mt-0.5"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm">
                  {offer.name}
                  {offer.active ? "" : " (not on sale)"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Given when they pay for: {offer.eligibleItemNames.join(", ") || "nothing (no services set)"}
                </span>
              </span>
            </label>
          ))}
          {rewardOfferIds.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Referrals are off. Tip: create offers such as &ldquo;Referral: free car wash&rdquo; (Car wash
              only) and &ldquo;Referral: free bike wash&rdquo; (Bike wash only), price 0, 1 visit, valid 3
              months, and switch them off so they aren&apos;t sold at billing. Then tick both here.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-medium">Recent referrals</p>
          {loading && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
          {error && (
            <p className="text-sm text-destructive">
              Couldn&apos;t load referrals. Check your connection and reload.
            </p>
          )}
          {!loading && !error && referrals.length === 0 && (
            <p className="text-sm text-muted-foreground">No referrals yet.</p>
          )}
          {referrals.length > 0 && (
            <ul className="flex flex-col divide-y rounded-md border text-sm">
              {referrals.slice(0, RECENT_LIMIT).map((referral) => (
                <li key={referral.id} className="flex flex-col gap-0.5 px-3 py-2">
                  <span>
                    <span className="font-medium">{referral.referrerName || referral.referrerMobile}</span>{" "}
                    referred <span className="font-medium">{referral.referredName}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatIsoDateShort(referral.billingDate)} · {referral.invoiceNumber} ·{" "}
                    {referral.rewardOfferName ? `Reward: ${referral.rewardOfferName}` : "No reward given"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {referrals.length > RECENT_LIMIT && (
            <p className="text-xs text-muted-foreground">
              Showing the latest {RECENT_LIMIT} of {referrals.length}.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
