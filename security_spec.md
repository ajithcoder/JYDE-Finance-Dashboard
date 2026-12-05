# JY Finance Dashboard — Security & Rules Specification

## Data Invariants
1. **Deny-by-default**: Unauthenticated, unverified (`email_verified != true`), or deactivated (`active == false`) accounts cannot read or write any application collection.
2. **No Self-Assigned Roles**: Users cannot create or update their own `users/{uid}` document to assign or escalate `role` or `active` status. Only an active administrator (or the initial verified bootstrap admin email) can provision or update roles.
3. **Read-Only Viewer**: `finance_viewer` can read financial collections (`programmes`, `transactions`, `allocations`, `importBatches`, `settings`) and their own `users/{uid}` document, and cannot write anywhere or list other users' PII or `auditLogs`.
4. **Transaction & Allocation Integrity**: All monetary amounts (`amountMinor`) must be positive integers (`> 0`). Allocation `type` must match the parent transaction's `type`, and both `transactionId` and `programmeId` must exist (`exists()`).
5. **Append-Only Audit Trail**: `auditLogs` can be created by active `admin` or `finance_manager` users with `actorUid == request.auth.uid` and `createdAt == request.time`, and can NEVER be updated or deleted from client SDKs.
6. **Temporal Integrity & Path Hardening**: Every document ID path variable is validated (`^[a-zA-Z0-9_-]{1,128}$`), every string enforces `.size()` bounds, and `createdAt` / `updatedAt` must equal `request.time`.

## Dirty Dozen Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated read on `/transactions`**: `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified email write on `/programmes`**: `auth.token.email_verified = false` -> `PERMISSION_DENIED`.
3. **Deactivated user read on `/transactions`**: `users/{uid}.active = false` -> `PERMISSION_DENIED`.
4. **Self-promotion attack on `/users/{uid}`**: `finance_viewer` updates `role: "admin"` -> `PERMISSION_DENIED`.
5. **Self-reactivation attack on `/users/{uid}`**: `active: false` user sets `active: true` -> `PERMISSION_DENIED`.
6. **Viewer PII scraping**: `finance_viewer` lists `/users` or reads another user's `/users/{otherUid}` -> `PERMISSION_DENIED`.
7. **Viewer write attempt on `/allocations`**: `finance_viewer` creates or updates an allocation -> `PERMISSION_DENIED`.
8. **Shadow/Ghost field injection on `/transactions`**: Payload adds `isApprovedBySystem: true` -> `PERMISSION_DENIED`.
9. **Negative or float `amountMinor` on `/transactions`**: `amountMinor: -500` or `amountMinor: 12.34` -> `PERMISSION_DENIED`.
10. **Orphaned allocation creation**: `/allocations/{id}` references nonexistent `transactionId` or `programmeId` -> `PERMISSION_DENIED`.
11. **Audit log tampering**: `admin` or `finance_manager` attempts `update` or `delete` on `/auditLogs/{id}` -> `PERMISSION_DENIED`.
12. **Client-spoofed timestamp / ID poisoning**: `createdAt != request.time` or 200-char document ID -> `PERMISSION_DENIED`.
