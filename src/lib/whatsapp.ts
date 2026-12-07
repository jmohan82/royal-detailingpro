/**
 * Normalizes a stored mobile number (validated elsewhere as 7-15 digits, no country code) into
 * the international format wa.me needs. Assumes India (+91) for a bare 10-digit number, matching
 * how phone numbers are entered everywhere else in this app.
 */
export function normalizeMobileForWhatsApp(mobile: string): string {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppLink(mobile: string, message: string): string {
  const number = normalizeMobileForWhatsApp(mobile);
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function buildThankYouMessage(params: {
  customerName: string;
  businessName: string;
  itemNames: string[];
}): string {
  const { customerName, businessName, itemNames } = params;
  const serviceList = itemNames.join(", ") || "service";
  return `Hi ${customerName}, thank you for choosing ${businessName}! Your ${serviceList} is complete — we hope you're happy with the results. See you again soon!`;
}

/**
 * Builds the full itemized bill as a WhatsApp text message — sent automatically the instant a
 * bill is saved (no image, since attaching a file reliably requires a direct tap; see
 * shareOrDownloadImage for the tap-triggered image version on the receipt page).
 */
export function buildBillMessage(params: {
  customerName: string;
  businessName: string;
  invoiceNumber: string;
  billingDate: string;
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  paymentMode: string;
  /** Loyalty points on this bill, when the customer has a balance. */
  loyalty?: { earned: number; redeemed: number; balance: number; expiresAtMs: number } | null;
  nextReward?: { name: string; points: number } | null;
  timeZone?: string;
}): string {
  const {
    customerName,
    businessName,
    invoiceNumber,
    billingDate,
    items,
    subtotal,
    discountAmount,
    taxAmount,
    grandTotal,
    paymentMode,
    loyalty,
    nextReward,
  } = params;

  const loyaltyLines: string[] = [];
  if (loyalty) {
    loyaltyLines.push("");
    if (loyalty.earned > 0) loyaltyLines.push(`Loyalty points earned: ${loyalty.earned}`);
    if (loyalty.redeemed > 0) loyaltyLines.push(`Loyalty points used: ${loyalty.redeemed}`);
    const expiry = new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: params.timeZone,
    }).format(new Date(loyalty.expiresAtMs));
    loyaltyLines.push(`Points balance: ${loyalty.balance} (valid till ${expiry})`);
    if (nextReward) {
      loyaltyLines.push(`Only ${nextReward.points - loyalty.balance} more points to your next reward: ${nextReward.name}!`);
    }
  }

  const lines = items.map(
    (item) => `${item.name} x${item.quantity} - Rs.${(item.quantity * item.price).toFixed(2)}`,
  );

  return [
    `Hi ${customerName}, thank you for choosing ${businessName}!`,
    "",
    `Invoice: ${invoiceNumber}`,
    `Date: ${billingDate}`,
    "",
    ...lines,
    "",
    `Subtotal: Rs.${subtotal.toFixed(2)}`,
    `Discount: -Rs.${discountAmount.toFixed(2)}`,
    `Tax: +Rs.${taxAmount.toFixed(2)}`,
    `Total: Rs.${grandTotal.toFixed(2)}`,
    `Payment: ${paymentMode}`,
    ...loyaltyLines,
    "",
    "We hope you're happy with the results. See you again soon!",
  ].join("\n");
}

export function buildReminderMessage(params: {
  customerName: string;
  businessName: string;
  itemName: string;
  businessPhone?: string;
}): string {
  const { customerName, businessName, itemName, businessPhone } = params;
  const callToAction = businessPhone
    ? ` Call us at ${businessPhone} or reply here to book.`
    : " Reply here to book your slot.";
  return `Hi ${customerName}, it's time for your ${itemName} at ${businessName}!${callToAction}`;
}
