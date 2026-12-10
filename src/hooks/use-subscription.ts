"use client";

import { useEffect, useState } from "react";

import { hasModule as hasModuleAt, isSubscriptionLive } from "@/lib/subscription";
import { subscribeSubscription } from "@/services/subscription-service";
import type { ModuleKey, Subscription } from "@/types/subscription";

/** The business's plan, live. `hasModule` and `live` are evaluated at render time. */
export function useSubscription(businessId: string | undefined) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    return subscribeSubscription(
      businessId,
      (next) => {
        setSubscription(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError);
        setLoading(false);
      },
    );
  }, [businessId]);

  const now = Date.now();
  return {
    subscription,
    loading,
    error,
    live: isSubscriptionLive(subscription, now),
    hasModule: (module: ModuleKey) => hasModuleAt(subscription, module, now),
  };
}
