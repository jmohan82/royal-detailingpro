# DetailDesk

Billing, customer history, prepaid passes, loyalty points, refer-a-friend, service reminders and reports for car detailing studios. One app serves many businesses (multi-tenant): every record carries a `businessId`, and Firestore security rules keep each business's data separate.

Built with Next.js (static export), Firebase Auth, Firestore and Firebase Hosting.

## Plans and add-ons

Each business has a `subscriptions/{businessId}` doc that only the server (Admin SDK) can write:

- `status`: `trial`, `active`, `past_due` (grace period) or `suspended`. New bills need a live plan.
- `modules`: paid add-ons, each on or off: `offers`, `loyalty`, `referrals`, `reminders`, `reports`, `extraStaff`.
- `staffLimit`: active logins allowed (base plan: 2).

The base plan (billing, customers, services, dashboard, expenses, settings) is always on.

## Setup

1. Create a Firebase project for DetailDesk. Enable **Authentication → Email/Password** and **Firestore** (region `asia-south1`).
2. The project is `detailingdeskpro`: its web config is in `.env.production` (used by `npm run build`) and its id in `.firebaserc`. For `npm run dev`, copy `.env.production` to `.env.local`.
3. Install and run:
   ```bash
   npm install
   npm run dev
   ```
4. Deploy rules and the app:
   ```bash
   npm run build
   npx firebase deploy
   ```

## Owner scripts

These use the Admin SDK. Download a service-account key (Project settings → Service accounts → Generate new private key), keep it out of git, and set `GOOGLE_APPLICATION_CREDENTIALS` to its path.

| Task | Command |
| --- | --- |
| Add a business with its owner login and a 14-day trial | `node scripts/create-business.mjs --project <id> --name "Sparkle Car Spa" --owner-name "Ravi" --owner-email ravi@example.com [--all]` |
| Show or change a business's plan | `node scripts/set-subscription.mjs --project <id> --business <businessId> --status active --on loyalty,reports --staff 5` |
| Move pre-multi-tenant data to business-scoped ids (old single-business databases only) | `node scripts/migrate-tenant-ids.mjs --project <id> --business <businessId> [--apply]` |

## Tests

```bash
npm test
```

This starts the Firestore and Auth emulators (Java required) and runs the security-rule and script tests in `tests/`.
