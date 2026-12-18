import Link from "next/link";
import { HumorLensNavProvider, PendingDim, QuestionSelect } from "@/components/humorlens/navigation";
import { StudyList, type StudyListRow } from "@/components/humorlens/study-list";
import { HumorLensBiasSimulator } from "@/components/humorlens/audience-simulator";
import { CopyLinkButton, PinButton, ResearchDesk, type DeskStudy } from "@/components/humorlens/research-desk";
import {
  CaptionTable,
  ClassicComparison,
  FindingStrip,
  FlavorPanel,
  FormatPill,
  GroupChart,
  Hero,
  InsightCards,
  Metric,
  SplitCaptionCards,
  VoteBar,
  pct,
} from "@/components/humorlens/sections";
import { MIN_CAPTION_CELL_DEFAULT, type CaptionView, type GroupView } from "@/components/humorlens/types";
import { TopNavbar } from "@/components/top-navbar";
import {
  MIN_GROUP_PARTICIPANTS,
  STUDY_FORMATS,
  UNKNOWN_SEGMENT,
  analyzeStudyEvents,
  buildStudyInsights,
  classifyStudyFormat,
  compareRates,
  demographicCoverage,
  disambiguateStudyNames,
  flavorResults,
  splitSmallGroups,
  formatStudyDisplayName,
  getStudyQualityFlags,
  reliabilityFlags,
  headlineRate,
  pickDefaultStudyId,
  rankCaptionsByAudienceGap,
  summarizeVotes,
  wilsonInterval,
  type StudySummary,
} from "@/utils/humorlens";
import { loadCaptions, loadDemographics, loadFlavors, loadStudies, loadStudyEvents, loadStudySummaries, type StudyRow } from "@/utils/humorlens-data";
import { createClient } from "@/utils/supabase/server";

// q and quality are read by the study list in the browser; the server only needs hidden for the default study.
type SearchParams = { q?: string; studyId?: string; questionId?: string; quality?: string; hidden?: string };

const CAPTION_ROWS = 60;
const TOP_CAPTION_ROWS = 12;

export const dynamic = "force-dynamic";

const emptySummary = (studyId: number): StudySummary => ({ studyId, captions: 0, votes: 0, positiveVotes: 0, didntGetItVotes: 0, voteValues: [], views: 0, likes: 0, participants: 0, withDemographics: 0 });

export default async function HumorLensPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const showHidden = params.hidden === "1";
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as unknown as { from: (table: string) => any };

  // ---- Study list (one request each thanks to the summary view) -------------------------------
  const [studies, summaries] = await Promise.all([loadStudies(db), loadStudySummaries(db)]);
  const summaryFor = (id: number) => summaries.byId.get(id) ?? emptySummary(id);
  // The list judges reliability only; survey coverage has its own column.
  const flagsFor = (study: StudyRow) => (summaries.available ? reliabilityFlags(getStudyQualityFlags(summaryFor(study.id))) : []);
  const hasData = (study: StudyRow) => !summaries.available || summaryFor(study.id).votes + summaryFor(study.id).views > 0;
  const listed = studies.filter((study) => showHidden || !study.is_hidden);
  const requestedId = Number(params.studyId);
  const selectedStudy = studies.find((study) => study.id === requestedId) ?? studies.find((study) => study.id === pickDefaultStudyId(listed, flagsFor, hasData));
  const nonHiddenWithData = studies.filter((study) => !study.is_hidden && summaries.available && hasData(study));
  // Repeated names ("Extra Credit" ×7) get their date and size so every study is recognizable.
  const displayNames = disambiguateStudyNames(studies.map((study) => ({ id: study.id, name: formatStudyDisplayName(study), start: study.start_datetime_utc, captions: summaries.available ? summaryFor(study.id).captions : null })));
  const displayName = (study: StudyRow) => displayNames.get(study.id) ?? formatStudyDisplayName(study);
  const deskStudies: DeskStudy[] = studies.filter((study) => !study.is_hidden).map((study) => {
    const summary = summaryFor(study.id);
    const headline = summaries.available ? headlineRate(summary) : null;
    return { id: study.id, name: displayName(study), start: study.start_datetime_utc, format: summaries.available ? STUDY_FORMATS[classifyStudyFormat(summary)].label : "", headline: headline?.value != null ? `${Math.round(100 * headline.value)}% ${headline.unit === "views" ? "liked" : "funny"}` : null, flagged: flagsFor(study).length > 0 };
  });
  const listRows: StudyListRow[] = studies.map((study) => {
    const summary = summaryFor(study.id);
    const headline = headlineRate(summary);
    const name = displayName(study);
    const date = study.start_datetime_utc ? new Date(study.start_datetime_utc).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
    const slug = study.slug ? (study.slug.length > 36 ? `${study.slug.slice(0, 36)}…` : study.slug) : null;
    return {
      id: study.id, name, hidden: Boolean(study.is_hidden),
      meta: [`#${study.id}`, date, slug].filter(Boolean).join(" · "),
      format: summaries.available ? classifyStudyFormat(summary) : null,
      participants: summaries.available ? summary.participants : null,
      headline: summaries.available && headline.value !== null ? { value: headline.value, label: headline.label } : null,
      coverage: summaries.available && summary.participants ? demographicCoverage(summary) : null,
      flags: summaries.available ? flagsFor(study) : null,
      searchText: `${study.id} ${study.slug ?? ""} ${study.description ?? ""} ${name}`.toLocaleLowerCase(),
    };
  });

  // ---- Selected study: only its own events are downloaded --------------------------------------
  let analysisBlock: React.ReactNode = null;
  let findingBlock: React.ReactNode = null;
  if (selectedStudy) {
    const events = await loadStudyEvents(db, selectedStudy.id);
    const participantIds = [...new Set([...events.navigation.map((row) => row.profile_id), ...events.votes.map((row) => row.profile_id)])];
    const demographics = await loadDemographics(db, Number(params.questionId) || undefined, participantIds);
    const analysis = analyzeStudyEvents({
      studyId: selectedStudy.id,
      ...events,
      segmentOf: (id) => demographics.answers.get(id) ?? UNKNOWN_SEGMENT,
      hasDemographics: (id) => demographics.respondents.has(id),
    });
    const { summary, format } = analysis;
    const headline = headlineRate(summary);
    const unit = format === "like-skip" ? "views" : "votes";
    const rateLabel = format === "like-skip" ? "like rate" : "positive vote rate";
    const answered = participantIds.filter((id) => demographics.answers.has(id)).length;
    const questionCoverage = participantIds.length ? (100 * answered) / participantIds.length : 0;
    const flags = getStudyQualityFlags(summary, questionCoverage);
    const votes = summarizeVotes(analysis.voteCounts);

    const totals = [...analysis.groups.values()].reduce((sum, group) => ({ positives: sum.positives + group.positives, total: sum.total + group.total }), { positives: 0, total: 0 });
    const groupViews: GroupView[] = [...analysis.groups.entries()]
      .filter(([, group]) => group.total > 0)
      .map(([name, group]) => {
        const rest = { positives: totals.positives - group.positives, total: totals.total - group.total };
        const test = compareRates({ positives: group.positives, total: group.total }, rest);
        const groupVotes = summarizeVotes(group.votes);
        const isUnknown = name === UNKNOWN_SEGMENT;
        return {
          name, isUnknown,
          participants: group.participants.size, total: group.total, positives: group.positives,
          rate: group.positives / group.total,
          interval: wilsonInterval(group.positives, group.total),
          // Votes from one person are not independent, so tiny groups never get a verdict.
          verdict: isUnknown || group.participants.size < MIN_GROUP_PARTICIPANTS || !test.likelyReal ? "same" : (test.difference ?? 0) > 0 ? "higher" : "lower",
          small: !isUnknown && group.participants.size < MIN_GROUP_PARTICIPANTS,
          didntGetIt: format === "rating-scale" ? groupVotes.comprehensionFailureRate : null,
        } satisfies GroupView;
      })
      .sort((a, b) => Number(a.isUnknown) - Number(b.isUnknown) || b.participants - a.participants);

    const captionInputs = [...analysis.byCaption.entries()].map(([mappingId, groups]) => ({ key: String(mappingId), groups }));
    const mappingById = new Map(events.mappings.map((mapping) => [String(mapping.id), mapping]));
    const captionDetails = await loadCaptions(db, [...new Set(events.mappings.map((mapping) => mapping.caption_id))]);
    const detailsFor = (key: string) => captionDetails.get(mappingById.get(key)?.caption_id ?? "");
    const textFor = (key: string) => detailsFor(key)?.text || "Caption text unavailable";
    const flavorIds = [...new Set([...captionDetails.values()].map((caption) => caption.flavorId).filter((id): id is number => id !== null))];
    const flavorData = await loadFlavors(db, flavorIds);
    // Per-caption flavor tags only help when the study mixes flavors.
    const flavorLabel = (id: number | null) => flavorIds.length > 1 && id !== null ? flavorData.flavors.get(id)?.slug ?? `flavor #${id}` : null;
    const flavorRows = flavorResults(captionInputs.map((caption) => {
      const totals = Object.values(caption.groups).reduce((sum, stat) => ({ positives: sum.positives + stat.likes, total: sum.total + stat.interactions }), { positives: 0, total: 0 });
      return { flavorId: detailsFor(caption.key)?.flavorId ?? null, ...totals };
    }));
    const ranked: CaptionView[] = rankCaptionsByAudienceGap(captionInputs, MIN_CAPTION_CELL_DEFAULT).map((caption) => ({ ...caption, text: textFor(caption.key), captionId: mappingById.get(caption.key)?.caption_id ?? "", imageUrl: detailsFor(caption.key)?.imageUrl ?? null, imageAlt: detailsFor(caption.key)?.imageAlt ?? null, flavor: flavorLabel(detailsFor(caption.key)?.flavorId ?? null) }));
    const splits = ranked.filter((caption) => caption.gap !== null && caption.gap >= 0.2).slice(0, 3);
    const judgeable = groupViews.filter((group) => !group.isUnknown && !group.small);
    const tableGroups = (judgeable.length ? judgeable : groupViews.filter((group) => !group.isUnknown)).slice(0, 6).map((group) => group.name);
    // Small groups (under 5 people) are combined into one "Other" bar; the full list is one click away.
    const { main: mainGroups, small: smallGroups, other } = splitSmallGroups(groupViews.filter((group) => !group.isUnknown), (group) => group.small);
    const otherView: GroupView | null = other && {
      name: `Other (${other.groups} small groups)`, isUnknown: false, isOther: true, small: false, verdict: "same", didntGetIt: null,
      participants: other.participants, total: other.total, positives: other.positives,
      rate: other.total ? other.positives / other.total : null, interval: wilsonInterval(other.positives, other.total),
    };
    const chartGroups = [...mainGroups, ...(otherView ? [otherView] : []), ...groupViews.filter((group) => group.isUnknown)];
    const comparable = ranked.some((caption) => caption.gap !== null);
    const cells = new Map(captionInputs.map((caption) => [caption.key, caption.groups]));
    const insights = buildStudyInsights({
      summary,
      question: demographics.question?.question ?? null,
      coveragePercent: questionCoverage,
      groups: groupViews.map(({ name, participants, positives, total }) => ({ name, participants, positives, total })),
    });
    const simulatorGroups = groupViews.filter((group) => !group.isUnknown && !group.small).map(({ name, participants, total, positives }) => ({ name, participants, interactions: total, likes: positives }));
    const name = displayName(selectedStudy);
    const questionPicker = () => <QuestionSelect questions={demographics.questions} currentId={demographics.question?.id}/>;
    const comparableGroups = groupViews.filter((group) => !group.isUnknown && !group.small && group.rate !== null).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
    const toFinding = (group: GroupView | undefined) => group ? { name: group.name, rate: group.rate, participants: group.participants, verdict: group.verdict } : null;
    findingBlock = <FindingStrip
      studyId={selectedStudy.id}
      studyName={name}
      headline={headline.value === null ? "No responses yet" : `${pct(headline.value)} ${rateLabel}`}
      participants={summary.participants}
      trust={{ ok: flags.length === 0, warnings: flags.map((flag) => flag.label) }}
      question={demographics.question?.question ?? null}
      questionPicker={questionPicker()}
      best={toFinding(comparableGroups[0])}
      worst={toFinding(comparableGroups.at(-1))}
      topSplit={ranked[0]?.gap != null ? ranked[0] : null}
    />;

    analysisBlock = <>
      <section id="analysis" className="mt-10 scroll-mt-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">Analyzing</p>
            <h2 className="mt-1 text-3xl font-semibold">{name}</h2>
            <p className="app-muted mt-1 flex flex-wrap items-center gap-2 text-sm"><FormatPill format={format}/><span>Study #{selectedStudy.id}</span>{selectedStudy.slug && <span className="font-mono text-xs">{selectedStudy.slug}</span>}{selectedStudy.start_datetime_utc && <span>· started {new Date(selectedStudy.start_datetime_utc).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}{selectedStudy.is_hidden && <span className="rounded bg-stone-200 px-2 py-0.5 text-xs text-stone-700">hidden / test</span>}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><PinButton studyId={selectedStudy.id} name={name}/><CopyLinkButton/></div>
        </div>

        <InsightCards insights={insights}/>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <div className="app-panel rounded-2xl p-5">
            <h3 className="text-lg font-semibold">Can I trust these numbers?</h3>
            {flags.length > 0
              ? <ul className="mt-3 space-y-2 text-sm">{flags.map((flag) => <li key={flag.code} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950"><strong>⚠ {flag.label}.</strong> {flag.explanation}</li>)}</ul>
              : <p className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">✓ No data-quality warnings for this study and question.</p>}
            <p className="app-muted mt-3 text-sm"><strong className="text-foreground">How this study collected votes:</strong> {STUDY_FORMATS[format].explanation}</p>
          </div>
          <div className="grid content-start gap-3 sm:grid-cols-2">
            <Metric label={headline.label} value={pct(headline.value)} note={headline.total ? `${headline.positives.toLocaleString("en-US")} of ${headline.total.toLocaleString("en-US")} ${headline.unit}` : "no responses"}/>
            <Metric label="Participants" value={summary.participants.toLocaleString("en-US")} note={`${summary.captions} captions in the study`}/>
            <Metric label="Survey coverage" value={`${Math.round(questionCoverage)}%`} note={`${answered} of ${participantIds.length} answered “${demographics.question?.question ?? "the survey"}”`}/>
            {format === "rating-scale"
              ? <Metric label="“Didn’t get it”" value={pct(votes.comprehensionFailureRate)} note="share of votes: comprehension, not taste"/>
              : <Metric label="Votes recorded" value={summary.votes.toLocaleString("en-US")} note={format === "like-skip" ? "each vote is a like" : "funny / not funny"}/>}
            <div className="app-card rounded-xl p-4 sm:col-span-2"><p className="app-muted text-xs uppercase tracking-wide">Vote distribution</p><VoteBar summary={votes}/></div>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">Who found it funny?</p><h2 className="mt-1 text-2xl font-semibold">Audiences compared</h2></div>
          <div className="w-full sm:w-auto">{questionPicker()}</div>
        </div>
        {demographics.error && <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">Demographic answers could not be loaded: {demographics.error}</p>}
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="app-panel rounded-2xl p-5"><h3 className="text-lg font-semibold">{rateLabel.charAt(0).toUpperCase() + rateLabel.slice(1)} by {(demographics.question?.question ?? "group").replace(/\?$/, "").toLowerCase()}</h3><GroupChart groups={chartGroups} smallGroups={smallGroups} overall={headline.value} rateLabel={rateLabel} unit={unit}/></div>
          <HumorLensBiasSimulator key={`${selectedStudy.id}-${demographics.question?.id}`} groups={simulatorGroups} captions={captionInputs.map((caption) => ({ ...caption, label: textFor(caption.key) }))} rateLabel={rateLabel}/>
        </div>
      </section>

      <FlavorPanel results={flavorRows} flavors={flavorData.flavors} error={flavorData.error} captionCount={captionDetails.size} rateLabel={rateLabel} unit={unit}/>

      <section id="splits" className="mt-10 scroll-mt-6">
        <p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">Captions that split audiences</p>
        <h2 className="mt-1 text-2xl font-semibold">Where audiences disagree most</h2>
        <SplitCaptionCards captions={splits}/>
        <div className="app-panel mt-4 overflow-hidden rounded-2xl">
          {!ranked.length ? <p className="app-muted p-5 text-sm">No caption responses recorded for this study.</p> : !comparable
            ? <div className="p-5 text-sm"><p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">Too few survey respondents to compare captions between groups here: a comparison needs two groups with at least {MIN_CAPTION_CELL_DEFAULT} {unit} on the same caption. Try another demographic question, or a study from autumn 2026 when survey coverage is high.</p>
                <details className="mt-3"><summary className="app-muted cursor-pointer">Show the caption table anyway</summary><div className="mt-3"><CaptionTable captions={ranked.slice(0, CAPTION_ROWS)} groupNames={tableGroups} cells={cells} unit={unit}/></div></details></div>
            : <>
              <p className="app-muted px-5 py-4 text-sm">Sorted by audience gap, largest first. Cells with fewer than {MIN_CAPTION_CELL_DEFAULT} {unit} are faded and don’t count toward the gap. Participants without a survey answer are left out.</p>
              <CaptionTable captions={ranked.slice(0, TOP_CAPTION_ROWS)} groupNames={tableGroups} cells={cells} unit={unit}/>
              {ranked.length > TOP_CAPTION_ROWS && <details className="border-t border-[var(--border)]"><summary className="app-muted cursor-pointer px-5 py-3 text-sm">Show {Math.min(CAPTION_ROWS, ranked.length) - TOP_CAPTION_ROWS} more captions{ranked.length > CAPTION_ROWS ? ` (top ${CAPTION_ROWS} of ${ranked.length})` : ""}</summary><CaptionTable captions={ranked.slice(TOP_CAPTION_ROWS, CAPTION_ROWS)} groupNames={tableGroups} cells={cells} unit={unit}/></details>}
            </>}
        </div>
      </section>
    </>;
  }

  return <div className="min-h-screen bg-background"><TopNavbar/><HumorLensNavProvider><main className="page-shell mx-auto max-w-7xl px-5 py-6">
    <Link href="/" className="app-muted text-sm hover:underline">← Dashboard</Link>
    <div className="mt-3">
      <Hero
        studiesWithData={summaries.available ? nonHiddenWithData.length : null}
        votes={summaries.available ? nonHiddenWithData.reduce((sum, study) => sum + summaryFor(study.id).votes, 0) : null}
        views={summaries.available ? nonHiddenWithData.reduce((sum, study) => sum + summaryFor(study.id).views, 0) : null}
        actions={<>
          {selectedStudy && <a href="#analysis" className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-indigo-950 shadow hover:bg-amber-100">Full analysis</a>}
          <a href="#study-list" className="rounded-lg border border-white/40 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10">Change study</a>
          <a href="#whats-different" className="rounded-lg border border-white/40 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10">What’s new vs classic reports</a>
        </>}
      />
    </div>

    {findingBlock && <PendingDim>{findingBlock}</PendingDim>}

    <ResearchDesk studies={deskStudies} selectedId={selectedStudy?.id}/>

    {!summaries.available && <p className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><strong>Study totals are switched off.</strong> Run <code>supabase/humorlens_study_summary.sql</code> once in the Supabase SQL editor to see participants, formats and quality warnings for every study. The selected study below is still fully analyzed. <span className="opacity-70">({summaries.error})</span></p>}

    <StudyList rows={listRows} selectedId={selectedStudy?.id} summariesAvailable={summaries.available}/>

    <PendingDim>{analysisBlock}</PendingDim>

    <details className="app-card mt-10 rounded-2xl p-5 text-sm"><summary className="cursor-pointer font-semibold">How to read these numbers</summary>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2">
        <Term name="Like rate (like/skip studies)">Likes ÷ caption views. A view without a like is a skip, not a downvote. Each view is a distinct participant × caption × session.</Term>
        <Term name="Positive vote rate (rating studies)">Funny + Very funny votes ÷ all votes. Older studies (Jan–Mar 2026) only had Funny / Not very funny.</Term>
        <Term name="95% range">The line on each bar: where the true rate probably lies given how many responses the group gave. Short lines mean a solid estimate.</Term>
        <Term name="Higher / lower than the rest">The group’s rate differs from everyone else’s by more than chance would usually produce (two-proportion test at 95%). Only groups with 5+ people get a verdict. The test treats each response as independent even though one person gives many, so treat results as leads to follow up, not proof.</Term>
        <Term name="Survey coverage">Share of participants who answered the selected demographic question. The survey began in autumn 2026, so earlier studies have low coverage.</Term>
        <Term name="Audience gap">For one caption, the difference between the group that liked it most and least (groups with at least {MIN_CAPTION_CELL_DEFAULT} responses).</Term>
      </dl>
    </details>

    <ClassicComparison studyId={selectedStudy?.id}/>
  </main></HumorLensNavProvider></div>;
}

function Term({ name, children }: { name: string; children: React.ReactNode }) {
  return <div><dt className="font-semibold">{name}</dt><dd className="app-muted mt-1">{children}</dd></div>;
}
