export type ValidityUnit = "days" | "months";

/** Who may buy an offer: customers with no prior bill, customers with at least one, or anyone. */
export type OfferEligibility = "new" | "existing" | "both";

/** The reusable offer template the owner manages in Settings → Offers. */
export interface Offer {
  id: string;
  businessId: string;
  name: string;
  description: string;
  price: number;
  validityValue: number;
  validityUnit: ValidityUnit;
  /** null means unlimited — the pass runs until it expires (or the monthly cap, if any, is hit). */
  totalVisits: number | null;
  /** null means no monthly cap — only the total visits and the validity period apply. */
  monthlyVisitLimit: number | null;
  eligibleItemIds: string[];
  eligibleItemNames: string[];
  eligibility: OfferEligibility;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export type EntitlementSource = "purchase" | "referral";

/** "expired" is never stored — it is derived from expiryDate (see resolveEntitlementStatus). */
export type OfferEntitlementStatus = "active" | "exhausted" | "expired" | "cancelled";
export type StoredEntitlementStatus = Exclude<OfferEntitlementStatus, "expired">;

/**
 * One purchased offer. Every term is copied from the Offer template at purchase time, so editing
 * or deactivating the template later never changes a pass a customer already paid for.
 */
export interface OfferEntitlement {
  id: string;
  businessId: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  offerId: string;
  offerName: string;
  /** For a referral reward, the referred friend's first bill (the bill that earned the reward). */
  purchaseInvoiceId: string;
  purchaseInvoiceNumber: string;
  /** Billing date of the purchase invoice (ISO). */
  purchaseDate: string;
  /** 0 for a referral reward. */
  purchasePrice: number;
  /** How the pass was obtained. Unset on passes sold before referrals existed — treat as "purchase". */
  source?: EntitlementSource;
  /** Referral reward only: the referrals doc id (the referred friend's customer id) and their name. */
  referralId?: string;
  referredCustomerName?: string;
  /** Referral reward only: percent off the service on each visit. Unset means the visit is free. */
  discountPercent?: number;
  activationDate: string;
  /** Last day (inclusive) the pass can be used, in the business timezone. */
  expiryDate: string;
  /** Start of the activation day / end of the expiry day, as instants — used by security rules. */
  activatesAtMs: number;
  expiresAtMs: number;
  /** null means unlimited — the pass runs until it expires (or the monthly cap, if any, is hit). */
  totalVisits: number | null;
  /** Display counter. The redemption ledger is authoritative (see countersFromLedger). */
  visitsUsed: number;
  monthlyVisitLimit: number | null;
  /** Display counter keyed by calendar month ("YYYY-MM") in the business timezone. */
  monthlyUsage: Record<string, number>;
  eligibleItemIds: string[];
  eligibleItemNames: string[];
  status: StoredEntitlementStatus;
  /** The ledger entry written by the most recent redeem/reverse — ties counter changes to the ledger. */
  lastLedgerEntryId: string | null;
  createdAt: number;
  createdBy: string;
  cancelledAt?: number;
  cancelledBy?: string;
  cancelReason?: string;
}

export type RedemptionStatus = "active" | "reversed";

/** One row of the append-only redemption ledger. Never deleted; reversals only flip `status`. */
export interface OfferRedemption {
  /** `${entitlementId}_${invoiceId}` — also makes a second redemption on one bill impossible. */
  id: string;
  businessId: string;
  entitlementId: string;
  customerId: string;
  invoiceId: string;
  invoiceNumber: string;
  itemId: string;
  itemName: string;
  vehiclePlate: string;
  redeemedAt: number;
  /** Calendar date / month of the redemption in the business timezone. */
  redemptionDate: string;
  monthKey: string;
  staffUserId: string;
  status: RedemptionStatus;
  reversedAt?: number;
  reversedBy?: string;
  reverseReason?: string;
}
