"use client";

import { History, Plus } from "lucide-react";
import { useState } from "react";

import { CustomerOfferHistory } from "@/components/billing/customer-offer-history";
import { EntitlementCard } from "@/components/offers/entitlement-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { describeOfferTerms, isOfferEligible, resolveEntitlementStatus } from "@/lib/offers";
import type { Offer, OfferEntitlement } from "@/types/offer";
import type { UserRole } from "@/types/user";

interface OffersPanelProps {
  businessId: string;
  userId: string;
  role: UserRole;
  /** Normalized mobile of the customer being billed; null until a full number is known. */
  customerId: string | null;
  isExistingCustomer: boolean;
  offers: Offer[];
  entitlements: OfferEntitlement[];
  todayIso: string;
  /** Offers already added to the current bill. */
  addedOfferIds: ReadonlySet<string>;
  onAddOffer: (offer: Offer) => void;
}

/**
 * Sits between the customer and items cards: the customer's live passes (visits left, this month's
 * usage, expiry), the offers they can buy right now, and — on demand — their full pass history.
 * Redeeming a pass happens per service line in the Items card ("Use Offer").
 */
export function OffersPanel({
  businessId,
  userId,
  role,
  customerId,
  isExistingCustomer,
  offers,
  entitlements,
  todayIso,
  addedOfferIds,
  onAddOffer,
}: OffersPanelProps) {
  const [showHistory, setShowHistory] = useState(false);

  if (!customerId) return null;

  const livePasses = entitlements.filter((entitlement) => resolveEntitlementStatus(entitlement, todayIso) === "active");
  const purchasable = offers.filter((offer) => offer.active && isOfferEligible(offer.eligibility, isExistingCustomer));

  if (livePasses.length === 0 && purchasable.length === 0 && entitlements.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Offers & Passes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {livePasses.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">This customer&apos;s passes</p>
            {livePasses.map((entitlement) => (
              <EntitlementCard key={entitlement.id} entitlement={entitlement} todayIso={todayIso} />
            ))}
            <p className="text-xs text-muted-foreground">
              To use a pass, add the service below and tap &ldquo;Use Offer&rdquo; on it.
            </p>
          </div>
        )}

        {purchasable.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Offers you can sell</p>
            {purchasable.map((offer) => {
              const added = addedOfferIds.has(offer.id);
              return (
                <div key={offer.id} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{offer.name}</p>
                      <p className="text-xs text-muted-foreground">{describeOfferTerms(offer)}</p>
                    </div>
                    <p className="text-base font-bold">₹{offer.price.toFixed(2)}</p>
                  </div>
                  {offer.description && <p className="text-xs text-muted-foreground">{offer.description}</p>}
                  <p className="text-xs text-muted-foreground">Covers: {offer.eligibleItemNames.join(", ")}</p>
                  <Button
                    type="button"
                    variant={added ? "secondary" : "default"}
                    disabled={added}
                    className="h-11"
                    onClick={() => onAddOffer(offer)}
                  >
                    {added ? (
                      "Added to bill"
                    ) : (
                      <>
                        <Plus className="size-4" />
                        Add to bill
                      </>
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}

        {entitlements.length > 0 && (
          <>
            <Button
              type="button"
              variant="ghost"
              className="w-fit"
              onClick={() => setShowHistory((value) => !value)}
            >
              <History className="size-4" />
              {showHistory ? "Hide pass history" : "Pass history"}
            </Button>
            {showHistory && (
              <CustomerOfferHistory
                businessId={businessId}
                userId={userId}
                role={role}
                customerId={customerId}
                entitlements={entitlements}
                todayIso={todayIso}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
