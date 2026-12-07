"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { createOffer, updateOffer } from "@/services/offer-service";
import { useAuthStore } from "@/store/auth-store";
import type { Item } from "@/types/item";
import type { Offer, OfferEligibility } from "@/types/offer";
import { type OfferInput, offerSchema, validityUnits } from "@/validation/offer";

const ELIGIBILITY_LABEL: Record<OfferEligibility, string> = {
  new: "New customers",
  existing: "Existing customers",
  both: "Everyone",
};

function emptyOffer(): OfferInput {
  return {
    name: "",
    description: "",
    price: 0,
    validityValue: 3,
    validityUnit: "months",
    totalVisits: 10,
    monthlyVisitLimit: 0,
    eligibleItemIds: [],
    eligibility: "both",
    active: true,
  };
}

function toInput(offer: Offer): OfferInput {
  return {
    name: offer.name,
    description: offer.description,
    price: offer.price,
    validityValue: offer.validityValue,
    validityUnit: offer.validityUnit,
    totalVisits: offer.totalVisits ?? 0,
    monthlyVisitLimit: offer.monthlyVisitLimit ?? 0,
    eligibleItemIds: offer.eligibleItemIds,
    eligibility: offer.eligibility,
    active: offer.active,
  };
}

interface OfferFormProps {
  editingOffer: Offer | null;
  items: Item[];
  onDone: () => void;
}

export function OfferForm({ editingOffer, items, onDone }: OfferFormProps) {
  const user = useAuthStore((state) => state.user);
  const [submitting, setSubmitting] = useState(false);

  const { control, handleSubmit, reset } = useForm<OfferInput>({
    resolver: zodResolver(offerSchema),
    defaultValues: editingOffer ? toInput(editingOffer) : emptyOffer(),
  });

  useEffect(() => {
    reset(editingOffer ? toInput(editingOffer) : emptyOffer());
  }, [editingOffer, reset]);

  function namesFor(ids: string[]): string[] {
    return ids.map((id) => {
      const current = items.find((item) => item.id === id)?.name;
      if (current) return current;
      const savedIndex = editingOffer?.eligibleItemIds.indexOf(id) ?? -1;
      return savedIndex >= 0 ? (editingOffer?.eligibleItemNames[savedIndex] ?? id) : id;
    });
  }

  async function onSubmit(values: OfferInput) {
    if (!user) return;
    setSubmitting(true);
    try {
      const names = namesFor(values.eligibleItemIds);
      if (editingOffer) {
        await updateOffer(editingOffer.id, user.businessId, values, names);
        toast.success("Offer updated — passes already sold keep their original terms");
      } else {
        await createOffer(user.businessId, values, names);
        toast.success("Offer created");
      }
      onDone();
      if (!editingOffer) reset(emptyOffer());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save offer.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{editingOffer ? "Edit Offer" : "Create Offer"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSubmit(onSubmit, () => {
            toast.error("Please fix the highlighted fields before saving.");
          })}
          className="flex flex-col gap-4"
        >
          <Controller
            name="name"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="offer-name">Offer Name</FieldLabel>
                <Input
                  {...field}
                  id="offer-name"
                  className="h-12 text-base"
                  placeholder="e.g. 12 Washes in 3 Months"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel htmlFor="offer-description">Description (optional)</FieldLabel>
                <Textarea {...field} id="offer-description" className="text-base" placeholder="Shown to the cashier" />
              </Field>
            )}
          />

          <Controller
            name="price"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="offer-price">Selling Price</FieldLabel>
                <Input
                  id="offer-price"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  className="h-12 text-base"
                  placeholder="0.00"
                  value={field.value === 0 ? "" : field.value}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <div className="flex gap-2">
            <Controller
              name="validityValue"
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="flex-1">
                  <FieldLabel htmlFor="offer-validity">Valid For</FieldLabel>
                  <Input
                    id="offer-validity"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step="1"
                    className="h-12 text-base"
                    value={field.value === 0 ? "" : field.value}
                    onChange={(event) => field.onChange(Number(event.target.value))}
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              name="validityUnit"
              control={control}
              render={({ field }) => (
                <Field className="flex-1">
                  <FieldLabel>Unit</FieldLabel>
                  <div className="grid grid-cols-2 gap-2">
                    {validityUnits.map((unit) => (
                      <Button
                        key={unit}
                        type="button"
                        variant={field.value === unit ? "default" : "outline"}
                        className="h-12 capitalize"
                        onClick={() => field.onChange(unit)}
                      >
                        {unit}
                      </Button>
                    ))}
                  </div>
                </Field>
              )}
            />
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Counted from the date the customer activates the pass — 30 days from 1 Jan runs through
            30 Jan, and 3 months from 15 Jan runs through 14 Apr.
          </p>

          <Controller
            name="totalVisits"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="offer-visits">Total Visits Allowed</FieldLabel>
                <Input
                  id="offer-visits"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  className="h-12 text-base"
                  placeholder="Unlimited"
                  value={field.value === 0 ? "" : field.value}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  aria-invalid={fieldState.invalid}
                />
                <p className="text-xs text-muted-foreground">
                  Leave blank for unlimited visits until the pass expires. You can still set a monthly cap below.
                </p>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="monthlyVisitLimit"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="offer-monthly">Max Visits Per Calendar Month (optional)</FieldLabel>
                <Input
                  id="offer-monthly"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  className="h-12 text-base"
                  placeholder="No monthly limit"
                  value={field.value === 0 ? "" : field.value}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  aria-invalid={fieldState.invalid}
                />
                <p className="text-xs text-muted-foreground">
                  Leave blank for no monthly cap. Resets on the 1st of each month in your store&apos;s timezone.
                </p>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="eligibleItemIds"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel>Covered Services</FieldLabel>
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Add products or services first, then pick which ones this offer covers.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {items.map((item) => {
                      const selected = field.value.includes(item.id);
                      return (
                        <Button
                          key={item.id}
                          type="button"
                          variant={selected ? "default" : "outline"}
                          className={cn("h-10", !item.active && "opacity-60")}
                          aria-pressed={selected}
                          onClick={() =>
                            field.onChange(
                              selected ? field.value.filter((id) => id !== item.id) : [...field.value, item.id],
                            )
                          }
                        >
                          {item.name}
                        </Button>
                      );
                    })}
                  </div>
                )}
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="eligibility"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>Who Can Buy It</FieldLabel>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(ELIGIBILITY_LABEL) as OfferEligibility[]).map((option) => (
                    <Button
                      key={option}
                      type="button"
                      variant={field.value === option ? "default" : "outline"}
                      className="h-12 px-1 text-xs"
                      onClick={() => field.onChange(option)}
                    >
                      {ELIGIBILITY_LABEL[option]}
                    </Button>
                  ))}
                </div>
              </Field>
            )}
          />

          <Controller
            name="active"
            control={control}
            render={({ field }) => (
              <Field orientation="horizontal">
                <FieldLabel htmlFor="offer-active">Active (can be sold at billing)</FieldLabel>
                <Switch id="offer-active" checked={field.value} onCheckedChange={field.onChange} />
              </Field>
            )}
          />

          <div className="flex gap-2">
            {editingOffer && (
              <Button type="button" variant="outline" className="h-12 flex-1" onClick={onDone}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={submitting} className="h-12 flex-1 font-semibold">
              {submitting ? "Saving…" : editingOffer ? "Save Changes" : "Create Offer"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
