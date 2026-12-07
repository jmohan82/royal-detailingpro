"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { useBusinessProfile } from "@/hooks/use-business-profile";
import { useReferrals } from "@/hooks/use-referrals";
import { formatIsoDateShort } from "@/lib/date";
import { describeOfferTerms } from "@/lib/offers";
import { saveReferralReward } from "@/services/business-service";
import { useAuthStore } from "@/store/auth-store";
import type { Offer } from "@/types/offer";

const RECENT_LIMIT = 20;

interface ReferralRewardCardProps {
  offers: Offer[];
}

/**
 * Refer a friend: pick which offer a customer gets free when someone they referred pays their
 * first bill, and see the referrals recorded so far.
 */
export function ReferralRewardCard({ offers }: ReferralRewardCardProps) {
  const user = useAuthStore((state) => state.user);
  const { profile } = useBusinessProfile(user?.businessId);
  const { referrals, loading, error } = useReferrals(user?.businessId);
  const [saving, setSaving] = useState(false);

  const rewardOfferId = profile?.referralRewardOfferId ?? "";
  const rewardOffer = offers.find((offer) => offer.id === rewardOfferId);

  async function handleChange(offerId: string) {
    if (!user) return;
    setSaving(true);
    try {
      await saveReferralReward(user.businessId, offerId || null);
      toast.success(offerId ? "Referral reward saved" : "Referral rewards turned off");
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
          When you bill a new customer, enter who referred them. Once that first bill is saved, the
          referrer automatically gets the pass below for free.
        </p>

        <Field>
          <FieldLabel htmlFor="referral-reward">Reward for the referrer</FieldLabel>
          <select
            id="referral-reward"
            value={rewardOfferId}
            disabled={saving || !profile}
            onChange={(event) => handleChange(event.target.value)}
            className="h-12 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">Off (no referral rewards)</option>
            {offers.map((offer) => (
              <option key={offer.id} value={offer.id}>
                {offer.name}
                {offer.active ? "" : " (not on sale)"}
              </option>
            ))}
          </select>
          {rewardOffer ? (
            <p className="text-xs text-muted-foreground">{describeOfferTerms(rewardOffer)}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Tip: create an offer such as &ldquo;Referral reward: 1 free wash&rdquo; (price 0, 1 visit,
              valid 3 months) and switch it off so it isn&apos;t sold at billing. It can still be
              given as a reward.
            </p>
          )}
        </Field>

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
