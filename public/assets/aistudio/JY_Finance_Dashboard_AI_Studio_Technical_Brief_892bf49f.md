# JY Finance Dashboard — Technical Implementation Brief
## Coding specification for Google AI Studio

**Project:** JY Finance Dashboard  
**Organisation:** Jesus Youth Germany  
**Document purpose:** Give an AI coding assistant a clear, implementation-oriented specification for building the application.  
**Primary users:** Finance team members  
**Primary currency:** EUR (€)  
**Locale:** German financial formatting (`de-DE`)  
**Initial reporting year in examples:** 2026 (must be configurable; do not hard-code it)

---

# 1. Instructions to the AI coding assistant

Build a working finance-management web application for Jesus Youth Germany using the requirements in this document.

This is an implementation brief, not merely a visual mockup request.

## Mandatory development instructions

1. First inspect the existing project and identify its framework, files, dependencies and current implementation. Do not overwrite working code or recreate the project unnecessarily.
2. Before making large changes, provide a short implementation plan and identify any decisions that require clarification.
3. Implement the application incrementally. Keep the project runnable after each major stage.
4. Use the supplied Stitch designs and `DESIGN.md` as the visual source of truth when they are provided. Do not invent a different visual identity.
5. Preserve the Jesus Youth-inspired design direction:
   - JY Blue: `#006699`
   - JY Green: `#669933`
   - JY Orange: `#FF9933`
   - Clean neutral surfaces, accessible contrast, restrained use of accent colours.
6. Build both light and dark themes. Do not make the interface look like an event poster; it must remain a professional finance application with a warm, energetic identity.
7. Use fictional demo data only during development. Never ask the user to upload real bank statements or production financial data into the AI coding environment.
8. Do not add an external AI/Gemini API dependency. The application is a finance dashboard, not an AI chatbot. Do not create API keys or enable paid API billing.
9. Do not put credentials, Firebase service-account keys, private keys or secrets in source code, browser storage, Git or environment files committed to the repository.
10. Do not claim that a security feature is complete until its rules and tests have been implemented and verified.
11. Explain any Firebase plan limitation, security limitation or feature that would require paid infrastructure before implementing it.
12. Use small, understandable modules. Avoid unnecessary abstractions and overengineering.

If the current project already contains code, adapt it rather than replacing it. If the Stitch design files or screenshots are not available in the coding environment, ask the user to provide them; do not pretend to have inspected them.

---

# 2. Product purpose and scope

Build a private, multi-user finance dashboard for Jesus Youth Germany.

The application will help the finance team:

- Review the organisation's financial position.
- Import weekly Volksbank Germany bank statements.
- Review, validate and deduplicate imported transactions.
- Manually allocate transactions to programmes.
- Manage programmes and their financial activity.
- Produce organisation-wide and programme-specific reports.
- Export reports to Excel and PDF.
- Review a history of finance-related changes.
- Manage access for finance team members.

The source bank statement is the record of actual bank activity. Programme balances are calculated views derived from transactions allocated to programmes. **A programme is not a separate bank account.** The UI and calculations must never imply otherwise.

## Out of scope for the first release

- Direct bank API integration or automatic bank synchronisation.
- Initiating payments or transfers.
- Storing bank login credentials.
- Automatic AI categorisation or allocation.
- Sending bank statements to an external AI service.
- Public access or public registration.
- Native mobile applications.
- Paid server-side infrastructure unless the user explicitly approves it.

---

# 3. Recommended technology stack

Use the following stack unless the existing project has a sound equivalent already configured.

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React + TypeScript | Application UI |
| Build tooling | Vite | Development and production builds |
| Styling | Tailwind CSS | Utility styling |
| UI components | shadcn/ui + Radix UI | Accessible reusable components |
| Icons | Lucide | Consistent interface icons |
| Routing | React Router | Page navigation |
| Forms | React Hook Form + Zod | Form state and validation |
| Database | Firebase Firestore | Shared application data |
| Authentication | Firebase Authentication | User sign-in |
| Hosting | Firebase Hosting | Static frontend hosting |
| CSV parsing | PapaParse | Browser-side CSV import |
| PDF parsing | PDF.js | Browser-side PDF text extraction |
| Charts | Recharts | Dashboard and report charts |
| Excel export | SheetJS (`xlsx`) | `.xlsx` exports |
| PDF export | jsPDF + jsPDF-AutoTable | PDF reports |
| Date handling | date-fns | Date parsing and formatting |
| Testing | Playwright | End-to-end and UI tests |
| Unit testing | Vitest | Business logic and calculation tests |

Use stable, mutually compatible package versions. Avoid adding libraries when the existing stack already provides the required functionality.

## Cost-conscious deployment target

Target Firebase's no-cost Spark plan where the required features and quotas permit it.

- Firebase Authentication: use supported no-cost sign-in methods.
- Firestore: stay within current no-cost quotas.
- Firebase Hosting: stay within current no-cost quotas.
- Process CSV and PDF files in the browser.
- Do not use Firebase Storage for the initial release.
- Do not use Cloud Functions or other services that require a billing-enabled Blaze plan.
- Do not use a paid external API.

**Important:** Free-tier availability and quotas can change. Check current Firebase terms and quotas before deployment. Do not enable billing automatically. If a feature cannot be implemented securely within the no-cost architecture, explain the trade-off and ask for approval rather than silently introducing a paid dependency.

---

# 4. Application architecture

Use a clear separation between UI, domain logic and Firebase data access.

Suggested structure:

```text
src/
  app/
    App.tsx
    router.tsx
    providers/
  components/
    layout/
    navigation/
    common/
    data-display/
    forms/
  features/
    auth/
    dashboard/
    transactions/
    bank-import/
    programmes/
    allocations/
    reports/
    audit/
    users/
    settings/
  lib/
    firebase/
      app.ts
      auth.ts
      firestore.ts
    permissions/
    formatting/
    validation/
    exports/
  services/
    transactionService.ts
    importService.ts
    programmeService.ts
    allocationService.ts
    reportService.ts
    auditService.ts
    userService.ts
  types/
  hooks/
  utils/
  test/
```

### Architecture rules

- UI components must not contain large amounts of business logic.
- Put financial calculations in pure, independently tested functions.
- Put Firestore reads and writes in service modules.
- Validate user input at the boundary with Zod or equivalent schemas.
- Use TypeScript types for all domain entities.
- Use server timestamps for audit and record timestamps where available.
- Handle loading, empty, success and error states on every data-driven screen.
- Do not rely on hiding buttons as the only form of access control. Enforce permissions in Firestore Security Rules as well.

---

# 5. Authentication and authorisation

The application is private. There must be no public sign-up flow.

## Roles

### Administrator
- View all dashboard data.
- Import bank statements.
- Create, edit and archive programmes.
- Create and edit transactions where permitted.
- Allocate and reallocate transactions.
- View and export reports.
- View audit logs.
- Invite users and change roles.
- Manage organisation settings.

### Finance Manager
- View all financial data.
- Import bank statements.
- Review and correct imported transaction details.
- Manage programmes.
- Allocate and reallocate transactions.
- View and export reports.
- View audit logs.
- Cannot promote users to Administrator or change protected security settings.

### Finance Viewer
- Read-only access to dashboard, transactions, programmes and reports.
- Cannot import, edit, allocate, delete, invite users or change settings.
- Access to audit logs should be read-only only if explicitly allowed by the organisation's policy.

## Authentication requirements

- Use Firebase Authentication.
- Support email/password sign-in initially.
- Include login, logout and password-reset flows.
- Disable public account creation.
- Show a useful unauthorised/permission-denied screen.
- Handle expired sessions and signed-out states.
- Do not store passwords or authentication tokens manually.
- Do not trust a role value supplied by the browser.

## User provisioning and role security

For the initial no-cost deployment, an administrator may provision users through a controlled setup procedure. Do not allow users to assign themselves roles.

Document the bootstrap process clearly. A first administrator must be established through a trusted administrative process, not through an unrestricted client-side “make me admin” button.

Firestore Security Rules must verify the authenticated user's role from protected user records or another trusted mechanism. Users must not be able to modify their own role or grant themselves access.

---

# 6. Core data model

Use Firestore collections with stable document IDs. Store timestamps consistently. Use integer minor units (cents) for money calculations where practical, rather than floating-point arithmetic.

All monetary values are EUR unless the schema explicitly says otherwise.

## 6.1 `users`

```ts
type UserRole = "admin" | "finance_manager" | "finance_viewer";

interface User {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  lastLoginAt?: Timestamp;
}
```

Only authorised administrators can change roles or deactivate users. Users must not be able to change their own role.

## 6.2 `programmes`

```ts
type ProgrammeStatus = "active" | "archived";

interface Programme {
  id: string;
  name: string;
  description?: string;
  status: ProgrammeStatus;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
}
```

Programme balances should normally be calculated from allocations and transactions, not manually edited fields.

## 6.3 `transactions`

Represent a bank transaction separately from its programme allocations.

```ts
type TransactionType = "income" | "expense";
type ImportSource = "csv" | "pdf" | "manual";

interface BankTransaction {
  id: string;
  transactionDate: string;       // ISO date: YYYY-MM-DD
  bookingDate?: string;          // ISO date
  description: string;
  counterparty?: string;
  reference?: string;
  amountMinor: number;           // positive integer in cents
  type: TransactionType;
  currency: "EUR";
  source: ImportSource;
  importBatchId?: string;
  bankAccountLabel?: string;     // display label only; never credentials
  externalFingerprint: string;  // deterministic duplicate key
  allocationStatus: "unallocated" | "partially_allocated" | "allocated";
  notes?: string;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
}
```

Use a consistent sign convention: `amountMinor` is a positive magnitude; `type` determines whether it is income or expense. Do not mix positive/negative conventions across the application.

## 6.4 `allocations`

Support splitting a single bank transaction across multiple programmes.

```ts
interface Allocation {
  id: string;
  transactionId: string;
  programmeId: string;
  amountMinor: number;           // positive integer in cents
  note?: string;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
}
```

Rules:
- Total allocation for a transaction cannot exceed the transaction amount.
- A transaction is `unallocated` when allocated amount is zero.
- It is `partially_allocated` when allocated amount is greater than zero but less than the transaction amount.
- It is `allocated` when the allocated amount equals the transaction amount.
- Allocation amounts must use the same income/expense type as the parent transaction.
- Reallocation must preserve a record of the previous and new allocation state.
- Archived programmes should not be available for new allocations unless an administrator explicitly reactivates them.

## 6.5 `importBatches`

```ts
type ImportStatus =
  | "preview"
  | "validated"
  | "completed"
  | "completed_with_skips"
  | "failed";

interface ImportBatch {
  id: string;
  fileName: string;
  fileType: "csv" | "pdf";
  fileSizeBytes: number;
  fileHash: string;
  status: ImportStatus;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  importedRows: number;
  skippedRows: number;
  createdAt: Timestamp;
  createdBy: string;
  completedAt?: Timestamp;
}
```

Do not store the original statement file in Firestore. Do not store file contents in audit logs. The initial workflow should process the selected file locally in the browser and persist only the validated transaction data and import metadata needed by the application.

## 6.6 `auditLogs`

```ts
interface AuditLog {
  id: string;
  actorUid: string;
  actorDisplayName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  createdAt: Timestamp;
  correlationId?: string;
}
```

Never include passwords, authentication tokens, full bank statement contents or unnecessary personal data in audit records.

Audit records should be append-only from the application perspective. Do not offer ordinary users an edit or delete action for audit records.

**Security limitation:** A browser-only client cannot provide a fully tamper-proof audit trail against a malicious or privileged client. Firestore Rules can restrict writes and protect records, but a truly trusted audit service normally requires trusted server-side code. Clearly document this limitation. Do not claim that client-generated audit logs are tamper-proof.

## 6.7 `settings`

Store organisation-level settings such as:
- Organisation display name.
- Currency (EUR).
- Locale (`de-DE`).
- Financial year start.
- Default dashboard reporting period.

Only administrators can change protected settings.

---

# 7. Financial rules and calculations

Financial accuracy is a core requirement.

## Money handling

- Store amounts as integer cents (`amountMinor`).
- Convert to euros only for display.
- Use `Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" })` for display.
- Avoid floating-point arithmetic for totals and comparisons.
- Validate that amounts are finite, positive magnitudes and within sensible limits.
- Do not silently round imported values without showing the user how they were interpreted.

## Required calculations

### Net movement

`Net movement = Total income - Total expenses`

The date range and transaction inclusion rules must be identical for both totals.

### Programme balance

`Programme balance = Allocated income - Allocated expenses`

This is a calculated programme balance, not a separate bank balance.

### Allocation status

Derive allocation status from the sum of allocations compared with the transaction amount. Do not let users manually select a status that conflicts with the amounts.

### Bank balance

The bank balance should be represented as a bank-reported balance from the latest imported statement only if that balance is explicitly present and reliably parsed from the statement. Otherwise, show a calculated balance only when a verified opening balance and a complete set of subsequent transactions are available.

Never label the sum of imported transactions as the actual bank balance without a valid opening balance and complete statement coverage.

Display:
- Balance type (bank-reported or calculated).
- Statement/as-of date.
- Last successful import date where relevant.
- A clear warning if the balance cannot be verified.

### Reporting periods

- Every KPI, chart and report must show its date range.
- Do not compare year-to-date totals with a six-month chart without clearly labelling both periods.
- Previous-period comparisons must use a comparable date range.
- Exclude transactions outside the selected period.
- Use a consistent policy for transaction date vs booking date and make it visible in report settings if both are supported.

---

# 8. Application screens and functional requirements

Use the following navigation:

1. Overview
2. Transactions
3. Bank Statements
4. Programmes
5. Allocations
6. Reports
7. Audit Logs
8. User Management
9. Settings

## 8.1 Login

- Email and password.
- Password reset.
- Clear invalid-credential feedback.
- No public sign-up.
- Responsive layout.
- Organisation identity and restrained branding.

## 8.2 Overview dashboard

Show:
- Total income for the selected period.
- Total expenses for the selected period.
- Current bank balance, with its source and as-of date.
- Net movement for the selected period.
- Monthly income vs expense chart.
- Programme financial summary.
- Recent transactions.
- Pending/partially allocated transactions.
- Recent import batches.
- Recent activity, subject to role permissions.
- Quick actions based on the user's role.

Filters:
- Reporting period.
- Optional programme filter where appropriate.

Dashboard totals must use the same calculation services as reports. Do not duplicate calculation logic in components.

## 8.3 Transactions

Table columns:
- Transaction date.
- Description.
- Counterparty.
- Reference.
- Income/expense amount.
- Programme/allocation summary.
- Allocation status.
- Import source.
- Actions.

Features:
- Search.
- Date-range filter.
- Income/expense filter.
- Programme filter.
- Allocation-status filter.
- Sort and pagination.
- Transaction detail panel/page.
- Notes.
- Allocation history.
- Export filtered results, subject to permissions.

Do not permanently delete imported bank transactions in the normal UI. Prefer a controlled correction/void process with a reason and audit record.

## 8.4 Bank statement importer

CSV is the primary format. PDF is secondary.

### Import workflow

1. Select CSV or PDF file.
2. Process locally in the browser.
3. Validate file type and reasonable file size.
4. Parse the file and show a preview.
5. Map columns to transaction fields when necessary.
6. Validate dates, amounts, descriptions and required fields.
7. Detect duplicates.
8. Allow the user to correct supported fields before import.
9. Show a final summary.
10. Require explicit confirmation.
11. Save valid transactions and import metadata.
12. Show the result and link to imported transactions.

### CSV requirements

- Use PapaParse.
- Support UTF-8 and common German CSV delimiters (`;` and `,`).
- Handle quoted values and decimal comma correctly.
- Do not assume one fixed Volksbank CSV header until a real sample schema has been reviewed.
- Provide column mapping when headers differ.
- Preview raw and interpreted values.
- Validate date and amount parsing.
- Show row-level errors.

### PDF requirements

- Use PDF.js to extract text in the browser.
- Treat PDF parsing as best-effort, not guaranteed.
- If the statement is scanned or text extraction is unreliable, show a clear message that OCR/manual review is required; do not invent missing transactions.
- Provide a preview and manual correction step.
- Never send PDF contents to an external AI service.

### Duplicate detection

Use a deterministic fingerprint based on normalised transaction fields, for example:
- Transaction/booking date.
- Amount and type.
- Normalised description.
- Counterparty/reference where available.

Do not rely only on description and amount. Two legitimate recurring transactions may be identical. Show suspected duplicates for user review and provide a safe policy for exact matches vs possible matches.

Prevent repeated import of the same transaction. Enforce uniqueness through a reliable database strategy, not just a disabled button.

### Import summary

Show:
- Total rows detected.
- Valid rows.
- Exact duplicates.
- Possible duplicates.
- Invalid rows.
- Rows to be imported.
- Rows skipped.

Require confirmation before saving. Use atomic or safely retryable writes so a partial failure does not silently create inconsistent import results.

## 8.5 Programmes

- List active and archived programmes.
- Create and edit programme details.
- Archive/reactivate programmes according to role permissions.
- Programme detail page with allocated income, allocated expenses and calculated balance.
- Show associated transactions and allocation history.
- Do not manually edit calculated programme balances.

## 8.6 Allocations

- List unallocated, partially allocated and allocated transactions.
- Allocate a transaction to one or more programmes.
- Support splitting an amount across programmes.
- Validate that allocations do not exceed the transaction amount.
- Show remaining unallocated amount.
- Allow edits/reallocation only to authorised roles.
- Require a reason for significant corrections/reallocations.
- Record before/after state in the audit history.
- Provide filters and bulk actions.
- Bulk allocation must validate every selected transaction before committing; clearly report successes and failures.

## 8.7 Reports

Provide:
- Organisation financial summary.
- Programme-wise report.
- Income report.
- Expense report.
- Transaction report.
- Monthly and yearly summary.

Filters:
- Date range.
- Programme.
- Transaction type.
- Allocation status.

Exports:
- Excel (`.xlsx`).
- PDF.

Reports must:
- Display reporting period.
- Display generation date.
- Display currency.
- Distinguish bank-reported values from calculated values.
- Include a clear note explaining programme balances.
- Use the same tested calculation functions as the dashboard.
- Respect role permissions.

## 8.8 Audit logs

Show:
- Timestamp.
- User.
- Action.
- Entity/record.
- Summary.
- Before/after values when appropriate.

Filters:
- Date range.
- User.
- Action type.
- Entity type.

No edit/delete controls for normal users. Ensure audit logs do not expose unnecessary sensitive data.

## 8.9 User management

Administrator-only actions:
- View users.
- Invite/provision a user through the supported secure workflow.
- Assign an allowed role.
- Deactivate/reactivate users.
- Review last activity/login where available.

Do not implement an insecure public invitation or role-escalation mechanism. If secure invitations require a trusted backend, document the limitation and provide a safe manual provisioning procedure for the initial release.

## 8.10 Settings

- Organisation display name.
- Locale and currency.
- Financial year start.
- Default reporting period.
- Theme preference.
- Import preferences.
- CSV mapping preferences.

Only authorised administrators can change organisation-wide settings.

---

# 9. Import and allocation integrity

These workflows require special care.

## Import integrity

- A user must see a preview before data is saved.
- The same import must be safe to retry.
- Duplicate detection must work across separate import batches.
- A failure must not leave the UI claiming success.
- Keep an import batch record with counts and outcome.
- Do not delete the original transaction history to correct an import.

## Allocation integrity

- The total of allocations cannot exceed the parent transaction amount.
- Allocation updates and the derived transaction status must remain consistent.
- Multi-document changes should use Firestore transactions/batches where appropriate.
- Handle concurrent edits: if another user changes an allocation, detect the conflict and ask the current user to refresh/review.
- Record the actor and reason for allocation changes.

If the selected client-only architecture cannot guarantee an integrity requirement under concurrent or malicious use, state that clearly and propose the smallest trusted backend needed. Do not weaken the business rule silently.

---

# 10. Firestore security requirements

Create and test Firestore Security Rules before using real data.

Minimum requirements:
- Deny access by default.
- Require authentication for all application data.
- Verify active user status.
- Enforce role-based read/write access.
- Finance Viewer must be read-only.
- Only administrators can change roles and protected settings.
- Users cannot change their own role or active status.
- Audit records cannot be edited or deleted through normal client access.
- Validate required fields, types and allowed values in rules wherever feasible.
- Restrict updates to allowed fields.
- Prevent unauthorised reads of user-management information.
- Never expose Firebase Admin credentials in the client.

Do not use broad rules such as `allow read, write: if request.auth != null;` as the final security model.

Provide:
- `firestore.rules`
- `firestore.indexes.json` where required
- A documented deployment procedure
- Security Rules tests using the Firebase Emulator Suite if feasible

**Important architecture caveat:** Firestore Security Rules are essential but a frontend-only system is not equivalent to a trusted server application. The AI coding assistant must explain which guarantees can be enforced in rules and which would require server-side code. Do not claim the system has a tamper-proof audit trail or fully trusted financial processing without a trusted backend.

---

# 11. Privacy and data protection

The application handles sensitive organisational financial data.

Mandatory safeguards:
- Use fictional data in development and automated tests.
- Process statement files locally in the browser.
- Do not persist original CSV/PDF files in the first release.
- Do not transmit statement contents to Gemini, other AI APIs, analytics services or third parties.
- Do not log statement contents or full transaction descriptions unnecessarily.
- Keep the GitHub repository private.
- Use Firebase environment configuration safely; remember Firebase client configuration is not a secret, but Firestore Security Rules are still mandatory.
- Do not put service-account keys in frontend code.
- Provide a clear logout function.
- Avoid storing sensitive financial records in localStorage.
- Use HTTPS hosting.
- Document data retention, backup/export and account deactivation procedures.
- Restrict production access to approved finance team members.

Before real deployment, the organisation should review GDPR obligations, data-processing responsibilities, access policies and backup procedures. This brief is not legal advice.

---

# 12. Design and UX requirements

Use the supplied Stitch screens and `DESIGN.md` as the source of truth.

Brand direction:
- JY Blue `#006699`
- JY Green `#669933`
- JY Orange `#FF9933`
- Neutral surfaces and readable typography.

UX requirements:
- Professional, warm, trustworthy and clear.
- Desktop-first, responsive on tablet and mobile.
- Both light and dark themes.
- Consistent sidebar and header across screens.
- Accessible contrast and keyboard navigation.
- Do not use colour alone to communicate status.
- Financial values should be easy to scan.
- Use clear confirmation dialogs for important actions.
- Show loading, empty, success, error and permission-denied states.
- Use German formatting for currency and dates.
- Use clear labels for bank-reported and calculated balances.
- Mark all sample content as `DEMO DATA`.

Suggested breakpoints:
- Desktop: 1440px reference.
- Laptop: 1280px.
- Tablet: 768px.
- Mobile: 390px.

Formatting:
- Currency: `1.234,56 €`
- Date: `DD.MM.YYYY`
- Locale: `de-DE`

---

# 13. Testing strategy

Testing is mandatory because financial totals and allocations must be reliable.

## Unit tests (Vitest)

Test pure functions for:
- German amount parsing.
- Date parsing.
- Income and expense totals.
- Net movement.
- Programme balances.
- Allocation status.
- Partial allocation calculations.
- Allocation over-limit rejection.
- Duplicate fingerprints.
- Reporting-period boundaries.
- CSV row validation.
- Export formatting.

Include edge cases:
- Zero values.
- Negative or malformed input.
- Decimal comma.
- Thousands separators.
- Leap days.
- Transactions at reporting-period boundaries.
- Duplicate-looking but legitimate recurring transactions.
- Partial allocation and reallocation.

## Integration tests

Test:
- Authentication and role resolution.
- Firestore reads/writes.
- Import batch processing.
- Duplicate prevention.
- Allocation updates.
- Audit record creation.
- Permission enforcement.

Use Firebase Emulator Suite for local Firestore/Auth tests where feasible.

## Playwright end-to-end tests

Minimum scenarios:
1. User can sign in.
2. Unauthenticated user cannot access protected pages.
3. Finance Viewer cannot see or execute edit/import/allocation actions.
4. Finance Manager can import a valid CSV.
5. Invalid CSV rows are clearly reported.
6. Duplicate rows are not imported twice.
7. User can allocate a transaction to a programme.
8. User can split a transaction across programmes.
9. Over-allocation is blocked.
10. Dashboard and report totals agree.
11. User can export a report.
12. Audit history displays the expected activity.
13. Light/dark theme switch works.
14. Responsive navigation works.

Use only synthetic test data.

---

# 14. Development phases and acceptance criteria

Build in phases. Do not attempt to implement everything in one enormous code generation step.

## Phase 0 — Project inspection and setup

Tasks:
- Inspect repository.
- Confirm framework and package manager.
- Establish folder structure.
- Configure linting, formatting and TypeScript strictness.
- Configure environment variables.
- Add a clear README.

Acceptance:
- Project installs and starts.
- Production build succeeds.
- No secrets committed.

## Phase 1 — UI foundation and demo mode

Tasks:
- Implement design tokens and themes.
- Implement sidebar and top navigation.
- Implement responsive shell.
- Implement reusable cards, tables, forms, dialogs and status indicators.
- Build the Overview page using synthetic demo data.

Acceptance:
- Visual design follows Stitch.
- Light/dark themes work.
- All navigation routes render.
- Demo data is clearly labelled.

## Phase 2 — Authentication and permissions

Tasks:
- Configure Firebase Authentication.
- Implement protected routes.
- Implement role-aware navigation and controls.
- Write Firestore Security Rules.
- Test access boundaries.

Acceptance:
- No public sign-up.
- Each role has the correct access.
- Security Rules deny unauthorised operations.

## Phase 3 — Programmes and transactions

Tasks:
- Implement programme CRUD.
- Implement transaction list/detail views.
- Implement filters and search.
- Implement tested financial calculation services.

Acceptance:
- Programme and transaction data persist.
- Financial calculations pass unit tests.
- Viewer cannot edit data.

## Phase 4 — Bank statement importer

Tasks:
- CSV upload and local parsing.
- Column mapping.
- Preview and validation.
- Duplicate detection.
- Import confirmation and results.
- PDF text extraction as a secondary best-effort workflow.

Acceptance:
- No file is saved to external storage.
- User sees validation results before import.
- Duplicate imports are safely prevented.
- Import counts are accurate.
- Failed imports do not falsely report success.

## Phase 5 — Allocations

Tasks:
- Single and split allocations.
- Partial allocation status.
- Reallocation and reason capture.
- Concurrency handling.
- Audit history.

Acceptance:
- Allocations cannot exceed transaction amount.
- Status is derived correctly.
- Programme summaries reconcile.
- Changes are recorded.

## Phase 6 — Reports and exports

Tasks:
- Organisation and programme reports.
- Filters and date ranges.
- Excel export.
- PDF export.

Acceptance:
- Dashboard and report totals agree.
- Reporting periods are visible.
- Exports use German EUR formatting.

## Phase 7 — Audit and user administration

Tasks:
- Audit log views and filters.
- User administration.
- Secure provisioning documentation.

Acceptance:
- Role restrictions work.
- Audit history is readable and protected.
- No user can grant themselves a higher role.

## Phase 8 — Hardening and deployment

Tasks:
- Run unit, integration and Playwright tests.
- Review Firestore rules.
- Review privacy and logging.
- Configure production Firebase project.
- Deploy to Firebase Hosting.
- Document backup, recovery and admin procedures.

Acceptance:
- Production build succeeds.
- Security rules are deployed and tested.
- No real data is used in test environments.
- Known limitations are documented.
- No billing is enabled without explicit approval.

---

# 15. Required deliverables

The completed repository should include:

- Working React + TypeScript application.
- Responsive UI matching the Stitch designs.
- Light and dark themes.
- Firebase Authentication integration.
- Firestore data model and service layer.
- Firestore Security Rules and indexes.
- CSV importer.
- Best-effort PDF importer.
- Duplicate detection.
- Programme management.
- Manual and split allocations.
- Dashboard and reports.
- Excel and PDF exports.
- Audit log interface.
- User management.
- Unit, integration and Playwright tests.
- `.env.example` containing placeholder variable names only.
- `.gitignore`.
- README with local setup and deployment steps.
- Data model documentation.
- Security and privacy notes.
- Known limitations and future improvements.

---

# 16. Required working method for the AI assistant

Follow this sequence:

1. Inspect the repository and current files.
2. Summarise the existing project state.
3. Identify missing inputs and security/cost risks.
4. Present a phased implementation plan.
5. Implement Phase 0 and Phase 1 first.
6. Run the application and tests.
7. Show the user what was implemented and list remaining work.
8. Continue phase by phase only after verifying the previous phase.
9. Keep documentation updated as architecture decisions change.
10. Never claim a feature is complete merely because a screen or button exists.

When a requirement is ambiguous, ask one focused question. Do not invent financial business rules.

## Final quality standard

The result must be a usable, secure-by-design finance management application—not a static dashboard prototype.

Financial calculations must be tested. Permissions must be enforced by the database rules, not just the UI. Imported bank data must be handled carefully. All balances must be clearly labelled and reconcilable.

**First action:** Inspect the existing project and report the current state. Do not start by generating the entire application in one step.
