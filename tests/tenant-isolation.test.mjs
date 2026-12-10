// Security-rules tests: one business must never read, claim or overwrite another business's data.
// Run with `npm test` (starts the Firestore emulator; needs Java).
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";

import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

let env;

const A = "bizA";
const B = "bizB";

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-detaildesk",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "businesses", A), { name: "Garage A" });
    await setDoc(doc(db, "businesses", B), { name: "Garage B" });
    await setDoc(doc(db, "users", "adminA"), { businessId: A, role: "admin", active: true, name: "A" });
    await setDoc(doc(db, "users", "billingA"), { businessId: A, role: "billing", active: true, name: "A2" });
    await setDoc(doc(db, "users", "adminB"), { businessId: B, role: "admin", active: true, name: "B" });
    await setDoc(doc(db, "items", "itemA"), { businessId: A, name: "Car wash", price: 500, active: true });
    await setDoc(doc(db, "expenses", "expA"), { businessId: A, amount: 100 });
    await setDoc(doc(db, "customers", `${A}_9876543210`), {
      businessId: A,
      name: "Ravi",
      mobile: "9876543210",
      createdAt: 1,
    });
    await setDoc(doc(db, "vehicles", `${A}_TN01AB1234`), {
      businessId: A,
      customerId: `${A}_9876543210`,
      plate: "TN01AB1234",
      createdAt: 1,
    });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();

describe("services list", () => {
  it("is readable by its own business", async () => {
    await assertSucceeds(getDoc(doc(as("billingA"), "items", "itemA")));
  });
  it("is not readable by another business", async () => {
    await assertFails(getDoc(doc(as("adminB"), "items", "itemA")));
  });
  it("can't be taken over by another business", async () => {
    await assertFails(updateDoc(doc(as("adminB"), "items", "itemA"), { businessId: B, price: 1 }));
  });
});

describe("customers", () => {
  it("are not readable by another business", async () => {
    await assertFails(getDoc(doc(as("adminB"), "customers", `${A}_9876543210`)));
  });
  it("can be created by a second business for the same mobile under its own id", async () => {
    await assertSucceeds(
      setDoc(doc(as("adminB"), "customers", `${B}_9876543210`), {
        businessId: B,
        name: "Ravi",
        mobile: "9876543210",
        createdAt: 2,
      }),
    );
  });
  it("can't be created under another business's id", async () => {
    await assertFails(
      setDoc(doc(as("adminB"), "customers", `${A}_9000000000`), {
        businessId: B,
        name: "X",
        mobile: "9000000000",
        createdAt: 2,
      }),
    );
  });
  it("can't be created under a bare mobile number id", async () => {
    await assertFails(
      setDoc(doc(as("adminB"), "customers", "9000000000"), {
        businessId: B,
        name: "X",
        mobile: "9000000000",
        createdAt: 2,
      }),
    );
  });
  it("can't be overwritten by another business", async () => {
    await assertFails(
      setDoc(doc(as("adminB"), "customers", `${A}_9876543210`), {
        businessId: B,
        name: "Hijacked",
        mobile: "9876543210",
        createdAt: 2,
      }),
    );
  });
  it("a first-time customer lookup in your own business is allowed", async () => {
    await assertSucceeds(getDoc(doc(as("adminB"), "customers", `${B}_9111111111`)));
  });
});

describe("vehicles", () => {
  it("are not readable by another business", async () => {
    await assertFails(getDoc(doc(as("adminB"), "vehicles", `${A}_TN01AB1234`)));
  });
  it("can't be created under another business's id", async () => {
    await assertFails(
      setDoc(doc(as("adminB"), "vehicles", `${A}_KA05XY9999`), {
        businessId: B,
        customerId: `${B}_9876543210`,
        plate: "KA05XY9999",
        createdAt: 2,
      }),
    );
  });
  it("can be created by a second business for the same plate under its own id", async () => {
    await assertSucceeds(
      setDoc(doc(as("adminB"), "vehicles", `${B}_TN01AB1234`), {
        businessId: B,
        customerId: `${B}_9876543210`,
        plate: "TN01AB1234",
        createdAt: 2,
      }),
    );
  });
});

describe("staff and expenses", () => {
  it("another business's admin can't move a user into their business", async () => {
    await assertFails(
      setDoc(doc(as("adminB"), "users", "adminA"), { businessId: B, role: "billing", active: false, name: "A" }),
    );
  });
  it("another business's admin can't read a user", async () => {
    await assertFails(getDoc(doc(as("adminB"), "users", "adminA")));
  });
  it("another business can't take over an expense", async () => {
    await assertFails(updateDoc(doc(as("adminB"), "expenses", "expA"), { businessId: B, amount: 0 }));
  });
  it("another business can't read an expense", async () => {
    await assertFails(getDoc(doc(as("adminB"), "expenses", "expA")));
  });
});
