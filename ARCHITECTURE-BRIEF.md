# Neulearn — Architecture Brief

**Purpose of this document:** hand off everything known — vision, prior-attempt audit, decisions already made, and open technical calls — to a fresh architecture session (Opus, per model-routing doctrine) so it can design the rebuild without needing this conversation's history. Nothing in this repo has been rebuilt yet. This is the input to that pass, not the pass itself.

**Status as of 2026-07-05:** recon complete, decisions below are final (from Michael), architecture design not started.

---

## 1. North star

AI-adaptive learning, K-12. The core premise: **the app adapts to the kid, not the reverse.** It reads signals of how a child's mind works (entrepreneur mindset, teacher mind, engineer mind) and routes them down paths that keep *them* engaged — flexible goals, flexible lessons, their pace.

**Founder story (use in framing, not just as backstory):** Michael was a product of a failed school system — an entrepreneur mind completely left out, made to feel dumb — yet he learns fast when genuinely engaged. Neulearn exists so no kid feels that. This is the test every architecture decision should be checked against, alongside the two named personas below (§4).

## 2. Vision pillars, business priority order

1. **Adaptive engine per student** — the core premise above, made real.
2. **Great features for moms** — homeschool-first market. Michael's own family homeschools; Ashlee and their kids are the founding users and test bed, not a hypothetical persona.
3. **Community for kids and families** — Facebook-Messenger-Kids model: parent-approved contacts only, highly secure. Child safety/privacy is first-class architecture, not a bolt-on (see §6).
4. **Career development and leadership lessons** (later) — the entrepreneur path grows into this over time.
5. **Optional Christian curriculum lane** for Sunday schools, tied to the kid's week, opt-in only. Broader lanes beyond homeschool are possible later.

## 3. Four load-bearing architectural walls

Everything else in the product (curriculum delivery, mom tooling, career content, the Christian lane) is a *consumer* of these four, not a peer subsystem. This is the single biggest architectural instruction in this brief.

### Wall A — Adaptive Identity Engine (serves Pillar 1)
Infers how a child's mind works from behavior and routes them toward paths that keep them engaged (entrepreneur / engineer / teacher mind, etc.) — a soft recommender, never a track lock-in, that re-evaluates as the kid changes.

**Decision (final, 2026-07-05): ONE signal-collection system, two dials.** There is a single behavioral-signal layer per child. Two things read from it:
- **Dial 1 — interface tier** (Wall C): what the UI looks like right now for this kid.
- **Dial 2 — learning path** (Wall A itself): what content/track gets recommended right now for this kid.

Do not build two separate signal pipelines. One event stream, two consumers.

### Wall B — Child-Safety / Privacy Core (serves Pillar 3)
Consent capture, age-gating, data minimization, moderation, identity verification — designed in from day one, never bolted on. See §6 for the counsel-review gate; this wall cannot ship a live community feature without it.

### Wall C — Adaptive Interface Layer (new, elevated 2026-07-05 — the wall that killed the last real attempt)
The interface itself changes shape with the reader. Young-kid mode: voice-first, narrated everything, icon/picture navigation, near-zero required reading, feels like a game. As reading level rises, denser UI unlocks — **not just harder content, harder chrome.** This must be an app-shell primitive (covers login, home, navigation) — not a lesson-content feature, which is exactly how both prior attempts got it wrong (see §5).

### Wall D — Real Measurable Learning / Mastery Evidence Core (new, elevated 2026-07-05, pillar-grade)
A mastery model that produces evidence a skeptical parent can trust, surfaced on the mom dashboard. **Never engagement theater.** No mastery claim ships without a spacing / varied-context check behind it — completion percentage and attempt counts are not evidence. This is a hard requirement, not a nice-to-have, because it already went wrong once (see §5, "mastery theater" finding).

---

## 4. Acceptance criteria

Michael's own words for what this needs to be: *"intuitive, exciting, adaptive, fun, but real measurable learning."* Translated into checkable bars:

| Word | Concrete bar |
|---|---|
| **Intuitive** | The Elijah check (below) passes: zero adult assistance, zero required reading. |
| **Exciting / Fun** | Kids choose to return without being told to. Gamification sits *on top of* the real engine, never instead of it (this was already decided in earlier product notes — still holds). |
| **Adaptive** | Both dials on the one signal system visibly change for the same child within a defined window — you can point to a specific before/after in what the UI shows and what path gets recommended, driven by real usage, not a static parent-set setting (the failure mode of `learningStyle` in the old code — see §5). |
| **Real measurable learning** | Wall D holds: the mom dashboard shows spaced-retention / varied-context mastery evidence, not completion theater. |

### Persona checks (named, repeatable gates — run these, don't vibe-check them)

- **Elijah check** (pre-reader, the persona that already broke the last attempt): Elijah logs in, reaches the home screen, picks and completes one full lesson, entirely unassisted — voice and icon navigation only, no typed text required anywhere in that path.
- **Censabella check** (needs true adaptivity): verify the two dials actually diverge for her vs. a default kid — a different interface tier and/or a different recommended path, provably tied to her behavioral signal history, and that switching subjects or pace mid-session doesn't break flow.
- **Ashlee check** (skeptical, non-technical parent — the mom-dashboard bar): she can look at the mastery evidence for one of her kids and describe, in her own words in under a minute, what it actually proves — no jargon, no "94% complete" standing in for "does my kid actually know this."

---

## 5. Prior attempts — audit summary

Two real attempts exist. **Neither survived as a local checkout anywhere** — GitHub (`github.com/mbauman86-gif/neulearn`, public) is the only surviving copy prior to this workspace being created today. This repo (`~/Projects/neulearn`) is now checked out on `slice-1-mastery-real`, the furthest-along branch.

| Branch | What it is | Commits | Last activity | LOC |
|---|---|---|---|---|
| `main` | Raw original Replit export | 2 | 2026-05-01 | 39,075 |
| `slice-1-mastery-real` | The "rebuild in Claude" attempt | 21 | 2026-05-05 (then dormant) | 43,610 |

**Structural problems (both branches):** single 5,300-5,600-line `server/routes.ts`, single 4,556-line `server/storage.ts` — no domain modules. Zero test files, zero CI, zero readiness gate on either branch.

**Weighed against the four walls above, verified by reading the actual code (not trusting commit messages or old notes):**

- **Wall A does not exist in either attempt.** What both branches have is a *content-mastery* engine (`progressionEngine.ts`, `interventionEngine.ts`, `masteryCheck.ts`, `dailyQueueEngine.ts`, ~2,700 LOC) that adapts difficulty/pacing to skill mastery — real, working, DB-backed. It answers "how well do they know this skill," not "what kind of mind is this." Zero code infers temperament or routes a path; the concept exists only in two aspirational code comments. The `learningStyle` field is parent-declared via a signup dropdown — the opposite of "inferred from behavior."
- **Wall B's compliance backbone does not exist.** No DOB/age field on the `children` table at all. Signup (`/api/auth/signup`) is plain email/password, no consent capture. "Moderation" in the schema is just `isHidden`/`isReported` booleans. No identity verification, no retention policy. The kid-to-kid safety-by-restriction pattern (pre-written buddy reactions only — verified, no free-text channel between kids anywhere) is genuinely good and worth keeping, but it's safety by omission, not safety by architecture. The parent-community schema (`groupPosts`, `communityGroups`, `parentConnections`, virtual co-ops — maps to Pillars 2/3) is fully designed in the database and has **zero routes wired to it** anywhere in `routes.ts` — designed, then abandoned.
- **Wall C — traced the full navigation path, found the actual cause of death.** `ChildLogin.tsx` requires typing a username (no tap-your-avatar pattern) — a barrier before the product even starts. `ChildHome.tsx` and the rebuild's `TodayCub` screen (built specifically for K-2!) render lesson picks as icon+text cards with **zero narration calls** anywhere. `child_settings.readingStage` (`pre_reader`/`emerging`/`fluent_for_grade`) is captured via a parent-facing dropdown in `EditChildDialog.tsx` and **never read anywhere else in the client** — same "collected but never acted on" pattern as the mastery engine. Real, working TTS/karaoke (`useTextToSpeech`, `useKaraoke`) exists — but scoped exclusively inside the in-lesson `LessonPlayerCub` component. No app-shell or layout-level narration wrapper covers login, home, or navigation chrome. **Conclusion: both attempts built voice-first content delivery but text-dependent wayfinding.** This is why Elijah couldn't navigate it — confirmed in code, not just in the real-world account.
- **Wall D — this already went wrong once and needs to not recur.** The May 2026 audit (predates this brief) found the original mastery model was "mastery theater": PROFICIENT triggered at 75% across 3 attempts, no spacing or varied-context tracking, learning signals collected but never read. The rebuild branch fixed this for real (spaced retrieval + varied-context TRANSFER checks are genuinely implemented in `progressionEngine.ts`) — that part is legitimate and salvageable. The risk is regressing to theater if the rebuild isn't disciplined about it.
- **Pillar 2 (mom features)** is the thinnest of all in both attempts — a parent dashboard shell with two placeholder pages plus the unwired co-op schema above. No portfolio/transcript/attendance/state-reporting.

---

## 6. Child-safety and the counsel gate

**Decision (final):** flag children's-privacy compliance at the architecture stage — design Wall B in from the start — but the actual counsel engagement happens **before any community feature ships and before any data from a kid outside Michael's immediate family is collected.** Internal alpha on Michael's own kids, under his own parental authority, can proceed without external counsel. The moment either condition changes (any community/social feature goes live, or any other family's child data enters the system), counsel review is a hard gate, not a fast-follow.

---

## 7. Salvageable vs. rebuild-clean

**Salvage as infrastructure (not as the finished vision):**
- Behavioral signal collection (`learning_signals`, `child_learning_profile` tables + collection points) — the raw feed Wall A's inference layer needs; the collection plumbing exists, the inference/routing layer on top of it does not.
- The mastery-state algorithm in `progressionEngine.ts` (spaced retrieval, varied-context TRANSFER logic) — legitimate, becomes one input to Wall D, not the whole of it.
- Curriculum content: `seedCurriculum.ts` / `seedSkillsV2.ts` / `seedReadingTemplatesV2.ts` — 72 strands, 150+ skills, phonics templates. Real subject-matter labor, largely reusable regardless of engine architecture.
- The TTS/karaoke engine (`useTextToSpeech`, `useKaraoke`, audio cache) — real and working, needs to be **promoted** from lesson-content-only to an app-shell primitive (Wall C), not rebuilt from scratch.
- The kid-to-kid safety-by-restriction pattern (pre-written reactions/pokes only) — keep the default, wrap it in real Wall B architecture underneath.
- Design direction: `design_guidelines.md`, `.stitch/` assets, the Ari mascot/brand and its evolution-stage concept.

**Rebuild clean / greenfield — nothing to inherit:**
- Wall A's inference/routing layer itself.
- Wall B's compliance backbone (consent, DOB/age-gating, retention, moderation, identity verification).
- Wall C promoted to app-shell scope (the plumbing exists in miniature; the shell-level integration does not).
- Pillar 2 homeschool-mom tooling (portfolio/reporting/co-op) — the unwired schema is a rough sketch at best.
- `server/routes.ts` / `server/storage.ts` monolith split into domain modules.
- The old cosmetic layer (journey-board game, avatar builder, generic gamification) — 0% relevant to any of the four walls; recommend cutting rather than porting, though the design labor was real and it's Michael's call.

---

## 8. Open items for the architecture session (not decided here — genuinely Opus-grade calls)

This brief hands off the *what* and *why*. The *how* is still open:

1. **Module/service boundaries** for the four walls — separate services, a modular monolith, or something else — and how `server/routes.ts`/`storage.ts` get decomposed.
2. **Signal taxonomy for the one shared signal system** — exactly which behavioral events feed both dials (hint usage, voice confidence, subject choice, time-of-day, and session timing already exist as collected signals; decide what else Wall A's identity inference actually needs beyond what Wall D's mastery model needs, and how the schema represents both from one feed).
3. **Interface-tier breakpoints for Wall C** — how many tiers, what specifically changes at each (nav pattern, reading-load, density), and whether tier transitions are gradual or stepped.
4. **Hosting/infra decision** — stay on Replit for alpha, or move to the same Netlify/Supabase brain-instance pattern Michael runs for Clotine-brain/ftp-brain/Carrollock (worth strongly considering for consistency, but not decided here).
5. **Schema evolution plan** — how much of the existing Drizzle schema is kept/extended vs. redesigned, given the walls above didn't exist when it was written.
6. **Effort/timeline sizing and hosting cost model** for however this gets sequenced (alpha → beta → public per the existing phased-launch notes, if still applicable).

---

## 9. Proposed agent battle plan (for after this brief's architecture pass)

Per standing model-routing doctrine:
- **Architecture pass on `opusplan`** — resolve §8 before any code moves. This is genuinely hard reasoning (cross-cutting module boundaries touching all four walls), not routine execution.
- **Parallel execution tracks once architecture is set (Sonnet 5 default):**
  - Track A — domain-module split of `routes.ts`/`storage.ts`.
  - Track B — Wall C promotion (TTS/karaoke from lesson-scoped to app-shell-scoped), starting with the Elijah-check path (login → home → one lesson).
  - Track C — Wall A signal-taxonomy + inference layer, built on the existing (real) signal collection.
  - Track D — test harness + CI + a readiness gate, stood up **before** A/B/C land, so refactors are checked against real behavior.
- **Quality gates, non-negotiable:**
  - A readiness gate matching Michael's other brain instances (real DB round-trip, real OpenAI call, real auth flow).
  - The Elijah check and Censabella check (§4) as literal automated or manual gates before calling any alpha slice done — not a vibe check.
  - The Ashlee check on the mom dashboard before Wall D is called done.
  - No new feature ships while there are zero tests — currently true on both branches and the single biggest gate this project is missing relative to Michael's other live repos.
