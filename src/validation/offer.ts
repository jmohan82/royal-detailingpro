import { z } from "zod";

export const validityUnits = ["days", "months"] as const;
export const offerEligibilities = ["new", "existing", "both"] as const;

export const offerSchema = z
  .object({
    name: z.string().min(1, "Offer name is required"),
    description: z.string(),
    price: z.number().min(0, "Price cannot be negative"),
    validityValue: z.number().int("Whole numbers only").min(1, "Must be at least 1"),
    validityUnit: z.enum(validityUnits),
    /** 0 means unlimited visits — stored as null. */
    totalVisits: z.number().int("Whole numbers only").min(0, "Cannot be negative"),
    /** 0 means "no monthly limit" — stored as null. */
    monthlyVisitLimit: z.number().int("Whole numbers only").min(0, "Cannot be negative"),
    eligibleItemIds: z.array(z.string()).min(1, "Pick at least one service this offer covers"),
    eligibility: z.enum(offerEligibilities),
    active: z.boolean(),
  })
  .refine((offer) => offer.totalVisits === 0 || offer.monthlyVisitLimit <= offer.totalVisits, {
    path: ["monthlyVisitLimit"],
    message: "Monthly limit can't be more than the total visits",
  });

export type OfferInput = z.infer<typeof offerSchema>;
