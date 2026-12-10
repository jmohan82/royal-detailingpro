import { collection, doc, increment, runTransaction } from "firebase/firestore";

import { calculateTotals, round2 } from "@/lib/billing-math";
import { db } from "@/lib/firebase/config";
import { customerDocId, vehicleDocId } from "@/lib/normalize";
import { hasModule, isSubscriptionLive } from "@/lib/subscription";
import { availablePoints, loyaltySettings, pointsEarned, pointsExpiryMs } from "@/lib/loyalty";
import { pickReferralReward, referralRewardOfferIds, referralRewardPercent } from "@/lib/referrals";
import {
  applyRedemption,
  buildEntitlement,
  getRedemptionBlockReason,
  isOfferEligible,
  monthKeyOf,
  offerVisitPrice,
} from "@/lib/offers";
import { DEFAULT_TIMEZONE, isoDateInTimezone } from "@/lib/timezone";
import type { BillLineItem } from "@/types/billing";
import type { Offer, OfferEntitlement } from "@/types/offer";
import type { BillingInput, BillLineItemInput } from "@/validation/billing";
import type { Subscription } from "@/types/subscription";

interface SaveBillParams {
  businessId: string;
  createdBy: string;
  input: BillingInput;
}

interface SaveBillResult {
  invoiceId: string;
  invoiceNumber: string;
  /** Set when the bill recorded a referral: who referred the customer, and the pass they earned. */
  referral: { referrerName: string; referrerMobile: string; rewardOfferName: string | null } | null;
  /** Set when loyalty points are on: points earned and used on this bill, and the new balance. */
  loyalty: { earned: number; redeemed: number; balance: number; expiresAtMs: number } | null;
}

function assertUnique(values: (string | undefined)[], message: string) {
  if (new Set(values).size !== values.length) throw new Error(message);
}

/** Builds the line stored on the invoice, leaving out unset fields (Firestore rejects undefined). */
function serializeLine(
  line: BillLineItemInput,
  grantedEntitlementId: string | undefined,
  redeemedOfferName: string | undefined,
): BillLineItem {
  return {
    itemId: line.itemId,
    name: line.name,
    type: line.type,
    quantity: line.quantity,
    price: line.price,
    ...(line.type === "offer" && line.offerId ? { offerId: line.offerId } : {}),
    ...(line.type === "offer" && line.activationDate ? { activationDate: line.activationDate } : {}),
    ...(grantedEntitlementId ? { grantedEntitlementId } : {}),
    ...(line.redeemedEntitlementId
      ? {
          redeemedEntitlementId: line.redeemedEntitlementId,
          ...(redeemedOfferName ? { offerName: redeemedOfferName } : {}),
          ...(line.listPrice !== undefined ? { listPrice: line.listPrice } : {}),
        }
      : {}),
    ...(line.loyaltyRewardId
      ? {
          loyaltyRewardId: line.loyaltyRewardId,
          loyaltyPoints: line.loyaltyPoints ?? 0,
          ...(line.offerName ? { offerName: line.offerName } : {}),
          ...(line.listPrice !== undefined ? { listPrice: line.listPrice } : {}),
        }
      : {}),
  };
}

/**
 * Saves a bill in one Firestore transaction: customer + vehicle upsert, invoice number, stock
 * decrement, any offer purchases (creating their entitlements) and any offer visits (writing the
 * redemption ledger and updating the entitlement counters). Because it is a transaction, two
 * cashiers redeeming the same pass at once cannot both succeed past a limit — the loser's
 * transaction re-reads the updated counters and fails validation.
 */
export async function saveBill({ businessId, createdBy, input }: SaveBillParams): Promise<SaveBillResult> {
  const customerId = customerDocId(businessId, input.customerMobile);
  const vehicleId = vehicleDocId(businessId, input.vehiclePlate);

  if (!customerId) throw new Error("Enter a valid mobile number.");
  if (!vehicleId) throw new Error("Enter a valid vehicle license plate.");

  const referrerId = input.referrerMobile?.trim() ? customerDocId(businessId, input.referrerMobile) || null : null;
  if (referrerId === customerId) throw new Error("A customer can't refer themselves.");

  const offerLines = input.items.filter((line) => line.type === "offer");
  const redeemLines = input.items.filter((line) => line.redeemedEntitlementId);
  assertUnique(
    offerLines.map((line) => line.offerId),
    "The same offer is on this bill twice.",
  );
  assertUnique(
    redeemLines.map((line) => line.redeemedEntitlementId),
    "An offer can only be used once per bill.",
  );
  const loyaltyLines = input.items.filter((line) => line.loyaltyRewardId);
  if (loyaltyLines.length > 1) throw new Error("Only one loyalty reward can be used per bill.");
  const loyaltyLine = loyaltyLines[0] ?? null;

  const customerRef = doc(db, "customers", customerId);
  const vehicleRef = doc(db, "vehicles", vehicleId);
  const counterRef = doc(db, "counters", businessId);
  const businessRef = doc(db, "businesses", businessId);
  const subscriptionRef = doc(db, "subscriptions", businessId);
  const invoiceRef = doc(collection(db, "invoices"));
  const offerRefs = offerLines.map((line) => doc(db, "offers", line.offerId as string));
  const grantRefs = offerLines.map(() => doc(collection(db, "offerEntitlements")));
  const redeemRefs = redeemLines.map((line) => doc(db, "offerEntitlements", line.redeemedEntitlementId as string));
  const referrerRef = referrerId ? doc(db, "customers", referrerId) : null;
  const referralRef = doc(db, "referrals", customerId);
  const loyaltyRef = doc(db, "loyaltyTransactions", invoiceRef.id);

  const totals = calculateTotals(
    input.items,
    input.taxType,
    input.taxValue,
    input.discountType,
    input.discountValue,
  );

  let referralResult: SaveBillResult["referral"] = null;
  let loyaltyResult: SaveBillResult["loyalty"] = null;

  const invoiceNumber = await runTransaction(db, async (transaction) => {
    referralResult = null; // a retried transaction starts over
    loyaltyResult = null;
    // Firestore requires every read to happen before the first write.
    const [customerSnap, vehicleSnap, counterSnap] = await Promise.all([
      transaction.get(customerRef),
      transaction.get(vehicleRef),
      transaction.get(counterRef),
    ]);
    const businessSnap = await transaction.get(businessRef);
    const subscription = (await transaction.get(subscriptionRef)).data() as Subscription | undefined;
    const now = Date.now();
    if (!isSubscriptionLive(subscription, now)) {
      throw new Error("Your subscription isn't active, so new bills can't be saved.");
    }
    if (offerLines.length && !hasModule(subscription, "offers", now)) {
      throw new Error("Offers & prepaid passes aren't on your plan.");
    }
    if (referrerRef && !hasModule(subscription, "referrals", now)) {
      throw new Error("Refer a friend isn't on your plan.");
    }
    const offerSnaps = await Promise.all(offerRefs.map((ref) => transaction.get(ref)));
    const redeemSnaps = await Promise.all(redeemRefs.map((ref) => transaction.get(ref)));
    // Referral reads: the referrer, any earlier referral of this customer, and the reward offers.
    const rewardOfferIds = referrerRef ? referralRewardOfferIds(businessSnap?.data()) : [];
    const [referrerSnap, referralSnap] = referrerRef
      ? await Promise.all([transaction.get(referrerRef), transaction.get(referralRef)])
      : [null, null];
    const rewardOfferSnaps = await Promise.all(
      rewardOfferIds.map((offerId) => transaction.get(doc(db, "offers", offerId))),
    );

    const nextSeq = ((counterSnap.data()?.invoiceSeq as number | undefined) ?? 0) + 1;
    const number = `INV-${String(nextSeq).padStart(5, "0")}`;
    const timeZone = (businessSnap?.data()?.timezone as string | undefined) ?? DEFAULT_TIMEZONE;
    const today = isoDateInTimezone(now, timeZone);
    const monthKey = monthKeyOf(today);
    const plate = input.vehiclePlate.trim().toUpperCase();

    const grantedIdByLine = new Map<BillLineItemInput, string>();
    offerLines.forEach((line, index) => {
      const offerSnap = offerSnaps[index];
      if (!offerSnap.exists()) throw new Error(`The offer "${line.name}" no longer exists.`);
      const offer = { id: offerSnap.id, ...(offerSnap.data() as Omit<Offer, "id">) };
      if (offer.businessId !== businessId || !offer.active) {
        throw new Error(`"${offer.name}" is no longer on sale.`);
      }
      if (!isOfferEligible(offer.eligibility, customerSnap.exists())) {
        throw new Error(
          `"${offer.name}" is only for ${offer.eligibility === "new" ? "new" : "existing"} customers.`,
        );
      }
      if (round2(line.price) !== round2(offer.price)) {
        throw new Error(`The price of "${offer.name}" has changed — remove it and add it again.`);
      }

      grantedIdByLine.set(line, grantRefs[index].id);
      transaction.set(
        grantRefs[index],
        buildEntitlement({
          offer,
          customerId,
          customerName: input.customerName.trim(),
          customerMobile: input.customerMobile.trim(),
          purchaseInvoiceId: invoiceRef.id,
          purchaseInvoiceNumber: number,
          purchaseDate: input.billingDate,
          activationDate: line.activationDate as string,
          timeZone,
          createdBy,
          createdAt: now,
        }),
      );
    });

    const redeemedOfferNames = new Map<string, string>();
    let usesReferralReward = false;
    redeemLines.forEach((line, index) => {
      const entitlementSnap = redeemSnaps[index];
      if (!entitlementSnap.exists()) throw new Error(`The offer used for "${line.name}" no longer exists.`);
      const entitlement = {
        id: entitlementSnap.id,
        ...(entitlementSnap.data() as Omit<OfferEntitlement, "id">),
      };
      if (entitlement.businessId !== businessId || entitlement.customerId !== customerId) {
        throw new Error(`"${entitlement.offerName}" belongs to a different customer.`);
      }
      const blockReason = getRedemptionBlockReason(entitlement, line.itemId, today);
      if (blockReason) throw new Error(`${entitlement.offerName}: ${blockReason}`);
      if (round2(line.price) !== offerVisitPrice(line.listPrice ?? 0, entitlement.discountPercent)) {
        throw new Error(`The price for "${line.name}" doesn't match ${entitlement.offerName} — undo the offer and apply it again.`);
      }

      if (entitlement.source === "referral") usesReferralReward = true;

      const ledgerId = `${entitlement.id}_${invoiceRef.id}`;
      redeemedOfferNames.set(entitlement.id, entitlement.offerName);
      transaction.set(doc(db, "offerRedemptions", ledgerId), {
        businessId,
        entitlementId: entitlement.id,
        customerId,
        invoiceId: invoiceRef.id,
        invoiceNumber: number,
        itemId: line.itemId,
        itemName: line.name,
        vehiclePlate: plate,
        redeemedAt: now,
        redemptionDate: today,
        monthKey,
        staffUserId: createdBy,
        status: "active",
      });
      transaction.update(redeemRefs[index], {
        ...applyRedemption(entitlement, monthKey),
        lastLedgerEntryId: ledgerId,
      });
    });

    let referredBy: string | null = null;
    if (referrerId && referrerSnap && referralSnap) {
      // A referral only counts for a genuinely new customer: neither their mobile number nor their
      // car has ever been billed here (a returning car under a new number is not a new customer).
      if (customerSnap.exists()) {
        throw new Error("Referrals can only be added on a new customer's first bill.");
      }
      if (vehicleSnap.exists()) {
        throw new Error("This car has been here before, so it can't count as a referral.");
      }
      const referrer = referrerSnap.data() as { businessId?: string; name?: string; mobile?: string } | undefined;
      if (!referrerSnap.exists() || referrer?.businessId !== businessId) {
        throw new Error(`No customer found with the referrer's mobile number ${input.referrerMobile}.`);
      }
      if (referralSnap.exists()) throw new Error("This customer has already been referred.");
      if (totals.grandTotal <= 0) throw new Error("A referral only counts on a paid bill.");

      const referrerName = referrer.name ?? "";
      const referrerMobile = referrer.mobile ?? input.referrerMobile ?? "";
      const customerName = input.customerName.trim();

      // The reward matches what the new customer paid for: a car wash earns a free car wash, a
      // bike wash a free bike wash. No covered service on the bill means no reward.
      const rewardOffers = rewardOfferSnaps
        .filter((snap) => snap.exists())
        .map((snap) => ({ id: snap.id, ...(snap.data() as Omit<Offer, "id">) }))
        .filter((offer) => offer.businessId === businessId);
      const reward = pickReferralReward(rewardOffers, input.items);
      const rewardPercent = referralRewardPercent(businessSnap?.data());

      let rewardEntitlementId: string | null = null;
      let rewardOfferName: string | null = null;
      if (reward) {
        const rewardOffer = reward.offer;
        const rewardRef = doc(collection(db, "offerEntitlements"));
        rewardEntitlementId = rewardRef.id;
        rewardOfferName = rewardPercent < 100 ? `${rewardOffer.name} (${rewardPercent}% off)` : rewardOffer.name;
        transaction.set(
          rewardRef,
          buildEntitlement({
            offer: rewardOffer,
            customerId: referrerId,
            customerName: referrerName,
            customerMobile: referrerMobile,
            purchaseInvoiceId: invoiceRef.id,
            purchaseInvoiceNumber: number,
            purchaseDate: input.billingDate,
            activationDate: today,
            timeZone,
            createdBy,
            createdAt: now,
            referral: { referralId: customerId, referredCustomerName: customerName, discountPercent: rewardPercent },
          }),
        );
      }

      transaction.set(referralRef, {
        businessId,
        referrerCustomerId: referrerId,
        referrerName,
        referrerMobile,
        referredCustomerId: customerId,
        referredName: customerName,
        referredMobile: input.customerMobile.trim(),
        referredVehicleId: vehicleId,
        rewardForItemId: reward?.itemId ?? null,
        rewardPercent: reward ? rewardPercent : null,
        invoiceId: invoiceRef.id,
        invoiceNumber: number,
        billingDate: input.billingDate,
        rewardEntitlementId,
        rewardOfferName,
        createdAt: now,
        createdBy,
      });
      referredBy = referrerId;
      referralResult = { referrerName, referrerMobile, rewardOfferName };
    }

    // Loyalty points: earn 1 point per ₹N actually paid, and/or spend points on one free service.
    // The balance lives on the customer doc; every change is backed by a loyaltyTransactions doc
    // for this invoice, which the security rules check against the business's loyalty settings.
    const configuredLoyalty = loyaltySettings(businessSnap.data());
    const loyalty = hasModule(subscription, "loyalty", now) ? configuredLoyalty : { ...configuredLoyalty, enabled: false };
    let loyaltyFields: Record<string, number | string> = {};
    let invoiceLoyaltyFields: Record<string, number> = {};
    if (loyaltyLine && !loyalty.enabled) throw new Error("Loyalty points are switched off or not on your plan.");
    if (loyalty.enabled) {
      const customerData = customerSnap.data() as
        | { loyaltyPoints?: number; loyaltyExpiresAtMs?: number }
        | undefined;
      const pointsBefore = availablePoints(customerData, now);
      const storedExpiry = customerData?.loyaltyExpiresAtMs ?? 0;
      const earned = pointsEarned(input.items, totals.grandTotal, loyalty.rupeesPerPoint);

      let redeemed = 0;
      let reward = null;
      if (loyaltyLine) {
        reward = loyalty.rewards[loyaltyLine.loyaltyRewardId as string];
        if (!reward) throw new Error(`The loyalty reward on "${loyaltyLine.name}" no longer exists.`);
        if (!reward.itemIds.includes(loyaltyLine.itemId)) {
          throw new Error(`"${reward.name}" doesn't cover ${loyaltyLine.name}.`);
        }
        if (loyaltyLine.loyaltyPoints !== reward.points) {
          throw new Error(`"${reward.name}" now costs ${reward.points} points — undo it and apply it again.`);
        }
        if (usesReferralReward) {
          throw new Error("Loyalty points can't be used on the same bill as a referral reward.");
        }
        if (pointsBefore < reward.points) {
          throw new Error(`Not enough points: ${pointsBefore} available, "${reward.name}" needs ${reward.points}.`);
        }
        redeemed = reward.points;
      }

      if (earned > 0 || redeemed > 0) {
        const balanceAfter = pointsBefore - redeemed + earned;
        const expiresAtMs = earned > 0 ? pointsExpiryMs(today, loyalty.expiryMonths, timeZone) : storedExpiry;
        transaction.set(loyaltyRef, {
          businessId,
          customerId,
          invoiceId: invoiceRef.id,
          invoiceNumber: number,
          billingDate: input.billingDate,
          pointsBefore,
          earned,
          redeemed,
          rewardId: reward?.id ?? null,
          rewardName: reward?.name ?? null,
          rewardItemId: loyaltyLine?.itemId ?? null,
          balanceAfter,
          expiresAtMs,
          createdAt: now,
          createdBy,
        });
        loyaltyFields = {
          loyaltyPoints: balanceAfter,
          loyaltyExpiresAtMs: expiresAtMs,
          loyaltyLastInvoiceId: invoiceRef.id,
        };
        invoiceLoyaltyFields = {
          loyaltyPointsEarned: earned,
          loyaltyPointsRedeemed: redeemed,
          loyaltyBalanceAfter: balanceAfter,
        };
        loyaltyResult = { earned, redeemed, balance: balanceAfter, expiresAtMs };
      } else {
        loyaltyResult = { earned: 0, redeemed: 0, balance: pointsBefore, expiresAtMs: storedExpiry };
      }
    }

    transaction.set(
      customerRef,
      {
        businessId,
        name: input.customerName.trim(),
        mobile: input.customerMobile.trim(),
        updatedAt: now,
        ...(customerSnap.exists() ? {} : { createdAt: now }),
        ...(referredBy ? { referredByCustomerId: referredBy } : {}),
        ...loyaltyFields,
      },
      { merge: true },
    );

    transaction.set(
      vehicleRef,
      {
        businessId,
        customerId,
        plate,
        updatedAt: now,
        ...(vehicleSnap.exists() ? {} : { createdAt: now }),
      },
      { merge: true },
    );

    transaction.set(counterRef, { invoiceSeq: nextSeq }, { merge: true });

    for (const item of input.items) {
      if (item.type !== "product") continue;
      const inventoryRef = doc(db, "inventory", `${businessId}_${item.itemId}`);
      transaction.set(
        inventoryRef,
        {
          businessId,
          itemId: item.itemId,
          quantityOnHand: increment(-item.quantity),
          updatedAt: now,
        },
        { merge: true },
      );
    }

    transaction.set(invoiceRef, {
      businessId,
      invoiceNumber: number,
      billingDate: input.billingDate,
      customerId,
      customerName: input.customerName.trim(),
      customerMobile: input.customerMobile.trim(),
      vehicleId,
      vehiclePlate: plate,
      paymentMode: input.paymentMode,
      items: input.items.map((line) =>
        serializeLine(
          line,
          grantedIdByLine.get(line),
          line.redeemedEntitlementId ? redeemedOfferNames.get(line.redeemedEntitlementId) : undefined,
        ),
      ),
      ...invoiceLoyaltyFields,
      subtotal: totals.subtotal,
      taxType: input.taxType,
      taxValue: input.taxValue,
      taxAmount: totals.taxAmount,
      discountType: input.discountType,
      discountValue: input.discountValue,
      discountAmount: totals.discountAmount,
      grandTotal: totals.grandTotal,
      createdAt: now,
      createdBy,
    });

    return number;
  });

  return { invoiceId: invoiceRef.id, invoiceNumber, referral: referralResult, loyalty: loyaltyResult };
}
