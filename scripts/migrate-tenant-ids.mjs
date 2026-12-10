// One-time migration: give one business's customers, vehicles and referrals ids that start with the
// business id ("<businessId>_<mobile>", "<businessId>_<plate>"), and update every record that points
// at them. Needed once for each business that used the app before multi-tenancy (Royal Wheels).
//
// Usage (from the repo root, with a service-account key for the Firebase project):
//   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/migrate-tenant-ids.mjs --project <id> --business <businessId>
//     -> dry run: prints what would change, writes nothing
//   ... same command plus --apply
//     -> copies, re-points, then deletes the old docs
//
// Safe to run again: everything already moved is skipped. Back up Firestore first:
//   gcloud firestore export gs://<bucket>/before-tenant-ids
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const projectId = arg("--project");
const businessId = arg("--business");
const apply = args.includes("--apply");
if (!projectId || !businessId) {
  console.error("Usage: node scripts/migrate-tenant-ids.mjs --project <projectId> --business <businessId> [--apply]");
  process.exit(1);
}
if (!/^[A-Za-z0-9-]+$/.test(businessId)) {
  // The security rules match ids with a regex built from the business id.
  console.error("Business ids must be letters, digits and dashes only.");
  process.exit(1);
}

initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore();

const PREFIX = `${businessId}_`;
const scoped = (id) => (typeof id === "string" && id && !id.startsWith(PREFIX) ? PREFIX + id : id);

// Fields that hold a customer or vehicle doc id, by collection.
const REFERENCE_FIELDS = {
  customers: ["referredByCustomerId"],
  vehicles: ["customerId"],
  referrals: ["referrerCustomerId", "referredCustomerId", "referredVehicleId"],
  invoices: ["customerId", "vehicleId"],
  offerEntitlements: ["customerId", "referralId"],
  offerRedemptions: ["customerId", "vehicleId"],
  loyaltyTransactions: ["customerId"],
};
// Collections whose doc id is itself a customer or vehicle id.
const RENAMED = ["customers", "vehicles", "referrals"];

function remap(collection, data) {
  const changes = {};
  for (const field of REFERENCE_FIELDS[collection] ?? []) {
    const next = scoped(data[field]);
    if (next !== data[field]) changes[field] = next;
  }
  return changes;
}

class Writer {
  constructor() {
    this.batch = db.batch();
    this.pending = 0;
    this.total = 0;
  }
  async add(fn) {
    fn(this.batch);
    this.pending += 1;
    this.total += 1;
    if (this.pending >= 400) await this.flush();
  }
  async flush() {
    if (this.pending && apply) await this.batch.commit();
    this.batch = db.batch();
    this.pending = 0;
  }
}

const summary = {};
const note = (key) => (summary[key] = (summary[key] ?? 0) + 1);

// Order-insensitive deep equality for Firestore data (plain values, arrays, maps, Timestamps).
function sameData(a, b) {
  const normalize = (value) => {
    if (value && typeof value.toMillis === "function") return { __ts: value.toMillis() };
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalize(value[key])]));
    }
    return value;
  };
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

const conflicts = [];

// 1. Copy renamed docs to their new ids (with their references re-pointed).
const toDelete = [];
const copies = new Writer();
for (const collection of RENAMED) {
  const snap = await db.collection(collection).where("businessId", "==", businessId).get();
  for (const docSnap of snap.docs) {
    if (docSnap.id.startsWith(PREFIX)) continue;
    const newRef = db.collection(collection).doc(PREFIX + docSnap.id);
    const existing = await newRef.get();
    const data = { ...docSnap.data(), ...remap(collection, docSnap.data()) };
    if (existing.exists) {
      // Left by an earlier run that stopped part-way. Only drop the old doc if nothing changed on it
      // since; otherwise keep both and let a person reconcile them.
      if (!sameData(existing.data(), data)) {
        conflicts.push(`${collection}/${docSnap.id} differs from ${collection}/${newRef.id}`);
        continue;
      }
    } else {
      await copies.add((batch) => batch.set(newRef, data));
      note(`${collection}: copied`);
    }
    toDelete.push(docSnap.ref);
  }
}
await copies.flush();

// 2. Re-point references everywhere else (and in docs that already had new ids).
const updates = new Writer();
for (const collection of Object.keys(REFERENCE_FIELDS)) {
  const snap = await db.collection(collection).where("businessId", "==", businessId).get();
  for (const docSnap of snap.docs) {
    if (RENAMED.includes(collection) && !docSnap.id.startsWith(PREFIX)) continue; // deleted below
    const changes = remap(collection, docSnap.data());
    if (Object.keys(changes).length) {
      await updates.add((batch) => batch.update(docSnap.ref, changes));
      note(`${collection}: references updated`);
    }
  }
}
await updates.flush();

if (conflicts.length) {
  console.error("Stopped before deleting anything: these old docs changed after an earlier run copied them.");
  for (const line of conflicts) console.error(`  ${line}`);
  console.error("Merge each pair by hand (keep the newer values in the new id), delete the old doc, then re-run.");
  process.exit(1);
}

// 3. Delete the old docs, only after the copies and references are in place.
const deletes = new Writer();
for (const ref of toDelete) {
  await deletes.add((batch) => batch.delete(ref));
  note(`${ref.parent.id}: old id deleted`);
}
await deletes.flush();

console.log(apply ? "Applied:" : "Dry run (nothing written). Would do:");
console.table(summary);
if (!apply) console.log("Re-run with --apply to make these changes.");
