"use client";

import { useState } from "react";

import { LoyaltySettingsCard } from "@/components/offers/loyalty-settings-card";
import { OfferForm } from "@/components/offers/offer-form";
import { OfferList } from "@/components/offers/offer-list";
import { ReferralRewardCard } from "@/components/offers/referral-reward-card";
import { useAllItems } from "@/hooks/use-all-items";
import { useOffers } from "@/hooks/use-offers";
import { useSubscription } from "@/hooks/use-subscription";
import { useAuthStore } from "@/store/auth-store";
import type { Offer } from "@/types/offer";

export function OffersScreen() {
  const user = useAuthStore((state) => state.user);
  const { items, error: itemsError } = useAllItems(user?.businessId);
  const { offers, loading, error } = useOffers(user?.businessId);
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const { hasModule, loading: subscriptionLoading } = useSubscription(user?.businessId);

  if (subscriptionLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  // Referral rewards are passes, so the offers list is needed for referrals too.
  const showOffers = hasModule("offers") || hasModule("referrals");
  const showReferrals = hasModule("referrals");
  const showLoyalty = hasModule("loyalty");

  if (!showOffers && !showLoyalty) {
    return (
      <p className="text-sm text-muted-foreground">
        Offers, loyalty points and refer-a-friend are add-ons that aren&apos;t on your plan. See Plan &amp;
        add-ons in Store Settings.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {showOffers && <OfferForm editingOffer={editingOffer} items={items} onDone={() => setEditingOffer(null)} />}
      {(error || itemsError) && (
        <p className="text-sm text-destructive">
          Couldn&apos;t load offers. Check your connection and reload.
        </p>
      )}
      {showOffers && <OfferList offers={offers} loading={loading} onEdit={setEditingOffer} />}
      {showReferrals && <ReferralRewardCard offers={offers} />}
      {showLoyalty && <LoyaltySettingsCard items={items} />}
    </div>
  );
}
