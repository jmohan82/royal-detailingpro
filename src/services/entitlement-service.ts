import {
  type QueryConstraint,
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  updateDoc,
  where,
} from "firebase/firestore";

import { db } from "@/lib/firebase/config";
import { applyReversal, countersFromLedger } from "@/lib/offers";
import type { OfferEntitlement, OfferRedemption } from "@/types/offer";

function scopeConstraints(businessId: string, customerId: string | null): QueryConstraint[] {
  const constraints = [where("businessId", "==", businessId)];
  if (customerId) constraints.push(where("customerId", "==", customerId));
  return constraints;
}

/** Entitlements for the whole business, or just one customer when `customerId` is given. */
export function subscribeEntitlements(
  businessId: string,
  customerId: string | null,
  onChange: (entitlements: OfferEntitlement[]) => void,
  onError: (error: Error) => void,
): () => void {
  const entitlementsQuery = query(
    collection(db, "offerEntitlements"),
    ...scopeConstraints(businessId, customerId),
  );
  return onSnapshot(
    entitlementsQuery,
    (snapshot) => {
      const entitlements = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<OfferEntitlement, "id">) }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onChange(entitlements);
    },
    onError,
  );
}

/** The redemption ledger for the whole business, or just one customer when `customerId` is given. */
export function subscribeRedemptions(
  businessId: string,
  customerId: string | null,
  onChange: (redemptions: OfferRedemption[]) => void,
  onError: (error: Error) => void,
): () => void {
  const redemptionsQuery = query(
    collection(db, "offerRedemptions"),
    ...scopeConstraints(businessId, customerId),
  );
  return onSnapshot(
    redemptionsQuery,
    (snapshot) => {
      const redemptions = snapshot.docs
        .map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() as Omit<OfferRedemption, "id">) }))
        .sort((a, b) => b.redeemedAt - a.redeemedAt);
      onChange(redemptions);
    },
    onError,
  );
}

interface ReverseRedemptionParams {
  redemptionId: string;
  userId: string;
  reason: string;
}

/**
 * Gives a redeemed visit back: the ledger row is kept and marked reversed (never deleted), and the
 * entitlement's visit and monthly counters are restored in the same transaction.
 */
export async function reverseRedemption({ redemptionId, userId, reason }: ReverseRedemptionParams): Promise<void> {
  const redemptionRef = doc(db, "offerRedemptions", redemptionId);

  await runTransaction(db, async (transaction) => {
    const redemptionSnap = await transaction.get(redemptionRef);
    if (!redemptionSnap.exists()) throw new Error("That redemption no longer exists.");
    const redemption = { id: redemptionSnap.id, ...(redemptionSnap.data() as Omit<OfferRedemption, "id">) };
    if (redemption.status !== "active") throw new Error("This visit has already been reversed.");

    const entitlementRef = doc(db, "offerEntitlements", redemption.entitlementId);
    const entitlementSnap = await transaction.get(entitlementRef);
    if (!entitlementSnap.exists()) throw new Error("The offer for this visit no longer exists.");
    const entitlement = {
      id: entitlementSnap.id,
      ...(entitlementSnap.data() as Omit<OfferEntitlement, "id">),
    };

    transaction.update(redemptionRef, {
      status: "reversed",
      reversedAt: Date.now(),
      reversedBy: userId,
      reverseReason: reason.trim(),
    });
    transaction.update(entitlementRef, {
      ...applyReversal(entitlement, redemption.monthKey),
      lastLedgerEntryId: redemptionId,
    });
  });
}

interface CancelEntitlementParams {
  entitlementId: string;
  userId: string;
  reason: string;
}

export async function cancelEntitlement({ entitlementId, userId, reason }: CancelEntitlementParams): Promise<void> {
  await updateDoc(doc(db, "offerEntitlements", entitlementId), {
    status: "cancelled",
    cancelledAt: Date.now(),
    cancelledBy: userId,
    cancelReason: reason.trim(),
  });
}

/**
 * Rewrites an entitlement's display counters from its ledger entries. Aborts rather than
 * overwriting if a redemption landed since the ledger was read.
 */
export async function reconcileEntitlement(
  entitlement: OfferEntitlement,
  ledger: OfferRedemption[],
  userId: string,
): Promise<void> {
  const entitlementRef = doc(db, "offerEntitlements", entitlement.id);
  const counters = countersFromLedger(entitlement, ledger);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(entitlementRef);
    if (!snapshot.exists()) throw new Error("That offer no longer exists.");
    const latest = snapshot.data() as Omit<OfferEntitlement, "id">;
    if ((latest.lastLedgerEntryId ?? null) !== (entitlement.lastLedgerEntryId ?? null)) {
      throw new Error("This offer was just used — refresh and try again.");
    }
    transaction.update(entitlementRef, { ...counters, reconciledAt: Date.now(), reconciledBy: userId });
  });
}
