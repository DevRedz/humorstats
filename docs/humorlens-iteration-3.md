# HumorLens: Iteration 3 progress update

**Project:** HumorLens: Audience Intelligence & Research Data Quality
**Repository:** the-lol-report (`humorstats`), route `/reports/humorlens`
**Deployed URL:** https://humorstats.vercel.app/reports/humorlens (sign in with Google; the account needs `profiles.is_superadmin = true`)

> ✏️ Before submitting, fill in the lines marked **[FILL IN]** and run the one-time SQL step in section 6 on the Supabase project that Vercel uses. Delete this note afterwards.

---

## 1. Target user persona

**AI Humor Researcher / Research Team Member.** They run humor studies to evaluate AI-generated captions and use the results to improve prompts, humor flavors, and future experiments. They come back to the data after every new study, and they need to answer three questions quickly:

1. **Which number should I trust for this study?**
2. **Who found these captions funny?** The participant pool leans heavily toward some schools and majors.
3. **Which captions work for some audiences but not others?**

Iteration 3 is about making those answers fast, correct and worth coming back to.

## 2. Feedback from the Iteration 2 PM review

1. *"Improve the UI so that users want to come back to the site."*
2. *"How is it functionally and visually different from the original humorstats site?"*

**[FILL IN]: anything else the PM said or found confusing in the Iteration 2 demo.**

## 3. What changed after Iteration 2

### 3a. PM point 1: "make users want to come back"

A researcher returns when the page is fast, remembers them, and tells them something new without effort. So the changes go beyond visuals.

| Change | Why it brings a researcher back |
|---|---|
| **Research desk** at the top: ★ pinned studies, **"New since <your last visit>"** and recently viewed studies, each with its headline rate | Opening HumorLens immediately shows what changed since last time and one-click access to the studies you follow. Stored in the browser only, so nothing is written to the shared database. |
| **"At a glance" insight cards** in plain language, e.g. *"Graduate vs CC: a real 18-point gap"*, *"Most divisive caption: … 78% Graduate vs 25% CC"*, *"Only 11% answered the survey"* | The main findings are readable in five seconds instead of being worked out from tables. |
| **Copy link to this view** and URL-based state | Findings can be shared with the team, and a link reopens exactly the same study, question and filters. |
| **Up to 14× fewer database requests per page load** (265 → 19 for the default study; details in 3c) | The Iteration 2 page made hundreds of requests on every visit. A slow tool is one people stop opening. |
| **Loading skeleton** while a study loads | The page never looks frozen. |
| **Charts with 95% ranges** and plain-language verdicts (*▲ higher than the rest*, *▼ lower than the rest*, *too few people to judge*) | Researchers can see at a glance whether a difference is solid, instead of reading percentages. |
| HumorLens added to the navbar's report search (⌘K) | Easy to get back to from anywhere in the LOL Report. |

![Iteration 3 overview: hero, research desk, study list](images/iteration-3/after-overview.png)
![Iteration 3 insights and data-quality panel](images/iteration-3/after-insights.png)

### 3b. PM point 2: "how is it different from the original?"

**Visually:** HumorLens now has its own identity inside the LOL Report: an indigo-to-teal hero band with a lens logo, card-based insights, gradient bars with 95% range lines, and format pills. The classic reports use the cream-and-orange table style, which Iteration 2 had simply reused.

**Functionally:** the app answers this question itself. A **"Classic LOL Report vs HumorLens"** section, linked from the hero ("What's new vs classic reports"), compares the two side by side. It also has buttons that open the same study in the classic reports, so the tools complement each other rather than compete. I checked every classic-report claim against the original source code (`The-Humor-Project/the-lol-report@bb2ef54`):

| Question | Classic LOL Report (verified in source) | HumorLens |
|---|---|---|
| Finding a study | Dropdown of "ID - raw slug". Reports open on the newest study ID, which is #123, a hidden test study with no data. | Readable names, search, format and quality filters, 39 hidden/test studies left out by default, plus pinned, new and recent studies |
| Which number to trust | Study detail shows the upvote % of recorded votes, so like/skip studies read 100% "funny". A separate new-style report covers views. | Detects the study format and shows the right headline number, with an explanation |
| Data quality | Not shown | Warnings for no data, small samples, one-value vote studies and low survey coverage |
| Who found it funny | Per-user and whole-study totals; demographics are never used (no file mentions them) | Compare by school, major, class year, campus housing, transfer status, with 95% ranges and significance verdicts |
| Caption insights | Caption gallery sortable by votes or upvote rate, for everyone combined | Captions ranked by how much audiences disagree, plus the what-if simulator |
| Summary | Tables and charts to interpret yourself | "At a glance" insight cards |

### 3c. Correctness fixes found by testing against the real data

For this iteration I loaded the full teaching database (the Oct 19 snapshot: 86 studies, 366,864 votes, 51,576 navigation events) into a local Postgres and ran the real app against it. That uncovered three bugs Iteration 2 had shipped without anyone noticing:

| Bug in Iteration 2 | Effect | Fix |
|---|---|---|
| The page only counted votes that had a `session_id`. Studies 2–17 have none: **293,352 votes, 80% of all votes**. | Those studies showed **"No responses"**, e.g. study 2 with 12,314 votes from 172 people. | Votes count with or without a session. Rating studies are scored per vote. |
| Every modern study was flagged **"One vote type only"** (81 of 86 studies flagged). | The warning carried no information. In fact studies 23+ use a **like/skip** interface that only stores likes. **This also answers the open question from my Part 1 proposal: the 100% "funny" in studies 99, 115 and 122 is the interface, not bad data.** | HumorLens detects 3 study formats (like/skip, funny/not funny, 6-point scale) and picks the right headline number for each. Now 10 of 47 visible studies get a reliability warning (9 small samples, 1 with no responses), each one real. Low survey coverage, mostly older studies run before the demographic survey, has its own column, so it no longer marks good vote data as unreliable. |
| Results were paged with `.range()` but no sort order, so Postgres could return rows twice or skip them. | Study 122 showed 1,441 votes and a **25.8%** like rate. The truth is 1,418 votes and **36.0%**. | Every page is ordered by `id`, and pages load in parallel. |

![Before: Iteration 2 showed study 2 as empty](images/iteration-3/before-iteration2-study2.png)
![After: study 2 with all 12,314 votes, its format, and a low-coverage warning](images/iteration-3/after-study2.png)

**Speed.** A small read-only SQL view (`supabase/humorlens_study_summary.sql`) now supplies every study's totals in one request (≈0.4 s in Postgres), and the page downloads events only for the study being analyzed:

| Page | Iteration 2 requests | Iteration 3 requests |
|---|---|---|
| Default study (#122) | 265 | **19** |
| Study 2 | 265 (and still missing 80% of votes) | **25** |
| Study 3 (largest: 55,738 votes) | 265 (showed nothing) | **79** |

**Other refinements:**
- Study names drop leading date codes ("10-12--0--first-day-intern-energy" → "First Day Intern Energy"), and date-only slugs read "Study of Jan 23, 2026".
- Groups with fewer than 5 people never get a "higher/lower" verdict. One person casting 203 votes is not 203 independent opinions.
- The caption table explains *why* captions can't be compared when too few people answered the survey, instead of showing a column of dashes.
- The simulator works for rating studies too.

![Audience comparison with 95% ranges and the what-if simulator](images/iteration-3/after-audiences.png)

## 4. Checking that it solves the original problem without confusing behavior

**Walkthrough (persona: researcher preparing the next caption experiment):**
1. Open HumorLens. "New since Oct 1" lists studies 122, 120 and 117. Pin #95 to follow it.
2. The list shows the format, headline rate, survey coverage and "✓ Looks reliable" or a warning such as "⚠ Small sample" for every study, without opening each one.
3. Study 122 opens with "36% like rate", "Graduate vs CC: a real 18-point gap" and the most divisive caption.
4. In "Audiences compared", CC sits below the rest (25.6%) and Graduate above (43.3%), with ranges.
5. Equal shares in the simulator moves the overall rate −0.7 points and re-ranks two captions.
6. **Copy link** and share it with the team. The link reopens the same view.

**How it was checked:**
- **27 unit tests** (`npm test`), now including the real study shapes.
- An **automated cross-check: the SQL view and the page's TypeScript analysis agree on all 9 metrics for all 86 studies.**
- A **browser test** (Playwright): pinning, "new since last visit", copy link and the simulator all work with no console errors.
- Tested the fallback with the SQL view removed: the page explains the one-time step and still analyzes the selected study.
- Checked at phone width (390 px). HumorLens content fits; the shared top navbar overflows by about 50 px, exactly as it does on the original dashboard.
- Production build and type check pass. The only two lint findings are in files this change doesn't touch, and they exist in the original repo too.

**Confusing behaviors found and fixed during the check:** the 81 false "one vote type" warnings; a first Iteration 3 draft that still flagged 33 of 47 studies, because pre-survey studies were marked unreliable for low survey coverage (now a separate column); tiny groups labeled "higher than the rest"; a cluttered "Unknown" column with n=1 cells in the caption table; the simulator asking for "caption views" in rating studies; the dropdown overflowing on phones.

**Known limitation, stated in the page's "How to read" section:** the significance test treats each response as independent even though one person gives many, so verdicts are leads to follow up, not proof.

**[FILL IN]: anything the PM found confusing in the Iteration 3 demo.**

## 5. Third PM review (Iteration 3 demo)

- Date: **[FILL IN]**
- Demonstrated: the walkthrough in section 4, the before/after for the three bugs in 3c, and the Classic vs HumorLens section.
- PM feedback, as close to verbatim as possible:
  1. **[FILL IN]**
  2. **[FILL IN]**
  3. **[FILL IN]**

## 6. Setup step for the deployed app (one time)

In the Supabase project that `humorstats.vercel.app` uses: **Dashboard → SQL Editor → paste the contents of `supabase/humorlens_study_summary.sql` → Run.** It only creates a read-only view; no data changes. Without it the page still works, but the study list shows no totals and shows an amber notice instead.

## 7. Plan for the next iteration

**[Adjust after the review: tie each item to a PM point from section 5.]** Candidates, based on what remains in the user flow:

1. **Cross-study audience view.** Pick one audience (e.g. CC students) and see their like rate across all autumn studies, to tell which humor flavors work for whom over time. → PM point [__]
2. **Statistics that respect repeated votes.** Replace the per-response test with one that accounts for each person voting many times (cluster-robust intervals), so verdicts on high-volume voters are stricter. → PM point [__]
3. **Shareable insight export.** One click to download the insight cards and the caption × audience table (CSV/PNG) for research write-ups and team updates. → PM point [__]
4. **Navbar on phones.** Fix the existing top-navbar overflow at phone width; it affects every report, not only HumorLens. → PM point [__]
5. **Save pins and notes to the account** instead of the browser, so a researcher's desk follows them across devices. This needs a small table, so it should be agreed with the PM first. → PM point [__]
