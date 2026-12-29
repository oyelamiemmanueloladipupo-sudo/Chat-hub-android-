# Chathub Security Specification

## 1. Data Invariants
1. Private account records (`users/{userId}`) containing `phone` and `email` PII are strictly readable and writable only by the owning UID or verified admin.
2. Public profiles (`userProfiles/{userId}`) contain zero email/phone PII and are discoverable only when `isDiscoverable == true`.
3. Users cannot self-assign `role: "admin"` on `users/{userId}` creation or update. Admin status is granted solely by verified bootstrapped email `jacknicolas293@gmail.com` or a pre-existing `admins/{uid}` document.
4. Contacts, backups, and notifications are strictly scoped to `ownerId == request.auth.uid` / `userId == request.auth.uid` (or admin).
5. Messages inside `chats/{chatId}/messages/{messageId}` require the parent chat to exist and the requesting user to be in `participantIds` (or `type == 'community_announce'`, or admin).
6. Story counters (`likesCount`, `commentsCount`, `resharesCount`, `savesCount`) can be incremented/decremented only by signed-in verified users modifying strictly those counter fields.
7. Laptop device link sessions (`deviceLinks/{sessionId}`) allow single-doc `get` by secret ID and `create` in `pending` state, block `list` for non-admins, and permit `update` to `linked` only by a verified signed-in user setting `linkedUid == request.auth.uid`.
8. Broadcasts (`broadcasts/{broadcastId}`) are writable strictly by verified admins.
9. All timestamps (`createdAt`, `updatedAt`) are validated against `request.time`.
10. All document IDs match `^[a-zA-Z0-9_\-]+$` with `size() <= 128`.

## 2. Dirty Dozen Attack Payloads
1. Self-assign admin role on `/users/{uid}` create (`role: "admin"`).
2. Read another user's `/users/{otherUid}` private document containing phone/email PII.
3. Unverified email admin spoof (`email: "jacknicolas293@gmail.com"`, `email_verified: false`).
4. Shadow field injection on `/users/{uid}` (`isSuperAdmin: true`).
5. Create `/contacts/{id}` with `ownerId: "victimUid"`.
6. Create `/chats/{cid}/messages/{mid}` on a non-existent chat ID.
7. List `/contacts` without filtering by `ownerId`.
8. Update `/stories/{sid}` `caption` as a non-author user.
9. Over-limit message `text` (5000 chars > 2000 limit).
10. Poisoned document ID (`../../etc/passwd` or 300-char string).
11. Non-admin creating an official `/broadcasts/{bid}` announcement.
12. Fake client timestamp on `/backups/{bid}` (`createdAt` != `request.time`).
