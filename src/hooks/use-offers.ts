"use client";

import { useEffect, useState } from "react";

import { subscribeOffers } from "@/services/offer-service";
import type { Offer } from "@/types/offer";

/** All offer templates (active + inactive) for this business. */
export function useOffers(businessId: string | undefined) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeOffers(
      businessId,
      (nextOffers) => {
        setOffers(nextOffers);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [businessId]);

  return { offers, loading, error };
}
