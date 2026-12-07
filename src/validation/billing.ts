import { z } from "zod";

import { isIsoDate } from "@/lib/offers";

export const paymentModes = ["Cash", "Card", "UPI", "Bank Transfer"] as const;
export const adjustmentTypes = ["percentage", "fixed"] as const;

export const billLineItemSchema = z
  .object({
    itemId: z.string().min(1),
    name: z.string().min(1),
    type: z.enum(["service", "product", "offer"]),
    quantity: z.number().min(1, "Quantity must be at least 1"),
    price: z.number().min(0, "Price cannot be negative"),
    offerId: z.string().optional(),
    activationDate: z.string().optional(),
    redeemedEntitlementId: z.string().optional(),
    offerName: z.string().optional(),
    listPrice: z.number().optional(),
    loyaltyRewardId: z.string().optional(),
    loyaltyPoints: z.number().int().positive().optional(),
  })
  .superRefine((line, context) => {
    if (line.type === "offer") {
      if (!line.offerId) {
        context.addIssue({ code: "custom", path: ["offerId"], message: "Offer is missing" });
      }
      if (!line.activationDate || !isIsoDate(line.activationDate)) {
        context.addIssue({ code: "custom", path: ["activationDate"], message: "Pick an activation date" });
      }
      if (line.quantity !== 1) {
        context.addIssue({ code: "custom", path: ["quantity"], message: "An offer is sold one at a time" });
      }
    }
    if (line.redeemedEntitlementId) {
      if (line.type === "offer") {
        context.addIssue({ code: "custom", path: ["type"], message: "An offer can't be redeemed against itself" });
      }
      if (line.quantity !== 1) {
        context.addIssue({ code: "custom", path: ["quantity"], message: "An offer visit covers one service" });
      }
      if (line.price > (line.listPrice ?? 0)) {
        context.addIssue({ code: "custom", path: ["price"], message: "An offer visit can't cost more than the service" });
      }
    }
    if (line.loyaltyRewardId) {
      if (line.type !== "service") {
        context.addIssue({ code: "custom", path: ["type"], message: "Points can only be used on a service" });
      }
      if (line.redeemedEntitlementId) {
        context.addIssue({ code: "custom", path: ["loyaltyRewardId"], message: "Use either an offer or points, not both" });
      }
      if (line.quantity !== 1) {
        context.addIssue({ code: "custom", path: ["quantity"], message: "A reward covers one service" });
      }
      if (line.price !== 0 || !line.loyaltyPoints) {
        context.addIssue({ code: "custom", path: ["price"], message: "A reward service is free" });
      }
    }
  });

export const billingSchema = z.object({
  billingDate: z.string().min(1, "Billing date is required"),
  customerName: z.string().min(1, "Customer name is required"),
  customerMobile: z
    .string()
    .min(1, "Mobile number is required")
    .regex(/^\d{7,15}$/, "Enter a valid mobile number"),
  vehiclePlate: z.string().min(1, "Vehicle license plate is required"),
  /** New customers only: mobile number of the existing customer who referred them. Blank = none. */
  referrerMobile: z
    .string()
    .regex(/^(\d{7,15})?$/, "Enter the referrer's mobile number")
    .optional(),
  paymentMode: z.enum(paymentModes),
  items: z.array(billLineItemSchema).min(1, "Add at least one item"),
  taxType: z.enum(adjustmentTypes),
  taxValue: z.number().min(0),
  discountType: z.enum(adjustmentTypes),
  discountValue: z.number().min(0),
});

export type BillingInput = z.infer<typeof billingSchema>;
export type BillLineItemInput = z.infer<typeof billLineItemSchema>;
