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
  /** Offer template granted free to a customer who refers a new customer, on that customer's first
   * paid bill. Unset or null means referrals are off and the billing screen hides "Referred by". */
  referralRewardOfferId?: string | null;
  updatedAt: number;
  updatedBy: string;
  /** Which pages Manager and Billing roles can open. Admins always have full access. */
  rolePermissions?: RolePermissions;
}
