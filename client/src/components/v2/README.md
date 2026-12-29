# Neulearn v2 components

The "v2" namespace holds the new visual rebuild born from `.stitch/BRIEF.md` + `.stitch/DESIGN.md`. These components live alongside the legacy components (`AdaptiveLessonPlayer.tsx`, `ChildHome.tsx`, etc.) so we can iterate on the new system without breaking the running app.

## Migration plan

1. Build the v2 components (in progress).
2. Behind a feature flag (`?v2=1` query param to start, then a child-settings toggle), route the lesson and home screens to v2 implementations.
3. Run alpha tests (Michael's son first, then 5-10 friends-and-family).
4. Once v2 is proven, retire the legacy components per screen.

## What's here

| Component | Purpose |
|---|---|
| `World/` | Ari's Island, the kid home. `IslandScene` draws the island and puts real buttons on it, `layout.ts` holds the landscape, portrait and phone layouts, `placeArt.tsx` the places and how they grow, `Seascape.tsx` everything around them. Also the treasure chest, beat-your-best round, Quiet Hill and Rest. |
| `LessonPlayerCub/` | The kid lesson: Goal, Show, Try, Check, Done, inside the place it belongs to. |
| `art/` | Pictures and treasures as SVG. Decorative: whatever shows one also says it. |
| `primitives/AriCub.tsx` | Ari, one drawing with moods. |
| `primitives/KidButton.tsx` | The chunky button for kid screens. |
| `primitives/AnswerTiles.tsx` | Answer tiles, shared by lessons and the challenge. |
| `primitives/AssessmentQuestion.tsx` | One question: prompt, counting objects, tiles, retry after a miss. |
| `primitives/Celebration.tsx`, `TreasureReveal.tsx`, `StarRow.tsx` | What happens after a finish. |
| `primitives/ProgressChip.tsx` | Stepping stones with Ari on them. |
| `primitives/FaithLensButton.tsx` | Open-book glyph with warm-gold halo. Opt-in to reveal scripture + perspective. |
| `primitives/KaraokeText.tsx`, `SpeedChip.tsx`, `CurrencyStrip.tsx` | Kept for the Wise register. Not used on kid screens. |

## Design tokens

Kid screens use the `kp-*` tokens from `client/src/lib/kpColors.ts` (the same file feeds Tailwind and the SVG art). Older screens use `nl-*` from `tailwind.config.ts`. NEVER hard-code hex values in components — if a value's missing, add it there.

Rules that are easy to break on kid screens: every line a child needs is spoken (`childCopy.ts`), tap targets are at least 64px and never move, and everything rests in its final place when the device asks for reduced motion.

## Fonts

Three font families are loaded in `client/index.html`:
- `font-nl-display` — Newsreader serif (headings, lesson goals)
- `font-nl-body` — Inter (chrome, UI labels)
- `font-nl-reading` — Atkinson Hyperlegible (lesson reading content, default for all body lesson text)

## TODOs (next pass)

- [ ] Other screens: Lesson Player Wise, Today Wise, Parent Dashboard, Welcome
- [ ] Wire `KaraokeText` to a new `/api/audio-cache/:hash` endpoint backed by `lesson_audio_cache` table
- [ ] Add Spanish localization scaffolding
