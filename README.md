# JY Finance Dashboard — Jesus Youth Germany

A private, browser-based stewardship & financial administration portal built for **Jesus Youth Germany** on React 19, TypeScript, Vite, Tailwind CSS v4, and Firebase (Authentication + Firestore on the Spark no-cost tier).

---

## Key Capabilities & Domain Rules

- **EUR & German Locale (`de-DE`)**: All monetary amounts are stored as positive integer minor units (`amountMinor` in EUR cents) paired with `type: "income" | "expense"`, formatted as `1.234,56 €` with `DD.MM.YYYY` dates.
- **Logical Programme Accounting**: Programmes are calculated reporting views (`Allocated Income − Allocated Expenses`), **not** separate bank accounts. Split allocations across multiple active programmes are validated so totals never exceed 100% of a bank transaction.
- **Accurate Bank Balance Display**: The dashboard never labels the sum of imported rows as an actual bank balance unless backed by either a statement-reported closing balance (`bank_reported`) or a verified opening balance plus subsequent transactions (`calculated`). Otherwise, it displays `Unverified` with an explicit warning.
- **Browser-Local PDF Statement Import**: Volksbank Germany PDF statements are parsed entirely inside the browser using `pdfjs-dist`—raw statement files are never uploaded to external servers or stored in cloud storage. Deterministic fingerprints (`transactionFingerprints`) prevent duplicate imports.
- **9 Screens & Strict RBAC**:
  - `admin`: Full operational access + User Management + Organisation Settings.
  - `finance_manager`: Statement import, manual/metadata transaction edits, programmes, allocations, reports, and audit logs.
  - `finance_viewer`: Strictly read-only access to Overview, Transactions, Programmes, and Reports (Excel `.xlsx` & PDF exports); Audit Logs, User Management, and Settings edits are hidden/blocked.
- **Interactive Demo Sandbox**: Accessible from the Sign-In screen (`DEMO DATA` banner) using synthetic in-memory data with zero writes to Firestore or `localStorage`.

---

## Firebase & Auth Setup (Spark No-Cost Tier)

1. **Firebase Project Config**: `firebase-applet-config.json` contains the public Firebase Web SDK configuration for project `digital-method-t7jcg` (database ID: `ai-studio-1759ee3c-08f6-4810-8967-d43faca395ee`).
2. **Enable Email/Password Sign-In**:
   - Open the Firebase Console → **Authentication → Sign-in method**.
   - Enable **Email/Password** (leave Google Sign-In enabled if used by team members).
   - Ensure public sign-up flows remain disabled in the app UI; access is gated by Firestore `userInvites/{email}` and `users/{uid}` rules.
3. **Bootstrap Administrator**:
   - First sign-in by verified email `ajithelengical@gmail.com` is permitted by `firestore.rules` to create the initial `admin` profile in `users/{uid}`.
4. **Provisioning Additional Team Members (No Paid Cloud Functions)**:
   - An Administrator creates an invite record in **User Management** (`userInvites/{emailLower}` with assigned role).
   - The Administrator also provisions the login account in **Firebase Console → Authentication → Users** (or the invited user signs in with a verified Google account matching the invite email).
   - Verified email status (`email_verified == true`) is required by `firestore.rules`.

---

## Firestore Collections & Rules

Schema definitions live in `firebase-blueprint.json`, composite indexes in `firestore.indexes.json`, and security rules in `firestore.rules`:

- `users/{uid}` — Role and activation profile (non-admins cannot elevate roles or alter `active`; admins manage users).
- `userInvites/{email}` — Admin-issued invite allowlist.
- `programmes/{id}` — Ministry/programme definitions (`active` / `archived`).
- `transactions/{id}` — Imported and manual EUR ledger entries (`amountMinor > 0`, `type`, `externalFingerprint`, `allocationStatus`).
- `transactionFingerprints/{fingerprint}` — Atomic deduplication registry verified via `existsAfter(...)` on batch creation.
- `allocations/{id}` — Per-programme split records referencing active programmes.
- `importBatches/{id}` — Import summary metadata (no raw statement files stored).
- `auditLogs/{id}` — Append-only event history (`update` and `delete` denied in rules).
- `settings/{docId}` — Organisation configuration (`reportingYear`, `datePolicy`, `openingBalanceMinor`, `csvDelimiterPreference`).

---

## Local Development & Verification

```bash
npm install
npm test                  # Run Vitest unit tests (calculations, parsing, RBAC)
npx eslint firestore.rules # Lint Firestore security rules
npm run lint              # TypeScript type-check (tsc --noEmit)
npm run build             # Production Vite build
```

---

## Automated Deployment (GitHub Pages + `finance.jesusyouth.de`)

Pushes to `main` automatically run type-checks, tests, `npm run build`, and deploy `dist/` (including `public/CNAME`) to **GitHub Pages** via `.github/workflows/deploy-pages.yml` while continuing to use Firebase project `digital-method-t7jcg` for Authentication and Firestore:

1. **Enable GitHub Pages**: In your GitHub repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. (Note: GitHub Free requires the repository to be Public for GitHub Pages; private repositories require GitHub Pro/Team/Enterprise.)
2. **Custom Domain & DNS**: Under **Settings → Pages → Custom domain**, enter `finance.jesusyouth.de` (and check **Enforce HTTPS** once DNS verifies), then add a `CNAME` DNS record at `jesusyouth.de` pointing `finance` to `<your-github-username>.github.io`.
3. **Authorized Auth Domain**: In the **Firebase Console** for `digital-method-t7jcg`, open **Authentication → Settings → Authorized domains** and add `finance.jesusyouth.de` so Google Sign-In works on your custom URL.

---

## Privacy, GDPR & Client-Only Limitations

- **Minimal Data Retention**: Only structured transaction metadata, allocations, and import summaries are saved in Firestore. Raw PDF bank statements remain in browser memory during preview and are discarded afterward.
- **No `localStorage` Financial Data**: Only the non-sensitive UI theme preference (`jy-theme`) is stored in `localStorage`.
- **No AI Transmission**: No financial records are sent to any LLM or third-party AI service.
- **Client-Only Spark-Tier Caveats**:
  - `auditLogs` are written atomically in client `writeBatch` operations rather than trusted Cloud Function triggers; `firestore.rules` guarantees existing log documents cannot be edited or deleted, though a user with write permissions modifying client code could omit optional log writes.
  - Because Firebase Admin SDK is unavailable in a pure client Spark app, creating or resetting Firebase Authentication credentials for invited users is performed in Firebase Console or via Firebase password reset emails.
