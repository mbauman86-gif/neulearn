# Neulearn — Build Plan

**Companion to [`ARCHITECTURE.md`](./ARCHITECTURE.md).** That document resolves the design. This one sequences the build: vertical slices the agent workforce can execute in parallel, each with a **persona gate**, a **measurable-learning check**, and **quality gates baked in** (tests + readiness gate). The governing rule from the brief's §9: **no slice is "done" until it passes on real kid-testing criteria — not a vibe check.**

Model routing (per standing doctrine): architecture pass done on Opus; execution tracks run **Sonnet 5 default**, escalating effort before model. Slice 0's test/CI/readiness work lands **before** A/B/C so every refactor is checked against real behavior.

---

## Slicing principle

Slice by **vertical value**, not by layer. Each slice is a thin end-to-end path that a named persona can actually do, cutting through shell → route → core service → DB. A slice is not "build the identity engine"; it's "two dials visibly diverge for Censabella." The wall work happens *inside* the slice that needs it.

```
Slice 0  Foundations & Safety Floor      ← BLOCKS everything. Track D + pre-alpha safety.
Slice 1  The Elijah Path                 ← Wall C promotion. The brief's slice-1 candidate.
Slice 2  Mastery Evidence for Mom        ← Wall D surface.
Slice 3  The Two Dials Diverge           ← Wall A + Wall C dial. The hard one.
Slice 4  Homeschool-Mom Tooling          ← Pillar 2. Greenfield.
Slice 5  Community (COUNSEL-GATED)        🚧 nothing ships without external counsel.
```

**Dependency graph & parallelism:**
- Slice 0 is a hard prerequisite for all others (it creates the module boundaries, test harness, and safety flags everything else builds within).
- After 0: **Slice 1, Slice 2, and Slice 3's signal-taxonomy groundwork run in parallel** — different modules (`core/interface` + `ChildShell` vs `core/mastery` surface vs `core/signals` + `core/identity`), minimal overlap.
- Slice 3's *dial-divergence* work depends on Slice 1 (needs the shell to show a tier) and Slice 0 (needs the widened signal feed).
- Slice 4 depends on Slice 2 (builds on mastery evidence).
- Slice 5 depends on Slice 0's Wall B backbone **and** the counsel gate.

---

## Slice 0 — Foundations & Safety Floor

**Value:** the platform can be changed safely and cannot leak. Nothing kid-facing ships until this is green. This is the brief's Track A + Track D plus the §0 safety correction.

**Scope**
1. **Test harness + CI** — add `vitest` + `supertest` (API) + `playwright` (child-path e2e). GitHub Actions: typecheck → vitest → readiness, against an ephemeral Neon branch. Currently **zero** tests / CI / test deps — this is the biggest gap vs Michael's live repos.
2. **Readiness gate** — `npm run readiness`, matching the other brain instances: real DB round-trip, real OpenAI ping, real auth flow (parent signup → child login → fetch one lesson). Red build if any leg fails.
3. **Characterization tests, then module split** — capture current behavior of the hot paths, *then* extract `auth` → `children` → `curriculum` → `daily-queue` → `mastery` → `lessons` from the `routes.ts`/`storage.ts` monoliths into `modules/` + `core/` per ARCHITECTURE §2.2. Enforce the store-access rule.
4. **`core/signals` widening** — add `channel` column + index; formalize `data` as a Zod discriminated union; keep the single write path.
5. **Wall B floor (§7)** — add `children.dateOfBirth` + `ageBand()`; `consent_records` + `requireConsent` middleware; `moderation_events`; `child_data_access_log`; soft-delete/retention fields.
6. **Pre-alpha safety gate (§0)** — put `community/*` and free-text `ai-tutor` behind `COMMUNITY_ENABLED=false` / `AI_TUTOR_FREETEXT=false` → `403`. Add a test asserting they're unreachable when off. **Kill the current ungated `ai_teacher` free-text path outright** (`routes.ts:4759–5119`) — it sends arbitrary child input to OpenAI; it is not gated-for-later, it is removed. The rebuilt lesson-bound helper (Wall B-2) is part of lesson delivery (Slice 1 onward, scoped server-side to a lesson instance), and `AI_TUTOR_FREETEXT` "on" means *lesson-bound helper*, never *free-text tutor*.
7. **De-Replit + host** — direct OpenAI (env swap), object storage target swap, deploy the modular monolith to Railway + Neon (ARCHITECTURE §8).

**Persona gate:** none (infra slice).
**Measurable-learning check:** n/a — but the **anti-theater test** lands here: assert no path promotes past `DEVELOPING` on same-day/same-context evidence (guards Wall D against regression, brief §5).
**Quality gate (the bar for "done"):** CI green; readiness passes; community/ai-tutor return 403 when flagged off; every extracted module has characterization tests; `git` history shows the split preserved behavior.

---

## Slice 1 — The Elijah Path (Wall C promotion)

**Value:** a pre-reader logs in and completes one narrated activity end-to-end, unassisted. This is the brief's named slice-1 candidate and the exact path both prior attempts failed.

**Scope**
1. **`ChildShell` app-shell primitive** — one shell wrapping every child route; chrome no longer baked per-page (ARCHITECTURE §5.1).
2. **Promote TTS to shell scope** — lift `useTextToSpeech`/`useKaraoke` out of `LessonPlayerCub` into a `NarrationProvider` at the shell root; `useNarration()` available on login, home, nav, lesson. Salvage the engine as-is (server audio cache + word timestamps) — only its scope changes.
3. **Tap-your-avatar + PIN-pad login (Tier 0)** — replace the typed-username field in `ChildLogin.tsx` with avatar selection → PIN pad, resolving to the existing `username`/`pinHash` (server contract unchanged). *This is the single change that unblocks Elijah.*
4. **Tier-0 home + nav** — icon-only wayfinding, auto-narrated on load, ≤3 choices; the `TodayCub` cards get narration calls (they have `hasAudio` flags today but never call TTS at the home level).
5. **One narrated math activity** — reuse the working `LessonPlayerCub` path for a single math skill, entered entirely by voice/tap.
6. **Signal writes** — every step emits `fluency` + `mastery` signals into the widened feed.
7. **Hard-code Tier 0** for this slice (the *resolver* comes in Slice 3) — pin every child to Cub so the path is testable now.

**Persona gate — Elijah check:** Playwright run: tap avatar → PIN → home → complete one math activity, asserting **(a)** no text `<input>` is focusable anywhere on the path, and **(b)** a narration call fires on every screen (login, home, activity). Zero typing, zero required reading, zero adult help.
**Measurable-learning check:** the activity records a real `mastery`-channel attempt (`updateChildMastery` runs, `child_skill_progress` row moves) — proving the path produces evidence, not just completion.
**Quality gate:** Elijah Playwright test green in CI; readiness still green; manual run on a real pre-reader (Michael's kid) confirms unassisted completion.

---

## Slice 2 — Mastery Evidence for Mom (Wall D surface)

**Value:** a skeptical, non-technical parent looks at the dashboard and trusts what her kid actually learned. The engine already exists; this slice is the *surface* it never got.

**Scope**
1. **`core/mastery.getEvidence()`** — translate the existing gate fields (`contextVarietyCount`, `practiceDaysCount`, `firstProficientAt/FluentAt`, retention windows) into plain language (ARCHITECTURE §6). Never "94% complete."
2. **`mastery_evidence_snapshot`** — materialized on attempt for fast dashboard reads.
3. **Mom dashboard evidence cards** — replace the placeholder parent pages with per-skill evidence: "right N of M times, across K kinds of problems, on D different days, including R days after first learning it — that's why we call it learned."
4. **Wire the engine unchanged** — `progressionEngine.updateChildMastery` is salvaged verbatim; this slice only reads and renders.

**Persona gate — Ashlee check:** she reads one child's evidence and states, in her own words in **under a minute**, what it *proves* — no jargon, no completion-percentage stand-in. Run it as a literal timed test with her.
**Measurable-learning check:** the card's claim is backed by the actual spacing/varied-context data behind it — a reviewer can trace every sentence to a DB field.
**Quality gate:** Ashlee check passes on a real skill with real data; anti-theater test (from Slice 0) still green; no card renders a mastery claim without the evidence fields populated.

---

## Slice 3 — The Two Dials Diverge (Wall A + Wall C dial)

**Value:** the product visibly adapts *to the kid* — the north star made real and provable. The hard slice; the reason the architecture pass ran on Opus.

**Scope**
1. **`core/identity` inference** — scheduled reducer over `disposition` signals + the three-currency ratios + the declared-identity prior → decaying mind-lean weights in `child_identity_profile` (ARCHITECTURE §4). Mine the *existing* `reward_currency_events` and `buddy_profiles.identityTags` — don't re-collect.
2. **Dial 2 — path recommendation** — `recommendPath()` biases daily-queue skill framing/mode toward the lean; re-weights, never gates. Injection point is the existing `LearningMode` selector, now signal-driven instead of `child_settings`-driven.
3. **`core/interface.resolveTier()` — Dial 1** — `readingStage` as prior/floor, refined by `fluency` signals; stepped, hysteresis-guarded, never mid-session, parent-pinnable. Replaces the Slice-1 hard-coded Tier 0.
4. **Tier 1 (Ranger) + Tier 2 (Scholar)** — build the on-demand-narration and text-first shells so there's something to transition *to*.
5. **Mid-session integrity** — subject/pace switch mid-session doesn't re-resolve tier or break flow.

**Persona gate — Censabella check:** an automated fixture seeds two children with different signal histories (one exploratory/emerging, one depth/fluent) and asserts the dials **diverge** — different resolved tier and/or different recommended path — and that each divergence **traces to specific logged signals** (the test names the signal rows). Plus a flow test: switch subject mid-session, assert no tier flip and no state loss.
**Measurable-learning check:** the recommended path still advances real mastery (Dial 2 changes *framing*, not *rigor* — a re-weighted lesson still runs the same mastery gates).
**Quality gate:** Censabella fixture green in CI; divergence is signal-traceable (not random, not a static setting — the explicit anti-`learningStyle` guard); readiness green; re-evaluation demonstrably shifts a kid's lean when their signals shift.

---

## Slice 4 — Homeschool-Mom Tooling (Pillar 2)

**Value:** the homeschool-first market's actual need — portfolio, transcript, attendance, progress export — built on real mastery evidence. Thinnest area in both prior attempts; greenfield.

**Scope:** portfolio/transcript/attendance/state-reporting views composed from `core/mastery` evidence + lesson history; export (PDF/CSV) for state homeschool reporting. Built on Slice 2's evidence surface, not a parallel data model.

**Persona gate:** Ashlee (as founding homeschool user) can produce a term portfolio/report for one child without help.
**Measurable-learning check:** exported records reflect real mastery evidence, not completion counts.
**Quality gate:** export validates against a real state-reporting format; readiness green.

---

## Slice 5 — Community 🚧 COUNSEL-GATED

> 🚧 **HARD GATE — do not start without external children's-privacy counsel engaged.** Per ARCHITECTURE §7 and the brief §6: counsel must review **before** any community feature un-gates **or** any child data from outside Michael's immediate family enters the system. This slice re-enables `COMMUNITY_ENABLED` — the trigger. It cannot begin until: (a) Slice 0's Wall B backbone is real (consent, age-gating, moderation pipeline, retention, audit), **and** (b) counsel has signed off in writing. (Note: the AI lesson helper is **not** part of this slice — it's lesson-bound, rebuilt with lesson delivery, and never a free-text companion; see Wall B-2.)

**Scope — the two messaging walls made real (ARCHITECTURE Wall B-1), design-ready, build-blocked:**
- **Kid messaging:** mutual parental approval both sides (extends the existing `buddy_links` double-approval gate); kids message **only** in-app, **only** with approved friends; free-text kid↔kid rides on top of the approved-friend graph and is moderated (`moderation_events`), never a bypass of it. Pre-written reactions/pokes remain the default surface.
- **Adults never message kids** except a child's **own parent**. No general adult→child channel exists.
- **Certified-tutor slot:** model the `tutor` role + `tutor_credential` verification now, ship it **disabled behind its own flag** (distinct from `COMMUNITY_ENABLED`); enabling it needs identity + credential verification **and** its own counsel review. Do not let it ride in on the general community gate.
- Parent community (groups/posts/connections/messages): real moderation + `requireConsent` on the existing gated schema; adult identity verification.

**Persona gate:** counsel sign-off is the gate. No persona check substitutes for it.
**Quality gate:** moderation pipeline demonstrably works; no message path bypasses `requireConsent` or the approval graph; no adult→kid path exists outside own-parent (and, if ever, the separately-gated certified tutor); audit log captures all child-data access; counsel review documented.

---

## Standing quality gates (every slice, not just one)

Baked in per the brief's §9 "non-negotiable" list:

- **Readiness gate green** — real DB round-trip, real OpenAI call, real auth flow — before any slice is called done.
- **Persona gate is the definition of done** — Elijah / Censabella / Ashlee run as literal automated-or-manual checks, never vibe-checks.
- **No feature ships with zero tests** — the state both branches are in today; Slice 0 ends it and no later slice may reintroduce it.
- **Anti-theater test stays green** — Wall D cannot regress to completion-percentage mastery under deadline pressure.
- **Salvage discipline** — promote the proven TTS/karaoke engine and the mastery-real gates; do **not** resurrect the condemned scaffolding (parent-set `learningStyle`, silent text-dependent wayfinding, the cosmetic journey/avatar layer). Quarantined, flag-gated, not extended.

---

## What gets salvaged vs rebuilt (execution reference)

| Salvage as-is | Promote / re-scope | Build greenfield | Quarantine (don't extend) |
|---|---|---|---|
| `progressionEngine` mastery gates (Wall D core) | TTS/karaoke → app-shell `NarrationProvider` (Wall C) | `core/identity` inference (Wall A) | journey worlds / tiles / tools |
| `learning_signals` feed + write path | `readingStage` → Dial-1 prior | `core/interface` tier resolver (Dial 1) | avatar builder traits |
| `adaptiveEngine` lesson generation | `child_learning_profile` → +Wall-A consumer | Wall B backbone (consent/age/mod/retention/audit) | badge / inventory cosmetic |
| curriculum seeds (72 strands, 150+ skills) | three-currency events → disposition signals | mom evidence surface + mom tooling | community free-text (gated, counsel) |
| kid-to-kid safety-by-restriction default | `buddy_profiles.identityTags` → identity prior | module split of routes/storage | — |
