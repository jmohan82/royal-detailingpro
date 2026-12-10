// Creates a new business (garage) with its owner's login and a free trial. Until the sign-up page
// exists, this is how a new DetailDesk customer is set up.
//
//   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/create-business.mjs --project <id> \
//     --name "Sparkle Car Spa" --owner-name "Ravi Kumar" --owner-email ravi@example.com \
//     [--password <temporary password>] [--trial-days 14] [--all]
//
// --all switches every add-on on for the trial (otherwise base plan only; add more with
// set-subscription.mjs). Prints the business id and the owner's temporary password.
import { randomBytes } from "node:crypto";

import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const MODULES = ["offers", "loyalty", "referrals", "reminders", "reports", "extraStaff"];
const BASE_STAFF_LIMIT = 2; // keep in step with src/lib/subscription.ts

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const projectId = arg("--project");
const name = arg("--name")?.trim();
const ownerName = arg("--owner-name")?.trim();
const ownerEmail = arg("--owner-email")?.trim().toLowerCase();
const password = arg("--password") ?? randomBytes(9).toString("base64url");
const trialDays = Number(arg("--trial-days") ?? 14);
if (!projectId || !name || !ownerName || !ownerEmail) {
  fail("Usage: node scripts/create-business.mjs --project <id> --name <business> --owner-name <name> --owner-email <email>");
}
if (password.length < 6) fail("--password must be at least 6 characters.");
if (!(trialDays > 0)) fail("--trial-days must be more than 0.");

// Against the emulators (tests) no credential is needed, and the Auth SDK would fail looking for one.
const usingEmulator = !!process.env.FIRESTORE_EMULATOR_HOST || !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
initializeApp(usingEmulator ? { projectId } : { credential: applicationDefault(), projectId });
const db = getFirestore();
const auth = getAuth();

const existing = await auth.getUserByEmail(ownerEmail).catch(() => null);
if (existing) fail(`A login with ${ownerEmail} already exists.`);

// Business ids are used in security-rule regexes, so keep them to letters and digits.
const businessRef = db.collection("businesses").doc();
const now = Date.now();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

const owner = await auth.createUser({ email: ownerEmail, password, displayName: ownerName });
try {
  const batch = db.batch();
  batch.set(businessRef, {
    name,
    address: "",
    phone: "",
    gstNumber: "",
    openingBalance: 0,
    openingBalanceDate: today,
    timezone: "Asia/Kolkata",
    updatedAt: now,
    updatedBy: owner.uid,
  });
  batch.set(db.collection("users").doc(owner.uid), {
    businessId: businessRef.id,
    name: ownerName,
    email: ownerEmail,
    role: "admin",
    active: true,
  });
  batch.set(db.collection("subscriptions").doc(businessRef.id), {
    status: "trial",
    trialEndsAt: now + trialDays * 86_400_000,
    modules: args.includes("--all") ? Object.fromEntries(MODULES.map((m) => [m, true])) : {},
    staffLimit: BASE_STAFF_LIMIT,
    updatedAt: now,
  });
  await batch.commit();
} catch (error) {
  await auth.deleteUser(owner.uid).catch(() => {});
  throw error;
}

console.log(`Created "${name}"`);
console.log(`  business id:        ${businessRef.id}`);
console.log(`  owner login:        ${ownerEmail}`);
console.log(`  temporary password: ${password}`);
console.log(`  trial ends:         ${new Date(now + trialDays * 86_400_000).toDateString()}`);
