"use client";

import { useState } from "react";

import { LoyaltySettingsCard } from "@/components/offers/loyalty-settings-card";
import { OfferForm } from "@/components/offers/offer-form";
import { OfferList } from "@/components/offers/offer-list";
import { ReferralRewardCard } from "@/components/offers/referral-reward-card";
import { useAllItems } from "@/hooks/use-all-items";
import { useOffers } from "@/hooks/use-offers";
import { useAuthStore } from "@/store/auth-store";
import type { Offer } from "@/types/offer";

export function OffersScreen() {
  const user = useAuthStore((state) => state.user);
  const { items, error: itemsError } = useAllItems(user?.businessId);
  const { offers, loading, error } = useOffers(user?.businessId);
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <OfferForm editingOffer={editingOffer} items={items} onDone={() => setEditingOffer(null)} />
      {(error || itemsError) && (
        <p className="text-sm text-destructive">
          Couldn&apos;t load offers. Check your connection and reload.
        </p>
      )}
      <OfferList offers={offers} loading={loading} onEdit={setEditingOffer} />
      <ReferralRewardCard offers={offers} />
      <LoyaltySettingsCard items={items} />
    </div>
  );
}
