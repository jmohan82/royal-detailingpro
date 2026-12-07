"use client";

import { useEffect, useState } from "react";

import { subscribeEntitlements, subscribeRedemptions } from "@/services/entitlement-service";
import type { OfferEntitlement, OfferRedemption } from "@/types/offer";

/**
 * Live entitlements. Pass a customerId to scope to one customer (billing screen), or null for the
 * whole business (reports). Pass `enabled: false` to stay idle — e.g. until a customer is known.
 */
export function useEntitlements(businessId: string | undefined, customerId: string | null, enabled = true) {
  const [entitlements, setEntitlements] = useState<OfferEntitlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!businessId || !enabled) {
      setEntitlements([]);
      setLoading(false);
      return;
    }
    setEntitlements([]);
    setLoading(true);
    setError(null);
    return subscribeEntitlements(
      businessId,
      customerId,
      (next) => {
        setEntitlements(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError);
        setLoading(false);
      },
    );
  }, [businessId, customerId, enabled]);

  return { entitlements, loading, error };
}

/** Live redemption ledger — same scoping rules as useEntitlements. */
export function useRedemptions(businessId: string | undefined, customerId: string | null, enabled = true) {
  const [redemptions, setRedemptions] = useState<OfferRedemption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!businessId || !enabled) {
      setRedemptions([]);
      setLoading(false);
      return;
    }
    setRedemptions([]);
    setLoading(true);
    setError(null);
    return subscribeRedemptions(
      businessId,
      customerId,
      (next) => {
        setRedemptions(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError);
        setLoading(false);
      },
    );
  }, [businessId, customerId, enabled]);

  return { redemptions, loading, error };
}
