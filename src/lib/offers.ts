import { endOfDayMs, startOfDayMs } from "@/lib/timezone";
import type {
  Offer,
  OfferEligibility,
  OfferEntitlement,
  OfferEntitlementStatus,
  OfferRedemption,
  StoredEntitlementStatus,
  ValidityUnit,
} from "@/types/offer";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What a service costs on a visit covered by this pass: 0 for a full pass, or the rest after a
 * percentage-off referral reward (e.g. 50% off a ₹400 wash → ₹200). */
export function offerVisitPrice(listPrice: number, discountPercent: number | undefined): number {
  const percent = discountPercent ?? 100;
  return Math.round(listPrice * (100 - percent)) / 100;
}

function parseIsoDate(isoDate: string): [number, number, number] {
  const [year, month, day] = isoDate.split("-").map(Number);
  return [year, month, day];
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = parseIsoDate(value);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = parseIsoDate(isoDate);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

function addMonths(isoDate: string, months: number): string {
  const [year, month, day] = parseIsoDate(isoDate);
  const monthIndex = month - 1 + months;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, lastDay);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

/**
 * Last day (inclusive) a pass activated on `activationDate` can be used: "30 days" from 1 Jan runs
 * through 30 Jan; "3 months" from 15 Jan runs through 14 Apr.
 */
export function computeExpiryDate(activationDate: string, value: number, unit: ValidityUnit): string {
  return unit === "days"
    ? addDays(activationDate, value - 1)
    : addDays(addMonths(activationDate, value), -1);
}

/** "3 months", "1 day" — for showing an offer's validity to staff. */
export function formatValidity(value: number, unit: ValidityUnit): string {
  const label = unit === "days" ? "day" : "month";
  return `${value} ${label}${value === 1 ? "" : "s"}`;
}

/** One-line summary of an offer's terms, e.g. "12 visits · valid 3 months · max 2 per month". */
export function describeOfferTerms(
  offer: Pick<Offer, "totalVisits" | "validityValue" | "validityUnit" | "monthlyVisitLimit">,
): string {
  const parts = [
    offer.totalVisits === null
      ? "unlimited visits"
      : `${offer.totalVisits} visit${offer.totalVisits === 1 ? "" : "s"}`,
    `valid ${formatValidity(offer.validityValue, offer.validityUnit)}`,
  ];
  if (offer.monthlyVisitLimit !== null) parts.push(`max ${offer.monthlyVisitLimit} per month`);
  return parts.join(" · ");
}

/** Whole days from one ISO date to another (negative when `toIso` is earlier). */
export function daysBetween(fromIso: string, toIso: string): number {
  const [fromYear, fromMonth, fromDay] = parseIsoDate(fromIso);
  const [toYear, toMonth, toDay] = parseIsoDate(toIso);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / DAY_MS,
  );
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function isOfferEligible(eligibility: OfferEligibility, isExistingCustomer: boolean): boolean {
  if (eligibility === "both") return true;
  return eligibility === "existing" ? isExistingCustomer : !isExistingCustomer;
}

/** Visits still allowed in total, or null for an unlimited pass. */
export function remainingVisits(entitlement: OfferEntitlement): number | null {
  if (entitlement.totalVisits === null) return null;
  return Math.max(0, entitlement.totalVisits - entitlement.visitsUsed);
}

export function isVisitsExhausted(visitsUsed: number, totalVisits: number | null): boolean {
  return totalVisits !== null && visitsUsed >= totalVisits;
}

export function monthlyUsed(entitlement: OfferEntitlement, monthKey: string): number {
  return entitlement.monthlyUsage[monthKey] ?? 0;
}

/** Visits still allowed this month under the monthly cap, or null when the offer has no cap. */
export function monthlyRemaining(entitlement: OfferEntitlement, monthKey: string): number | null {
  if (entitlement.monthlyVisitLimit === null) return null;
  return Math.max(0, entitlement.monthlyVisitLimit - monthlyUsed(entitlement, monthKey));
}

/** The status shown to staff: "expired" is derived from the date, never stored. */
export function resolveEntitlementStatus(
  entitlement: OfferEntitlement,
  todayIso: string,
): OfferEntitlementStatus {
  if (entitlement.status === "cancelled") return "cancelled";
  if (
    entitlement.status === "exhausted" ||
    isVisitsExhausted(entitlement.visitsUsed, entitlement.totalVisits)
  ) {
    return "exhausted";
  }
  return todayIso > entitlement.expiryDate ? "expired" : "active";
}

/** Why `itemId` can't be redeemed against this pass today, or null when it can. */
export function getRedemptionBlockReason(
  entitlement: OfferEntitlement,
  itemId: string,
  todayIso: string,
): string | null {
  const status = resolveEntitlementStatus(entitlement, todayIso);
  if (status === "cancelled") return "This offer was cancelled.";
  if (status === "exhausted") return "All visits on this offer have been used.";
  if (status === "expired") return `This offer expired on ${entitlement.expiryDate}.`;
  if (todayIso < entitlement.activationDate) return `This offer starts on ${entitlement.activationDate}.`;
  if (!entitlement.eligibleItemIds.includes(itemId)) return "This service isn't covered by the offer.";
  const remainingThisMonth = monthlyRemaining(entitlement, monthKeyOf(todayIso));
  if (remainingThisMonth !== null && remainingThisMonth <= 0) {
    return "The monthly visit limit for this offer has been reached.";
  }
  return null;
}

type CounterFields = Pick<OfferEntitlement, "visitsUsed" | "monthlyUsage" | "status">;

function statusForUsage(
  current: StoredEntitlementStatus,
  visitsUsed: number,
  totalVisits: number | null,
): StoredEntitlementStatus {
  if (current === "cancelled") return "cancelled";
  return isVisitsExhausted(visitsUsed, totalVisits) ? "exhausted" : "active";
}

export function applyRedemption(entitlement: OfferEntitlement, monthKey: string): CounterFields {
  const visitsUsed = entitlement.visitsUsed + 1;
  return {
    visitsUsed,
    monthlyUsage: { ...entitlement.monthlyUsage, [monthKey]: monthlyUsed(entitlement, monthKey) + 1 },
    status: statusForUsage(entitlement.status, visitsUsed, entitlement.totalVisits),
  };
}

export function applyReversal(entitlement: OfferEntitlement, monthKey: string): CounterFields {
  const visitsUsed = Math.max(0, entitlement.visitsUsed - 1);
  return {
    visitsUsed,
    monthlyUsage: {
      ...entitlement.monthlyUsage,
      [monthKey]: Math.max(0, monthlyUsed(entitlement, monthKey) - 1),
    },
    status: statusForUsage(entitlement.status, visitsUsed, entitlement.totalVisits),
  };
}

/** Rebuilds the counters from the ledger — the authoritative record of what was redeemed. */
export function countersFromLedger(
  entitlement: OfferEntitlement,
  ledger: OfferRedemption[],
): CounterFields {
  const monthlyUsage: Record<string, number> = {};
  let visitsUsed = 0;
  for (const entry of ledger) {
    if (entry.entitlementId !== entitlement.id || entry.status !== "active") continue;
    visitsUsed += 1;
    monthlyUsage[entry.monthKey] = (monthlyUsage[entry.monthKey] ?? 0) + 1;
  }
  return {
    visitsUsed,
    monthlyUsage,
    status: statusForUsage(entitlement.status, visitsUsed, entitlement.totalVisits),
  };
}

export function hasCounterDrift(entitlement: OfferEntitlement, ledger: OfferRedemption[]): boolean {
  const expected = countersFromLedger(entitlement, ledger);
  if (expected.visitsUsed !== entitlement.visitsUsed) return true;
  if (expected.status !== entitlement.status) return true;
  const months = new Set([...Object.keys(expected.monthlyUsage), ...Object.keys(entitlement.monthlyUsage)]);
  return [...months].some(
    (month) => (expected.monthlyUsage[month] ?? 0) !== (entitlement.monthlyUsage[month] ?? 0),
  );
}

interface EntitlementPurchase {
  offer: Offer;
  customerId: string;
  customerName: string;
  customerMobile: string;
  purchaseInvoiceId: string;
  purchaseInvoiceNumber: string;
  purchaseDate: string;
  activationDate: string;
  timeZone: string;
  createdBy: string;
  createdAt: number;
  /** Referral reward: granted free to the referrer instead of being bought. */
  referral?: { referralId: string; referredCustomerName: string; discountPercent: number };
}

/** Freezes the offer's current terms into a new entitlement. */
export function buildEntitlement(purchase: EntitlementPurchase): Omit<OfferEntitlement, "id"> {
  const { offer, activationDate, timeZone } = purchase;
  const expiryDate = computeExpiryDate(activationDate, offer.validityValue, offer.validityUnit);
  return {
    businessId: offer.businessId,
    customerId: purchase.customerId,
    customerName: purchase.customerName,
    customerMobile: purchase.customerMobile,
    offerId: offer.id,
    offerName:
      purchase.referral && purchase.referral.discountPercent < 100
        ? `${offer.name} (${purchase.referral.discountPercent}% off)`
        : offer.name,
    purchaseInvoiceId: purchase.purchaseInvoiceId,
    purchaseInvoiceNumber: purchase.purchaseInvoiceNumber,
    purchaseDate: purchase.purchaseDate,
    purchasePrice: purchase.referral ? 0 : offer.price,
    source: purchase.referral ? "referral" : "purchase",
    ...(purchase.referral
      ? {
          referralId: purchase.referral.referralId,
          referredCustomerName: purchase.referral.referredCustomerName,
          ...(purchase.referral.discountPercent < 100
            ? { discountPercent: purchase.referral.discountPercent }
            : {}),
        }
      : {}),
    activationDate,
    expiryDate,
    activatesAtMs: startOfDayMs(activationDate, timeZone),
    expiresAtMs: endOfDayMs(expiryDate, timeZone),
    totalVisits: offer.totalVisits,
    visitsUsed: 0,
    monthlyVisitLimit: offer.monthlyVisitLimit,
    monthlyUsage: {},
    eligibleItemIds: [...offer.eligibleItemIds],
    eligibleItemNames: [...offer.eligibleItemNames],
    status: "active",
    lastLedgerEntryId: null,
    createdAt: purchase.createdAt,
    createdBy: purchase.createdBy,
  };
}
