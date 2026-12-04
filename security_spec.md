# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Every collection path outside `/users/{userId}` and `/users/{userId}/cvProfiles/{profileId}` is unconditionally denied for both reads and writes.
2. **Verified Identity**: Only authenticated Google users with `request.auth.token.email_verified == true` may read or write their own documents.
3. **Strict PII Isolation**: Candidate CVs, emails, phone numbers, LinkedIn URLs, and resumes live exclusively under `/users/{userId}/cvProfiles/{profileId}` and are readable/writable ONLY by `userId == request.auth.uid`.
4. **Master Gate Integrity**: Access to `/users/{userId}/cvProfiles/{profileId}` requires the parent `/users/{userId}` document to exist and belong to `request.auth.uid`.
5. **Temporal & Ownership Immutability**: `uid`, `ownerId`, and `createdAt` can never be mutated after creation; `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
6. **Zero Shadow Fields & Bounded Payloads**: Every document write validates exact key sets (`hasAll` + `hasOnly`), `affectedKeys().hasOnly(...)` on update, strict string `.size()` limits, bounded arrays, and valid `isValidId()` path segments.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Reading `/users/u1/cvProfiles/default` with `request.auth == null`.
2. **Unverified email spoofing**: Authenticated user with `email_verified: false` attempting to create `/users/u1`.
3. **Cross-user PII read**: User `u2` attempting `get` on `/users/u1/cvProfiles/default`.
4. **Cross-user list scraping**: User `u2` attempting `list` on `/users/u1/cvProfiles` or `/users`.
5. **Identity spoofing on create**: User `u1` creating `/users/u1/cvProfiles/default` with `ownerId: "u2"`.
6. **Orphaned CV profile (Master Gate bypass)**: User `u1` creating `/users/u1/cvProfiles/default` before parent `/users/u1` exists.
7. **Shadow / Ghost field injection**: User `u1` creating or updating `/users/u1/cvProfiles/default` with extra field `isAdmin: true` or `role: "admin"`.
8. **Immutable field tampering**: User `u1` updating `createdAt` or `ownerId` on an existing CV profile.
9. **Client timestamp forgery**: User `u1` writing a backdated `updatedAt` instead of `serverTimestamp()` (`request.time`).
10. **Path ID poisoning**: User `u1` creating `/users/u1/cvProfiles/../../admin` or a 200-char profileId.
11. **Denial-of-Wallet oversized payload**: User `u1` writing `masterResume` > 60,000 chars or `skills` array > 50 elements.
12. **Type / Enum value poisoning**: User `u1` updating `germanLevel` to `"InvalidLevel"` or `cultureWeights.workLifeBalance` to `999`.
