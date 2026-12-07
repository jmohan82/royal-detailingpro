import type { ItemType } from "@/types/item";

export type PaymentMode = "Cash" | "Card" | "UPI" | "Bank Transfer";
export type AdjustmentType = "percentage" | "fixed";

/** "offer" lines are prepaid-pass purchases; everything else is a catalogue item. */
export type BillLineType = ItemType | "offer";

export interface BillLineItem {
  itemId: string;
  name: string;
  type: BillLineType;
  quantity: number;
  price: number;
  /** Offer purchase: the offer sold and the date the pass starts. */
  offerId?: string;
  activationDate?: string;
  /** Offer purchase: the entitlement this bill created (set when saved). */
  grantedEntitlementId?: string;
  /** Offer visit: the entitlement redeemed against this line, the offer's name, and what the
   * line would have cost without it (the line is billed at 0, or the rest after a % off reward). */
  redeemedEntitlementId?: string;
  offerName?: string;
  listPrice?: number;
  /** Loyalty reward: the reward level used for this line and the points it cost. The line is
   * billed at 0; offerName holds the reward's name and listPrice the normal price. */
  loyaltyRewardId?: string;
  loyaltyPoints?: number;
}

export interface Invoice {
  id: string;
  businessId: string;
  invoiceNumber: string;
  billingDate: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  vehicleId: string;
  vehiclePlate: string;
  paymentMode: PaymentMode;
  items: BillLineItem[];
  subtotal: number;
  taxType: AdjustmentType;
  taxValue: number;
  taxAmount: number;
  discountType: AdjustmentType;
  discountValue: number;
  discountAmount: number;
  grandTotal: number;
  /** Loyalty points earned and used on this bill, and the balance after it (unset = none). */
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  loyaltyBalanceAfter?: number;
  createdAt: number;
  createdBy: string;
}
