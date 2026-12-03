"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";

import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/currency";
import { formatIsoDateLong } from "@/lib/date";
import { daysBetween, hasCounterDrift, remainingVisits, resolveEntitlementStatus } from "@/lib/offers";
import { reconcileEntitlement } from "@/services/entitlement-service";
import type { OfferEntitlement, OfferRedemption } from "@/types/offer";
import type { UserRole } from "@/types/user";

/** How far ahead "nearing expiry" looks. */
const EXPIRY_WARNING_DAYS = 14;

interface OffersReportProps {
  entitlements: OfferEntitlement[];
  redemptions: OfferRedemption[];
  startDate: string;
  endDate: string;
  todayIso: string;
  loading: boolean;
  role: UserRole;
  userId: string;
}

export function OffersReport({
  entitlements,
  redemptions,
  startDate,
  endDate,
  todayIso,
  loading,
  role,
  userId,
}: OffersReportProps) {
  const [reconciling, setReconciling] = useState(false);

  const report = useMemo(() => {
    const grantedInRange = entitlements.filter(
      (entitlement) => entitlement.purchaseDate >= startDate && entitlement.purchaseDate <= endDate,
    );
    const soldInRange = grantedInRange.filter((entitlement) => entitlement.source !== "referral");
    const redeemedInRange = redemptions.filter(
      (entry) => entry.status === "active" && entry.redemptionDate >= startDate && entry.redemptionDate <= endDate,
    );

    const statusOf = (entitlement: OfferEntitlement) => resolveEntitlementStatus(entitlement, todayIso);
    const live = entitlements.filter((entitlement) => statusOf(entitlement) === "active");

    const monthly = new Map<string, number>();
    for (const entry of redeemedInRange) {
      monthly.set(entry.monthKey, (monthly.get(entry.monthKey) ?? 0) + 1);
    }

    const ledgerByEntitlement = new Map<string, OfferRedemption[]>();
    for (const entry of redemptions) {
      ledgerByEntitlement.set(entry.entitlementId, [...(ledgerByEntitlement.get(entry.entitlementId) ?? []), entry]);
    }

    return {
      sold: soldInRange.length,
      referralRewards: grantedInRange.length - soldInRange.length,
      revenue: soldInRange.reduce((sum, entitlement) => sum + entitlement.purchasePrice, 0),
      active: live.length,
      expired: entitlements.filter((entitlement) => statusOf(entitlement) === "expired").length,
      exhausted: entitlements.filter((entitlement) => statusOf(entitlement) === "exhausted").length,
      visitsRedeemed: redeemedInRange.length,
      // Unlimited passes have no "remaining" count, so they're left out of this total.
      visitsRemaining: live.reduce((sum, entitlement) => sum + (remainingVisits(entitlement) ?? 0), 0),
      unlimitedActive: live.filter((entitlement) => entitlement.totalVisits === null).length,
      monthlyUsage: [...monthly.entries()].sort(([a], [b]) => b.localeCompare(a)),
      nearingExpiry: live
        .map((entitlement) => ({ entitlement, daysLeft: daysBetween(todayIso, entitlement.expiryDate) }))
        .filter(({ daysLeft }) => daysLeft <= EXPIRY_WARNING_DAYS)
        .sort((a, b) => a.daysLeft - b.daysLeft),
      drifted: entitlements.filter((entitlement) =>
        hasCounterDrift(entitlement, ledgerByEntitlement.get(entitlement.id) ?? []),
      ),
      ledgerByEntitlement,
    };
  }, [entitlements, redemptions, startDate, endDate, todayIso]);

  async function handleReconcile() {
    setReconciling(true);
    try {
      for (const entitlement of report.drifted) {
        await reconcileEntitlement(entitlement, report.ledgerByEntitlement.get(entitlement.id) ?? [], userId);
      }
      toast.success("Counters rebuilt from the ledger");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't fix the counters.");
    } finally {
      setReconciling(false);
    }
  }

  const display = (value: string | number) => (loading ? "…" : String(value));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Offers & Passes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2">
          <StatCard label="Offers sold" value={display(report.sold)} />
          <StatCard label="Offer revenue" value={loading ? "…" : formatCurrency(report.revenue)} />
          <StatCard label="Active passes" value={display(report.active)} />
          <StatCard label="Expired passes" value={display(report.expired)} />
          <StatCard label="Visits redeemed" value={display(report.visitsRedeemed)} />
          <StatCard label="Visits remaining" value={display(report.visitsRemaining)} />
          <StatCard label="Referral rewards given" value={display(report.referralRewards)} />
        </div>
        <p className="text-xs text-muted-foreground">
          Sold, revenue and visits redeemed follow the date range above. Passes and remaining visits are as of
          today ({report.exhausted} fully used
          {report.unlimitedActive > 0 && `, ${report.unlimitedActive} active unlimited pass${report.unlimitedActive === 1 ? "" : "es"} not counted in visits remaining`}
          ).
        </p>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Monthly usage</p>
          {report.monthlyUsage.length === 0 ? (
            <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
              No visits redeemed in this range.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Visits redeemed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.monthlyUsage.map(([month, count]) => (
                  <TableRow key={month}>
                    <TableCell>{month}</TableCell>
                    <TableCell className="text-right font-medium">{count}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Expiring within {EXPIRY_WARNING_DAYS} days</p>
          {report.nearingExpiry.length === 0 ? (
            <p className="rounded-md border border-dashed p-3 text-center text-sm text-muted-foreground">
              No passes are about to expire.
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-md border text-sm">
              {report.nearingExpiry.map(({ entitlement, daysLeft }) => (
                <li key={entitlement.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="flex flex-col">
                    <span className="font-medium">{entitlement.customerName}</span>
                    <span className="text-xs text-muted-foreground">
                      {entitlement.customerMobile} · {entitlement.offerName} ·{" "}
                      {remainingVisits(entitlement) === null
                        ? "unlimited visits"
                        : `${remainingVisits(entitlement)} visits left`}
                    </span>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-xs font-medium">
                      {daysLeft === 0 ? "Today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"}`}
                    </span>
                    <span className="text-xs text-muted-foreground">{formatIsoDateLong(entitlement.expiryDate)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!loading && report.drifted.length > 0 && (
          <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
            <p className="text-sm text-destructive">
              {report.drifted.length} pass{report.drifted.length === 1 ? "" : "es"} show visit counts that
              don&apos;t match the redemption ledger.
            </p>
            {role === "admin" && (
              <Button type="button" variant="outline" disabled={reconciling} onClick={handleReconcile}>
                {reconciling ? "Fixing…" : "Rebuild counters from ledger"}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
