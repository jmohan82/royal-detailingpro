"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useBusinessProfile } from "@/hooks/use-business-profile";
import { loyaltySettings, sortedRewards, SUGGESTED_REWARDS } from "@/lib/loyalty";
import { cn } from "@/lib/utils";
import { saveLoyaltySettings } from "@/services/business-service";
import { useAuthStore } from "@/store/auth-store";
import type { LoyaltyReward, LoyaltySettings } from "@/types/business";
import type { Item } from "@/types/item";

interface LoyaltySettingsCardProps {
  items: Item[];
}

function newRewardId(): string {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Suggested levels, matched to services by name where one obviously fits (e.g. "Car wash"). */
function suggestedRewards(services: Item[]): LoyaltyReward[] {
  return SUGGESTED_REWARDS.map((suggestion) => {
    const keyword = suggestion.name.replace(/^Free\s+/i, "").toLowerCase();
    const matches = services.filter((item) => item.name.toLowerCase().includes(keyword));
    return {
      id: newRewardId(),
      name: suggestion.name,
      points: suggestion.points,
      itemIds: matches.map((item) => item.id),
      itemNames: matches.map((item) => item.name),
    };
  });
}

/**
 * Loyalty points: customers earn 1 point per ₹N paid, and spend points on free services at the
 * reward levels set here. Points expire when a customer hasn't earned any for the expiry period.
 */
export function LoyaltySettingsCard({ items }: LoyaltySettingsCardProps) {
  const user = useAuthStore((state) => state.user);
  const { profile } = useBusinessProfile(user?.businessId);
  const [draft, setDraft] = useState<LoyaltySettings | null>(null);
  const [rewards, setRewards] = useState<LoyaltyReward[]>([]);
  const [saving, setSaving] = useState(false);

  const services = items.filter((item) => item.type === "service");
  const profileLoaded = !!profile;

  // Load the saved settings once the profile arrives (and again after each save).
  useEffect(() => {
    if (!profileLoaded || draft) return;
    const saved = loyaltySettings(profile);
    setDraft(saved);
    setRewards(sortedRewards(saved));
  }, [profileLoaded, profile, draft]);

  if (!draft) return null;

  function updateReward(id: string, change: Partial<LoyaltyReward>) {
    setRewards((current) => current.map((reward) => (reward.id === id ? { ...reward, ...change } : reward)));
  }

  function toggleService(reward: LoyaltyReward, item: Item) {
    const selected = reward.itemIds.includes(item.id);
    const itemIds = selected ? reward.itemIds.filter((id) => id !== item.id) : [...reward.itemIds, item.id];
    updateReward(reward.id, {
      itemIds,
      itemNames: itemIds.map(
        (id) => items.find((candidate) => candidate.id === id)?.name ?? reward.itemNames[reward.itemIds.indexOf(id)] ?? id,
      ),
    });
  }

  async function handleSave() {
    if (!user || !draft) return;
    if (!(draft.rupeesPerPoint > 0)) return toast.error("Enter how many rupees earn 1 point.");
    if (!(draft.expiryMonths >= 1)) return toast.error("Points must last at least 1 month.");
    for (const reward of rewards) {
      if (!reward.name.trim()) return toast.error("Give every reward a name.");
      if (!Number.isInteger(reward.points) || reward.points < 1) {
        return toast.error(`Set the points for "${reward.name}" (a whole number).`);
      }
      if (reward.itemIds.length === 0) return toast.error(`Pick the service "${reward.name}" covers.`);
    }
    if (draft.enabled && rewards.length === 0) return toast.error("Add at least one reward level.");

    const next: LoyaltySettings = {
      enabled: draft.enabled,
      rupeesPerPoint: draft.rupeesPerPoint,
      expiryMonths: Math.round(draft.expiryMonths),
      rewards: Object.fromEntries(rewards.map((reward) => [reward.id, { ...reward, name: reward.name.trim() }])),
    };
    setSaving(true);
    try {
      await saveLoyaltySettings(user.businessId, next);
      toast.success(next.enabled ? "Loyalty points saved" : "Loyalty points switched off");
    } catch {
      toast.error("Couldn't save loyalty points. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Loyalty Points</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Customers earn points on what they actually pay. Free washes, pass visits and referral rewards
          earn nothing. At billing, when a customer has enough points, tap &ldquo;Use points&rdquo; on the
          service to make it free. One reward per bill, and not on the same bill as a referral reward.
        </p>

        <label className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
          <span className="text-sm font-medium">Loyalty points on</span>
          <Switch
            checked={draft.enabled}
            disabled={saving}
            onCheckedChange={(enabled) => setDraft({ ...draft, enabled: !!enabled })}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">₹ for 1 point</span>
            <Input
              type="number"
              inputMode="decimal"
              min={1}
              value={draft.rupeesPerPoint}
              onChange={(event) => setDraft({ ...draft, rupeesPerPoint: Number(event.target.value) })}
              className="h-11"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Points last (months)</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={draft.expiryMonths}
              onChange={(event) => setDraft({ ...draft, expiryMonths: Number(event.target.value) })}
              className="h-11"
            />
          </label>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">
          Every paid visit pushes the expiry out again, so points only lapse if the customer
          doesn&apos;t come back within that time.
        </p>

        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Reward levels</p>
          {rewards.length === 0 && (
            <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
              <p className="text-xs text-muted-foreground">
                No reward levels yet. Start with the suggested ones (bike wash 50, car wash 100, wheel
                balancing 150, wheel alignment 250) and adjust them.
              </p>
              <Button type="button" variant="outline" className="h-10 w-fit" onClick={() => setRewards(suggestedRewards(services))}>
                Use suggested levels
              </Button>
            </div>
          )}
          {rewards.map((reward) => (
            <div key={reward.id} className="flex flex-col gap-2 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <Input
                  value={reward.name}
                  placeholder="e.g. Free car wash"
                  onChange={(event) => updateReward(reward.id, { name: event.target.value })}
                  className="h-10 flex-1"
                />
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={reward.points}
                  onChange={(event) => updateReward(reward.id, { points: Number(event.target.value) })}
                  className="h-10 w-20"
                  aria-label={`Points for ${reward.name}`}
                />
                <span className="text-xs text-muted-foreground">pts</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-destructive"
                  onClick={() => setRewards((current) => current.filter((candidate) => candidate.id !== reward.id))}
                  aria-label={`Remove ${reward.name}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Free service (any one of):</p>
              {services.length === 0 ? (
                <p className="text-xs text-muted-foreground">Add services first.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {services.map((item) => {
                    const selected = reward.itemIds.includes(item.id);
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        className={cn(!item.active && "opacity-60")}
                        aria-pressed={selected}
                        onClick={() => toggleService(reward, item)}
                      >
                        {item.name}
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="h-10 w-fit"
            onClick={() =>
              setRewards((current) => [...current, { id: newRewardId(), name: "", points: 100, itemIds: [], itemNames: [] }])
            }
          >
            <Plus className="size-4" />
            Add reward level
          </Button>
        </div>

        <Button type="button" className="h-12" disabled={saving} onClick={handleSave}>
          {saving ? "Saving…" : "Save loyalty points"}
        </Button>
      </CardContent>
    </Card>
  );
}
