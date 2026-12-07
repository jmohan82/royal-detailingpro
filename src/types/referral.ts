/**
 * One referral: a new customer who was referred by an existing one. The doc id is the referred
 * customer's id, so a customer can only ever be referred (and earn their referrer a reward) once.
 * Only a genuinely new customer counts: both their mobile number and their car are new to the business.
 * Written in the same transaction as the referred customer's first bill. Never edited or deleted.
 */
export interface Referral {
  id: string;
  businessId: string;
  referrerCustomerId: string;
  referrerName: string;
  referrerMobile: string;
  referredCustomerId: string;
  referredName: string;
  referredMobile: string;
  /** The referred customer's car, which must also be new to the business (missing on older referrals). */
  referredVehicleId?: string;
  /** The referred customer's first bill. */
  invoiceId: string;
  invoiceNumber: string;
  billingDate: string;
  /** The free pass given to the referrer, or null if no reward offer was set when the bill was saved. */
  rewardEntitlementId: string | null;
  /** The paid service on the first bill that decided the reward (e.g. the car wash). */
  rewardForItemId?: string | null;
  rewardOfferName: string | null;
  /** Percent off the reward gives (100 = free). Missing on older referrals, which were all free. */
  rewardPercent?: number | null;
  createdAt: number;
  createdBy: string;
}
