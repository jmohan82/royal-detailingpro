"use client";

import { useEffect, useState } from "react";

import { subscribeReferrals } from "@/services/referral-service";
import type { Referral } from "@/types/referral";

export function useReferrals(businessId: string | undefined) {
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeReferrals(
      businessId,
      (nextReferrals) => {
        setReferrals(nextReferrals);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, [businessId]);

  return { referrals, loading, error };
}
