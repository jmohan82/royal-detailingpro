export function normalizeMobile(mobile: string): string {
  return mobile.replace(/\D/g, "");
}

export function normalizePlate(plate: string): string {
  return plate.replace(/[\s-]/g, "").toUpperCase();
}

/**
 * Customer doc id: the business id, then the mobile number, so two businesses that serve the same
 * customer each keep their own record. Empty when the mobile number has no digits.
 */
export function customerDocId(businessId: string, mobile: string): string {
  const digits = normalizeMobile(mobile);
  return digits ? `${businessId}_${digits}` : "";
}

/** Vehicle doc id: the business id, then the normalised plate (same reason as customerDocId). */
export function vehicleDocId(businessId: string, plate: string): string {
  const normalized = normalizePlate(plate);
  return normalized ? `${businessId}_${normalized}` : "";
}
