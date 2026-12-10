// Sets a business's plan and add-ons (subscriptions/{businessId}). This is the owner's control panel
// until the super-admin screen exists. Only the Admin SDK can write subscriptions.
//
//   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/set-subscription.mjs --project <id> --business <id> [options]
//
// Options (any mix; unspecified fields keep their current value):
//   --show                   print the current plan and exit
//   --status <s>             trial | active | past_due | suspended
//   --trial-days <n>         start or extend a trial: status trial, ends n days from now
//   --paid-until <date>      currentPeriodEnd, e.g. 2027-01-10
//   --on a,b                 switch add-ons on  (offers, loyalty, referrals, reminders, reports, extraStaff)
//   --off a,b                switch add-ons off
//   --all                    switch every add-on on
//   --staff <n>              most active staff logins
//
// Example, Royal Wheels with everything:  --status active --all --staff 10
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const MODULES = ["offers", "loyalty", "referrals", "reminders", "reports", "extraStaff"];
const STATUSES = ["trial", "active", "past_due", "suspended"];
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
const businessId = arg("--business");
if (!projectId || !businessId) fail("Usage: node scripts/set-subscription.mjs --project <id> --business <id> [options]");

initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore();
const ref = db.collection("subscriptions").doc(businessId);

const business = await db.collection("businesses").doc(businessId).get();
if (!business.exists) fail(`No business with id ${businessId}.`);

const current = (await ref.get()).data();
if (args.includes("--show")) {
  console.log(current ?? "No subscription (base plan only, can't save bills).");
  process.exit(0);
}

const next = {
  status: current?.status ?? "trial",
  modules: { ...(current?.modules ?? {}) },
  staffLimit: current?.staffLimit ?? BASE_STAFF_LIMIT,
  ...(current?.trialEndsAt ? { trialEndsAt: current.trialEndsAt } : {}),
  ...(current?.currentPeriodEnd ? { currentPeriodEnd: current.currentPeriodEnd } : {}),
};

const status = arg("--status");
if (status) {
  if (!STATUSES.includes(status)) fail(`--status must be one of ${STATUSES.join(", ")}.`);
  next.status = status;
}
const trialDays = arg("--trial-days");
if (trialDays) {
  next.status = "trial";
  next.trialEndsAt = Date.now() + Number(trialDays) * 86_400_000;
}
const paidUntil = arg("--paid-until");
if (paidUntil) {
  const ms = Date.parse(`${paidUntil}T23:59:59+05:30`);
  if (Number.isNaN(ms)) fail("--paid-until must be a date like 2027-01-10.");
  next.currentPeriodEnd = ms;
}
const list = (name) => (arg(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
for (const name of [...list("--on"), ...list("--off")]) {
  if (!MODULES.includes(name)) fail(`Unknown add-on "${name}". Add-ons: ${MODULES.join(", ")}.`);
}
if (args.includes("--all")) for (const name of MODULES) next.modules[name] = true;
for (const name of list("--on")) next.modules[name] = true;
for (const name of list("--off")) next.modules[name] = false;
const staff = arg("--staff");
if (staff) {
  if (!/^\d+$/.test(staff) || Number(staff) < 1) fail("--staff must be a whole number, 1 or more.");
  next.staffLimit = Number(staff);
}
if (next.status === "trial" && !next.trialEndsAt) fail("A trial needs --trial-days.");

next.updatedAt = Date.now();
await ref.set(next);
console.log(`Saved subscriptions/${businessId}:`, next);
