# HumorLens: final video kit (Semester Project Part 7)

Everything you need to record a 3–5 minute video in character as the persona: what to submit, the URL for each version, a recording checklist, and a timed script.

> **Use your own voice.** The assignment forbids AI-generated voices anywhere in the video. The script is a guide: say it in your own words and stay in character from the first sentence to the last.

---

## 1. Submission text (paste into the assignment)

> **Project:** HumorLens: Audience Intelligence & Research Data Quality (an upgrade to the-lol-report)
> **User persona:** AI Humor Researcher / Research Team Member. They run humor studies on AI-generated captions and want to know which humor works for which audience, whether the results can be trusted, and which prompts and humor flavors to improve next.
> **Video:** [YouTube (Unlisted) or Loom link]
> **Deployed app:** https://humorstats.vercel.app/reports/humorlens (sign in with Google; the account needs `profiles.is_superadmin = true`)

## 2. The versions you can show

Each row is a production deployment of `main`. Open the "Deployment page" while signed in to Vercel and click **Visit** to get that version's own URL.

| Version | Commit | What it looked like | PM round that shaped the next version | Deployment page |
|---|---|---|---|---|
| Original LOL Report | `423dfb9` | No demographics. Studies are picked from a dropdown of raw slugs. Study 122 shows a misleading 100% "funny". | (starting point) | https://vercel.com/devredzoo-8536s-projects/humorstats/D7K5rPuWxm3YUoo2eKWnosjTKVFr |
| Iteration 1 | `8407c40` | One explorer page: study table, group breakdown, caption × audience table, slider. | Round 1 → Iteration 2 | https://vercel.com/devredzoo-8536s-projects/humorstats/HBG4PY5TbacTJ2qAyNPj4U93udTq |
| Iteration 2 | `3ce101f` | Guided 4-step flow, readable names, quality flags, captions ranked by audience gap. Its numbers were wrong: study 122 showed a **25.8%** like rate (the real figure is 36.0%) and a false "one vote type" flag. | Round 2 → Iteration 3 | https://vercel.com/devredzoo-8536s-projects/humorstats/3ZjRpG4HHT4JgAwn16R1LaET3kj7 |
| Iteration 3 | `0fed930` | Research desk, insight cards, correct numbers, "Classic vs HumorLens". Problems: changing the question erases your search and jumps to the top; the result is below the fold; no images. | Round 3 → Iteration 4 | https://vercel.com/devredzoo-8536s-projects/humorstats/GyX3oHSSioUVuyPFS21eiQhEeBen |
| Iteration 4 | `66b2cbd` | Filters persist, no reloads, "Current finding" strip, caption images. Problems: 7 studies all named "Extra Credit"; the major chart has 24 bars. | Round 4 → Iteration 5 | https://vercel.com/devredzoo-8536s-projects/humorstats/6Zu6bFuegiaRBZmL61td3yQPWLbN |
| **Iteration 5 (live)** | `b307497` | Distinct names, small groups combined into "Other", humor flavors and prompts, uncropped images. | Round 5: your final PM review | https://vercel.com/devredzoo-8536s-projects/humorstats/CXGbmVAGi5nggnan8jHqxU7KrhNi |

### ⚠️ Signing in on an old version

Google sign-in returns you to `NEXT_PUBLIC_SITE_URL` when that variable is set (`app/actions/auth.ts`). If it is set to the production URL, signing in on an old deployment's own URL drops you back on the **live** version. Try an old URL first. If you end up on the latest version, use one of these:

1. **Show the "before" without signing in to an old build** (easiest).
   - The original LOL Report's pages are still in the live app. Open `https://humorstats.vercel.app/study/122/study-detail` to show the misleading 100% "funny" view.
   - For Iterations 2–4, show the before/after screenshots committed in the repo: `docs/images/iteration-3/`, `docs/images/iteration-4/before-first-screen.png`, `docs/images/pm-review-4/`. Keep the live app as the main screen recording; the rubric requires a recording of the working deployed app.
2. **Temporarily roll production back** (Vercel → Deployments → the old deployment → **Instant Rollback**), record that version on `humorstats.vercel.app`, then **promote the latest deployment (`b307497`) back to production straight away**. While rolled back, Vercel stops moving production to new deploys automatically. Hobby plans may only allow rolling back to the immediately previous production deployment. Afterwards, check that the live site shows the "Humor flavors and prompts" section again.

## 3. Before you record

- [ ] **Make sure your PM can get in.** Sign-in requires `profiles.is_superadmin = true`. Have your PM sign in once (the profile row is created then), then run this in the Supabase SQL editor of the project Vercel uses, with your PM's email:
  ```sql
  update public.profiles set is_superadmin = true where email = 'pm-email@example.com';
  ```
- [ ] Confirm the `humorlens_study_summary` view exists. If the study list shows "Study totals are switched off", run `supabase/humorlens_study_summary.sql` once.
- [ ] On the live site, check that study 20 shows five flavors and that caption images load in full.
- [ ] Browser at 1440 px wide, zoom 110–125%, other tabs and notifications closed.
- [ ] Open the pages once beforehand so nothing waits on a cold load. Pin study 122 (☆) so the research desk isn't empty.
- [ ] Rehearse once with a timer: aim for about 4:15, and stay under 5:00.
- [ ] Upload to YouTube as **Unlisted** (or Loom), then open the link in an **Incognito window** to confirm it plays without signing in.

## 4. Script (about 4 min 15 s)

Square brackets are on-screen actions. Quoted lines are what you say, in character. Numbers come from the course snapshot; if your live data differs, say what you see.

### 0:00–0:30 · Who I am and my problem

[Dashboard of the live site.]

"I'm an AI humor researcher. My team runs studies where people rate AI-generated captions for images. After each study I need to answer three things: which number can I trust, *who* found these captions funny, and which prompt should I change for the next study.

The original LOL Report couldn't tell me that. Our participants are mostly computer science students. Of the people who gave their major, 68.6% are CS. So a single 'funny' rate mostly tells me what CS students like."

### 0:30–1:05 · The original problem

[Open `/study/122/study-detail`, the classic report.]

"Here's the classic report for my latest study. It says 100% of votes were 'funny'. That's not a result: this study uses like/skip, so only likes are stored as votes. Nothing here tells me that, and nothing breaks results down by school or major, even though we collected that survey."

### 1:05–2:05 · My workflow today

[Open `/reports/humorlens`.]

"This is HumorLens. Before I scroll, the current finding is right at the top:
- the real like rate for my latest study, 36%;
- a check that there are no data-quality warnings;
- the audiences that liked it most and least: graduate students 43%, Columbia College 26%;
- the caption that split them most, *with its image*: 78% of graduate students liked it versus 25% of CC students."

[Click the image to enlarge it, then close.]

"I can see the image, so I can see why it lands for one group and not the other.

Next I'll compare by major."

[Change "Compare audiences by" to major in the strip.]

"It updates in place. Small majors with under five people are combined into 'Other' instead of filling the chart with groups too small to judge, and I can open them if I want."

[Scroll to "Audiences compared" and open the toggle briefly.]

### 2:05–2:45 · From result to prompt

[Type "extra credit" in the study search.]

"Results filter as I type. We ran seven 'Extra Credit' studies; now each one shows its date and size, so I can tell them apart."

[Clear the search and open study 20 (or search "Apr 17").]

"What I really want to know is which prompt to change. This study mixed five humor flavors. HumorLens shows each flavor's prompt pipeline and the models behind it, and how it did against the others: *simple-match* was clearly better at 47.7%. I can open the exact prompts."

[Click "Show prompts".]

"For newer studies, the page tells me the database never recorded a flavor, so I'm not left guessing."

### 2:45–3:50 · How my PM's feedback shaped this

Say each round as your own experience. Show the old screen (an old deployment or the committed screenshot), then the same task in the live app.

- **Round 1 → Iteration 2:** "In the first version I got a wall of raw slugs and one like rate. After the first review, studies got readable names, warnings appeared before the results, and captions were ranked by how much audiences disagree." **[Adapt to what your PM actually said in round 1.]**
- **Round 2 → Iteration 3:** "My PM asked why I'd come back and how this differs from the original. Version 2 even showed my latest study at 25.8% and warned that it had only one vote type. The real figure is 36%, and one vote type is simply how like/skip studies work. Now the numbers match the database, and pinned studies and 'new since my last visit' bring me back."
- **Round 3 → Iteration 4:** [Old version or screenshot: search "sad girl", change the question, the list resets and the page jumps to the top.] "This used to wipe my search and throw me back to the top every time. Now [live app] my search stays, nothing reloads, and the answer is on the first screen."
- **Round 4 → Iteration 5:** "Seven identical 'Extra Credit' names and a 24-bar major chart: now distinct names, an 'Other' group, and flavors with their prompts."
- **Round 5:** "In my last review, my PM said **[FILL IN]**. **[What changed, or what it confirmed]**."

### 3:50–4:15 · Closing

"So after a study I can now trust the number, see who it worked for, see the image behind a split, and trace it to the prompt that wrote it. Next, I'll run a study that recruits more non-CS students and test whether *simple-match* still wins."

---

### If you're short on time

Cut the Round 1 line and the "Extra Credit" search; the Round 3 before/after is the strongest comparison.

### If you're over 5 minutes

Drop the prompt text (just show the pipeline) and the small-groups toggle.
