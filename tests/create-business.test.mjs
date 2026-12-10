// Runs scripts/create-business.mjs against the Firestore and Auth emulators.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";

import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT = "demo-detaildesk-create";
const app = initializeApp({ projectId: PROJECT }, "create-business-test");
const db = getFirestore(app);
const auth = getAuth(app);

const run = (...extra) =>
  execFileSync(
    "node",
    [
      "scripts/create-business.mjs",
      "--project",
      PROJECT,
      "--name",
      "Sparkle Car Spa",
      "--owner-name",
      "Ravi Kumar",
      "--owner-email",
      "ravi@example.com",
      ...extra,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );

describe("create-business", () => {
  it("creates the business, the owner's admin login and a trial", async () => {
    const out = run("--password", "secret123", "--all");
    const businessId = out.match(/business id:\s+(\S+)/)[1];

    const owner = await auth.getUserByEmail("ravi@example.com");
    const profile = (await db.doc(`users/${owner.uid}`).get()).data();
    assert.deepEqual(profile, {
      businessId,
      name: "Ravi Kumar",
      email: "ravi@example.com",
      role: "admin",
      active: true,
    });
    assert.equal((await db.doc(`businesses/${businessId}`).get()).data().name, "Sparkle Car Spa");

    const subscription = (await db.doc(`subscriptions/${businessId}`).get()).data();
    assert.equal(subscription.status, "trial");
    assert.ok(subscription.trialEndsAt > Date.now() + 13 * 86_400_000);
    assert.equal(subscription.modules.loyalty, true);
    assert.match(businessId, /^[A-Za-z0-9]+$/);
  });

  it("refuses an email that already has a login", () => {
    assert.throws(() => run());
  });
});
