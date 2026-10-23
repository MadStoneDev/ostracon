# Ostracon — Full Audit & MVP Plan

> Generated: 2026-02-22
> Scope: Security, completeness, performance, UX, code quality, MVP readiness

---

## Table of Contents

1. [Critical Security Issues](#1-critical-security-issues)
2. [High-Priority Security Issues](#2-high-priority-security-issues)
3. [Medium Security Issues](#3-medium-security-issues)
4. [Missing Features (MVP Blockers)](#4-missing-features-mvp-blockers)
5. [Incomplete Features](#5-incomplete-features)
6. [Database Issues](#6-database-issues)
7. [API Architecture Issues](#7-api-architecture-issues)
8. [Performance Issues](#8-performance-issues)
9. [UX Issues](#9-ux-issues)
10. [Code Quality Issues](#10-code-quality-issues)
11. [Unused Dependencies to Remove](#11-unused-dependencies-to-remove)
12. [MVP Task List (Priority Order)](#12-mvp-task-list-priority-order)

---

## 1. Critical Security Issues

### 1.1 XSS — Unsanitized HTML Rendering
- **File:** `src/components/feed/html-content-renderer.tsx:53`
- **Issue:** `dangerouslySetInnerHTML={{ __html: content }}` renders user content without sanitization.
- **Impact:** Any user can inject `<script>`, `<img onerror=...>`, etc. into posts/comments that execute in every viewer's browser.
- **Affected:** `html-content-renderer.tsx`, `comment-item.tsx:109`, `post-content.tsx:50`
- **Fix:** Wrap all content with `DOMPurify.sanitize(content)` before rendering. The dependency is already installed but never imported.

### 1.2 PIN Verification Returns True When No PIN Exists
- **File:** `src/utils/upstash/redis-lock.ts:29`
- **Issue:** `verifyUserPin()` returns `true` when no PIN hash is found in Redis.
- **Impact:** Any user without a PIN set can be "unlocked" by sending any PIN to `/api/pin/unlock`. Combined with the lock endpoint, this is an account takeover vector.
- **Fix:** Return `false` when `storedHash` is null.

### 1.3 No Supabase Row-Level Security (RLS)
- **Issue:** Zero RLS policies found in the codebase or migration files. All data access control is application-level only.
- **Impact:** If the Supabase anon key is exposed (it's in `NEXT_PUBLIC_` env vars — it IS public), anyone can query any table directly via PostgREST. Users can read other users' messages, edit other users' posts, etc.
- **Fix:** Implement RLS policies on every table. This is the single most critical backend security gap.

### 1.4 Notification Insert Uses Wrong Column Names
- **File:** `src/utils/supabase/comment-actions.ts:121-129`
- **Issue:** Inserts `post_id` (doesn't exist in schema) instead of `fragment_id`. Also references a `data` column that doesn't exist.
- **Impact:** Comment notifications silently fail. The notification system is broken at the data layer.
- **Fix:** Use correct column names: `fragment_id`, `comment_id`.

---

## 2. High-Priority Security Issues

### 2.1 No Rate Limiting on Most API Endpoints
- **File:** `src/utils/rate-limit.ts`
- **Issue:** Only auth endpoints are rate-limited (5 req/60s). All other endpoints are unprotected.
- **Unprotected:** community creation, PIN operations, username checks, all client-side mutations (posts, likes, follows, comments).
- **Fix:** Add rate limiters to all write endpoints. At minimum: post creation, comment creation, follow/unfollow, message sending.

### 2.2 Client-Side Only Moderation Authorization
- **Files:** `src/components/moderation-guard.tsx`, `src/hooks/use-moderation-permissions.ts`
- **Issue:** Moderation dashboard visibility is controlled by a client-side React guard. No server-side check on the page itself.
- **Fix:** Add server-side permission check in the page's server component or middleware.

### 2.3 No Security Headers
- **File:** `next.config.ts`
- **Missing:** `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security`.
- **Fix:** Add headers in `next.config.ts` under the `headers()` config.

### 2.4 Direct Client-Side Database Mutations
- **Files:** `single-post.tsx` (likes), `single-user.tsx` (follows), `post-form.tsx` (post creation), `profile-content.tsx` (follows)
- **Issue:** These components call `supabase.from(...).insert/delete()` directly from client components. No server-side validation, no authorization checks, no rate limiting.
- **Fix:** Move all mutations to server actions or API routes with proper auth/validation.

---

## 3. Medium Security Issues

### 3.1 Weak PIN Hashing
- **File:** `src/utils/upstash/redis-lock.ts:8-15`
- **Issue:** PINs hashed with SHA-256 without salt. Only 10,000 possible 4-digit PINs — trivially brute-forceable with a rainbow table.
- **Fix:** Use PBKDF2 or Argon2 with a random salt per user.

### 3.2 Missing Server-Side Input Validation
- **File:** `src/app/(private)/profile/setup/actions.ts`
- **Issue:** Username format validated client-side only. Server accepts whatever is sent.
- **Fix:** Add server-side validation using the existing `validation.ts` utilities.

### 3.3 Age Not Enforced on Profile Setup
- **File:** `src/app/(private)/profile/setup/actions.ts:28`
- **Issue:** Age is calculated but never checked against the 16+ requirement.
- **Fix:** Add `if (age < 16) return { error: "Must be 16+" }` before the database write.

### 3.4 No Permission Checks on Post/Comment Operations
- **Issue:** No check if a banned community member can still post. No check if a blocked user can still see/interact with content. Muted users/conversations table exists but is never checked.
- **Fix:** Add permission checks before every write operation.

---

## 4. Missing Features (MVP Blockers)

These features have UI stubs or database tables but no working implementation.

### 4.1 Search Page
- **File:** `src/app/(private)/search/page.tsx`
- **Status:** Returns `<div>Search Page</div>` — completely empty.
- **Need:** Search for users, posts, communities, tags. Use Supabase full-text search or `ilike` queries.

### 4.2 Notifications System
- **File:** `src/app/(private)/notifications/page.tsx`
- **Status:** Empty page, only renders a header.
- **Need:**
  - Create notifications on: likes, comments, follows, mentions, messages.
  - Fetch and display notifications with read/unread state.
  - Mark as read, clear all.
  - The one existing notification insert (comments) uses wrong column names.

### 4.3 Profile Edit Page
- **File:** `src/app/(private)/profile/edit/page.tsx`
- **Status:** Only shows `<h1>Edit Profile</h1>`.
- **Need:** Edit avatar, bio, cover photo. Upload images to Supabase Storage.

### 4.4 Post Edit Functionality
- **Route:** `/post/[id]/edit` exists in the router but no working implementation found.
- **Need:** Load existing post into Lexical editor, save changes via server action.

### 4.5 Block / Mute Users
- **Tables:** `blocked_users`, `muted_users` exist in schema.
- **Status:** No UI, no API, no server actions. Tables never queried.
- **Need:** Block button on profiles, mute with optional expiry, filter blocked users from feeds/messages.

### 4.6 Save / Bookmark Posts
- **Table:** `saved_fragments` exists in schema.
- **Status:** No UI, no API. "Listen" feed tab exists in profile but has no data source.
- **Need:** Save button on posts, saved posts feed on profile.

### 4.7 Report / Flag Backend
- **UI:** Report and flag forms exist (`report-form.tsx`, `flag-form.tsx`).
- **Status:** Forms render but no API endpoint to submit to.
- **Need:** API routes to create flags/reports, connect forms to endpoints.

---

## 5. Incomplete Features

### 5.1 Community Join Requests
- **Table:** `community_join_requests` exists.
- **UI:** `community-pending-requests.tsx` component exists.
- **Gap:** No API endpoint to approve/deny requests. No "request to join" button for private communities.

### 5.2 Comment Editing / Deletion
- **Table:** `comment_edit_history` exists.
- **Server Action:** `deleteComment` exists in `comment-actions.ts`.
- **Gap:** No edit comment action. No UI for edit/delete on comments.

### 5.3 Comment Reactions
- **Table:** `comment_reactions` exists.
- **Gap:** No UI or API. Only post-level reactions are implemented.

### 5.4 Message Reactions
- **Table:** `message_reactions` exists.
- **Gap:** No UI or API.

### 5.5 Mute Conversations
- **Table:** `muted_conversations` exists.
- **Gap:** Never checked in code. No mute button in conversation UI.

### 5.6 Appeal System
- **Tables:** `flag_appeals`, `report_appeals` exist.
- **Gap:** No UI or API for users to appeal moderation decisions.

### 5.7 Subscriptions / Payments
- **Tables:** `subscription_packages`, `subscriptions` exist with Paddle fields.
- **Gap:** UI shows "Paid - Requires payment (Coming Soon)". No payment integration.
- **MVP Decision:** Defer to post-MVP unless monetisation is required for launch.

---

## 6. Database Issues

### 6.1 Missing Indexes (Performance)
Add indexes for these frequently-queried column combinations:
- `fragment_reactions(fragment_id, user_id, type)`
- `fragment_comments(fragment_id, created_at)`
- `follows(follower_id, following_id)` — unique constraint
- `notifications(user_id, read, created_at)`
- `community_members(community_id, user_id)` — unique constraint
- `conversation_participants(conversation_id, user_id)`
- `blocked_users(blocker_id, blocked_id)` — unique constraint
- `saved_fragments(user_id, fragment_id)` — unique constraint
- `muted_users(muter_id, muted_id)` — unique constraint

### 6.2 Missing Unique Constraints
Without these, users can follow/save/mute the same person/post multiple times:
- `follows(follower_id, following_id)`
- `saved_fragments(user_id, fragment_id)`
- `fragment_reactions(fragment_id, user_id, type)`
- `muted_users(muter_id, muted_id)`
- `blocked_users(blocker_id, blocked_id)`

### 6.3 Missing Cascade Deletes
When a post is deleted:
- Notifications referencing it become orphaned
- Flags/reports referencing it become orphaned
- Moderation records referencing it become orphaned

When a user is deleted:
- All their content, follows, messages, reactions become orphaned

**Fix:** Add `ON DELETE CASCADE` or `ON DELETE SET NULL` to foreign keys in Supabase migrations.

### 6.4 Unused Tables
Tables that exist in the schema but have zero usage:
- `saved_fragments` — no code references
- `comment_edit_history` — no code references
- `comment_reactions` — no code references
- `muted_conversations` — never checked
- `muted_users` — never checked
- `subscription_packages` / `subscriptions` — no payment system

---

## 7. API Architecture Issues

### 7.1 No API Layer for Core Operations
Most data mutations happen directly from client components via the Supabase client. This bypasses:
- Server-side auth verification
- Input validation
- Rate limiting
- Permission checks
- Audit logging

**Operations that need proper API routes or server actions:**

| Operation | Current Location | Needs |
|-----------|-----------------|-------|
| Create post | `post-form.tsx` (client) | Server action |
| Delete post | `single-post.tsx` (client) | Server action |
| Edit post | Not implemented | Server action |
| Like/unlike | `single-post.tsx` (client) | Server action |
| Follow/unfollow | `single-user.tsx`, `profile-content.tsx` (client) | Server action |
| Add comment | `comment-actions.ts` (server) | Already OK |
| Delete comment | `comment-actions.ts` (server) | Already OK |
| Send message | `message-input.tsx` (client) | Server action |
| Create conversation | `new-conversation-form.tsx` (client) | Server action |
| Save/unsave post | Not implemented | Server action |
| Block/mute user | Not implemented | Server action |
| Flag/report | Forms exist, no backend | Server action + API |

### 7.2 Inconsistent Error Responses
- Some API routes return proper HTTP status codes (401, 403, 404).
- Others return generic 500s or don't handle errors at all.
- Client-side mutations use `alert()` in some places, toast in others, or silently fail.

---

## 8. Performance Issues

### 8.1 No `next/image` Usage
- **Impact:** All images use raw `<img>` tags. No lazy loading, no WebP/AVIF conversion, no responsive sizing.
- **Files:** `main-nav.tsx:69`, `user-photos-carousel.tsx:64`, `user-avatar.tsx`, and others.
- **Fix:** Replace `<img>` with `next/image` throughout. Configure `remotePatterns` in `next.config.ts` for Supabase storage URLs.

### 8.2 N+1 Query Patterns
- **File:** `src/app/(private)/messages/page.tsx:283-293`
- **Issue:** Fetches conversation participants, then loops to fetch each user's profile individually.
- **Fix:** Batch with `.in()` filter or use a Supabase join.

### 8.3 Explore Feed Fetches Too Much Data
- **File:** `src/components/feed/explore-feed.tsx:159-174`
- **Issue:** Fetches posts then filters client-side. Should filter server-side then paginate.
- **Fix:** Move filtering into the Supabase query with proper WHERE clauses.

### 8.4 No API Cache Headers
- **Issue:** All API routes return `NextResponse.json()` without `Cache-Control` headers.
- **Fix:** Add caching to read-only endpoints (e.g., `check-username` can cache for 60s).

### 8.5 Large Client-Side Bundles
- Lexical editor (~200KB+) loaded on every page via the feed.
- Framer Motion (~40KB) loaded globally.
- **Fix:** Dynamic import Lexical only on post creation/edit pages. Tree-shake Framer Motion imports.

### 8.6 Missing React Optimisations
- Only ~20 instances of `useMemo`/`useCallback`/`React.memo` across the entire codebase.
- `single-post.tsx` rerenders frequently due to like/comment state changes.
- **Fix:** Memoize expensive computations and stable callbacks in feed components.

---

## 9. UX Issues

### 9.1 Loading States
- Settings page: generic `animate-pulse` text. Should be a content skeleton.
- Most pages: no loading state at all — blank screen until data arrives.
- **Fix:** Add skeleton loaders to feed, messages, profile, notifications.

### 9.2 Error States
- Inconsistent: some use `alert()`, some use toast, some show inline text, some silently fail.
- **Fix:** Standardise on toast for user-facing errors. Use inline errors for form validation.

### 9.3 Empty States
- Messages page has a good empty state with icon + CTA.
- Feed, notifications, search, saved posts: no empty state.
- **Fix:** Add empty states with helpful CTAs ("No posts yet — follow someone to see their posts").

### 9.4 Accessibility
- Only 14 `aria-label` attributes in the entire codebase (all on PIN inputs).
- No skip links, no landmark roles on nav, no focus indicators on most elements.
- Icon-only buttons have no accessible labels.
- **Fix:** Add `aria-label` to all icon buttons, add skip navigation link, add focus-visible styles.

### 9.5 Responsive Design
- Only ~8 responsive breakpoint classes used across the entire app.
- Most pages are mobile-only layout with no desktop optimisation.
- **Fix:** Add responsive breakpoints for tablet/desktop on feed, messages, profile.

### 9.6 Hardcoded Strings
- ~118 hardcoded UI strings. No i18n support.
- **MVP decision:** Acceptable for English-only launch but note for future.

---

## 10. Code Quality Issues

### 10.1 Console Statements
- **118 `console.log`/`console.error` statements** left in production code.
- Examples: `auth/actions.ts:61,67,69,72`, `account-settings.tsx:64`.
- **Fix:** Remove all console statements or replace with a proper logger (winston is already installed).

### 10.2 TypeScript `any` Usage
- **35 instances** of `any` type across the codebase.
- Worst offenders: `messages/page.tsx` (10+), `post-screen.tsx`, `conversation-content.tsx`.
- **Fix:** Replace with proper types from `database.types.ts`.

### 10.3 Dead / Commented-Out Code
- `account-settings.tsx:574-599`: Entire "Account Tools" and "Danger Zone" sections commented out.
- **Fix:** Remove or implement.

### 10.4 TODO Comments
7 unresolved TODOs:
- `profile/page.tsx`: "TODO: Get logged in user from session", "TODO: Fix no user found"
- `connect/page.tsx`: "TODO: Add search/filter functionality"
- `connect/layout.tsx`, `messages/layout.tsx`, `notifications/layout.tsx`: "TODO: Add description"
- **Fix:** Resolve each or convert to GitHub issues.

### 10.5 Inconsistent Patterns
- Some data fetching uses server actions, some uses direct client Supabase calls, some uses API routes.
- Error handling varies between `alert()`, toast, inline, and silent failure.
- **Fix:** Establish and document conventions. Server actions for mutations, server components for reads.

---

## 11. Unused Dependencies to Remove

```bash
npm uninstall next-auth glob rimraf lru-cache @npmcli/fs winston
```

| Package | Reason |
|---------|--------|
| `next-auth` | Supabase Auth used instead. Zero imports. |
| `glob` | Not imported anywhere. |
| `rimraf` | Not imported anywhere. |
| `lru-cache` | Not imported anywhere. |
| `@npmcli/fs` | Not imported anywhere. |
| `winston` | Installed but not meaningfully used. Remove unless adding proper logging. |

---

## 12. MVP Task List (Priority Order)

### Phase 1: Security Fixes (Must-do before any public access)

- [ ] **1.1** Apply DOMPurify sanitisation to `html-content-renderer.tsx`
- [ ] **1.2** Fix `verifyUserPin()` to return `false` when no PIN exists
- [ ] **1.3** Implement Supabase RLS policies on all tables
- [ ] **1.4** Fix notification insert column names in `comment-actions.ts`
- [ ] **1.5** Add security headers in `next.config.ts` (CSP, X-Frame-Options, etc.)
- [ ] **1.6** Move all client-side mutations to server actions (posts, likes, follows, messages)
- [ ] **1.7** Add server-side input validation to profile setup and all server actions
- [ ] **1.8** Add rate limiting to post creation, comments, follows, messages
- [ ] **1.9** Add server-side auth check to moderation dashboard page

### Phase 2: Core Missing Features (MVP must-haves)

- [ ] **2.1** Implement search page (users, posts, communities, tags)
- [ ] **2.2** Build notification system (create on events + display page + mark read)
- [ ] **2.3** Build profile edit page (avatar, bio, cover photo upload)
- [ ] **2.4** Implement post editing
- [ ] **2.5** Implement save/bookmark posts (UI + server action)
- [ ] **2.6** Connect report/flag forms to backend (API routes + server actions)
- [ ] **2.7** Implement block user functionality (UI + server action + feed filtering)
- [ ] **2.8** Implement mute user functionality (UI + server action + feed filtering)

### Phase 3: Database Hardening

- [ ] **3.1** Add unique constraints (follows, reactions, saves, blocks, mutes)
- [ ] **3.2** Add indexes on frequently-queried columns
- [ ] **3.3** Add cascade deletes on foreign keys
- [ ] **3.4** Audit and fix orphaned record scenarios

### Phase 4: Performance & UX Polish

- [ ] **4.1** Replace all `<img>` with `next/image`
- [ ] **4.2** Fix N+1 queries in messages page
- [ ] **4.3** Move feed filtering to server-side queries
- [ ] **4.4** Dynamic import Lexical editor (only on post create/edit)
- [ ] **4.5** Add loading skeletons to feed, messages, profile, notifications
- [ ] **4.6** Add empty states to all list pages
- [ ] **4.7** Standardise error handling (toast for actions, inline for forms)
- [ ] **4.8** Add accessibility labels to all icon buttons and navigation

### Phase 5: Code Cleanup

- [ ] **5.1** Remove all 118 console statements
- [ ] **5.2** Remove unused dependencies (next-auth, glob, rimraf, lru-cache, @npmcli/fs)
- [ ] **5.3** Replace `any` types with proper TypeScript types
- [ ] **5.4** Remove dead/commented-out code
- [ ] **5.5** Resolve all TODO comments
- [ ] **5.6** Add API cache headers to read-only endpoints

### Phase 6: Nice-to-haves (Post-MVP)

- [ ] **6.1** Community join request approval flow
- [ ] **6.2** Comment editing with history
- [ ] **6.3** Comment reactions
- [ ] **6.4** Message reactions
- [ ] **6.5** Mute conversations
- [ ] **6.6** Appeal system for moderation decisions
- [ ] **6.7** Command palette / keyboard shortcuts (cmdk)
- [ ] **6.8** Subscriptions / payments (Paddle integration)
- [ ] **6.9** i18n / multi-language support
- [ ] **6.10** Desktop-optimised responsive layouts

---

## Estimated Scope

| Phase | Items | Priority |
|-------|-------|----------|
| Phase 1 — Security | 9 tasks | **CRITICAL** — must complete before launch |
| Phase 2 — Features | 8 tasks | **HIGH** — required for MVP |
| Phase 3 — Database | 4 tasks | **HIGH** — required for data integrity |
| Phase 4 — Polish | 8 tasks | **MEDIUM** — needed for production quality |
| Phase 5 — Cleanup | 6 tasks | **MEDIUM** — tech debt reduction |
| Phase 6 — Post-MVP | 10 tasks | **LOW** — future roadmap |

---

## Architecture Recommendation

For MVP, establish these conventions going forward:

1. **Reads:** Server components fetch data directly via Supabase server client.
2. **Writes:** All mutations go through server actions (`'use server'`) with auth + validation + rate limiting.
3. **Real-time:** Supabase subscriptions for comments and messages only.
4. **Auth:** Supabase Auth (OTP) + middleware session validation + RLS as defence-in-depth.
5. **Error handling:** Toast notifications for action failures, inline validation for forms.
6. **Security:** RLS on every table. Server actions validate everything. Client never trusted.
