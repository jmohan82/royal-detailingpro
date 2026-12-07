"use client";

import { Award } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIsoDateShort } from "@/lib/date";
import type { LoyaltyReward } from "@/types/business";

interface LoyaltyPanelProps {
  /** Points the customer can use now (already net of expiry), before this bill. */
  points: number;
  /** Expiry date (ISO) of the current balance, or null when there is none. */
  expiryIso: string | null;
  rewards: LoyaltyReward[];
  /** Points this bill will earn, and points it spends on a reward. */
  earning: number;
  spending: number;
  isNewCustomer: boolean;
}

/**
 * The customer's loyalty points on the billing screen: balance, what this bill earns, and how close
 * they are to each reward. Rewards are used per service line in the Items card ("Use points").
 */
export function LoyaltyPanel({ points, expiryIso, rewards, earning, spending, isNewCustomer }: LoyaltyPanelProps) {
  const after = points - spending + earning;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Award className="size-5" />
          Loyalty Points
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-3xl font-bold">{points}</p>
            <p className="text-xs text-muted-foreground">
              {isNewCustomer
                ? "New customer: starts earning on this bill"
                : points > 0 && expiryIso
                  ? `points · expire ${formatIsoDateShort(expiryIso)} unless they earn more`
                  : "points"}
            </p>
          </div>
          <div className="text-right text-sm">
            {earning > 0 && <p className="text-success">+{earning} this bill</p>}
            {spending > 0 && <p className="text-destructive">−{spending} reward</p>}
            {(earning > 0 || spending > 0) && <p className="font-medium">{after} after this bill</p>}
          </div>
        </div>

        {rewards.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {rewards.map((reward) => {
              const ready = points >= reward.points;
              return (
                <li key={reward.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                  <span className="flex flex-col">
                    <span className="font-medium">{reward.name}</span>
                    <span className="text-xs text-muted-foreground">{reward.itemNames.join(", ")}</span>
                  </span>
                  <span className={ready ? "text-xs font-semibold text-success" : "text-xs text-muted-foreground"}>
                    {ready ? `${reward.points} pts · ready` : `${reward.points} pts · ${reward.points - points} more`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {rewards.some((reward) => points >= reward.points) && (
          <p className="text-xs text-muted-foreground">
            To use a reward, add the service below and tap &ldquo;Use points&rdquo; on it.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
