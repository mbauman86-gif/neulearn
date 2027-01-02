# Slice 1 Status (2026-07-06)

**Branch:** `slice-1-talking-login` (off `slice-0-foundations`). No deploy attempted, per the run's instructions.

**Bottom line: Slice 1 is done and gated.** Every BUILD-PLAN.md Slice 1 scope item is implemented, and the Elijah check runs as a real Playwright spec, not a vibe check. Ran it twice in a row for stability; both green.

## Follow up port from the original Replit export (2026-07-06, same day)

The original `colin247/Neulearn` repl was exported via the browser zip endpoint and diffed file by file against this rebuild (full report in conversation history; the archive itself lives on the `replit-export-archive` branch, not merged here). Three items came out of that diff as real gaps worth porting immediately, and landed in this follow up commit. A fourth item reported as a gap turned out not to be one; see the correction below.

1. **`client/src/hooks/useKaraoke.ts`** replaced with the repl's later, hardened revision. Our version had a real stale closure bug: the `requestAnimationFrame` tick loop read `activeWordIndex` and the audio buffer from the render closure, so once `play()` scheduled the loop it kept comparing against whatever those values were at that instant, never the live ones. The repl's rewrite reads word timestamps and speed from refs instead, plus proper teardown between `audioCacheId` changes. Same public `KaraokeState` interface, confirmed against `KaraokeText.tsx`'s usage before swapping, drop in replacement.
2. **`client/src/pages/v2/LessonPage.tsx`** now fetches `/api/audio-cache` for the current focal text and wires it into `LessonPlayerCub`'s `focalAudio` prop. Before this, the lesson's "Show" step, the actual teaching content, was the one screen in the child path that never narrated. Wall C's whole point is that nothing on the child path is silent; this closes that gap using the same audio cache endpoint already in use everywhere else.
3. **`scripts/prewarm.ts`** copied in and wired to `npm run prewarm`. Standalone script that pre warms the karaoke audio cache for every V2 reading template passage; replaces the manual curl instructions in `ENV.md` with a real idempotent script.

**Correction to the earlier report:** `.stitch/` (the design system source, `BRIEF.md`, `DESIGN.md`, six screen mockups) was reported as missing from the rebuild. That was wrong. It was already present on this branch, committed in `e003cd8 feat: editorial stance + visual rebuild foundation`, inherited from `architecture-design`. The earlier check ran a plain directory listing while the shell's working directory was on the `replit-export-archive` branch instead of this one, a real investigation error, not a rebuild gap. Confirmed by diffing the copied files against `HEAD`: byte identical, zero diff. No port needed; nothing changed here.

**Verification:** typecheck stayed at the same 20 pre existing errors (zero new, none in the touched files), `npm test` still 21 of 21, and `npx playwright test` re ran the Elijah spec clean after the port. The Elijah spec drives a real Chromium browser through the exact goal, show, try, check, done flow this port touches (`LessonPage.tsx`, and `KaraokeText`'s use of the rewritten `useKaraoke.ts`), so that pass is the real functional verification for this change, not just a typecheck. What it does not cover: hearing the actual synthesized audio play back with a real voice, since that needs a live `OPENAI_API_KEY` and a persistent Postgres this machine does not have configured (the same gap already logged in the readiness gate section below). No manual browser click through was done for that reason; nothing here claims one was.

**Holding here per instruction.** Slice 3 does not start until the real Elijah test (with Michael's actual son, on a real device, per `RUN-FOR-ELIJAH.md`) and Michael's next word.

## The Elijah check

`tests/e2e/elijah.spec.ts` drives the full path: tap avatar, PIN pad, home (Today), tap the math item, goal, show, try (answer), check (answer again), done, complete, back on Today. It asserts:

- zero focusable text `<input>` anywhere on the path, checked at eight points across login, home, and every lesson step
- narration fires on login, home, and inside the activity, asserted against the actual `/api/audio-cache` POST bodies the browser sent, not just "some fetch happened"
- a real mastery signal landed: after the run, `child_skill_progress` has a row for Elijah's math skill with `mastery_level` not `NOT_STARTED` and `attempt_count` at least 2, queried directly against the seeded Postgres, not read back through the API

The activity content and its audio are pre seeded (a real math skill, "Add and Subtract within 5", a real `lesson_instance` with number type questions, and the audio cache pre warmed by content hash), so the path never needs a live OpenAI call. See `tests/setup/e2eGlobalSetup.ts` for exactly what's seeded and why.

## What's actually done (verified, not claimed)

1. **NarrationProvider** (`client/src/lib/useNarration.tsx`) promotes `useTextToSpeech` from `LessonPlayerCub`/`AssessmentQuestion` only scope to a shell level primitive (`ChildShell`). Every `speak()` call also fires a fluency channel `NARRATION_REQUEST` signal, the first code to actually write the `channel` column Slice 0 added to `learning_signals`.
2. **Tap avatar plus PIN pad login** (`client/src/components/ChildLogin.tsx`). The typed username field and the four separate PIN `<input>` boxes are gone. Avatar taps resolve to the existing `username`/`pinHash` server contract via a device roster cached to localStorage (`client/src/lib/deviceRoster.ts`) when a parent's own session lists their children. No new unauthenticated endpoint.
3. **Cub tier home plus activity.** `TodayPage` narrates a greeting on mount. `QueueCard`'s speaker icon is now actually tappable, it only rendered as a static icon before. The lesson goal and each assessment question already auto narrated, that part was real before this slice, just scoped wrong (lesson only, not the shell).
4. **Real mastery wiring.** `POST /api/adaptive/lessons/:lessonId/attempt` now calls `progressionEngine.updateChildMastery`, not just `recordLearningSignal`. Before this slice only the separate mastery check flow called it, so completing an ordinary lesson never actually moved `child_skill_progress`. Verified by the Elijah spec's direct DB query, not by reading the code and assuming.
5. **Two real bugs found and fixed along the way** (not part of the ask, but blocking it):
   - `TodayPage.tsx` read `item.section`; the server's `DailyQueueItem` type calls it `type`. Every real, non demo, queue item was resolving an undefined section and icon. Would have crashed on Elijah's actual Today screen the first time it ran against real data.
   - `server/app.ts`'s `listen()` passed `reusePort: true`. Windows sockets do not support `SO_REUSEPORT`, so `npm run dev` could not start at all on this machine before this fix. Not urgent from a cloud or Replit perspective, urgent for anyone testing locally on Windows, which is exactly the "run it for Elijah today" ask.
6. **`tests/setup/e2eGlobalSetup.ts` does not use Playwright's `webServer` option.** Playwright starts `webServer` as a plugin setup task that runs before `globalSetup` (confirmed by reading `node_modules/playwright/lib/runner/index.js`), so a `webServer` launched dev server would boot before the seeded `DATABASE_URL` exists. This script spawns and tears down the dev server itself, after seeding.

## What's NOT done (the honest gap)

- **Tier 1 (Ranger) and Tier 2 (Scholar) don't exist.** Slice 1 hard codes Tier 0 for every child, exactly as BUILD-PLAN.md specifies for this slice. `core/interface.resolveTier()` is still Slice 3 work.
- **`core/identity`, the disposition channel, and the two dial divergence are untouched** (Slice 3).
- **The children, curriculum, daily queue, mastery, and lessons module extraction from Slice 0 is still not done** (still sitting in `server/routes.ts` and `server/storage.ts`). Nothing in Slice 1 needed it, per BUILD-PLAN's own dependency graph, and nothing in Slice 1 did it either.
- **The mastery wiring fix only covers the `/attempt` route.** The separate `/api/mastery-check/:lessonId/score` route already called `updateChildMastery` before this slice and is unchanged.
- **No deploy attempted**, per the run's instructions. De Replit and hosting (BUILD-PLAN Slice 0 item 7) is still untouched.
- **Real device or tablet testing with the actual Elijah has not happened yet.** This status only covers automated and code level verification. `RUN-FOR-ELIJAH.md` has the one time setup steps for Michael to do that today.
- **Legacy v1 child routes** (`/child/home`, `ChildHome.tsx`) are untouched and still text dependent. The narrated path lives entirely at `/v2/child/today` and `/v2/child/lesson/:lessonId`. `ChildLogin` now redirects there instead of the legacy route.

## Resume point

1. `git checkout slice-1-talking-login`, `npm test` (21 of 21) and `npx playwright test` (1 of 1) to confirm still green.
2. Slice 3 is the natural next step per BUILD-PLAN's dependency graph (needs this slice's shell plus Slice 0's widened signal feed).
3. If picking up more Slice 0 cleanup instead (module extraction), the original Slice 0 resume point below still applies. Nothing in this slice changed those line ranges except the two line `reusePort` removal in `server/app.ts` and the new mastery call inside the `/attempt` route in `routes.ts`.

---

# Slice 0 — Status (overnight run, 2026-07-05)

**Branch:** `slice-0-foundations` (off `slice-1-mastery-real`), 10 commits, all pushed to local branch only — no remote push, no deploy, per the run's instructions.

**Bottom line: Slice 0 is partially complete, not done.** The safety-critical work (kill switches, Wall B schema, anti-theater guard, test harness) is finished and verified. The mechanical module split (BUILD-PLAN §Slice 0 item 3) is one-fifth done — `auth`, `community`, and `ai-tutor` are extracted; `children`, `curriculum`, `daily-queue`, `mastery`, and `lessons` are not. Nothing kid-facing was touched (no client/ changes), so this doesn't block anything that was already working.

---

## Readiness gate board

`npm run readiness` — ran it for real, three times, honestly reported each time:

| Leg | Status | Why |
|---|---|---|
| db-round-trip | **FAIL** (no creds) / **verified PASS** against a real local Postgres | No `DATABASE_URL` in this environment. Manually verified the leg's actual logic passes (220ms, real `select 1` round-trip) against a throwaway embedded-postgres instance — the code is correct, the environment just has no Neon credentials tonight. |
| openai-ping | **FAIL** (no creds) / **verified real 401** against a fake key | No `OPENAI_API_KEY`. Manually verified the leg makes a genuine authenticated `models.list()` call — it 401'd against a deliberately fake key, proving it's not a stub. |
| auth-flow | **FAIL** (skipped, prerequisites unmet) / **verified PASS** | Needs both legs above to even boot the app (routes.ts constructs an OpenAI client at import time and throws if the key is fully unset — see "found along the way" below). Manually verified the full parent-signup → child-creation → child-login → lesson-fetch chain passes against the local Postgres.

**Net: the gate is correctly built and its logic is proven correct. It cannot go green tonight because this environment has no Neon `DATABASE_URL` or real `OPENAI_API_KEY` — that's an environment gap, not a Slice 0 gap.** Whoever has those credentials should run `npm run readiness` with them set; if it's not green at that point, that's a real finding, not a repeat of tonight's.

---

## What's actually done (verified, not claimed)

All of this has passing tests as of the last commit (`26433b1`) — run `npm test` to reproduce; 21 tests, 5 files, all green.

1. **Test harness** (`vitest.config.ts`, `tests/setup/`) — real local Postgres via `embedded-postgres` (not a mock), started fresh per run, schema pushed via `drizzle-kit push`. `server/db.ts` gained a `DB_DRIVER=node-postgres` seam for this; prod/dev path (`DB_DRIVER` unset → neon-serverless) is untouched. Playwright is wired (`playwright.config.ts`) but has zero specs — that's Slice 1/3's job (Elijah/Censabella checks), not this one's. **Run `npx playwright install` before writing the first e2e spec — browsers aren't fetched by `npm install`.**

2. **Kill switches** (`server/core/safety/flags.ts`) — `COMMUNITY_ENABLED` and `AI_TUTOR_FREETEXT`, both default `false`, both return 403 before auth or body validation even runs. Verified with real supertest requests, not just code review.
   - **Caught a real bug while testing this**: the first cut mounted both routers with `app.use(router)` (no path prefix), which makes Express run that router's `.use()` middleware against *every* request in the whole app, not just its own paths — briefly meant `AI_TUTOR_FREETEXT=false` would have 403'd literally everything, including community and every other route. Fixed by mounting at a path prefix (`app.use("/api/community", communityRouter)`). Worth remembering if anyone else adds a flag-gated router.

3. **Wall B schema** (`shared/schema.ts`) — additive only, `drizzle-kit push` verified clean:
   - `children.dateOfBirth` (nullable — no backfill for existing rows)
   - `consent_records`, `moderation_events`, `child_data_access_log` (all new, unwritten — see "what Slice 1 needs" below)
   - `users.deletedAt` / `children.deletedAt` (soft-delete lever; not yet honored by any query — nothing filters `WHERE deleted_at IS NULL` yet)

4. **Signals widening** (`shared/schema.ts`) — `learning_signals.channel` column + composite index (nullable, no backfill), plus a new `learningSignalSchema` Zod discriminated union (mastery/disposition/fluency) for future writes. The **existing** write route (`/api/curriculum/signals/:childId`) still validates against the old `recordLearningSignalSchema` — nobody writes a `channel` yet. That rewiring is core/signals work, not done tonight.

5. **Anti-theater test** (`tests/characterization/anti-theater.test.ts`) — calls `progressionEngine.updateChildMastery` 20x same-day/same-context and asserts it's pinned at `DEVELOPING`. This is a real guard against the May-2026 regression, not a placeholder.

6. **Module extraction — 3 of ~9 modules, off `ARCHITECTURE.md` §2.2's map:**
   - `server/modules/auth/routes.ts` — signup/login/logout/me/child-login/impersonation
   - `server/modules/community/routes.ts` — all 22 routes, flag-gated
   - `server/modules/ai-tutor/routes.ts` — all 5 routes, flag-gated
   - `server/core/auth/requireAuth.ts`, `server/core/safety/flags.ts` — shared by the above
   - Every extraction verified by: typecheck diff (confirms zero *new* errors vs. a captured 20-error baseline — see below), full test suite green, and for auth/community/ai-tutor specifically, dedicated characterization tests.

7. **CI** (`.github/workflows/ci.yml`) — typecheck (informational, see below), test (hard gate, needs zero secrets — runs the same embedded-postgres harness), readiness (no-op until `DATABASE_URL`/`OPENAI_API_KEY` secrets exist in the repo). Not run for real yet — no GitHub Actions access from this environment — but syntactically it's standard boilerplate; verify the actual runs once pushed.

8. **Characterization tests** for auth, children, and the kill-switched routes — written *before* the auth extraction, still green after it. `children`, `curriculum`, `daily-queue`, `mastery` routes are characterized only where the auth/children tests happen to exercise them incidentally (e.g. child creation) — not comprehensively, because those modules aren't being extracted yet.

---

## What's NOT done (the honest gap)

- **`children`, `curriculum`, `daily-queue`, `mastery`, `lessons` modules** — still in `server/routes.ts` (4,517 lines now, down from 5,604) and `server/storage.ts` (untouched, 4,556 lines). Current route line ranges for whoever resumes this:
  - children: 136–357 (CRUD), plus scattered `/api/children/:childId/*` sub-resources through ~2600
  - curriculum: 3118–3237 (`/api/curriculum/*`)
  - daily-queue: 3464–3642 (`/api/daily-queue/*`)
  - mastery: 1526–1567 (`/api/children/:childId/mastery`, `/skills/reinforcement`), wraps `progressionEngine`
  - lessons: 369–923 (`/api/plans/*`), 1592–3117 (`/api/adaptive/lessons/*`, audio, mastery-check, intervention) — **largest and most coupled, extract last, per ARCHITECTURE.md §2.2**
  - social/buddy (`/api/social/*`, `/api/buddy-profile/*`, 3643–4516) and journey/legacy (`/api/journey/*`, 3238–3463) aren't even on the Slice 0 module list — they're `legacy`/quarantine candidates per ARCHITECTURE.md §7, untouched, correctly so.
  - Extraction order per the architecture doc: children → curriculum → daily-queue → mastery → lessons. Each one should get its own characterization test *before* moving, the same pattern used for auth (commit `3e38fa0` then `811ee1a`).

- **De-Replit + host** (BUILD-PLAN Slice 0 item 7) — not attempted. The run's instructions were explicit: no deploys anywhere, this is local foundation work. The direct-OpenAI env swap and object-storage retarget are also untouched — they're deploy-adjacent, not local-safety-adjacent, so they were deprioritized in favor of the safety/test items that were the actual ask.

- **Wall B backbone is schema-only, not wired.** `consent_records`, `moderation_events`, `child_data_access_log` exist but nothing writes to them — no `SafetyService`, no `requireConsent` middleware, no `ageBand()`. That's explicitly Slice 1+ work per ARCHITECTURE.md §7 ("core/safety... is the only code that should read/write these directly"); Slice 0's job was the additive schema, which is done.

- **`learning_signals.channel` has no backfill.** Existing rows (if any exist in a real deployment) have `channel = NULL`. A follow-up migration mapping historical `signalType` → channel (documented inline in the schema comment) is needed before any code starts filtering on `channel` in production.

- **21 pre-existing TypeScript errors**, present on `slice-1-mastery-real` before this session touched anything (confirmed via `git stash` + typecheck diff before making any change). Not introduced by this session, not fixed by it either — see `.github/workflows/ci.yml`'s comment for why typecheck is informational-only in CI for now. Worth a dedicated pass, but doing it blind tonight (without tests covering the affected code) risked introducing real regressions for no Slice 0 benefit.

---

## What Slice 1 needs (per BUILD-PLAN.md, "The Elijah Path")

Slice 1 can start now — nothing above blocks it:

1. **`ChildShell` app-shell primitive** wrapping every child route (currently chrome is baked per-page).
2. **Promote `useTextToSpeech`/`useKaraoke`** out of `LessonPlayerCub` into a `NarrationProvider` at the shell root — the engine itself (server audio cache, word timestamps) is untouched and doesn't need rebuilding, only its scope changes.
3. **Tap-your-avatar + PIN-pad login** replacing the typed-username field in `ChildLogin.tsx` — resolves to the same `username`/`pinHash` server contract, no backend change needed.
4. **Tier-0 home + nav** — icon-only, auto-narrated, ≤3 choices; hard-code every child to Tier 0 for this slice (the real `resolveTier()` dial is Slice 3).
5. **One narrated math activity** end-to-end via the existing `LessonPlayerCub` path.
6. **Signal writes** — every step should emit into the widened `learning_signals` feed with a real `channel` value (`fluency` for nav/narration events, `mastery` for the activity attempt) — this is the first code that will actually use the Slice 0 schema widening.
7. **Elijah check** as an actual Playwright spec — `playwright.config.ts` is ready; run `npx playwright install` first, then write `tests/e2e/elijah.spec.ts` asserting no focusable text `<input>` on the child path and a narration call on every screen.

None of Slice 1's scope requires the deferred `children`/`curriculum`/`daily-queue`/`mastery`/`lessons` extraction to be finished first — that split is a parallel-track cleanup, not a Slice 1 dependency, per BUILD-PLAN's own dependency graph ("Slice 1... and Slice 3's signal-taxonomy groundwork run in parallel [after Slice 0]").

---

## Resume point (if picking this back up as more Slice 0 work, not Slice 1)

1. `git checkout slice-0-foundations`, `npm test` to confirm still green (21/21).
2. Write a `children` characterization test (mirror `tests/characterization/children.test.ts`, which already exists but characterizes CRUD only — extend it, or add curriculum/daily-queue/mastery coverage) for whichever module you're about to extract next.
3. Extract that module into `server/modules/<name>/routes.ts` as a Router (mirror `server/modules/auth/routes.ts` — no flag gating needed for these, unlike community/ai-tutor).
4. Typecheck-diff against the current 20-error baseline (`DATABASE_URL="postgres://x:x@localhost:5432/x" npx tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS"` — compare line-shifted output, not raw count, since pre-existing errors move as lines are removed).
5. `npm test` — must stay at 21+ passing, 0 failing.
6. Commit with the same pattern as `811ee1a` (what moved, why, what was verified).

---

## Round 8 final fix round (Jan 1, 2027, about 10:35 PM ET)

Fixed findings A to H from independent review 2 on kid-play.

- A: For grade 5 and up, "Find something new" now picks the hardest skill not yet done today before falling back to a skill already practiced today. A test finishes lessons through /complete for grades 7 and 5 and expects a different skill each time. It fails on the old code.
- B: Grade 5 and up with default math and reading stages start at hard on the server, for lessons and sibling races. New built-in older math (two-digit sums, multiplication, division, fractions) and reading (vocabulary, roots, figurative language) sets. Older kids at hard use only those built-in race questions, not earlier easy practiced ones.
- C: Stretch day picks hardest first for grade 5 and up.
- D: The parent goals card hides when there are no goals and labels the clamped grade. Grade lookups use the normalized grade. Goal progress counts FLUENT and TRANSFER instead of MASTERED.
- E: On screens 640px and wider, the sibling button moved to sit beside Help at the bottom, clear of signs and speakers. New overlap tests cover Elijah and Micah, normal and big-glowing, at 390x844, 1024x768 and 1280x800.
- F: "3rd grade" and "7th grade" parse correctly.
- G: Added picture-mode unit tests, older-kid normal tiles and race speaker e2e tests.
- H: Comment leftovers fixed. .qc-r8/ stays untracked.

Checks: tsc clean, 218 unit tests in 21 files pass, 55 e2e tests pass, build ok. Independent review 3: SHIP, A to H all FIXED, two NITs only.

Commits: 5887a39 (A), 849b8c4 (B), 365b214 (C to H). Preview deployed: preview-gate fast-forwarded to 365b214, Render deploy dep-dcs6v6ijnfac73aon2lg live with clear cache. Live JS index-TY493yjm.js matches the local build. Gate returns 401 without the password.

Undo: move preview-gate back to 9433bd3 and redeploy.

Open gaps: curriculum skills go up to grade 5 only, so grades 6 to 8 get grade 5 level work. Year-end goals exist only for K to 3, so the goals card is hidden for grades 4 to 8. For older kids at hard, math and reading lesson questions are replaced with the older built-in sets whether the lesson came from AI, a template bank or the fallback.

## NL-11 step 1: grades 6 to 8 content (Jan 1, 2027, about 10:55 PM ET)

- Added 48 skills for grades 6, 7 and 8 in shared/middleSchoolCurriculum.ts: per grade, 5 math (ratios and rates, integers, expressions and equations, geometry, statistics), 5 reading (comprehension, vocabulary and roots, figurative language, argument and evidence, writing), 3 science (life, earth, physical), 2 character values and 1 faith skill. 288 built-in questions (2 each at easy, medium and hard). Math answers are built from check formulas and recomputed in tests. Faith skills use KJV wording and are hidden for VALUES_ONLY children.
- server/seedMiddleSchool.ts adds only missing strands, skills, prerequisite links and goals, and runs on startup after the older seeds. Grades 6, 7 and 8 now use their own skills; above 8 counts as 8. Grades 6 to 8 own-grade skills are not held back by unrecorded earlier prerequisites. Year-end goals added for grades 4 to 8 with required skills, so progress counts FLUENT and TRANSFER.
- Grades 6 to 8 lessons use their skill's teach text and questions, and skip the early-learner hands-on add-ons.
- Checks: tsc clean, 231 unit tests in 22 files pass (13 new), 55 e2e pass, build ok. Round 8 tests that expected the grade 5 clamp were updated to the new grade 6 to 8 behavior.
- Commit b690949 on kid-play, pushed. Not deployed. Preview database not seeded yet; the startup seed will add the rows on the next preview deploy.
- Open: sibling races still use the generic older built-in sets; K to 3 goals still have empty required skills so they read 0%; no grades 3 to 5 science or character skills; fallback practice steps are still generic. Step 2 (sessions) not started.

## NL-11 step 2: kid sessions, K to 3 goals, older sibling races (Jan 1, 2027, about 11:12 PM ET)

- Kid sessions (KR5): new additive table child_sessions (migrations/nl11-child-sessions.sql, not applied to the preview database; apply at deploy before the new server starts). A session is recorded when a child starts a lesson or activity, answers a question, or starts or finishes a challenge or sibling race. Play while a parent is viewing as the child is never recorded. Gap rule: play within 30 minutes of the last recorded play continues the same session; more than 30 minutes idle starts a new one. Weeks run Monday to Sunday, America/New_York.
- Parent dashboard (/parent/dashboard) has a Sessions section with one card per child: "Sessions this week" and a Last 4 weeks list, with neutral wording and no streaks or targets. GET /api/parent/children/:childId/sessions returns 403 unless the logged-in parent owns the child, and 401 when not logged in.
- K to 3 year-end goals are linked to real skills of their subject and grade by the startup seed, only when their required skills are empty. Progress now counts FLUENT and TRANSFER.
- Sibling races and beat-your-best rounds for grades 6 to 8 draw from that grade's skill questions at the child's difficulty.
- Checks: tsc clean, 238 unit tests in 23 files pass (7 new), 56 e2e pass (1 new), build ok.
- Commits: 6512654 (sessions, goals, races), 4864718 (dashboard card and e2e). kid-play pushed. Not deployed.
- Open: sessions start counting only after the table exists and the new code is deployed; no backfill from earlier activity. Beat-your-best rounds share the race question picker, so they also use grade 6 to 8 questions. Independent review and phone/desktop walkthrough of steps 1 and 2 still to do before Michael sees it.
