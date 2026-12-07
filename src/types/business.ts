import type { RolePermissions } from "@/lib/permissions";

export interface BusinessProfile {
  id: string;
  name: string;
  address: string;
  phone: string;
  gstNumber: string;
  /** Cash/bank balance on hand immediately before this business started using the app. */
  openingBalance: number;
  openingBalanceDate: string;
  /** IANA timezone (e.g. "Asia/Kolkata") used for calendar-month limits and expiry on offers.
   * Unset on older profiles — treated as DEFAULT_TIMEZONE. */
  timezone?: string;
  /** Offers that can be given free to a customer who refers a new customer (e.g. "Free car wash",
   * "Free bike wash"). The one given is the one covering the service the new customer paid for on
   * their first bill. Empty means referrals are off and the billing screen hides "Referred by". */
  referralRewardOfferIds?: string[];
  /** How much of the wash the referral reward covers: 100 = a free wash, 50 = 50% off. Unset = 100. */
  referralRewardPercent?: number;
  /** Older single-reward setting, replaced by referralRewardOfferIds (read only as a fallback). */
  referralRewardOfferId?: string | null;
  updatedAt: number;
  updatedBy: string;
  /** Which pages Manager and Billing roles can open. Admins always have full access. */
  rolePermissions?: RolePermissions;
}
