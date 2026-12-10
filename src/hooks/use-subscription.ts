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

  // live/hasModule depend on the clock: re-render when the trial ends, so a screen left open
  // doesn't keep showing paid features past the deadline (the rules refuse them by then anyway).
  const [tick, setTick] = useState(0);
  const trialEndsAt = subscription?.status === "trial" ? subscription.trialEndsAt : undefined;
  useEffect(() => {
    if (!trialEndsAt) return;
    const delay = trialEndsAt - Date.now();
    if (delay <= 0) return;
    // setTimeout overflows past ~24.8 days, so wake up at most that far ahead; each wake-up bumps
    // `tick`, which re-runs this effect and re-arms the timer until the deadline passes.
    const timer = setTimeout(() => setTick((value) => value + 1), Math.min(delay + 1000, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [trialEndsAt, tick]);

  const now = Date.now();
  return {
    subscription,
    loading,
    error,
    live: isSubscriptionLive(subscription, now),
    hasModule: (module: ModuleKey) => hasModuleAt(subscription, module, now),
  };
}
