// Runs scripts/migrate-tenant-ids.mjs against the emulator on pre-multi-tenancy data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { before, describe, it } from "node:test";

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT = "demo-detaildesk-migration";
const BIZ = "royalBiz";
const OTHER = "otherBiz";

const app = initializeApp({ projectId: PROJECT }, "migration-test");
const db = getFirestore(app);

const run = (...extra) =>
  execFileSync("node", ["scripts/migrate-tenant-ids.mjs", "--project", PROJECT, "--business", BIZ, ...extra], {
    encoding: "utf8",
  });

before(async () => {
  const batch = db.batch();
  batch.set(db.doc("customers/9876543210"), { businessId: BIZ, name: "Ravi", mobile: "9876543210", loyaltyPoints: 40 });
  batch.set(db.doc("customers/9123456789"), {
    businessId: BIZ,
    name: "Priya",
    mobile: "9123456789",
    referredByCustomerId: "9876543210",
  });
  batch.set(db.doc("customers/9000000000"), { businessId: OTHER, name: "Not ours", mobile: "9000000000" });
  batch.set(db.doc("vehicles/TN01AB1234"), { businessId: BIZ, customerId: "9876543210", plate: "TN01AB1234" });
  batch.set(db.doc("vehicles/TN02CD5678"), { businessId: BIZ, customerId: "9123456789", plate: "TN02CD5678" });
  batch.set(db.doc("referrals/9123456789"), {
    businessId: BIZ,
    referrerCustomerId: "9876543210",
    referredCustomerId: "9123456789",
    referredVehicleId: "TN02CD5678",
    rewardEntitlementId: "ent1",
  });
  batch.set(db.doc("invoices/inv1"), { businessId: BIZ, customerId: "9123456789", vehicleId: "TN02CD5678" });
  batch.set(db.doc("offerEntitlements/ent1"), {
    businessId: BIZ,
    customerId: "9876543210",
    source: "referral",
    referralId: "9123456789",
  });
  batch.set(db.doc("offerRedemptions/ent1_inv1"), { businessId: BIZ, customerId: "9876543210", vehicleId: "TN01AB1234" });
  batch.set(db.doc("loyaltyTransactions/inv1"), { businessId: BIZ, customerId: "9876543210" });
  await batch.commit();
});

describe("migrate-tenant-ids", () => {
  it("dry run writes nothing", async () => {
    run();
    assert.ok((await db.doc("customers/9876543210").get()).exists);
    assert.ok(!(await db.doc(`customers/${BIZ}_9876543210`).get()).exists);
  });

  it("moves customers, vehicles and referrals and re-points every reference", async () => {
    run("--apply");
    const get = async (path) => (await db.doc(path).get()).data();

    assert.equal((await db.doc("customers/9876543210").get()).exists, false);
    assert.equal((await get(`customers/${BIZ}_9876543210`)).loyaltyPoints, 40);
    assert.equal((await get(`customers/${BIZ}_9123456789`)).referredByCustomerId, `${BIZ}_9876543210`);
    assert.equal((await get(`vehicles/${BIZ}_TN01AB1234`)).customerId, `${BIZ}_9876543210`);
    assert.equal((await db.doc("vehicles/TN01AB1234").get()).exists, false);

    const referral = await get(`referrals/${BIZ}_9123456789`);
    assert.equal(referral.referrerCustomerId, `${BIZ}_9876543210`);
    assert.equal(referral.referredCustomerId, `${BIZ}_9123456789`);
    assert.equal(referral.referredVehicleId, `${BIZ}_TN02CD5678`);

    assert.deepEqual(await get("invoices/inv1"), {
      businessId: BIZ,
      customerId: `${BIZ}_9123456789`,
      vehicleId: `${BIZ}_TN02CD5678`,
    });
    assert.equal((await get("offerEntitlements/ent1")).referralId, `${BIZ}_9123456789`);
    assert.equal((await get("offerRedemptions/ent1_inv1")).vehicleId, `${BIZ}_TN01AB1234`);
    assert.equal((await get("loyaltyTransactions/inv1")).customerId, `${BIZ}_9876543210`);

    // Another business's data is untouched.
    assert.ok((await db.doc("customers/9000000000").get()).exists);
  });

  it("stops without deleting when an old doc changed after an earlier partial run", async () => {
    // Simulate: a run copied this customer, then the old app updated the old doc before deletion.
    await db.doc(`customers/${BIZ}_9555555555`).set({ businessId: BIZ, name: "Arun", mobile: "9555555555", loyaltyPoints: 10 });
    await db.doc("customers/9555555555").set({ businessId: BIZ, name: "Arun", mobile: "9555555555", loyaltyPoints: 25 });
    assert.throws(() => run("--apply"));
    assert.ok((await db.doc("customers/9555555555").get()).exists);
    assert.equal((await db.doc(`customers/${BIZ}_9555555555`).get()).data().loyaltyPoints, 10);
    // Reconciled by hand: newer value kept on the new id, old doc removed.
    await db.doc(`customers/${BIZ}_9555555555`).update({ loyaltyPoints: 25 });
    await db.doc("customers/9555555555").delete();
  });

  it("deletes an old doc whose copy already matches", async () => {
    await db.doc(`customers/${BIZ}_9444444444`).set({ businessId: BIZ, name: "Meena", mobile: "9444444444" });
    await db.doc("customers/9444444444").set({ businessId: BIZ, name: "Meena", mobile: "9444444444" });
    run("--apply");
    assert.equal((await db.doc("customers/9444444444").get()).exists, false);
  });

  it("is safe to run again", async () => {
    const out = run("--apply");
    assert.ok(!out.includes("copied"));
    assert.equal((await db.doc(`invoices/inv1`).get()).data().customerId, `${BIZ}_9123456789`);
  });
});
