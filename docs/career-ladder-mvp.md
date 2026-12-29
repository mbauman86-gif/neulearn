# Career ladder MVP

A minimal scaffold of the certification ladder for the Smoke Alert pilot. It is off by default and holds sample data only. Nothing in it is a Smoke Alert standard.

## What was built

| Part | Where |
|---|---|
| Tables, all named `career_...` | `shared/careerSchema.ts`, listed in `drizzle.config.ts` |
| Knowledge and field gates, as pure functions | `server/core/mastery/gates.ts` |
| API under `/api/career` | `server/modules/career/` |
| Pages under `/career` | `client/src/pages/career/` |
| Sample data | `scripts/seedCareerSample.ts` |
| Tests | `tests/characterization/career-ladder.test.ts` |

How it works:

- **Two kinds of proof, never blended.** Checks prove knowing. Field sign-offs prove doing. Both must be complete for every skill before a certification is ready for review.
- **A person makes the award.** The software only says "ready for review." Voiding evidence never removes an award. It tells the person who voided it that the award needs a look.
- **Standing is worked out from evidence every time.** `career_competency_progress` is a saved snapshot and is not used for decisions.
- **Separate login.** Career members sign in at `/career/login`. Their session uses its own key, so parent and child sessions never count as career members.

### API

| Who | Route |
|---|---|
| Anyone | `POST /login`, `POST /logout`, `GET /me` |
| Employee | `GET /me/ladder`, `GET /me/evidence`, `GET /checks/:assessmentId`, `POST /checks/:assessmentId/submit` |
| Manager, approver, owner | `GET /manager/team`, `GET /manager/review-queue`, `POST /manager/signoffs`, `POST /manager/evidence/:evidenceId/void` |
| Approver, owner | `POST /awards`, `GET /owner/overview` |
| Pay admin, only if the company turns pay steps on | `GET /pay-steps`, `POST /pay-steps` |

Added beyond the original route list: `GET /checks/:assessmentId` (the page needs the questions, sent without answers), the void route (needed for check 9), and login helpers. `career_memberships` also has a `display_name`, because `users` only stores an email.

### Choices to confirm

The design left these open. Each is easy to change.

1. The 80% is total questions right out of total questions issued over the last 10 checks.
2. Only passed checks add a situation or a day.
3. If recent scores drop below 80%, the knowledge proof reopens until they recover. An award already made is not affected.
4. A later "Not yet" does not cancel two earlier "Meets standard" sign-offs. The approver sees every sign-off before awarding.
5. A manager can sign only for their own people. A second signer who is not the person's manager needs the approver role as well as sign-off authority.
6. Pay steps are visible only to people given `PAY_ADMIN`. Being an owner is not enough.
7. One login belongs to one company.

## Run it locally

You need a Postgres database. For a plain local one, set `DB_DRIVER=node-postgres`. Leave it unset for Neon.

```bash
export DATABASE_URL=postgres://USER:PASSWORD@localhost:5432/neulearn_career
export DB_DRIVER=node-postgres
export SESSION_SECRET=any-local-value
export OPENAI_API_KEY=not-used-by-career
export AI_INTEGRATIONS_OPENAI_API_KEY=not-used-by-career
export CAREER_LADDER_ENABLED=true

npm run db:push
npx tsx scripts/seedCareerSample.ts
npm run dev
```

Open `http://localhost:5000/career`. Only the exact value `true` turns the flag on. Without it every `/api/career` route returns 403 and the pages say "Career ladder is not enabled."

Use a separate database from family data. `npm run db:push` now creates the empty `career_` tables in whatever database it points at, whether or not the flag is on.

### Sample logins

| Login | Role |
|---|---|
| `tech@example.test` | Employee |
| `manager@example.test` | Manager with sign-off authority |
| `owner@example.test` | Owner |

The password is `CAREER_SAMPLE_PASSWORD` if set when you seed, otherwise `sample-only-password`. In production the script refuses to run without the variable. Running the seed twice changes nothing.

The sample tech starts with no evidence. Because of the 7 day recheck, the full path to an award cannot be clicked through in one day.

## Not built

- **Employee and manager:** practice items, asking for a second look, invite links, saving a sign-off on the iPad to send later. A failed send keeps the form on screen, and sending it again is safe, but closing the page loses it.
- **Owner:** screens to edit roles, levels, content, authority or people. These are set in the database for now. Also suspending or revoking an award, recording outside credentials, an expiring soon list, CSV export and an audit log page.
- **Pay:** any amounts, any page for pay steps, any link to payroll. Pay steps are off.
- **Renewal rule:** after an award expires, the old evidence still counts toward a new one.
- **Site root:** `/` still sends people to the parent login. Career members should bookmark `/career`.

Before real employee data, from the design: set a real `SESSION_SECRET` (the code has a hard-coded fallback), close public signup on that instance, limit login attempts, and test a backup restore. None of these are done.

## Acceptance check results

Run on December 28, 2026 with `npm test`: 57 of 57 tests pass, 21 existing and 36 new. `npx tsc` reports the same 20 errors as before this work.

| Check | Result |
|---|---|
| 1. Flag off returns 403 on every route, existing tests pass | Pass |
| 2. Children, parents and other companies are refused | Pass |
| 3. One kind of proof is never ready for review | Pass |
| 4. Ten passes in one day or one situation do not pass | Pass |
| 5. No signing for yourself or without authority | Pass |
| 6. 8:30 PM Eastern counts on that date, one date is one day | Pass |
| 7. One right out of five issued is 20% | Pass |
| 8. The same sign-off sent twice is one record | Pass |
| 9. Voided evidence stops counting and stays in history | Pass |
| 10. Draft content never reaches an employee | Pass |
| 11. Pay steps reject amounts, managers cannot see them | Pass |
| 12. Kids' settings match `updateChildMastery` | Pass, compared after every attempt in 17 sample histories |
| 13 to 16. Checks with real people | Not run |

The pages compile and bundle, but no one has clicked through them in a browser or on an iPad yet. The seed is tested as a function against the test database. The command line form above has not been run.

## Duplicate sign-off fix (December 29, 2026)

Before, a manager who filled in the same sign-off again as a new form saved a second record, because each new form gets a new submission key. Now there is one live field sign-off per person, skill, day and job, enforced by the partial unique index `career_evidence_field_once_idx` (voided rows are left out, so a voided mistake can be recorded again). A repeat gets a 200 reply with `duplicate: true`, `alreadyRecorded: true` and a plain `message`, and nothing new is saved or logged. If the repeat has a different decision, the first record stays and the message says to void it first if it is wrong. The manager page shows "Already recorded" with that message. Sign-offs on a different job, day or skill still save as before. `npm test`: 64 of 64 pass (57 before plus 7 new). `npx tsc`: the same 20 errors as before.
