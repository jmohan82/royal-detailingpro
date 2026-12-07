"use client";

import { Award, Minus, Plus, Tag, Trash2, Undo2 } from "lucide-react";
import type { Control, UseFieldArrayRemove } from "react-hook-form";
import { Controller } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getRedemptionBlockReason,
  remainingVisits,
  resolveEntitlementStatus,
} from "@/lib/offers";
import type { LoyaltyReward } from "@/types/business";
import type { OfferEntitlement } from "@/types/offer";
import type { BillingInput } from "@/validation/billing";

interface BillItemsListProps {
  control: Control<BillingInput>;
  fields: Array<{ id: string; itemId: string; name: string; type: string }>;
  /** Live values of every line — the field array only exposes each line's initial values. */
  lines: BillingInput["items"];
  remove: UseFieldArrayRemove;
  /** The customer's passes, today's date in the business timezone, and the redeem callbacks. */
  entitlements: OfferEntitlement[];
  todayIso: string;
  onUseOffer: (index: number, entitlement: OfferEntitlement) => void;
  onClearOffer: (index: number) => void;
  /** Loyalty: the reward levels, the customer's points, why points can't be used (or null), and
   * the use/undo callbacks. A bill can use one reward. */
  loyaltyRewards: LoyaltyReward[];
  loyaltyPoints: number;
  loyaltyBlockReason: string | null;
  onUseReward: (index: number, reward: LoyaltyReward) => void;
  onClearReward: (index: number) => void;
}

export function BillItemsList({
  control,
  fields,
  lines,
  remove,
  entitlements,
  todayIso,
  onUseOffer,
  onClearOffer,
  loyaltyRewards,
  loyaltyPoints,
  loyaltyBlockReason,
  onUseReward,
  onClearReward,
}: BillItemsListProps) {
  if (fields.length === 0) {
    return (
      <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
        No items added yet.
      </p>
    );
  }

  const usedEntitlementIds = new Set(lines.map((line) => line.redeemedEntitlementId).filter(Boolean));
  const rewardUsed = lines.some((line) => line.loyaltyRewardId);

  return (
    <ul className="flex flex-col gap-3">
      {fields.map((field, index) => {
        const line = lines[index];
        const isOffer = field.type === "offer";
        const redeemedEntitlement = line?.redeemedEntitlementId
          ? entitlements.find((entitlement) => entitlement.id === line.redeemedEntitlementId)
          : undefined;
        const isRewardLine = !!line?.loyaltyRewardId;
        const isCovered = !!line?.redeemedEntitlementId || isRewardLine;
        const matchingRewards =
          field.type === "service" && !isCovered && !rewardUsed
            ? loyaltyRewards.filter((reward) => reward.itemIds.includes(field.itemId))
            : [];
        const usablePasses =
          !isOffer && !isCovered
            ? entitlements.filter(
                (entitlement) =>
                  entitlement.eligibleItemIds.includes(field.itemId) &&
                  resolveEntitlementStatus(entitlement, todayIso) === "active" &&
                  !usedEntitlementIds.has(entitlement.id),
              )
            : [];

        return (
          <li key={field.id} className="rounded-md border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium">{field.name}</p>
                <p className="text-xs capitalize text-muted-foreground">
                  {isOffer ? "Offer pass" : field.type}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 text-destructive"
                onClick={() => remove(index)}
                aria-label={`Remove ${field.name}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>

            {isOffer ? (
              <div className="mt-3 flex items-center gap-3">
                <Controller
                  name={`items.${index}.activationDate`}
                  control={control}
                  render={({ field: dateField, fieldState }) => (
                    <div className="flex flex-1 flex-col gap-1">
                      <label htmlFor={`activation-${index}`} className="text-xs text-muted-foreground">
                        Pass starts on
                      </label>
                      <Input
                        id={`activation-${index}`}
                        type="date"
                        value={dateField.value ?? ""}
                        onChange={(event) => dateField.onChange(event.target.value)}
                        aria-invalid={fieldState.invalid}
                        className="h-10"
                      />
                    </div>
                  )}
                />
                <p className="pt-5 text-base font-semibold">₹{(line?.price ?? 0).toFixed(2)}</p>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-3">
                <Controller
                  name={`items.${index}.quantity`}
                  control={control}
                  render={({ field: qtyField }) => (
                    <div className="flex items-center rounded-md border">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-10 rounded-none"
                        disabled={isCovered}
                        onClick={() => qtyField.onChange(Math.max(1, Number(qtyField.value) - 1))}
                        aria-label="Decrease quantity"
                      >
                        <Minus className="size-4" />
                      </Button>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={qtyField.value}
                        disabled={isCovered}
                        onChange={(event) => qtyField.onChange(Number(event.target.value))}
                        className="h-10 w-14 rounded-none border-x-0 text-center"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-10 rounded-none"
                        disabled={isCovered}
                        onClick={() => qtyField.onChange(Number(qtyField.value) + 1)}
                        aria-label="Increase quantity"
                      >
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  )}
                />
                <Controller
                  name={`items.${index}.price`}
                  control={control}
                  render={({ field: priceField }) => (
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={priceField.value}
                      disabled={isCovered}
                      onChange={(event) => priceField.onChange(Number(event.target.value))}
                      className="h-10 flex-1"
                    />
                  )}
                />
              </div>
            )}

            {line?.redeemedEntitlementId && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                <div className="flex flex-col gap-1">
                  <Badge className="w-fit">
                    <Tag />
                    Offer visit
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    {redeemedEntitlement?.offerName ?? line.offerName}
                    {redeemedEntitlement &&
                      remainingVisits(redeemedEntitlement) !== null &&
                      ` · ${(remainingVisits(redeemedEntitlement) ?? 0) - 1} left after this visit`}
                    {line.listPrice !== undefined && ` · saves ₹${(line.listPrice - line.price).toFixed(2)}`}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => onClearOffer(index)}>
                  <Undo2 className="size-4" />
                  Undo
                </Button>
              </div>
            )}

            {isRewardLine && line && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
                <div className="flex flex-col gap-1">
                  <Badge className="w-fit">
                    <Award />
                    Loyalty reward
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    {line.offerName} · {line.loyaltyPoints} points
                    {line.listPrice !== undefined && ` · saves ₹${line.listPrice.toFixed(2)}`}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => onClearReward(index)}>
                  <Undo2 className="size-4" />
                  Undo
                </Button>
              </div>
            )}

            {matchingRewards.length > 0 && (
              <div className="mt-3 flex flex-col gap-2">
                <p className="text-xs font-medium text-muted-foreground">Use points</p>
                {matchingRewards.map((reward) => {
                  const blockReason =
                    loyaltyBlockReason ??
                    (line && line.quantity !== 1
                      ? "Set the quantity to 1 to use points."
                      : loyaltyPoints < reward.points
                        ? `Needs ${reward.points - loyaltyPoints} more points.`
                        : null);
                  return (
                    <div key={reward.id} className="flex flex-col gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={blockReason !== null}
                        className="h-11 justify-between"
                        onClick={() => onUseReward(index, reward)}
                      >
                        <span className="truncate">{reward.name}</span>
                        <span className="text-xs text-muted-foreground">{reward.points} pts</span>
                      </Button>
                      {blockReason && <p className="text-xs text-muted-foreground">{blockReason}</p>}
                    </div>
                  );
                })}
              </div>
            )}

            {usablePasses.length > 0 && (
              <div className="mt-3 flex flex-col gap-2">
                <p className="text-xs font-medium text-muted-foreground">Use Offer</p>
                {usablePasses.map((entitlement) => {
                  const blockReason =
                    line && line.quantity !== 1
                      ? "Set the quantity to 1 to use an offer."
                      : rewardUsed && entitlement.source === "referral"
                        ? "A referral reward can't be used on the same bill as loyalty points."
                        : getRedemptionBlockReason(entitlement, field.itemId, todayIso);
                  return (
                    <div key={entitlement.id} className="flex flex-col gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={blockReason !== null}
                        className="h-11 justify-between"
                        onClick={() => onUseOffer(index, entitlement)}
                      >
                        <span className="truncate">{entitlement.offerName}</span>
                        <span className="text-xs text-muted-foreground">
                          {remainingVisits(entitlement) === null ? "Unlimited" : `${remainingVisits(entitlement)} left`}
                        </span>
                      </Button>
                      {blockReason && <p className="text-xs text-destructive">{blockReason}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
