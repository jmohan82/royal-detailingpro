"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSubscription } from "@/hooks/use-subscription";
import { APP_NAME } from "@/lib/brand";
import { staffLimit } from "@/lib/subscription";
import { useAuthStore } from "@/store/auth-store";
import { MODULE_CATALOG, type SubscriptionStatus } from "@/types/subscription";

const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: "Free trial",
  active: "Active",
  past_due: "Payment due",
  suspended: "Suspended",
};

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Read-only view of the business's plan. Plans are changed by the app's owner, not here. */
export function PlanCard() {
  const user = useAuthStore((state) => state.user);
  const { subscription, loading, live, hasModule } = useSubscription(user?.businessId);

  if (loading) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          Plan &amp; add-ons
          <Badge variant={live ? "secondary" : "destructive"}>
            {subscription ? STATUS_LABEL[subscription.status] : "No plan"}
            {subscription?.status === "trial" && !live ? " (ended)" : ""}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {subscription?.status === "trial" && subscription.trialEndsAt && (
          <p className="text-muted-foreground">
            Trial {live ? "ends" : "ended"} on {formatDate(subscription.trialEndsAt)}.
          </p>
        )}
        {subscription?.currentPeriodEnd && subscription.status !== "trial" && (
          <p className="text-muted-foreground">Paid until {formatDate(subscription.currentPeriodEnd)}.</p>
        )}
        <ul className="flex flex-col gap-1">
          {MODULE_CATALOG.map((module) => (
            <li key={module.key} className="flex items-center justify-between gap-2">
              <span>{module.label}</span>
              <span className={hasModule(module.key) ? "text-primary" : "text-muted-foreground"}>
                {hasModule(module.key) ? "On" : "Off"}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">Staff logins allowed: {staffLimit(subscription)}</p>
        <p className="text-xs text-muted-foreground">To change your plan, contact {APP_NAME} support.</p>
      </CardContent>
    </Card>
  );
}
