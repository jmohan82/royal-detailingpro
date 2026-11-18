import { addDoc, collection, doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";

import { db } from "@/lib/firebase/config";
import type { Offer } from "@/types/offer";
import type { OfferInput } from "@/validation/offer";

export function subscribeOffers(
  businessId: string,
  onChange: (offers: Offer[]) => void,
  onError: (error: Error) => void,
): () => void {
  const offersQuery = query(collection(db, "offers"), where("businessId", "==", businessId));
  return onSnapshot(
    offersQuery,
    (snapshot) => {
      const offers = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<Offer, "id">) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      onChange(offers);
    },
    onError,
  );
}

function toDocument(input: OfferInput, eligibleItemNames: string[]) {
  return {
    name: input.name.trim(),
    description: input.description.trim(),
    price: input.price,
    validityValue: input.validityValue,
    validityUnit: input.validityUnit,
    totalVisits: input.totalVisits > 0 ? input.totalVisits : null,
    monthlyVisitLimit: input.monthlyVisitLimit > 0 ? input.monthlyVisitLimit : null,
    eligibleItemIds: input.eligibleItemIds,
    eligibleItemNames,
    eligibility: input.eligibility,
    active: input.active,
    updatedAt: Date.now(),
  };
}

export async function createOffer(
  businessId: string,
  input: OfferInput,
  eligibleItemNames: string[],
): Promise<void> {
  await addDoc(collection(db, "offers"), {
    businessId,
    ...toDocument(input, eligibleItemNames),
    createdAt: Date.now(),
  });
}

export async function updateOffer(
  offerId: string,
  businessId: string,
  input: OfferInput,
  eligibleItemNames: string[],
): Promise<void> {
  await updateDoc(doc(db, "offers", offerId), { businessId, ...toDocument(input, eligibleItemNames) });
}

export async function setOfferActive(offerId: string, businessId: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, "offers", offerId), { businessId, active, updatedAt: Date.now() });
}
