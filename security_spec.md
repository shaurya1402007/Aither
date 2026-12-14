# AETHER Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every collection (`users`, `projects`, `tasks`, `memories`, `threads`, `messages`, `activityLogs`) is readable and writable exclusively by its authenticated, email-verified owner (`ownerId == request.auth.uid`).
2. **Master Gate on Subcollections**: Access to `/threads/{threadId}/messages/{messageId}` requires fetching parent `/threads/{threadId}` via `get()` and verifying `parent.data.ownerId == request.auth.uid`.
3. **Referential Project Integrity**: If a `Task`, `MemoryRecord`, or `ChatThread` references a non-empty `projectId`, that project MUST exist in `/projects/{projectId}` and be owned by `request.auth.uid`.
4. **Explicit Memory Consent Invariant**: Creating a `MemoryRecord` requires `approvedByUser == true` (AETHER never silently persists unapproved memories).
5. **Immutable Audit Trail**: `activityLogs` are append-only (`allow update: if false; allow delete: if false;`).
6. **Terminal State Locking**: Once a `Project` reaches `status == 'archived'` or a `Task` reaches `status == 'completed'`, subsequent updates are rejected.
7. **Temporal & Identity Immutability**: `createdAt` and `ownerId` are immutable after creation; `createdAt` on create and `updatedAt` on update must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Project**: Valid project payload + extra `{ isVerified: true }` -> Blocked by `keys().hasOnly(...)`.
2. **Owner Spoofing on Task**: Authenticated user `uid_A` creates task with `{ ownerId: "uid_B" }` -> Blocked by `data.ownerId == request.auth.uid`.
3. **Unverified Email Write**: Auth token with `email_verified: false` attempts create on `/memories/{id}` -> Blocked by `isVerifiedUser()`.
4. **Cross-User Project Reference**: User `uid_A` creates task with `projectId` belonging to `uid_B` -> Blocked by `isValidOwnedProjectRef()`.
5. **Silent Unapproved Memory Write**: Memory payload with `{ approvedByUser: false }` -> Blocked by `data.approvedByUser == true`.
6. **Audit Log Tampering**: Owner attempts `update` or `delete` on `/activityLogs/{logId}` -> Blocked by `allow update, delete: if false`.
7. **Completed Task Mutation**: Owner attempts to update a task where `existing().status == 'completed'` -> Blocked by terminal state lock.
8. **Archived Project Mutation**: Owner attempts to update a project where `existing().status == 'archived'` -> Blocked by terminal state lock.
9. **ID Poisoning**: Creating document with 200-char or symbol-injected ID `../../admin` -> Blocked by `isValidId()`.
10. **Denial-of-Wallet Oversized String**: Memory `content` > 4000 chars or `tags.size() > 10` -> Blocked by explicit `.size()` guards.
11. **Client Timestamp Forgery**: Creating/updating record with backdated `createdAt`/`updatedAt != request.time` -> Blocked by temporal integrity check.
12. **Blanket List Scraping**: Listing `/tasks` or `/memories` without `where('ownerId', '==', uid)` -> Blocked by `allow list: if isSignedIn() && existing().ownerId == request.auth.uid`.
