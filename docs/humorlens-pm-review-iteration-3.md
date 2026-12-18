# HumorLens — PM review of Iteration 3 (input for Iteration 4)

**Reviewed build:** `main` @ `0fed930` (deployed at https://humorstats.vercel.app/reports/humorlens)
**Persona:** AI Humor Researcher / research team member: someone who runs humor studies on AI-generated captions and wants to know which humor works for which audience, whether the results can be trusted, and how to improve prompts, flavors and the next experiment.
**How it was reviewed:** a scripted walkthrough of the persona's tasks (Playwright, 1440×900 and 390 px) against the Iteration 3 code running on a local copy of the course database snapshot (Oct 19, 2026: 86 studies, 366,864 votes). The walkthrough measured scroll depth, round-trip times and state loss.

> Note: Claude wrote this review in the PM role so the user could plan. It does **not** replace the course PM's fourth-round feedback, which still has to be collected from a live demo and recorded in the Iteration 4 progress update.

![First screen at 1440×900](images/pm-review-4/first-screen.png)

## What is working

- The core question ("who finds it funny, and can I trust it?") is clear in the hero, and the numbers are now correct: the SQL view and the TypeScript analysis agree on all 86 studies.
- Reliability badges, survey coverage and "too few people to judge" stop the researcher from over-reading small groups.
- Split-caption cards give the persona a concrete finding (e.g. study 122: Graduate students like the "lol" caption at 78%, CC students at 25%).
- Pinned, new-since-last-visit and recently-viewed studies give a reason to come back.

## User problems found (prioritized)

| # | Severity | Problem | Evidence | Impact on the persona |
|---|---|---|---|---|
| 1 | **High (bug)** | Changing **"Compare audiences by"** throws away the study search. Searching does the reverse: it resets the chosen question. | Search "sad girl" (2 results), then pick a question and press Compare. The URL becomes `?studyId=122&questionId=2` and the list shows all 47 studies again. The search form also never sends `questionId`. | The researcher loses their place every time they switch lens. This is exactly the "confusing behavior" the assignment asks us to remove. |
| 2 | **High** | **Every action reloads the page and lands at the top.** The forms point at `#analysis`, but after a reload the page is at scrollY = 0. | Compare: 1.6 s round trip, then a 1,889 px scroll down to the audience chart. Search: 1.4 s, requires pressing Apply. | Comparing three demographic questions means 3 reloads and 3 long scrolls. This makes the site feel slow, which works against "users want to come back". |
| 3 | **High** | **The answer is below the fold.** On first load the screen shows only the hero, an empty desk and the list header. Analysis starts at 1,227 px and the first insight at 1,340 px. The page is 5,231 px tall. | Above-the-fold headings: only the hero and "Studies". | A returning researcher has to scroll past things they already know before seeing anything new. |
| 4 | **High** | **Captions appear without their images.** These are image captions, and the joke depends on the picture. | Every caption in study 122 has an image (22/22) in `images` (`images.crackd.ai`). The UI shows text only. | The researcher can see *that* a caption splits audiences but not *why*, so they can't act on it. |
| 5 | Medium | **Ambiguous study names.** | 7 studies are named "Extra Credit" and 2 "Unspecified Flavor". | Hard to find "the one from last week"; you have to rely on the #id and date in small grey text. |
| 6 | Medium | **No link from a finding back to a prompt or humor flavor**, even though the persona's goal is improving prompts and flavors. | `humor_flavor_id` / prompt chain are present only for older studies (e.g. #2: 1 flavor, #20: 5 flavors). Studies 95+ have none. | No "what should I change next?" answer for older studies, and no explanation of why the link is missing for newer ones. |
| 7 | Medium | **Small-group clutter in the chart.** | The major question lists 12+ groups; 9 of the first 12 are "small group" rows without a verdict. | The few groups that do have verdicts are lost in noise. They should be collapsed into "Other (n)" by default. |
| 8 | Medium | **Repeated content.** The "Most divisive caption" insight repeats the first split-caption card. Caption UUIDs in the table add noise. | Visual check of study 122. | Repetition makes the page longer (see #3). |
| 9 | Medium | **The simulator's purpose is unclear.** | It sits after the charts with no question or outcome attached. | Researchers don't know when to use it. It could be framed as "If the next study recruits more non-CS students, which captions win?" |
| 10 | Low | **No way to take findings out of the app** apart from Copy link: no CSV of groups or captions, and no summary to paste into a lab doc. | — | Findings have to be retyped into reports. |
| 11 | Low | **Keyboard and accessibility:** it takes 66 Tab presses to reach the first simulator slider, with no skip links. | Tab walkthrough. | Slow for keyboard users. |
| 12 | Low | **The research desk is stored only in the browser** (localStorage), so pins don't follow the researcher to another laptop. | — | This weakens "come back" for people who switch devices. |
| 13 | Ops | **Confirm the `humorlens_study_summary` view exists in the deployed Supabase.** Without it, the list shows "Study totals are switched off". | `supabase/humorlens_study_summary.sql` must be run once in the SQL editor. | If it was never run, the demo looks broken. |
| 14 | Ops | **Real-database load time is unverified.** Locally the default study loads in 3.4 s cold. | It was not measured on Vercel or Supabase, because sign-in can't be automated from the review sandbox. | Should be timed during the PM demo. |

## Recommended Iteration 4 scope

Must do (addresses the problems the persona hits every visit):

1. **Fix filter state** (#1): every form and link should keep `q`, `quality`, `hidden`, `studyId` and `questionId`, with a unit test on the URL builder.
2. **Instant interactions** (#2): switch the question with a client-side select (no Compare button), filter the study list live as you type, and keep the scroll position.
3. **Answer first** (#3): put a compact "Today's finding" strip (selected study, best/worst audience, top split caption) right under a slimmer hero, and collapse the desk when it's empty.
4. **Show images** (#4): add caption thumbnails in split cards and the caption table, and open the full image on click.

Should do:

5. Disambiguate names with date and size, e.g. "Extra Credit · Sep 14 · 12 captions" (#5).
6. Collapse groups under 5 people into "Other (n)", with a toggle (#7). Remove the duplicate insight and the UUIDs (#8).
7. Show the humor flavor or prompt on studies that have one, and say why it's missing on others (#6).

Could do:

8. Export CSV and copy a text summary (#10); add skip links (#11); reframe the simulator around a recruiting question (#9).

## How to check Iteration 4 worked

- Task test: "Find study 'sad girl', compare by major, then by school, and name the caption with the biggest gap." Target: no lost filters, no page reload, under 30 s, and no scroll past the hero.
- The top split caption shows its image.
- On first load at 1440×900, at least one finding is visible without scrolling.
- The course PM confirms that the behavior no longer confuses them (fourth-round feedback).
