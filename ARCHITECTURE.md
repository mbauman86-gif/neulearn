# Neulearn — Architecture

**Companion to [`ARCHITECTURE-BRIEF.md`](./ARCHITECTURE-BRIEF.md).** The brief decided the *what* and *why* and left six Opus-grade *how* calls open (§8). This document resolves all six against the actual code on `slice-1-mastery-real`, verified by reading it — not the commit messages. The sliced execution plan lives in [`BUILD-PLAN.md`](./BUILD-PLAN.md).

**Status:** design complete, 2026-07-05. No feature code written. This is the input to the parallel execution tracks.

---

## 0. One correction to the brief — verified, and it changes the safety posture

The brief (§5, Wall B) states the parent-community schema "has **zero routes wired to it** anywhere in `routes.ts` — designed, then abandoned." **This is not true as of the current checkout.** There are 22 live `/api/community/*` routes (`routes.ts:5120–5600`), including:

- `POST /api/community/connections/:connectionId/messages` (`:5551`) — **free-text adult-to-adult messaging**, persisted to `parent_messages.content`.
- `GET/POST /api/community/groups/*/posts`, `/posts/:id/replies` — free-text group discussion.
- `GET /api/community/discover` — surfaces other parents' city/state/profile PII.

Every one is guarded only by `requireAuth`. There is **no consent gate, no age/identity verification, and no moderation pipeline** — `parent_messages` has bare `isReported`/`isHidden` booleans and nothing consumes them. There is also a **free-text child↔AI channel** (`ai_teacher` routes, `routes.ts:4759–5119`) where a child's typed/spoken input is sent to OpenAI.

This is exactly the class of thing [`verify-first`](../../.claude) exists to catch, and it re-frames the counsel gate. The brief treats community as a *future* feature whose counsel review is a fast-follow. In reality there is **already-deployed free-text social code** that, the moment a second family touches this instance, trips both triggers in the brief's own §6 hard gate ("any community/social feature goes live" **and** "any other family's child data enters the system").

**Consequence (folded into Slice 0 below):** these routes are a **must-disable-before-alpha** item, not a design-later item. They ship behind a `COMMUNITY_ENABLED=false` / `AI_TUTOR_FREETEXT=false` flag that returns `403` until Wall B is real *and* counsel has signed off. Michael's own-kids alpha does not need them, so nothing of value is lost by gating them now.

---

## 1. Guiding principle: four walls as a `core/` layer, everything else consumes it

The brief's single biggest instruction — the four walls are infrastructure that curriculum, mom tooling, career content, and the faith lane *consume*, not peer subsystems — maps directly to a code boundary:

```
server/
  core/            ← the four walls. No feature module may bypass these.
    signals/       Wall A+D shared feed — the ONE event stream, two dials read it
    identity/      Wall A — mind-lean inference + path-recommendation dial (Dial 2)
    interface/     Wall C — interface-tier resolution dial (Dial 1)
    mastery/       Wall D — mastery-evidence engine (wraps the salvaged progression logic)
    safety/        Wall B — consent, age-gating, data-min, moderation, audit (cross-cutting)
  modules/         ← consumers. Thin controllers over core services.
    auth/  children/  curriculum/  lessons/  daily-queue/  faith/
    parent-dashboard/  media/
    community/     (behind safety flag, counsel-gated — OFF)
    ai-tutor/      (free-text behind safety flag — OFF; narrated-prompt use stays)
  legacy/          ← quarantined cosmetic layer, flag-gated, not extended (see §7)
  platform/        ← db, http, sentry, openai client, object storage, seed
```

The rule that keeps this from rotting back into a 5,600-line `routes.ts`: **a feature module may only reach the database through its own `store.ts` (its own tables) or through a `core/` service — never another module's store.** The two dials specifically are the enforcement of "one signal system, two dials": both `core/identity` and `core/interface` are *read-only consumers* of `core/signals`. Neither owns a competing event table.

---

## 2. Module & service boundaries (resolves §8.1)

### 2.1 Deployment shape: modular monolith, not services

**Decision: one deployable Node process, hard internal module boundaries.** Microservices are wrong here — single founder, single database, alpha on his own kids, and his whole brain fleet (Clotine, ftp, Carrollock) is single-deploy Netlify/Supabase. Splitting into services would add ops surface with zero benefit at this scale. The discipline comes from the folder boundary and the store-access rule above, not from network boundaries.

### 2.2 How the monoliths decompose

`routes.ts` (5,604 LOC) and `storage.ts` (4,556 LOC) split along the domains the code already implies. Line ranges below are the extraction map (from the route/storage survey):

| Module | routes.ts source | storage.ts source | Notes |
|---|---|---|---|
| `auth` | 88–379 | 789–806 | express-session + `connect-pg-simple`, bcrypt, parent/child/impersonation. Self-contained. Extract first. |
| `children` | 382–612 | 809–947 | CRUD + `child_settings`. Owns the readingStage prior. |
| `curriculum` | 1814–1927 | 1328–1641 (skills half) | skills graph, `skill_edges`. Mostly seeded at boot. |
| `lessons` | 615–1341, 1961–3298 | 1641–1960 | **Largest & most coupled.** AI generation + delivery + audio cache. Extract last; wrap `adaptiveEngine.ts`. |
| `mastery` → `core/mastery` | 1408–1635, 1772–1813 | 1369–1601 | Wraps `progressionEngine.updateChildMastery`. |
| `daily-queue` | 3706–3888 | 4422–4481 | Isolated. `dailyQueueEngine.ts`. |
| `signals` → `core/signals` | 3430–3477 | (in `progressionEngine`) | One write route today; becomes the shared feed API. |
| `parent-dashboard` | 453–464, 3331–3429 | 1157–1288 | Reads mastery + identity + progression for the mom view. |
| `faith` | (embedded in lessons) | 1265–1273 | `devotionalService.ts`. Faith lens is a lesson decorator, not a subsystem. |
| `media` | 582–612 | 4500–4548 | `objectStorage.ts` already abstracted — swap target cleanly. |
| `legacy` (quarantine) | 3299–3704 (journey), 1496–1658 (avatar/badges/inventory) | 2036–2880 | Cosmetic. Flag-gated, not extended. |
| `community` (OFF) | 3889–4732, 5120–5600 | 2882–4422 | Disabled behind Wall B flag + counsel gate. |
| `ai-tutor` (free-text OFF) | 4754–5119 | 3566–3669 | Narrated-prompt playback stays; free-text child input gated. |

Extraction is mechanical and low-risk *if* Slice 0's test harness lands first (it characterizes current behavior so the split can't silently regress it). That ordering is non-negotiable and is why Track D precedes A/B/C in the brief's §9.

### 2.3 The four core services — interfaces

```ts
// core/signals — the ONE event stream. Owns learning_signals. (§3)
interface SignalService {
  record(childId: string, e: LearningSignal): Promise<void>;        // single write path
  query(childId: string, f: SignalFilter): Promise<LearningSignal[]>;
  // both dials read through query(); neither writes a competing table
}

// core/identity — Wall A, Dial 2 (what path gets recommended). (§4)
interface IdentityService {
  getProfile(childId: string): Promise<IdentityProfile>;   // mind-lean weights + confidence
  recommendPath(childId: string, ctx: PathContext): Promise<PathRecommendation>; // soft, never a lock
  reevaluate(childId: string): Promise<void>;              // decaying re-inference from signals
}

// core/interface — Wall C, Dial 1 (what the UI looks like right now). (§5)
interface InterfaceService {
  resolveTier(childId: string): Promise<InterfaceState>;   // { tier, source, narrationMode, density, navPattern }
  // reads fluency signals + readingStage prior; hysteresis-guarded; never mid-session
}

// core/mastery — Wall D (evidence a skeptical parent trusts). (§6)
interface MasteryService {
  recordAttempt(childId, skillId, outcome): Promise<void>; // wraps progressionEngine.updateChildMastery
  getEvidence(childId, skillId): Promise<MasteryEvidence>; // plain-language, spacing+context+retention
}

// core/safety — Wall B (cross-cutting middleware + tables). (§8)
interface SafetyService {
  requireConsent(scope: ConsentScope): Middleware;         // gates any child-data or community route
  ageBand(childId: string): Promise<AgeBand>;              // from DOB, treated as sensitive
  moderate(entity: ModeratableRef): Promise<void>;         // real pipeline, not isHidden booleans
  audit(access: ChildDataAccess): Promise<void>;
}
```

---

## 3. Signal taxonomy — one feed, three channels, two dials (resolves §8.2)

The existing `learning_signals` table is *already* the "one event stream" the brief mandates: `signalType` (text) + a flexible JSON `data` blob, one write path (`progressionEngine.recordLearningSignal`, `:371`), one route (`:3430`). **We keep the table and widen the taxonomy — we do not build a second pipeline.**

Every signal is tagged with a **channel** so consumers filter cheaply. The channel is the seam that lets one feed serve two dials plus the mastery engine without three collectors:

| Channel | Consumer | Signal types (● = exists today, + = add) |
|---|---|---|
| `mastery` | Wall D (`core/mastery`) | ● `QUESTION_ATTEMPT` ● `PRACTICE_ACTIVITY` ● `HINT_USED` ● `VOICE_ANSWER` — carry `isCorrect`, `contextTag`, `timeSpentSeconds`, `hintLevel`, `voiceConfidenceScore` |
| `disposition` | Wall A (`core/identity`) | + `SUBJECT_CHOICE` (what they pick when free) + `EXPLORE_VS_DEPTH` (breadth vs stick-with-it) + `PERSISTENCE` (retry after fail vs bail) + `HELP_SEEKING` (hint style) + `CREATE_ACTION` (build/make interactions) + `RETURN_AFTER_SKIP` (comeback) ● `SESSION_TIME` (time-of-day/length) |
| `fluency` | Wall C (`core/interface`) | + `NARRATION_REQUEST` (tapped to hear — reliance signal) + `READ_MODE_CHOICE` (read vs listen) + `KARAOKE_SPEED_SET` + `NAV_EVENT` (mis-taps, time-to-first-tap) |

**Crucial reuse — Wall A already has latent signal sources nobody wired to inference:**
- The **three-currency system** (`reward_state.depthCurrency / exploreCurrency / comebackCurrency` + `reward_currency_events`, with reasons `lesson_completed / new_subject / returned_after_skip / mastery_promoted`) *is* a disposition signal. depth-vs-explore-vs-comeback ratio ≈ a first-order mind-lean. `core/identity` mines it directly instead of re-deriving.
- `buddy_profiles.identityTags` (`maker / reader / artist / scientist / builder / leader / explorer / helper`) and `learningStyles` are the child's **self-declared** identity. Wall A treats these as a **prior**, reconciled against inferred behavior — divergence between declared and observed is itself signal.
- `child_learning_profile` already aggregates strengths/struggles/hintUsageRate/bestTimeOfDay/preferredInteractionTypes — but it feeds *only* the AI lesson prompt today (`adaptiveEngine.getLearningProfileContext`, `:826`). That's a content-difficulty consumer, not identity inference. Wall A is a **new consumer of the same aggregate**, not a new aggregate.

### 3.1 Schema for the feed

Keep `learning_signals`; add a `channel` column + composite index; formalize `data` as a Zod discriminated union in `shared/schema.ts` (today it's an untyped `json`, which is how bad data creeps in):

```ts
// add to learning_signals
channel: text("channel").notNull(),          // 'mastery' | 'disposition' | 'fluency'
// index (childId, channel, createdAt) — every consumer query is "recent signals for child in channel"
```

The two dials never read raw signals directly at request time. Each maintains a **projection** it refreshes on a cadence (post-session, cheap):
- `core/identity` → **new** `child_identity_profile` (mind-lean weights `{entrepreneur, engineer, teacher, …}`, each 0–1 with a confidence and a decay timestamp; plus the reconciled-vs-declared delta).
- `core/interface` → **new** `child_interface_state` (`resolvedTier`, `source: inferred|parent_pinned`, `lastEvaluatedAt`, rolling fluency summary).
- `core/mastery` → existing `child_skill_progress` (already a projection — the gate fields).

This is the concrete realization of "one signal-collection system, two dials": **one table + one channel column + three projections**, and the projections are the dials.

---

## 4. Wall A — Adaptive Identity Engine

**What exists:** nothing that infers temperament. The word "adaptive" in the codebase means *difficulty/pacing adapts to skill mastery* (`adaptiveEngine.ts`). Real, working, but answers "how well do they know this," not "what kind of mind is this." The brief's verdict holds.

**Design.** `core/identity` is a soft recommender with three parts:

1. **Inference** — a scheduled reducer over `disposition`-channel signals + the three-currency ratios + the declared-identity prior → mind-lean weights in `child_identity_profile`. Weights **decay** (a kid changes; last-30-days signals dominate) — this is what makes it "re-evaluates as the kid changes," the brief's explicit anti-lock-in requirement.
2. **Recommendation (Dial 2)** — `recommendPath()` biases the daily-queue skill selection and lesson framing/mode toward the child's lean (an engineer-lean kid gets build/visual framings of the same skill; an entrepreneur-lean kid gets goal/challenge framings). It **re-weights, never gates** — every kid can still reach every skill. The existing `LearningMode` (`hands_on|visual|story`) and the AI prompt's mode selector are the injection point; today they're picked by `child_settings`, and Dial 2 makes them signal-driven.
3. **Reconciliation** — inferred lean vs `buddy_profiles.identityTags`; surfaced to the parent as "we're noticing X," never asserted to the child.

**Anti-`learningStyle` guard.** The old `child_settings.learningStyle` is a parent-set signup dropdown — the failure mode the brief names. Dial 2 must be provably driven by *behavioral* signal history, not a static setting. The Censabella check (§Acceptance) is the gate: two kids with different signal histories must get demonstrably different recommendations, and the divergence must trace to specific logged signals.

---

## 5. Wall C — Adaptive Interface Layer (the wall that killed the last attempt)

**Root cause of death, confirmed in code:** login requires typing a username (`ChildLogin.tsx` — text field + PIN), and the K-2 `TodayCub`/`ChildHome` screens render lesson picks as **silent icon+text cards with zero narration calls**. The real TTS/karaoke engine (`useTextToSpeech`, `useKaraoke`) is scoped *exclusively* inside `LessonPlayerCub` and `AssessmentQuestion`. So the product was voice-first *inside a lesson* but text-dependent for *getting to one*. `child_settings.readingStage` is captured via a parent dropdown and **read nowhere in the client**. Both prior attempts built voice-first content on text-dependent wayfinding.

**The fix is structural, not cosmetic: tier becomes an app-shell primitive.**

### 5.1 Promote TTS/karaoke from lesson-scoped to shell-scoped

Today `useTextToSpeech` is imported by two lesson components. It moves up into a **`NarrationProvider`** at the `ChildShell` root, exposing `useNarration()` to *every* child surface — login, home, nav chrome, and lessons. The engine itself is salvaged as-is (server audio cache `POST /api/audio-cache`, base64 MP3, word timestamps for karaoke) — it's real and working; only its *scope* was wrong. This is the brief's "promote to app-shell primitive," made concrete.

```
ChildShell (reads InterfaceService.resolveTier)
  ├─ NarrationProvider   ← useNarration() everywhere; auto-narrates chrme at Tier 0
  ├─ NavPattern[tier]    ← icon-only | icon+text | text-first
  ├─ DensityTokens[tier] ← touch-target, text-size, choices-per-screen
  └─ <route content>
```

Every child route renders inside `ChildShell`. The chrome is no longer baked per-page (the current mistake) — it's one shell parameterized by tier.

### 5.2 Interface tiers (resolves §8.3)

**Three tiers, stepped, hysteresis-guarded.** The codebase already carries a latent two-register model ("Cub" built, "Wise" stubbed — `LessonPage.tsx:8` "switch on grade when Wise lands") and the Ari mascot has evolution stages. We formalize into three so there's a real middle:

| Tier | Reader | Login | Narration | Nav | Density / reading load |
|---|---|---|---|---|---|
| **0 — Cub** | pre-reader | **tap-your-avatar + PIN pad** (zero typing) | **auto-narrate all chrome** | icon-only | ≤3 choices, huge targets, karaoke 0.85, near-zero text |
| **1 — Ranger** | emerging | avatar + PIN | narration **on-demand** (tap-to-hear) | icon+label | more choices, karaoke 1.0, short labels, some typing allowed |
| **2 — Scholar** | fluent-for-grade | username or avatar | narration background/optional | text-first, deeper | standard density, richer wayfinding |

**Login is the make-or-break.** Tier 0 replaces the typed username with **tap-your-avatar → PIN pad** against the existing `children.username`/`pinHash` (the PIN stays; only the username *typing* is removed — the server contract is unchanged, the client just resolves the avatar to its username). This single change is what unblocks the Elijah check.

**Dial 1 mechanics.** `resolveTier()` uses `readingStage` as a **prior/floor** (parents aren't wrong about their pre-reader) and refines with `fluency`-channel signals over a rolling window. Transitions are:
- **Stepped** (0→1→2, one step at a time), never skip.
- **Hysteresis-guarded** (promote only on sustained evidence across ≥N sessions; demote far more reluctantly) so a bad day doesn't yank the UI.
- **Never mid-session** — tier is resolved at shell mount and frozen for the session.
- **Parent-pinnable** — an accessibility/dyslexia override (`dyslexiaSupport` already exists) sets `source: parent_pinned` and the dial stops overriding it.

This is Dial 1 of the one-signal-two-dials, and it satisfies the brief's "harder chrome, not just harder content."

---

## 6. Wall D — Real Measurable Learning (don't regress to theater)

**What exists is genuinely good and is the one thing to *not* rebuild.** `progressionEngine.updateChildMastery` (`:430`) implements real mastery-real gates, verified by reading them:

```
PROFICIENT → ≥80% success AND ≥5 attempts AND ≥3 distinct contexts AND ≥2 distinct days
FLUENT     → ≥90% AND ≥7 attempts AND ≥4 contexts AND ≥4 days AND PROFICIENT for ≥3 days (retention)
TRANSFER   → ≥95% AND ≥10 attempts AND ≥5 contexts AND ≥7 days AND FLUENT for ≥7 days (long retention)
```

`child_skill_progress` already persists every dimension the evidence needs: `contextVarietyCount`, `contextTagsSeen`, `practiceDaysCount`, `firstProficientAt`, `firstFluentAt`, `lastPracticeTimestamp`. Spacing and varied-context are enforced, not decorative. This is the salvaged Wall D core.

**What's missing is the *surface*, not the *engine*.** The evidence exists in the DB in machine terms; nothing turns it into something a skeptical, non-technical parent reads in under a minute. That's the entire Ashlee check, and it's the gap.

**Design.** `core/mastery` wraps the existing engine unchanged and adds `getEvidence()`, which translates the gate fields into plain language:

> *"Addition within 10 — **Fluent**. Ada got this right 9 of 10 times, across 4 different kinds of problems, on 4 different days over two weeks — including 5 days after she first learned it. That's why we're calling it learned, not just finished."*

Never `"94% complete"`. Completion percentage and attempt counts are explicitly **not** evidence (the brief's hard line). The dashboard shows contexts, days, and retention windows because those are what a spacing/transfer claim actually rests on. A **materialized `mastery_evidence_snapshot`** (refreshed on attempt) keeps the mom dashboard fast without recomputing gates on every page load.

**Anti-regression guard (belongs in CI, per §9):** a test asserts that no code path can promote past `DEVELOPING` on same-day, same-context evidence. The May-2026 "mastery theater" finding (PROFICIENT at 75%/3-attempts, no spacing) recurs the instant someone "simplifies" the gates under deadline; the test makes that a red build.

---

## 7. Wall B — Child-Safety / Privacy Core (resolves the §8.5 safety half)

**What exists:** the good part is the kid-to-kid **safety-by-restriction** pattern (pre-written reactions/pokes only, no free-text channel between children — verified). Keep it as the default. But per the brief it's safety *by omission*; underneath it there is no architecture. And per §0, there is now *also* live free-text adult messaging and child↔AI text with no gate at all.

**The compliance backbone is greenfield.** Concretely:

- **Age.** There is **no DOB/age field anywhere** — only `grade` (text). You cannot age-gate without age. Add `children.dateOfBirth` (treated as sensitive; the `ageBand()` derivation is what the app actually consumes, so DOB itself never needs to leave `core/safety`). This is a real data-minimization tension the brief's "privacy by omission" hid: *knowing* age is a prerequisite to *protecting* by age.
- **Consent.** Add `consent_records` (subject child, granting parent, scope, policy version, timestamp, revocation). `SafetyService.requireConsent(scope)` is middleware on every child-data and community route. For Michael's own-kids alpha, his consent under his own parental authority is the model record — the mechanism is exercised from day one even though the counsel engagement isn't yet triggered.
- **Moderation.** Replace bare `isHidden`/`isReported` booleans with a `moderation_events` table + a real review queue, wired before any free-text feature un-gates.
- **Retention.** Add soft-delete + a purge policy (retention window, right-to-delete). No table has this today.
- **Audit.** Add `child_data_access_log` — who/what read child data — because "we can show what we did with a kid's data" is table stakes for the counsel review.
- **Gate the live surfaces now** (§0): `community/*` and free-text `ai-tutor` behind `COMMUNITY_ENABLED` / `AI_TUTOR_FREETEXT`, default `false`, returning `403`.

### The two communication walls — canonical design intent (Michael, final)

These are the rules the rebuilt community and AI surfaces must satisfy by *architecture*, not by policy-after-the-fact. Both replace the current ungated implementations (§0), which Slice 0 removes outright.

**Wall B-1 — Kid messaging (parent-gated, in-app, closed graph).**
- **Mutual parental approval, both sides.** A friend link is active only when *both* children's parents have approved it. This extends the existing `buddy_links` double-approval states — that gate is correct and is kept; free-form messaging is what's added on top of it, not a new approval model.
- **Kids message only inside the app, only with approved friends.** No email/SMS/off-platform bridge; no discovery-to-DM path. The message graph is the approved-friend graph and nothing else.
- **Adults NEVER message kids** — with exactly two exceptions: (1) a child's **own parent**, and (2), as a *possible future tier only*, a **certified tutor**. There is no general adult→child channel, ever.
- **Certified-tutor slot: design the seam, gate it hard.** Model the tutor role and a `tutor_credential` verification requirement now (so the data model isn't retrofitted later), but ship it disabled behind its own flag distinct from `COMMUNITY_ENABLED`. Enabling it requires identity + credential verification **and** its own counsel review — it does not ride in on the general community gate.
- Kid-to-kid **safety-by-restriction** (pre-written reactions/pokes) remains the default surface; free-text kid↔kid messaging is the approved-friend-only escalation on top of it, moderated (`moderation_events`), never a bypass of the approval graph.

**Wall B-2 — AI chat is the kid's LESSON HELPER, not an open-ended companion.**
- The rebuilt AI channel is **lesson-bound by architecture**: its context is constrained to the current lesson (skill, step, the child's attempt), and it cannot free-roam into open-ended conversation. This is a structural constraint, not a prompt guideline — the request is scoped to a lesson instance server-side, and input outside that scope is refused.
- This **materially shrinks the safety surface** versus the current `ai_teacher` free-text implementation (`routes.ts:4759–5119`), which sends arbitrary child input to OpenAI. A lesson-grounded helper has a bounded input space and a bounded purpose; an open companion does not.
- `AI_TUTOR_FREETEXT` is therefore reframed: **Slice 0 kills the current ungated free-text path outright**, and the flag's "on" state means *lesson-bound helper*, not *free-text tutor*. The open-ended companion is not a later tier of this — it is out of scope by design.

### The counsel checkpoint (hard gate, marked)

> 🚧 **COUNSEL GATE.** External children's-privacy counsel must engage **before** any of: (a) any community/social feature un-gates, (b) any child data from outside Michael's immediate family enters the system, or (c) the certified-tutor slot (Wall B-1) is enabled — which requires its *own* counsel review plus identity/credential verification, on top of the general gate. Internal alpha on Michael's own kids under his own parental authority proceeds without external counsel. Wall B's backbone (consent/age/moderation/retention/audit) is built *now* so the gate is a review, not a rebuild — but no `COMMUNITY_ENABLED=true`, no certified-tutor channel, and no second family, ships without it. This gate is called out again at Slice 5 in `BUILD-PLAN.md` and must not be quietly stepped over.

---

## 8. Hosting / infra (resolves §8.4)

**Two-phase, migration-minimizing.**

**Alpha (now, Michael's kids) — get off Replit's proprietary bits, keep everything else.** The app is a stateful Express monolith with `express-session`/`connect-pg-simple`, long-running OpenAI plan-generation calls, and a server that also serves the Vite build. That shape fights Netlify Functions / Supabase Edge (time limits vs multi-second lesson generation). So for alpha:
- **Host:** one always-on Node container on **Railway** (or Render) — persistent, websocket/long-request friendly, ~$5–20/mo. No auth/session/storage rewrite.
- **DB:** **keep Neon** (already wired, works). Don't migrate to Supabase yet.
- **AI:** swap the Replit AI proxy (`AI_INTEGRATIONS_OPENAI_BASE_URL`) for **direct OpenAI** — one env change; the client is already the standard `openai` SDK.
- **Object storage:** `objectStorage.ts` is already abstracted; point it at S3-compatible storage (Backblaze B2 / Supabase Storage). Small, isolated change.
- **Cost model:** OpenAI is the only real variable cost, and guardrails already exist (`ENV.md`: $50 soft / $150 hard, karaoke audio pre-warmed and cached so replays are free). Alpha infra ≈ **$20–40/mo** all-in.

**Beta (fleet alignment) — its own track, not now.** Migrating to **Supabase** (Postgres + Auth + Storage) to match Clotine-brain / ftp-brain / Carrollock, following [`deploy-runbook`](../../.claude). The real work is `express-session` → Supabase Auth; sequence it *after* the walls prove out, and keep long lesson-generation on a Node worker (or make it an async job) rather than forcing it into an edge function. Client can then move to Netlify static + a thin Node service.

Decisive default: **Railway + Neon + direct OpenAI for alpha; Supabase alignment deferred to beta.** Minimize migration so the walls get built, not the infra re-plumbed.

---

## 9. Schema evolution (resolves §8.5)

**Keep the large majority.** The Drizzle schema is well-formed. Changes cluster into add / extend / quarantine / disable:

**ADD (Wall B — §7):** `children.dateOfBirth`; `consent_records`; `moderation_events`; `child_data_access_log`; soft-delete + retention fields on child-owned tables.

**ADD (the dials — §3.1):** `learning_signals.channel` + index; `child_identity_profile` (Wall A projection); `child_interface_state` (Wall C projection); `mastery_evidence_snapshot` (Wall D read-surface). Formalize `learning_signals.data` as a Zod discriminated union in `shared/schema.ts`.

**EXTEND, don't replace:** `child_skill_progress` already has the gate fields — untouched. `child_learning_profile` gains a Wall-A consumer, not a rewrite. `child_settings.readingStage` is promoted from parent-only-and-ignored to the Dial-1 prior/floor.

**QUARANTINE (cosmetic, §7 legacy):** `world_definitions`, `journey_tiles`, `child_world_progress`, `world_tools`, `child_world_tools`, `avatar_state` (builder traits), `badge_definitions`/`inventory_items`/`child_inventory`. The brief flags these 0% relevant to the four walls and recommends cutting; they stay as flag-gated `legacy/` (not deleted — Michael's call) and are **not** extended. Gamification "sits on top of the real engine," so keep XP/streak hooks thin and optional.

**DISABLE (§0):** community + buddy free-text + ai-tutor free-text tables retained, routes gated `false`.

Migration is additive and safe — no destructive drops, existing data preserved, `drizzle-kit push` per column group.

---

## Acceptance — the persona gates are the definition of done

The brief's acceptance criteria are not vibe-checks; they are the literal gates on each slice (detailed per-slice in `BUILD-PLAN.md`). Restated as the checkable bars they map to:

- **Elijah check (Wall C / Slice 1):** pre-reader taps his avatar, enters PIN, reaches home, and completes one narrated math activity — **zero typing, zero required reading, zero adult help** anywhere on the path. Enforced by a Playwright run that asserts no text `<input>` is focusable on the child path and that narration fires on every screen.
- **Censabella check (Wall A / Slice 3):** two dials **provably diverge** for her vs a default kid — different tier and/or different recommended path — traceable to specific logged `disposition`/`fluency` signals, and switching subject/pace mid-session doesn't break flow.
- **Ashlee check (Wall D / Slice 2):** she reads one child's mastery evidence and says, in her own words in under a minute, what it *proves* — no jargon, no "94% complete."

And the standing quality gate from §9: **a readiness gate matching the other brain instances** (real DB round-trip, real OpenAI call, real auth flow) plus **no feature ships while there are zero tests** — currently true, and the single biggest gap versus Michael's live repos. Slice 0 closes it before anything else moves.
