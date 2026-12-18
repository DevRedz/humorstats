# HumorLens: Iteration 2 progress update

**Project:** HumorLens: Audience Intelligence & Research Data Quality
**Repository:** the-lol-report (`humorstats`), route `/reports/humorlens`
**Deployed URL:** https://humorstats.vercel.app/reports/humorlens (sign in with Google; the account needs `profiles.is_superadmin = true`)

> ✏️ Fill in every line marked **[FILL IN]** before you submit. Only you know what your PM said. Delete this note afterwards.

---

## 1. Target user persona

**AI Humor Researcher / Research Team Member.** They run humor studies to evaluate AI-generated captions and use the results to improve prompts, humor flavors, and future experiments. They need to know:

- **what** humor works,
- **for whom** it works (the participant pool is about 69% Computer Science majors: 157 of 229 people who answered the major question), and
- **whether the numbers can be trusted** (studies 99, 115 and 122 recorded 2,667 votes, all "funny").

Every Iteration 2 change is judged against one question: *can this researcher find a study, trust or distrust its numbers, and see which audiences a caption works for, without leaving the page or reading raw tables?*

## 2. Feedback from the Iteration 1 PM review

**[FILL IN]**: list the PM's points as close to their words as you can, for example:

1. _"…"_
2. _"…"_
3. _"…"_

## 3. What changed after Iteration 1

Iteration 1 shipped a single explorer page: a study table, a demographic group breakdown, a caption × audience table, and an audience-mix slider. Iteration 2 reworks it into a guided 4-step flow that matches the researcher's task. **[FILL IN]: next to each change, note which PM point (by number from section 2) it answers.**

| # | Iteration 1 problem | Iteration 2 change | PM point |
|---|---|---|---|
| 1 | Study names were raw slugs full of IDs and timestamps, so studies were hard to find (proposal problem 3-1). | **Readable study names.** UUIDs, timestamps and long ID strings are removed and the rest is title-cased (e.g. `pun_flavor-test-3f2b…-2026-10-01T12:00Z` becomes "Pun Flavor Test"). The original ID and slug stay visible under each name. Search also matches the readable name. | [FILL IN] |
| 2 | Data-quality problems showed up only as one small "one vote category" badge (proposal problem 3-3). | **Data-quality flags** on every study, with plain-English explanations: *No responses*, *Small sample* (<10 participants), *One vote type only* (studies 99/115/122), and, for the selected study, *Low demographic coverage* (<50%). There is a **Data quality filter** (All / No flags / Flagged only) and a header count of flagged studies. | [FILL IN] |
| 3 | The page opened on study 122, which is one of the all-"funny" studies, so a new user's first view was the misleading 100% rate. | The default study is now the **newest study with data and no flags**. | [FILL IN] |
| 4 | The proposal promised vote distributions and comprehension-failure rates, but Iteration 1 showed only a like rate. | A **vote distribution bar** for the study (Very funny → Didn't get it), a **"Didn't get it" rate** metric, and a per-group vote bar with each group's didn't-get-it rate. | [FILL IN] |
| 5 | Studies that recorded votes but no navigation events showed 0 participants and no demographics. | Participants now include **anyone who viewed *or* voted**, so vote-only studies get demographic coverage and group comparisons too. | [FILL IN] |
| 6 | Labels used terms like "navigation like rate", "evaluation signal" and "adjusted mix". | Plain-language labels ("Like rate (views)", "Positive vote rate", "Your audience") and a collapsible **"How to read these numbers"** glossary. The page is split into numbered steps: 1 Find a study, 2 Check data quality, 3 Compare audiences, 4 Find captions that split audiences. | [FILL IN] |
| 7 | The caption × audience table was sorted by caption ID and cut off at 60 rows, so the interesting captions were buried. | Captions are **ranked by audience gap** (largest difference between the group that liked it most and the group that liked it least). The top 3 "split" captions are highlighted as cards. Cells with fewer than 5 views are greyed out and don't count toward the gap. | [FILL IN] |
| 8 | Simulator sliders didn't add up to 100%, had no reset, and only changed one overall number. | **What-if simulator:** shares always add to 100% (the other groups rebalance), there are **Reset to actual mix** and **Equal shares** buttons, each group's actual share is shown, and the **top 5 captions are re-ranked** for the chosen audience with ▲/▼ movement. This completes the proposal's stretch goal of seeing how audience mix changes caption rankings. | [FILL IN] |
| 9 | All the logic was inline in one page file, with no tests. | The calculations moved into `utils/humorlens.ts`, with **18 unit tests** (`npm test`) covering name cleanup, flags, vote summaries, gap ranking, reweighting and the default-study choice. One test caught a real bug: IDs joined by underscores weren't being stripped from names. | (engineering) |

## 4. Checking that it solves the original problem without confusing behavior

Walkthrough of the researcher's flow:

1. **Find a study.** Search "pun" or an ID, or switch the filter to *No flags*. The readable names make the list scannable.
2. **Check data quality.** Open study 122: an amber "Interpret this study with care" box explains *One vote type only*, and the vote bar is 100% Funny. Open a clean study: a green "No data-quality flags" line appears.
3. **Compare audiences.** Choose the *major* question. Coverage is shown next to the groups, small groups are labeled, and Unknown is kept visible as missing data rather than dropped.
4. **Find split captions.** The top cards show the captions whose like rate differs most between groups (e.g. "__% Computer Science vs __% Economics"; **[FILL IN] with a real example from your demo**). In the simulator, press *Equal shares* and see which captions climb once CS no longer dominates.

Confusing behaviors I looked for and fixed: landing on a misleading study by default; rates with no explanation; sliders whose numbers didn't add up; empty simulator or caption table with no reason given (both now explain why, e.g. "no view-tracked captions in this study").

**[FILL IN]: anything you or the PM still found confusing during the demo.**

## 5. Second PM review (Iteration 2 demo)

- Date: **[FILL IN]**
- What I demonstrated: the 4-step flow above, the before/after for rows 1–8.
- PM feedback (record it as close to verbatim as you can):
  1. **[FILL IN]**
  2. **[FILL IN]**
  3. **[FILL IN]**

## 6. Plan for the next iteration

**[FILL IN / adjust]: tie each item to a point from section 5.** Candidates already identified:

1. **Faster load.** The page still reads every navigation/vote event for every study to fill the overview table. Next: move study-level aggregates into a SQL view or RPC and load event-level data only for the selected study. → PM point [__]
2. **Statistical confidence.** Show confidence intervals or a "difference is within noise" marker on group rates and caption gaps, so small-sample differences aren't over-read. → PM point [__]
3. **Cross-study view.** Compare one demographic group's preferences across several studies or humor flavors, to feed back into prompt design. → PM point [__]
4. **Export.** Download the caption × audience table (CSV) for use in research write-ups. → PM point [__]
5. **Investigate root cause of single-category studies** (99/115/122) with the study owners and record the explanation in the flag text. → PM point [__]
