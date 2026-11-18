import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatIsoDateLong } from "@/lib/date";
import {
  monthKeyOf,
  monthlyRemaining,
  monthlyUsed,
  remainingVisits,
  resolveEntitlementStatus,
} from "@/lib/offers";
import type { OfferEntitlement, OfferEntitlementStatus } from "@/types/offer";

const STATUS_LABEL: Record<OfferEntitlementStatus, string> = {
  active: "Active",
  exhausted: "All visits used",
  expired: "Expired",
  cancelled: "Cancelled",
};

interface EntitlementCardProps {
  entitlement: OfferEntitlement;
  /** Today's date in the business timezone — decides expiry and which month "this month" is. */
  todayIso: string;
  children?: React.ReactNode;
}

/** A pass at a glance: visits left, this month's usage, expiry. Shared by billing and history. */
export function EntitlementCard({ entitlement, todayIso, children }: EntitlementCardProps) {
  const status = resolveEntitlementStatus(entitlement, todayIso);
  const monthKey = monthKeyOf(todayIso);
  const usedThisMonth = monthlyUsed(entitlement, monthKey);
  const leftThisMonth = monthlyRemaining(entitlement, monthKey);
  const isLive = status === "active";

  return (
    <div className={cn("flex flex-col gap-2 rounded-lg border p-3", !isLive && "bg-muted/40")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold">{entitlement.offerName}</p>
        <Badge variant={isLive ? "default" : status === "cancelled" ? "destructive" : "secondary"}>
          {STATUS_LABEL[status]}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md bg-muted px-3 py-2">
          {entitlement.totalVisits === null ? (
            <>
              <p className="text-xl leading-none font-bold">Unlimited</p>
              <p className="mt-1 text-xs text-muted-foreground">{entitlement.visitsUsed} visits used</p>
            </>
          ) : (
            <>
              <p className="text-xl leading-none font-bold">
                {remainingVisits(entitlement)}
                <span className="text-sm font-normal text-muted-foreground"> / {entitlement.totalVisits}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">visits left</p>
            </>
          )}
        </div>
        <div className="rounded-md bg-muted px-3 py-2">
          <p className="text-xl leading-none font-bold">
            {usedThisMonth}
            {entitlement.monthlyVisitLimit !== null && (
              <span className="text-sm font-normal text-muted-foreground"> / {entitlement.monthlyVisitLimit}</span>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            used this month
            {leftThisMonth !== null && ` · ${leftThisMonth} left`}
          </p>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {formatIsoDateLong(entitlement.activationDate)} → {formatIsoDateLong(entitlement.expiryDate)}
      </p>
      {entitlement.eligibleItemNames.length > 0 && (
        <p className="text-xs text-muted-foreground">Covers: {entitlement.eligibleItemNames.join(", ")}</p>
      )}
      {children}
    </div>
  );
}
