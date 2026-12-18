# HumorLens: Iteration 5 progress update

**Project:** HumorLens: Audience Intelligence & Research Data Quality
**Repository:** the-lol-report (`humorstats`), route `/reports/humorlens`
**Deployed URL:** https://humorstats.vercel.app/reports/humorlens (sign in with Google; the account needs `profiles.is_superadmin = true`)

> ✏️ Before submitting, fill in the lines marked **[FILL IN]** with your course PM's own words, then delete this note.

---

## 1. Target user persona

**AI Humor Researcher / Research Team Member.** They run humor studies on AI-generated captions and use the results to improve prompts, humor flavors and future experiments. Each new study raises the same questions:

1. **Which study am I looking at, and can I trust its numbers?**
2. **Who found these captions funny?** The participant pool leans heavily toward some schools and majors: 68.6% of those who gave a major are CS.
3. **Which captions split audiences, and which prompt produced them, so I know what to change next?**

Iteration 5 completes the "what do I change next?" part of that loop. Results can now be traced back to the humor flavor and prompts that produced them.

## 2. Feedback from the previous (fourth) PM review

After the Iteration 4 demo, these items from the PM review list were chosen for this round:

1. **Ambiguous study names.** 7 studies are called "Extra Credit" and 2 "Unspecified Flavor", so finding "the one from last week" relied on small grey IDs.
2. **Small-group clutter.** Comparing by major listed 24 bars, and most were "too few people to judge", which buried the groups that do carry a conclusion.
3. **Repeated content.** The "Most divisive caption" insight repeated the split-caption cards, and caption IDs (UUIDs) added noise.
4. **No link from results back to prompts or flavors**, even though improving prompts and flavors is the persona's goal.

**[FILL IN]: your course PM's own words from the Iteration 4 demo.**

## 3. What changed since Iteration 4

| Feedback | Change | Result |
|---|---|---|
| 1. Ambiguous names | Names that occur more than once get their start date and caption count, e.g. **"Extra Credit · Feb 9 · 270 captions"**. If date and size still collide, the year and then the study ID are added. This applies to the study list, research desk, finding strip and analysis heading. Unique names stay short. | 0 duplicate names in the list (was 9 studies across 2 names). |
| 2. Small-group clutter | Groups under 5 people are combined into one grey **"Other (n small groups)"** bar, labeled "combined, not judged". A **"Show the n small groups"** toggle reveals them individually. Caption-table columns now use groups big enough to judge. | Comparing by major in study 122 shows 5 bars instead of 24. All 20 small groups are one click away. |
| 3. Repeated content | The "Most divisive caption" insight is removed; the split cards (with images) cover it. Caption UUIDs are gone from the page. | 0 UUIDs on the page. The insights now show only what isn't shown elsewhere. |
| 4. Flavors and prompts | New **"Humor flavors and prompts"** section. For each flavor that produced captions in the study: its name and description, its prompt pipeline (e.g. *1. Literal Reaction Snapshot · Gemini 2.5 Flash → 2. Topic Allocator · GPT 5 → 3. Joke Generator · GPT 5*), the full system and user prompts on demand, and its rate compared with the study's other flavors (95% test). When a study mixes flavors, each caption shows a flavor tag. Studies without flavor links say why instead of showing nothing. | Study 20 compares 5 flavors: `flavor-simple-match` 47.7% vs the others, "better than the other flavors". Study 122 explains that its 22 captions have no caption request, flavor or prompt chain in the database. |

![Distinct study names](images/iteration-5/distinct-names.png)

![Small groups combined into Other, with a toggle](images/iteration-5/small-groups-collapsed.png)

![Humor flavors and prompts for study 20](images/iteration-5/flavors-and-prompts.png)

**Also fixed (repository rules):** the project's AGENTS.md says caption images must never be cropped and caption text must sit directly under its image. The Iteration 4 thumbnails cropped images and put text beside them. All caption images now show the whole picture, with the caption directly underneath.

![Uncropped images with captions underneath](images/iteration-5/uncropped-images.png)

### Does it solve the original user problem without confusing behavior?

- **Finding a study** (proposal problem 3-1): every study in the list now has a distinct, readable name.
- **Demographic analysis** (problem 3-2): charts lead with groups that can carry a conclusion, and nothing is hidden: small groups are combined and labeled, never dropped.
- **Improving prompts and flavors:** a researcher can now go from "this caption split Graduate vs CC" to the flavor and the exact prompts that wrote it. When that isn't possible, the page explains why, so an empty section doesn't look like a bug.
- **Data limitation:** in the October 2026 snapshot, flavor links exist only for studies up to #67 (Jul 2026). Newer studies, including the ones with demographic data, have no links. The page states this plainly rather than guessing.

### How it was checked

- `npm test`: 36/36 pass. New tests cover name disambiguation, small-group combining and per-flavor comparison, and the removed insight. `tsc --noEmit` and ESLint on HumorLens files are clean, and `npm run build` succeeds.
- Playwright walkthrough against a local copy of the course snapshot:
  - no duplicate names;
  - the major chart shows 5 bars, and the toggle reveals 20 groups;
  - study 20 shows 5 flavors with prompts;
  - study 122 shows the no-flavor explanation;
  - no UUIDs on the page;
  - images use `object-contain` with the caption directly under each one;
  - no console errors.
- Regression: the Iteration 4 flow still works. The search survives a question change, study links keep the question, scroll position is kept, and the finding strip ends at 661 px, so it's visible on a 900 px screen.

## 4. Next changes (final iteration plan)

1. **Flavor leaderboard across studies:** compare flavors across all studies that record them (2–67), not just within one study, so researchers see which flavors win overall and for which audiences.
2. **Take findings out of the app:** CSV export of the group, caption and flavor tables, and a "copy summary" text for lab notes.
3. **Simulator framed as a recruiting question:** "If the next study recruits more non-CS students, which captions win?"
4. **Accessibility:** skip links (66 Tab presses to reach the simulator) and a keyboard and screen-reader check of the image dialog and the toggles.
5. **Final demo script:** a 3-minute walkthrough of the persona's loop. Open HumorLens, see the current finding, switch the audience lens, inspect the split caption and its image, then trace it to its flavor and prompt.

**[FILL IN]: adjust this list after the course PM's fifth-round review.**

## 5. Deployment note

No new SQL is needed. Flavors come from the existing `humor_flavors`, `humor_flavor_steps` and `llm_models` tables, read with the signed-in user's JWT. If those tables can't be read, the section shows a notice and the rest of the analysis still renders. The `humorlens_study_summary` view from Iteration 3 must still exist in the Supabase project that Vercel uses.
