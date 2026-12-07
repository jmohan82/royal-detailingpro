import { doc, getDoc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";

import { db } from "@/lib/firebase/config";
import type { RolePermissions } from "@/lib/permissions";
import type { BusinessProfile, LoyaltySettings } from "@/types/business";
import type { BusinessProfileInput } from "@/validation/business";

export function subscribeBusinessProfile(
  businessId: string,
  onChange: (profile: BusinessProfile | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, "businesses", businessId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onChange(null);
        return;
      }
      onChange({ id: snapshot.id, ...(snapshot.data() as Omit<BusinessProfile, "id">) });
    },
    onError,
  );
}

/** One-time fetch — used by the printable receipt screen, which doesn't need a live listener. */
export async function fetchBusinessProfile(businessId: string): Promise<BusinessProfile | null> {
  const snapshot = await getDoc(doc(db, "businesses", businessId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...(snapshot.data() as Omit<BusinessProfile, "id">) };
}

export async function saveBusinessProfile(
  businessId: string,
  updatedBy: string,
  input: BusinessProfileInput,
): Promise<void> {
  await setDoc(
    doc(db, "businesses", businessId),
    {
      name: input.name.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      gstNumber: input.gstNumber.trim().toUpperCase(),
      openingBalance: input.openingBalance,
      openingBalanceDate: input.openingBalanceDate,
      timezone: input.timezone,
      updatedAt: Date.now(),
      updatedBy,
    },
    { merge: true },
  );
}

export async function saveRolePermissions(
  businessId: string,
  rolePermissions: RolePermissions,
): Promise<void> {
  await setDoc(doc(db, "businesses", businessId), { rolePermissions }, { merge: true });
}

/** How much of the wash a referral reward covers: 100 = free, 50 = 50% off. */
export async function saveReferralRewardPercent(businessId: string, percent: number): Promise<void> {
  await setDoc(doc(db, "businesses", businessId), { referralRewardPercent: percent }, { merge: true });
}

/** Sets the offers that can be given as referral rewards — an empty list turns referrals off. */
export async function saveReferralRewards(businessId: string, offerIds: string[]): Promise<void> {
  await setDoc(
    doc(db, "businesses", businessId),
    { referralRewardOfferIds: offerIds, referralRewardOfferId: null },
    { merge: true },
  );
}

/** Replaces the loyalty settings as a whole (updateDoc, so removed reward levels are really gone). */
export async function saveLoyaltySettings(businessId: string, loyalty: LoyaltySettings): Promise<void> {
  await updateDoc(doc(db, "businesses", businessId), { loyalty });
}
