import { collection, onSnapshot, query, where } from "firebase/firestore";

import { db } from "@/lib/firebase/config";
import type { Referral } from "@/types/referral";

/** Every referral recorded for the business, newest first. */
export function subscribeReferrals(
  businessId: string,
  onChange: (referrals: Referral[]) => void,
  onError: (error: Error) => void,
): () => void {
  const referralsQuery = query(collection(db, "referrals"), where("businessId", "==", businessId));
  return onSnapshot(
    referralsQuery,
    (snapshot) => {
      const referrals = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<Referral, "id">) }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onChange(referrals);
    },
    onError,
  );
}
