import { doc, onSnapshot } from "firebase/firestore";

import { db } from "@/lib/firebase/config";
import type { Subscription } from "@/types/subscription";

export function subscribeSubscription(
  businessId: string,
  onChange: (subscription: Subscription | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, "subscriptions", businessId),
    (snapshot) => onChange(snapshot.exists() ? (snapshot.data() as Subscription) : null),
    onError,
  );
}
