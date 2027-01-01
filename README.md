# Harvester Agency Management System

Mobile-first management app for a harvesting agency owner. It tracks completed harvesting jobs, farmer dues, WhatsApp reminders, machine owner settlements (with expense deductions) and machine expenses.

**Stack:** React + Vite + Bootstrap 5 + Day.js (client) · Node.js + Express + MongoDB/Mongoose (server) · JWT + bcrypt auth · WhatsApp Click-to-Chat · Google Sheets (daily activity log, optional).

## Features

- **Login** with phone number and password (JWT bearer token, bcrypt hash, logout revokes the token).
- **Dashboard**: amount to collect from farmers, amount to pay machine owners, agency profit, quick actions, pending farmer payments and recent harvest records.
- **Mobile navigation**: bottom tab bar (Home, Records, Add, Dues, More) with a slide-in menu for all pages. Tables are replaced by tap-friendly cards. Forms use large touch targets, number keypads and bottom-sheet dialogs.
- **Farmers**: search, active/archived switch, billed/collected/pending totals, farmer cards, profile page with call, WhatsApp, harvest history and payment history, soft archive/restore.
- **Machines**: agency-owned and rented harvesters, owner details, default pricing, availability (`AVAILABLE`, `IN_USE`, `MAINTENANCE`), summary per machine.
- **Add Harvest Record**: completed-only entry with existing or new farmer, harvest date **and time**, auto-calculated farmer and machine totals, live bill summary, sticky **Save** and **Save & WhatsApp** buttons. WhatsApp opens `wa.me` with the bill details filled in.
- **Date and time**: harvest date/time, farmer payments, owner payouts, expenses, WhatsApp logs and history entries show both date and time (e.g., `19 Dec 2026, 07:15 PM`). Forms use date + time pickers.
- **Harvest Records**: `#HR001` style codes, search and filters (payment status, record status), detail page with payment ledger, WhatsApp history, edit and close.
- **Pending Payments**: open records with pending money, **search by farmer name or phone number**, days since harvest, inline payment entry and reusable WhatsApp reminder.
- **Settlements**: per-machine owner ledger: Gross Machine Amount → Less: itemized expenses → Net Payable → Paid → Pending. Partial or full owner payouts. Agency-owned machines have no owner payout.
- **Machine Expenses**: diesel, repairs, maintenance, transport, driver, other; optional receipt URL; soft archive recalculates settlements.
- **Google Sheet activity log**: every day the server sends that day's harvest activity to a Google Sheet (see below).
- **Theme**: purple and amber palette with rounded cards, light background, system sans-serif text and a dark purple sidebar/menu.

Reports are removed. The app does not include a reports page or a reports API.

## Core rules implemented

- Harvest work is entered only after completion. There is no booking workflow.
- `paymentStatus` (`UNPAID` / `PARTIAL` / `PAID`) and `recordStatus` (`OPEN` / `CLOSED`) are separate. A fully paid record stays open until it is closed.
- Closing with a pending balance requires `writeOff: true` and sets `closeReason: "WRITTEN_OFF"`. Closing with zero pending sets `"SETTLED"`.
- Every WhatsApp click logs an immutable snapshot (`LINK_OPENED`, `openedAt`) with the live balances and returns a fresh `wa.me` URL. Reminders stay enabled on every open record.
- Farmer payments require an `idempotencyKey`; a repeated key returns the original payment and never double-charges. Payment and WhatsApp history entries are never edited or deleted.
- Closed records reject edits, payments and reminders.
- Rented machine: `netPayable = grossMachineAmount − expenses`, `pending = netPayable − paid`, agency profit = farmer bill − gross machine amount.
- Agency-owned machine: `totalMachineAmount = 0`; its expenses reduce agency profit directly.
- Farmers and expenses are archived (`isArchived: true`), not deleted.

## Run locally

```bash
# 1. API
cd server
npm install
npm start          # http://127.0.0.1:5000

# 2. Client (new terminal)
cd client
npm install
npm run dev        # http://127.0.0.1:5173
```

Set `ADMIN_PHONE` and `ADMIN_PASSWORD` in `server/.env` before starting with an empty database. The server will not create an initial administrator unless both are configured; existing accounts remain available if these variables are unset.

On first start, with both credentials configured, the server creates only the admin account. No demo data is created.

## Multiple admins

Each admin has a private workspace. Farmers, machines, harvest records, expenses, payments, settlements and the activity log of one admin are not visible to another admin. Record codes start again for each admin (`HR001`, `HR002`, ...).

Create another admin from the `server` folder:

```bash
node src/addAdmin.js "Second Admin" "9876500009" "UseAStrongPassword"
```

The `ADMIN_PHONE` and `ADMIN_PASSWORD` in `.env` create only the first admin. Choose a unique phone number and a strong password, and do not commit the `.env` file. To remove an admin, delete the user in the `users` collection.

## Super admin portal

The super admin can see and change the data of every admin. Use it when a user asks you to fix, update or hard delete something.

- Open `/superadmin/login` (or tap **Super admin login** on the login page).
- **Users:** list every admin, create an admin, change name, phone, password or role, and delete an admin. A delete is blocked while the admin still has data. Turn on **Also delete all data** to remove the account and its data together.
- **All data:** find one record of any admin, then edit it or delete it permanently.
- **Admin data page:** open one admin to work on that admin's farmers, machines, harvest records, expenses, payments and settlements.

Edits keep the numbers correct: totals, farmer balances, payment status and owner settlements are recalculated. Hard deletes also remove the related records (for example, deleting a farmer removes its harvest records and payments).

The first account is the super admin. If the app already has admins, promote your account once:

```bash
cd server && npm run make-superadmin -- 9876500009
```

If no super admin exists, the server also promotes the `ADMIN_PHONE` account at start.

Data created before this change is assigned to the first admin. Run the one-time migration after you update an existing database:

```bash
cd server && npm run migrate-owners
```

**Database:** set `MONGODB_URI` in `server/.env` to a local MongoDB or MongoDB Atlas cluster. Use a single slash before the database name, for example `mongodb+srv://user:pass@cluster.mongodb.net/harvester_agency`. The server also corrects an extra slash or a missing database name automatically. If MongoDB is unreachable and `ALLOW_MEMORY_DB=true`, the server starts a temporary in-memory MongoDB (data is lost when the server stops) — meant for local dev only. In production (`NODE_ENV=production`) the fallback is off by default.

Useful commands:

```bash
cd server && npm run reset-data    # delete all data, keep admin logins
cd server && npm run migrate-owners  # one-time: give old data an owner (first admin)
cd server && npm run sync-sheet    # send today's activity to the Google Sheet now
cd server && npm run sync-sheet -- 2026-12-19 --force   # re-send all rows of a date (adds duplicates)
cd client && npm run build         # production build into client/dist
```

## WhatsApp flow

1. Admin taps **Save & WhatsApp** on a new record, or **WhatsApp / Remind** on an open record.
2. `POST /api/harvest-records/:id/whatsapp` reads live balances, builds the message, appends a snapshot and returns `https://wa.me/<91xxxxxxxxxx>?text=...`.
3. The browser opens that link in a new tab. The admin presses **Send** inside WhatsApp. The log records "Link opened" — not confirmed delivery.

Example message (partial payment):

```
Hello Ramesh Pawar,
Harvesting completed on 19 Dec 2026, 03:45 PM for 4.5 acre(s) with Soybean King 02.
Your harvesting amount is ₹9,000. You have paid ₹4,000. Remaining amount: ₹5,000. Kindly pay the balance.
```

The farmer message has no record number. It shows the harvest date and time.

## Google Sheet daily activity log

Every day after `SHEET_SYNC_HOUR` (server local time, default `22` = 10 PM), the server appends that day's new harvest records of each admin to a Google Sheet. On Vercel, the cron job `server/src/routes/cron.js` does this once a day instead (see Deployment notes). Columns: **Date & Time, Farmer Name, Phone, Acres, Amount, Machine Name**.

The webhook URL and secret are set once in `server/.env`, so all admins send rows to the same sheet. Each admin's sent records are tracked separately. To use a different sheet for each admin, add a per-admin webhook setting.

The server remembers each record it has sent, so it adds only new rows. A record added after the daily run is sent on the next check (within about one minute). If the webhook fails, the rows are retried. A day with no records adds no rows. The reply of the webhook is checked, so a wrong secret marks the sync as FAILED.

**Setup:**

1. Create a Google Sheet. Open **Extensions → Apps Script** and paste:

   ```javascript
   function doPost(e) {
     const data = JSON.parse(e.postData.contents);
     const secret = 'change-me'; // must match GOOGLE_SHEET_WEBHOOK_SECRET
     if (secret && data.secret !== secret) {
       return ContentService.createTextOutput('bad secret');
     }
     const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
     if (sheet.getLastRow() === 0) {
       sheet.appendRow(['Date & Time', 'Farmer Name', 'Phone', 'Acres', 'Amount', 'Machine Name']);
     }
     (data.rows || []).forEach(function (row) { sheet.appendRow(row); });
     return ContentService.createTextOutput('ok');
   }
   ```

2. Click **Deploy → New deployment → Web app**. Set *Execute as: Me* and *Who has access: Anyone*. Deploy and copy the Web app URL.
3. Add these lines to `server/.env` and restart the server:

   ```bash
   GOOGLE_SHEET_WEBHOOK_URL=https://script.google.com/macros/s/XXXX/exec
   GOOGLE_SHEET_WEBHOOK_SECRET=change-me
   SHEET_SYNC_HOUR=22
   ```

4. Test it now with `cd server && npm run sync-sheet` (or `POST /api/activity-log/sync`).

If `GOOGLE_SHEET_WEBHOOK_URL` is not set, the daily job stays off and the rest of the app works as usual.

## API reference

All routes except `POST /api/auth/login` need `Authorization: Bearer <JWT>`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/login` | Login with phone and password |
| GET | `/api/auth/me` | Current admin profile |
| POST | `/api/auth/logout` | Revoke current token |
| GET | `/api/superadmin/overview` | Super admin: totals and every admin with data counts |
| GET | `/api/superadmin/users` | Super admin: list admins |
| POST | `/api/superadmin/users` | Super admin: create an admin |
| PATCH | `/api/superadmin/users/:id` | Super admin: update name, phone, password or role |
| DELETE | `/api/superadmin/users/:id?purge=true` | Super admin: delete an admin (and its data with `purge`) |
| POST | `/api/superadmin/users/:id/purge` | Super admin: delete all data of one admin |
| GET | `/api/superadmin/users/:id/data?type=` | Super admin: list one admin's records |
| GET | `/api/superadmin/data?type=&owner=&q=` | Super admin: list records of all admins |
| PATCH | `/api/superadmin/data/:type/:id` | Super admin: edit any record |
| DELETE | `/api/superadmin/data/:type/:id?force=true` | Super admin: hard delete any record |
| GET | `/api/dashboard/summary` | Dashboard totals, pending dues and recent records |
| GET | `/api/farmers?search=&archived=` | List farmers |
| GET | `/api/farmers/:id` | Farmer profile, rollups, harvest history, payments |
| POST | `/api/farmers` | Add farmer |
| PUT | `/api/farmers/:id` | Update / restore farmer |
| DELETE | `/api/farmers/:id` | Archive farmer |
| GET | `/api/machines?search=&archived=&ownership=` | List machines |
| GET | `/api/machines/:id` | Machine details |
| POST | `/api/machines` | Add machine |
| PUT | `/api/machines/:id` | Update / restore machine |
| DELETE | `/api/machines/:id` | Archive machine |
| PATCH | `/api/machines/:id/status` | Update availability |
| GET | `/api/machines/:id/summary` | Jobs, acres, gross, expenses, net, paid, pending |
| GET | `/api/machines/:id/settlements` | Payout history ledger for a machine |
| GET | `/api/harvest-records?paymentStatus=&recordStatus=&farmerId=&machineId=&q=&from=&to=` | List records |
| POST | `/api/harvest-records` | Create completed record (`farmerId` or `newFarmer`) |
| GET | `/api/harvest-records/:id` | Record details + payments |
| PUT | `/api/harvest-records/:id` | Edit record (open records only) |
| PATCH | `/api/harvest-records/:id/close` | Close (`SETTLED` or `{ writeOff: true }`) |
| GET | `/api/harvest-records/pending-payments` | Open records with pending > 0 + days since harvest |
| GET | `/api/harvest-records/:id/payments` | Payment history |
| POST | `/api/harvest-records/:id/payments` | Record payment (`idempotencyKey` required) |
| POST | `/api/harvest-records/:id/whatsapp` | Log snapshot + return `whatsappUrl` |
| GET | `/api/harvest-records/:id/whatsapp-history` | Reminder history (newest first) |
| GET | `/api/machine-settlements` | Owner settlements list |
| GET | `/api/machine-settlements/:id` | Settlement + itemized expenses + records |
| POST | `/api/machine-settlements/:id/payments` | Record owner payout |
| GET | `/api/expenses?machineId=&category=&from=&to=&archived=` | List machine expenses |
| POST | `/api/expenses` | Add expense (settlement recalculated) |
| PUT | `/api/expenses/:id` | Edit expense |
| DELETE | `/api/expenses/:id` | Archive expense (settlement recalculated) |
| GET | `/api/activity-log/status` | Google Sheet sync setup and last 14 days |
| POST | `/api/activity-log/sync` | Send a day's activity now (`{ "date": "YYYY-MM-DD", "force": false }`) |

## Project structure

```
server/
  src/
    config/db.js          MongoDB connection (+ dev in-memory fallback)
    models/               User, Farmer, Machine, HarvestRecord, FarmerPayment, MachineSettlement, Expense, SheetSync
    middleware/auth.js    JWT middleware, async handler, HttpError
    utils/helpers.js      totals, WhatsApp message (date + time), rollups, settlement sync
    services/             activitySheet.js (daily Google Sheet sync + scheduler)
    routes/               auth, dashboard, farmers, machines, harvestRecords, settlements, expenses, activityLog, cron, superadmin
    ensureAdmin.js        create the first admin account from .env (no demo data)
    makeSuperAdmin.js     promote an account to super admin (npm run make-superadmin)
    resetData.js          delete all data, keep admin logins (npm run reset-data)
    migrateOwners.js      one-time owner migration for old data (npm run migrate-owners)
    addAdmin.js           create another admin user
    syncSheet.js          manual Google Sheet sync (npm run sync-sheet)
    index.js              local Express server (app.listen)
    app.js                Express app (routes + error handler), used by index.js and Vercel
client/
  src/
    pages/                Login, Dashboard, Farmers, FarmerDetail, Machines, AddHarvestRecord,
                          HarvestRecords, HarvestRecordDetail, PendingPayments, MachineSettlements,
                          SettlementDetail, MachineExpenses
    components/           Layout (sidebar + mobile bottom nav), Common (Modal, alerts, pills)
    api.js, auth.jsx, utils.js, styles.css
vercel.json               Vercel services config (client + server), routing and cron
package.json              root scripts
```

## Deployment notes

### Vercel (client and server together)

Import the repo root in Vercel. `vercel.json` defines two Vercel Services: `client` (Vite) and `server` (Express, entry `server/src/app.js`). Vercel sends `/api/*` to the server service and all other paths to the client service. You do not need to change the build settings.

If the project already exists, set the framework preset to **Services** in **Settings → Build and Deployment**. New imports pick it automatically.

Set these environment variables in Vercel → Settings → Environment Variables:

| Name | Value |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | long random string |
| `JWT_EXPIRES_IN` | `7d` (optional) |
| `ADMIN_NAME`, `ADMIN_PHONE`, `ADMIN_PASSWORD` | first admin account |
| `ALLOW_MEMORY_DB` | `false` |
| `CRON_SECRET` | long random string (protects the cron URL) |
| `GOOGLE_SHEET_WEBHOOK_URL`, `GOOGLE_SHEET_WEBHOOK_SECRET`, `SHEET_SYNC_HOUR` | only for the daily Sheet log |

The client calls `/api` on the same domain, so `VITE_API_URL`, `CLIENT_ORIGIN` and service bindings are not needed. The client does not call the server by an internal URL.

**Daily Sheet sync:** `vercel.json` has a cron for `/api/cron/sheet` at `30 16 * * *` (UTC), which is 10:00 PM in India. Change the schedule if you need another time. Hobby plan allows one cron run per day. `SHEET_SYNC_HOUR` is used only by the local server timer.

**Limits to know:** Vercel runs the server as a function that starts per request (cold start). Logout revocation is kept in memory (`server/src/utils/tokenStore.js`), so on Vercel a logged-out token can stay valid until it expires (7 days). Set a smaller `JWT_EXPIRES_IN` if you want shorter sessions.

### Local

- API: root `server`, `npm start`.
- Client: root `client`, `npm run dev` (proxies `/api` to `http://127.0.0.1:5000`).
