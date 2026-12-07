"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { describeOfferTerms } from "@/lib/offers";
import { setOfferActive } from "@/services/offer-service";
import { useAuthStore } from "@/store/auth-store";
import type { Offer, OfferEligibility } from "@/types/offer";

const ELIGIBILITY_LABEL: Record<OfferEligibility, string> = {
  new: "New customers",
  existing: "Existing customers",
  both: "Everyone",
};

interface OfferListProps {
  offers: Offer[];
  loading: boolean;
  onEdit: (offer: Offer) => void;
}

export function OfferList({ offers, loading, onEdit }: OfferListProps) {
  const user = useAuthStore((state) => state.user);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function handleToggleActive(offer: Offer, active: boolean) {
    if (!user) return;
    setPendingId(offer.id);
    try {
      await setOfferActive(offer.id, user.businessId, active);
    } catch {
      toast.error("Couldn't update the offer. Try again.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Your Offers</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!loading && offers.length === 0 && (
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
            No offers yet — create your first one above.
          </p>
        )}
        {offers.map((offer) => (
          <div key={offer.id} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{offer.name}</p>
                <p className="text-xs text-muted-foreground">{describeOfferTerms(offer)}</p>
              </div>
              <p className="text-base font-bold">₹{offer.price.toFixed(2)}</p>
            </div>
            <p className="text-xs text-muted-foreground">Covers: {offer.eligibleItemNames.join(", ")}</p>
            <div className="flex items-center justify-between gap-2">
              <Badge variant="outline">{ELIGIBILITY_LABEL[offer.eligibility]}</Badge>
              <div className="flex items-center gap-3">
                <Switch
                  checked={offer.active}
                  disabled={pendingId === offer.id}
                  onCheckedChange={(active) => handleToggleActive(offer, active)}
                  aria-label={`${offer.active ? "Deactivate" : "Activate"} ${offer.name}`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => onEdit(offer)}
                  aria-label={`Edit ${offer.name}`}
                >
                  <Pencil className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
