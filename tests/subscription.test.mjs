// Security-rules tests for plans and add-ons (subscriptions/{businessId}).
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";

import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { addDoc, collection, doc, getDoc, setDoc, writeBatch } from "firebase/firestore";

let env;
const BIZ = "bizA";
const OTHER = "bizB";
const DAY = 86_400_000;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-detaildesk-subscription",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env.cleanup();
});

async function seed(subscription) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "businesses", OTHER), { name: "Garage B" });
    await setDoc(doc(db, "users", "admin"), { businessId: BIZ, role: "admin", active: true, name: "A" });
    await setDoc(doc(db, "users", "otherAdmin"), { businessId: OTHER, role: "admin", active: true, name: "B" });
    await setDoc(doc(db, "businesses", BIZ), {
      name: "Garage A",
      loyalty: { enabled: true, rupeesPerPoint: 10, expiryMonths: 12, rewards: {} },
    });
    if (subscription) await setDoc(doc(db, "subscriptions", BIZ), subscription);
  });
}

const db = () => env.authenticatedContext("admin").firestore();
const newInvoice = () => addDoc(collection(db(), "invoices"), { businessId: BIZ, total: 500 });
const newReminder = () =>
  addDoc(collection(db(), "reminderSends"), { businessId: BIZ, customerMobile: "9876543210", sentAt: 1 });
const newOffer = () =>
  addDoc(collection(db(), "offers"), { businessId: BIZ, name: "5 for 4", price: 2000, active: true });

const active = (modules = {}) => ({ status: "active", modules, staffLimit: 2, updatedAt: 1 });

describe("the subscription doc", () => {
  beforeEach(() => seed(active({ reports: true })));

  it("is readable by the business's own staff", async () => {
    await assertSucceeds(getDoc(doc(db(), "subscriptions", BIZ)));
  });
  it("is not readable by another business", async () => {
    await assertFails(getDoc(doc(env.authenticatedContext("otherAdmin").firestore(), "subscriptions", BIZ)));
  });
  it("can't be changed by the business's own admin", async () => {
    await assertFails(setDoc(doc(db(), "subscriptions", BIZ), active({ offers: true, loyalty: true })));
  });
});

describe("saving bills", () => {
  it("works on an active plan", async () => {
    await seed(active());
    await assertSucceeds(newInvoice());
  });
  it("works while payment is overdue (grace period)", async () => {
    await seed({ ...active(), status: "past_due" });
    await assertSucceeds(newInvoice());
  });
  it("works during a trial", async () => {
    await seed({ ...active(), status: "trial", trialEndsAt: Date.now() + 7 * DAY });
    await assertSucceeds(newInvoice());
  });
  it("is blocked after the trial ends", async () => {
    await seed({ ...active(), status: "trial", trialEndsAt: Date.now() - DAY });
    await assertFails(newInvoice());
  });
  it("is blocked when suspended", async () => {
    await seed({ ...active(), status: "suspended" });
    await assertFails(newInvoice());
  });
  it("is blocked with no plan at all", async () => {
    await seed(null);
    await assertFails(newInvoice());
  });
});

describe("add-ons", () => {
  it("reminders can be logged when the add-on is on", async () => {
    await seed(active({ reminders: true }));
    await assertSucceeds(newReminder());
  });
  it("reminders can't be logged when the add-on is off", async () => {
    await seed(active({ reports: true }));
    await assertFails(newReminder());
  });
  it("add-ons stop working when suspended, even if switched on", async () => {
    await seed({ ...active({ reminders: true }), status: "suspended" });
    await assertFails(newReminder());
  });
  it("offers can be set up with the Offers add-on", async () => {
    await seed(active({ offers: true }));
    await assertSucceeds(newOffer());
  });
  it("offers can be set up with only Refer a friend (rewards are passes)", async () => {
    await seed(active({ referrals: true }));
    await assertSucceeds(newOffer());
  });
  it("offers can't be set up without either add-on", async () => {
    await seed(active({ loyalty: true }));
    await assertFails(newOffer());
  });
});

// A first bill that earns loyalty points: invoice, new customer and loyalty transaction in one commit,
// as saveBill writes them.
function billEarningPoints() {
  const firestore = db();
  const batch = writeBatch(firestore);
  const invoiceRef = doc(collection(firestore, "invoices"));
  const customerId = `${BIZ}_9876543210`;
  const expiresAtMs = Date.now() + 30 * DAY;
  batch.set(invoiceRef, { businessId: BIZ, customerId, grandTotal: 500 });
  batch.set(doc(firestore, "customers", customerId), {
    businessId: BIZ,
    name: "Ravi",
    mobile: "9876543210",
    createdAt: 1,
    loyaltyPoints: 50,
    loyaltyExpiresAtMs: expiresAtMs,
    loyaltyLastInvoiceId: invoiceRef.id,
  });
  batch.set(doc(firestore, "loyaltyTransactions", invoiceRef.id), {
    businessId: BIZ,
    createdBy: "admin",
    invoiceId: invoiceRef.id,
    customerId,
    earned: 50,
    pointsBefore: 0,
    redeemed: 0,
    rewardId: null,
    balanceAfter: 50,
    expiresAtMs,
  });
  return batch.commit();
}

describe("loyalty points on a bill", () => {
  it("are saved when the Loyalty add-on is on", async () => {
    await seed(active({ loyalty: true }));
    await assertSucceeds(billEarningPoints());
  });
  it("are refused when the Loyalty add-on is off", async () => {
    await seed(active({ reports: true }));
    await assertFails(billEarningPoints());
  });
});
