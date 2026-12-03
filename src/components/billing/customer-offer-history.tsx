"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EntitlementCard } from "@/components/offers/entitlement-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRedemptions } from "@/hooks/use-entitlements";
import { formatIsoDateLong } from "@/lib/date";
import { hasCounterDrift, resolveEntitlementStatus } from "@/lib/offers";
import {
  cancelEntitlement,
  reconcileEntitlement,
  reverseRedemption,
} from "@/services/entitlement-service";
import type { UserRole } from "@/types/user";
import type { OfferEntitlement } from "@/types/offer";

interface CustomerOfferHistoryProps {
  businessId: string;
  userId: string;
  role: UserRole;
  customerId: string;
  entitlements: OfferEntitlement[];
  todayIso: string;
}

type PendingAction =
  | { kind: "reverse"; redemptionId: string }
  | { kind: "cancel"; entitlementId: string };

/**
 * Every pass a customer has bought, with the ledger of visits taken against it. Managers can give
 * a visit back (the ledger row is kept, marked reversed); admins can cancel a whole pass.
 */
export function CustomerOfferHistory({
  businessId,
  userId,
  role,
  customerId,
  entitlements,
  todayIso,
}: CustomerOfferHistoryProps) {
  const { redemptions, loading, error } = useRedemptions(businessId, customerId);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const canReverse = role === "admin" || role === "manager";
  const canCancel = role === "admin";

  function startAction(action: PendingAction) {
    setPending(action);
    setReason("");
  }

  async function runAction(action: () => Promise<void>, successMessage: string) {
    setBusy(true);
    try {
      await action();
      toast.success(successMessage);
      setPending(null);
    } catch (actionError) {
      toast.error(actionError instanceof Error ? actionError.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return <p className="text-sm text-destructive">Couldn&apos;t load the offer history. Reload and try again.</p>;
  }

  if (entitlements.length === 0) {
    return <p className="text-sm text-muted-foreground">This customer hasn&apos;t bought any offers.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {entitlements.map((entitlement) => {
        const ledger = redemptions.filter((entry) => entry.entitlementId === entitlement.id);
        const status = resolveEntitlementStatus(entitlement, todayIso);
        const drifted = !loading && hasCounterDrift(entitlement, ledger);

        return (
          <EntitlementCard key={entitlement.id} entitlement={entitlement} todayIso={todayIso}>
            <p className="text-xs text-muted-foreground">
              {entitlement.source === "referral" ? (
                <>
                  Referral reward for bringing {entitlement.referredCustomerName ?? "a new customer"} ·{" "}
                  {formatIsoDateLong(entitlement.purchaseDate)} · {entitlement.purchaseInvoiceNumber}
                </>
              ) : (
                <>
                  Bought {formatIsoDateLong(entitlement.purchaseDate)} · {entitlement.purchaseInvoiceNumber} · ₹
                  {entitlement.purchasePrice.toFixed(2)}
                </>
              )}
            </p>

            {ledger.length > 0 && (
              <ul className="flex flex-col divide-y rounded-md border text-sm">
                {ledger.map((entry) => (
                  <li key={entry.id} className="flex flex-col gap-1 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={entry.status === "reversed" ? "text-muted-foreground line-through" : ""}>
                        {entry.itemName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatIsoDateLong(entry.redemptionDate)} · {entry.invoiceNumber}
                      </span>
                    </div>
                    {entry.status === "reversed" && (
                      <Badge variant="secondary" className="w-fit">
                        Reversed{entry.reverseReason ? ` — ${entry.reverseReason}` : ""}
                      </Badge>
                    )}
                    {entry.status === "active" && canReverse && pending?.kind !== "reverse" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-fit"
                        onClick={() => startAction({ kind: "reverse", redemptionId: entry.id })}
                      >
                        <Undo2 className="size-4" />
                        Reverse this visit
                      </Button>
                    )}
                    {pending?.kind === "reverse" && pending.redemptionId === entry.id && (
                      <div className="flex flex-col gap-2">
                        <Input
                          value={reason}
                          onChange={(event) => setReason(event.target.value)}
                          placeholder="Reason (optional)"
                          className="h-10"
                        />
                        <div className="flex gap-2">
                          <Button type="button" variant="outline" className="h-10 flex-1" onClick={() => setPending(null)}>
                            Back
                          </Button>
                          <Button
                            type="button"
                            disabled={busy}
                            className="h-10 flex-1"
                            onClick={() =>
                              runAction(
                                () => reverseRedemption({ redemptionId: entry.id, userId, reason }),
                                "Visit given back",
                              )
                            }
                          >
                            {busy ? "Reversing…" : "Confirm reverse"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {drifted && (
              <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-xs text-destructive">
                  The visit counters don&apos;t match the ledger for this offer.
                </p>
                {role === "admin" && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      runAction(() => reconcileEntitlement(entitlement, ledger, userId), "Counters fixed from the ledger")
                    }
                  >
                    Fix counters from ledger
                  </Button>
                )}
              </div>
            )}

            {canCancel && status !== "cancelled" && (
              <>
                {pending?.kind === "cancel" && pending.entitlementId === entitlement.id ? (
                  <div className="flex flex-col gap-2">
                    <Input
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Reason (optional)"
                      className="h-10"
                    />
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" className="h-10 flex-1" onClick={() => setPending(null)}>
                        Back
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={busy}
                        className="h-10 flex-1"
                        onClick={() =>
                          runAction(
                            () => cancelEntitlement({ entitlementId: entitlement.id, userId, reason }),
                            "Offer cancelled",
                          )
                        }
                      >
                        {busy ? "Cancelling…" : "Confirm cancel offer"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-fit text-destructive"
                    onClick={() => startAction({ kind: "cancel", entitlementId: entitlement.id })}
                  >
                    Cancel this offer
                  </Button>
                )}
              </>
            )}
          </EntitlementCard>
        );
      })}
    </div>
  );
}
