"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";

import { AdjustmentInput } from "@/components/billing/adjustment-input";
import { BillItemsList } from "@/components/billing/bill-items-list";
import { CustomerSearchPanel } from "@/components/billing/customer-search-panel";
import { ItemSearch } from "@/components/billing/item-search";
import { LoyaltyPanel } from "@/components/billing/loyalty-panel";
import { OffersPanel } from "@/components/billing/offers-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useBusinessProfile } from "@/hooks/use-business-profile";
import { useCustomerDirectory } from "@/hooks/use-customer-directory";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useItems } from "@/hooks/use-items";
import { useOffers } from "@/hooks/use-offers";
import { calculateTotals } from "@/lib/billing-math";
import { availablePoints, loyaltySettings, pointsEarned, sortedRewards } from "@/lib/loyalty";
import { normalizeMobile, normalizePlate } from "@/lib/normalize";
import { canAccessPage } from "@/lib/permissions";
import { offerVisitPrice } from "@/lib/offers";
import { pickReferralReward, referralRewardOfferIds, referralRewardPercent } from "@/lib/referrals";
import { DEFAULT_TIMEZONE, isoDateInTimezone } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { buildBillMessage, buildWhatsAppLink } from "@/lib/whatsapp";
import { saveBill } from "@/services/billing-service";
import { useAuthStore } from "@/store/auth-store";
import type { LoyaltyReward } from "@/types/business";
import type { Item } from "@/types/item";
import type { Offer, OfferEntitlement } from "@/types/offer";
import { type BillingInput, billingSchema, paymentModes } from "@/validation/billing";

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyBill(): BillingInput {
  return {
    billingDate: todayIsoDate(),
    customerName: "",
    customerMobile: "",
    vehiclePlate: "",
    referrerMobile: "",
    paymentMode: "Cash",
    items: [],
    taxType: "percentage",
    taxValue: 0,
    discountType: "percentage",
    discountValue: 0,
  };
}

export function BillingForm() {
  const user = useAuthStore((state) => state.user);
  const router = useRouter();
  const { items, error: itemsError } = useItems(user?.businessId);
  const { profile } = useBusinessProfile(user?.businessId);
  const directory = useCustomerDirectory(user?.businessId);
  const { offers, loading: offersLoading } = useOffers(user?.businessId);
  const [submitting, setSubmitting] = useState(false);
  // Admins see the bottom tab bar, so the fixed submit bar needs to sit above it.
  const hasBottomNav = user?.role === "admin";

  const form = useForm<BillingInput>({
    resolver: zodResolver(billingSchema),
    defaultValues: emptyBill(),
  });

  const { control, handleSubmit, setValue, getValues, watch, reset, formState } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "items" });

  const watchedItems = watch("items");
  const taxType = watch("taxType");
  const taxValue = watch("taxValue");
  const discountType = watch("discountType");
  const discountValue = watch("discountValue");
  const customerMobile = watch("customerMobile");
  const vehiclePlate = watch("vehiclePlate");
  const referrerMobile = watch("referrerMobile") ?? "";

  const totals = useMemo(
    () => calculateTotals(watchedItems, taxType, taxValue, discountType, discountValue),
    [watchedItems, taxType, taxValue, discountType, discountValue],
  );

  // Offers: a customer only has passes if they're already in the directory, and "new vs existing"
  // eligibility is decided by the same check (the transaction re-verifies it on save).
  const customerId = /^\d{7,15}$/.test(customerMobile) ? normalizeMobile(customerMobile) : null;
  const isExistingCustomer = !!customerId && directory.customers.some((customer) => customer.id === customerId);
  const { entitlements, loading: entitlementsLoading } = useEntitlements(
    user?.businessId,
    customerId,
    isExistingCustomer,
  );

  // Refer a friend: only offered on a genuinely new customer's first bill (new mobile number AND a
  // car never billed before), and only when a reward is set. The transaction and rules re-check both.
  const rewardOfferIds = referralRewardOfferIds(profile);
  const referralRewardOffers = offers.filter((offer) => rewardOfferIds.includes(offer.id));
  const referralsOn = referralRewardOffers.length > 0;
  const referralReward = pickReferralReward(referralRewardOffers, watchedItems);
  const rewardPercent = referralRewardPercent(profile);
  const vehicleId = vehiclePlate ? normalizePlate(vehiclePlate) : null;
  const isReturningVehicle = !!vehicleId && directory.vehicles.some((vehicle) => vehicle.id === vehicleId);
  const isNewCustomer = !!customerId && !directory.loading && !isExistingCustomer;
  const showReferral = referralsOn && isNewCustomer && !isReturningVehicle;
  const canOpenSettings = !!user && canAccessPage(user.role, "settings", profile?.rolePermissions);
  const referrerId = /^\d{7,15}$/.test(referrerMobile) ? normalizeMobile(referrerMobile) : null;
  const referrer = referrerId ? directory.customers.find((customer) => customer.id === referrerId) : undefined;

  const timeZone = profile?.timezone ?? DEFAULT_TIMEZONE;
  const todayIso = isoDateInTimezone(Date.now(), timeZone);
  const addedOfferIds = new Set(
    watchedItems.flatMap((line) => (line.type === "offer" && line.offerId ? [line.offerId] : [])),
  );

  // Loyalty points: the balance comes from the live customer directory (expired points count as 0).
  // The transaction and rules re-check the balance, the reward's cost and the no-stacking rule.
  const loyalty = loyaltySettings(profile);
  const loyaltyRewards = sortedRewards(loyalty);
  const billingCustomer = customerId ? directory.customers.find((customer) => customer.id === customerId) : undefined;
  const loyaltyPoints = availablePoints(billingCustomer, Date.now());
  const loyaltyExpiryIso =
    loyaltyPoints > 0 && billingCustomer?.loyaltyExpiresAtMs
      ? isoDateInTimezone(billingCustomer.loyaltyExpiresAtMs, timeZone)
      : null;
  const pointsThisBill = loyalty.enabled ? pointsEarned(watchedItems, totals.grandTotal, loyalty.rupeesPerPoint) : 0;
  const pointsSpent = watchedItems.reduce((sum, line) => sum + (line.loyaltyRewardId ? (line.loyaltyPoints ?? 0) : 0), 0);
  const usesReferralPass = watchedItems.some(
    (line) =>
      line.redeemedEntitlementId &&
      entitlements.find((entitlement) => entitlement.id === line.redeemedEntitlementId)?.source === "referral",
  );
  const loyaltyBlockReason = usesReferralPass
    ? "Can't use points on the same bill as a referral reward."
    : null;

  // If the customer changes (or their balance drops) after a reward was applied, undo it.
  useEffect(() => {
    watchedItems.forEach((line, index) => {
      if (line.loyaltyRewardId && (!loyalty.enabled || (line.loyaltyPoints ?? 0) > loyaltyPoints)) {
        setValue(`items.${index}.price`, line.listPrice ?? 0);
        setValue(`items.${index}.loyaltyRewardId`, undefined);
        setValue(`items.${index}.loyaltyPoints`, undefined);
        setValue(`items.${index}.offerName`, undefined);
        setValue(`items.${index}.listPrice`, undefined);
      }
    });
  }, [loyalty.enabled, loyaltyPoints, watchedItems, setValue]);

  // The referral field only exists for a new customer — clear it when it's hidden so a stale (or
  // invalid) value can't be saved or block the bill.
  useEffect(() => {
    if (!showReferral && getValues("referrerMobile")) setValue("referrerMobile", "");
  }, [showReferral, getValues, setValue]);

  // If the customer changes after a pass was applied to a line, undo it — the pass is no longer theirs.
  useEffect(() => {
    if (entitlementsLoading) return;
    watchedItems.forEach((line, index) => {
      if (line.redeemedEntitlementId && !entitlements.some((entitlement) => entitlement.id === line.redeemedEntitlementId)) {
        setValue(`items.${index}.price`, line.listPrice ?? 0);
        setValue(`items.${index}.redeemedEntitlementId`, undefined);
        setValue(`items.${index}.offerName`, undefined);
        setValue(`items.${index}.listPrice`, undefined);
      }
    });
  }, [entitlements, entitlementsLoading, watchedItems, setValue]);

  function handleAddItem(item: Item) {
    const existingIndex = fields.findIndex((field) => field.itemId === item.id);
    if (existingIndex >= 0) {
      setValue(`items.${existingIndex}.quantity`, watchedItems[existingIndex].quantity + 1);
      return;
    }
    append({
      itemId: item.id,
      name: item.name,
      type: item.type,
      quantity: 1,
      price: item.defaultPrice,
    });
  }

  function handleAddOffer(offer: Offer) {
    append({
      itemId: `offer:${offer.id}`,
      name: offer.name,
      type: "offer",
      quantity: 1,
      price: offer.price,
      offerId: offer.id,
      activationDate: getValues("billingDate"),
    });
  }

  function handleUseOffer(index: number, entitlement: OfferEntitlement) {
    setValue(`items.${index}.listPrice`, watchedItems[index].price);
    setValue(`items.${index}.offerName`, entitlement.offerName);
    setValue(`items.${index}.redeemedEntitlementId`, entitlement.id);
    setValue(`items.${index}.quantity`, 1);
    setValue(`items.${index}.price`, offerVisitPrice(watchedItems[index].price, entitlement.discountPercent));
  }

  function handleClearOffer(index: number) {
    setValue(`items.${index}.price`, watchedItems[index].listPrice ?? 0);
    setValue(`items.${index}.redeemedEntitlementId`, undefined);
    setValue(`items.${index}.offerName`, undefined);
    setValue(`items.${index}.listPrice`, undefined);
  }

  function handleUseReward(index: number, reward: LoyaltyReward) {
    setValue(`items.${index}.listPrice`, watchedItems[index].price);
    setValue(`items.${index}.offerName`, reward.name);
    setValue(`items.${index}.loyaltyRewardId`, reward.id);
    setValue(`items.${index}.loyaltyPoints`, reward.points);
    setValue(`items.${index}.quantity`, 1);
    setValue(`items.${index}.price`, 0);
  }

  function handleClearReward(index: number) {
    setValue(`items.${index}.price`, watchedItems[index].listPrice ?? 0);
    setValue(`items.${index}.loyaltyRewardId`, undefined);
    setValue(`items.${index}.loyaltyPoints`, undefined);
    setValue(`items.${index}.offerName`, undefined);
    setValue(`items.${index}.listPrice`, undefined);
  }

  async function onSubmit(values: BillingInput) {
    if (!user) return;
    setSubmitting(true);
    try {
      const { invoiceId, invoiceNumber, referral, loyalty: loyaltyResult } = await saveBill({
        businessId: user.businessId,
        createdBy: user.uid,
        input: { ...values, referrerMobile: showReferral ? values.referrerMobile?.trim() : "" },
      });
      toast.success(`Bill saved — ${invoiceNumber}`);
      if (loyaltyResult && (loyaltyResult.earned > 0 || loyaltyResult.redeemed > 0)) {
        const parts = [
          loyaltyResult.earned > 0 ? `+${loyaltyResult.earned}` : null,
          loyaltyResult.redeemed > 0 ? `−${loyaltyResult.redeemed}` : null,
        ].filter(Boolean);
        toast.success(`Loyalty points ${parts.join(" ")} · balance ${loyaltyResult.balance}`);
      }
      if (referral?.rewardOfferName) {
        const referrerFirstName = referral.referrerName.split(" ")[0] || "there";
        const thankYou =
          `Hi ${referrerFirstName}, thank you for referring ${values.customerName.trim()} to ` +
          `${profile?.name || "us"}! You've earned "${referral.rewardOfferName}". ` +
          "Just give your mobile number at your next visit to use it.";
        toast.success(`${referral.referrerName} earned "${referral.rewardOfferName}"`, {
          duration: 15000,
          action: {
            label: "Tell them on WhatsApp",
            onClick: () =>
              window.open(buildWhatsAppLink(referral.referrerMobile, thankYou), "_blank", "noopener,noreferrer"),
          },
        });
      }

      const message = buildBillMessage({
        customerName: values.customerName,
        businessName: profile?.name || "Royal DetailingPro",
        invoiceNumber,
        billingDate: values.billingDate,
        items: values.items.map((line) =>
          line.redeemedEntitlementId
            ? { ...line, name: `${line.name} (offer visit)` }
            : line.loyaltyRewardId
              ? { ...line, name: `${line.name} (${line.loyaltyPoints} loyalty points)` }
              : line,
        ),
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        paymentMode: values.paymentMode,
        loyalty: loyaltyResult && loyaltyResult.balance > 0 ? loyaltyResult : null,
        nextReward: loyaltyResult
          ? loyaltyRewards.find((reward) => reward.points > loyaltyResult.balance) ?? null
          : null,
        timeZone,
      });
      window.open(buildWhatsAppLink(values.customerMobile, message), "_blank", "noopener,noreferrer");

      reset(emptyBill());
      router.push(`/receipt?id=${invoiceId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save bill.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit, () => {
        toast.error("Please fix the highlighted fields before saving.");
      })}
      className={cn("flex flex-col gap-4", hasBottomNav ? "pb-40" : "pb-24")}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Customer & Vehicle</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Controller
            name="billingDate"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="billing-date">Billing Date</FieldLabel>
                <Input {...field} id="billing-date" type="date" className="h-12 text-base" />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Field>
            <FieldLabel>Search Customer</FieldLabel>
            <CustomerSearchPanel setValue={setValue} directory={directory} />
          </Field>

          <Controller
            name="customerName"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="customer-name">Customer Name</FieldLabel>
                <Input
                  {...field}
                  id="customer-name"
                  className="h-12 text-base"
                  placeholder="Full name"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="customerMobile"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="customer-mobile">Mobile Number</FieldLabel>
                <Input
                  {...field}
                  id="customer-mobile"
                  inputMode="numeric"
                  className="h-12 text-base"
                  placeholder="10-digit mobile number"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          <Controller
            name="vehiclePlate"
            control={control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="vehicle-plate">Vehicle License Plate</FieldLabel>
                <Input
                  {...field}
                  id="vehicle-plate"
                  className="h-12 text-base uppercase"
                  placeholder="e.g. TN01AB1234"
                  aria-invalid={fieldState.invalid}
                  onChange={(event) => field.onChange(event.target.value.toUpperCase())}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />

          {/* Never hide "Referred by" silently for a new customer: say why it isn't offered. */}
          {!referralsOn && isNewCustomer && !offersLoading && !!profile && (
            <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
              Referrals are turned off, so &ldquo;Referred by&rdquo; isn&apos;t shown.{" "}
              {canOpenSettings ? (
                <>
                  To reward referrers, tick the reward offers under Refer a Friend in{" "}
                  <Link href="/settings/offers" className="underline">
                    Settings → Offers
                  </Link>
                  .
                </>
              ) : (
                "Ask an admin to turn on referrals."
              )}
            </p>
          )}

          {referralsOn && isNewCustomer && isReturningVehicle && (
            <p className="text-xs text-muted-foreground">
              This car has been here before, so this bill can&apos;t count as a referral.
            </p>
          )}

          {showReferral && (
            <Controller
              name="referrerMobile"
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="referrer-mobile">Referred by (optional)</FieldLabel>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    id="referrer-mobile"
                    inputMode="numeric"
                    className="h-12 text-base"
                    placeholder="Mobile number of the customer who referred them"
                    aria-invalid={fieldState.invalid}
                  />
                  {referrer && referrerId !== customerId && referralReward && (
                    <p className="text-xs text-success">
                      {referrer.name} will get &ldquo;{referralReward.offer.name}&rdquo;
                      {rewardPercent < 100 ? ` at ${rewardPercent}% off.` : " free."}
                    </p>
                  )}
                  {referrer && referrerId !== customerId && !referralReward && (
                    <p className="text-xs text-muted-foreground">
                      Add the wash they&apos;re paying for. {referrer.name} gets the matching wash reward.
                    </p>
                  )}
                  {referrerId && referrerId === customerId && (
                    <p className="text-xs text-destructive">A customer can&apos;t refer themselves.</p>
                  )}
                  {referrerId && !referrer && (
                    <p className="text-xs text-destructive">No existing customer with this number.</p>
                  )}
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          )}

          <Controller
            name="paymentMode"
            control={control}
            render={({ field }) => (
              <Field>
                <FieldLabel>Payment Mode</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  {paymentModes.map((mode) => (
                    <Button
                      key={mode}
                      type="button"
                      variant={field.value === mode ? "default" : "outline"}
                      className="h-12"
                      onClick={() => field.onChange(mode)}
                    >
                      {mode}
                    </Button>
                  ))}
                </div>
              </Field>
            )}
          />
        </CardContent>
      </Card>

      {user && (
        <OffersPanel
          businessId={user.businessId}
          userId={user.uid}
          role={user.role}
          customerId={customerId}
          isExistingCustomer={isExistingCustomer}
          offers={offers}
          entitlements={entitlements}
          todayIso={todayIso}
          addedOfferIds={addedOfferIds}
          onAddOffer={handleAddOffer}
        />
      )}

      {loyalty.enabled && customerId && (
        <LoyaltyPanel
          points={loyaltyPoints}
          expiryIso={loyaltyExpiryIso}
          rewards={loyaltyRewards}
          earning={pointsThisBill}
          spending={pointsSpent}
          isNewCustomer={!isExistingCustomer}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Items</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {itemsError && (
            <p className="text-sm text-destructive">
              Couldn&apos;t load the item catalog. Check your connection and reload.
            </p>
          )}
          <ItemSearch items={items} onSelect={handleAddItem} />
          <BillItemsList
            control={control}
            fields={fields}
            lines={watchedItems}
            remove={remove}
            entitlements={entitlements}
            todayIso={todayIso}
            onUseOffer={handleUseOffer}
            onClearOffer={handleClearOffer}
            loyaltyRewards={loyalty.enabled ? loyaltyRewards : []}
            loyaltyPoints={loyaltyPoints}
            loyaltyBlockReason={loyaltyBlockReason}
            onUseReward={handleUseReward}
            onClearReward={handleClearReward}
          />
          {formState.errors.items && (
            <p className="text-sm text-destructive">{formState.errors.items.message}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Tax & Discount</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <AdjustmentInput
            label="Discount"
            type={discountType}
            value={discountValue}
            onTypeChange={(type) => setValue("discountType", type)}
            onValueChange={(value) => setValue("discountValue", value)}
          />
          <AdjustmentInput
            label="Tax"
            type={taxType}
            value={taxValue}
            onTypeChange={(type) => setValue("taxType", type)}
            onValueChange={(value) => setValue("taxValue", value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-2 pt-6">
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Subtotal</span>
            <span>₹{totals.subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Discount</span>
            <span>-₹{totals.discountAmount.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Tax</span>
            <span>+₹{totals.taxAmount.toFixed(2)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t pt-2 text-lg font-bold">
            <span>Grand Total</span>
            <span>₹{totals.grandTotal.toFixed(2)}</span>
          </div>
        </CardContent>
      </Card>

      <div
        className={cn(
          "fixed inset-x-0 border-t bg-background p-4 print:hidden",
          hasBottomNav ? "bottom-14" : "bottom-0",
        )}
      >
        <Button
          type="submit"
          disabled={submitting}
          className="h-14 w-full text-lg font-semibold"
        >
          {submitting ? "Saving…" : "Save Bill"}
        </Button>
      </div>
    </form>
  );
}
