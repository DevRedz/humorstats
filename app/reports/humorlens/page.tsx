import Link from "next/link";
import { HumorLensBiasSimulator } from "@/components/humorlens-bias-simulator";
import { TopNavbar } from "@/components/top-navbar";
import { createClient } from "@/utils/supabase/server";
import {
  MIN_GROUP_PARTICIPANTS,
  POSITIVE_VOTES,
  UNKNOWN_SEGMENT,
  formatStudyDisplayName,
  getStudyQualityFlags,
  pickDefaultStudyId,
  rankCaptionsByAudienceGap,
  summarizeVotes,
  type QualityFlag,
  type VoteSummary,
} from "@/utils/humorlens";

type Study = { id: number; slug: string | null; description: string | null; start_datetime_utc: string | null };
type Mapping = { id: number; study_id: number; caption_id: string };
type Navigation = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null };
type Vote = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null; vote_value: string };
type DemographicResponse = { id: number; user_id: string; answer_question_mapping_id: number; modified_datetime_utc: string | null };
type AnswerMapping = { id: number; question_id: number; answer_id: number };
type Answer = { id: number; answer: string };
type Question = { id: number; question: string };
type Interaction = { profileId: string; mappingId: number; sessionId: string; liked: boolean };
type StudyAgg = { participants: Set<string>; navKeys: Set<string>; likeKeys: Set<string>; voteCounts: Map<string, number>; rawPositive: number; rawVotes: number };
type QualityFilter = "all" | "flagged" | "clean";

const PAGE_SIZE = 1000;
const MIN_CAPTION_CELL = 5;
const CAPTION_ROWS = 40;

export const dynamic = "force-dynamic";

export default async function HumorLensPage({ searchParams }: { searchParams: Promise<{ q?: string; studyId?: string; questionId?: string; quality?: string }> }) {
  const params = await searchParams;
  const search = (params.q ?? "").trim().toLocaleLowerCase();
  const qualityFilter: QualityFilter = params.quality === "flagged" || params.quality === "clean" ? params.quality : "all";
  const supabase = await createClient();
  // The demographic response tables exist in the teaching database but are newer than the checked-in generated types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as unknown as { from: (table: string) => any };
  const [{ data: studiesData, error: studyError }, { data: firstMappings, error: mappingError }] = await Promise.all([
    supabase.from("studies").select("id,slug,description,start_datetime_utc").order("id", { ascending: false }),
    supabase.from("study_caption_mappings").select("id,study_id,caption_id").range(0, PAGE_SIZE - 1),
  ]);
  if (studyError || mappingError) throw new Error(studyError?.message ?? mappingError?.message ?? "Unable to load study data");
  const studies = (studiesData ?? []) as Study[];
  const mappings = [...((firstMappings ?? []) as Mapping[])];
  for (let offset = PAGE_SIZE; (firstMappings?.length ?? 0) === PAGE_SIZE; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("study_caption_mappings").select("id,study_id,caption_id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    mappings.push(...((data ?? []) as Mapping[]));
    if ((data?.length ?? 0) < PAGE_SIZE) break;
  }
  const mapById = new Map(mappings.map((mapping) => [mapping.id, mapping]));
  const mappingIds = mappings.map((mapping) => mapping.id);
  const navigationRows: Navigation[] = [];
  const voteRows: Vote[] = [];
  for (let start = 0; start < mappingIds.length; start += 80) {
    const ids = mappingIds.slice(start, start + 80);
    for (let page = 0; ; page++) {
      const [{ data: navigation, error: navError }, { data: votes, error: voteError }] = await Promise.all([
        supabase.from("study_caption_navigation_events").select("profile_id,study_caption_mapping_id,session_id").in("study_caption_mapping_id", ids).not("session_id", "is", null).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1),
        supabase.from("study_caption_vote_events").select("profile_id,study_caption_mapping_id,session_id,vote_value").in("study_caption_mapping_id", ids).not("session_id", "is", null).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1),
      ]);
      if (navError || voteError) throw new Error(navError?.message ?? voteError?.message ?? "Unable to load interaction data");
      navigationRows.push(...((navigation ?? []) as Navigation[]));
      voteRows.push(...((votes ?? []) as Vote[]));
      if ((navigation?.length ?? 0) < PAGE_SIZE && (votes?.length ?? 0) < PAGE_SIZE) break;
    }
  }

  // ---- Study-level aggregates -------------------------------------------------------------
  const studyAgg = new Map<number, StudyAgg>();
  const ensureAgg = (id: number) => {
    let agg = studyAgg.get(id);
    if (!agg) { agg = { participants: new Set(), navKeys: new Set(), likeKeys: new Set(), voteCounts: new Map(), rawPositive: 0, rawVotes: 0 }; studyAgg.set(id, agg); }
    return agg;
  };
  const interactionKey = (profile: string, mapping: number, session: string) => `${profile}::${mapping}::${session}`;
  const navByKey = new Map<string, Navigation>();
  for (const event of navigationRows) {
    if (!event.session_id || !event.study_caption_mapping_id) continue;
    const mapping = mapById.get(event.study_caption_mapping_id);
    if (!mapping) continue;
    const key = interactionKey(event.profile_id, mapping.id, event.session_id);
    navByKey.set(key, event);
    const agg = ensureAgg(mapping.study_id);
    agg.navKeys.add(key);
    agg.participants.add(event.profile_id);
  }
  const votedByKey = new Map<string, Vote>();
  for (const event of voteRows) {
    if (!event.session_id || !event.study_caption_mapping_id) continue;
    const mapping = mapById.get(event.study_caption_mapping_id);
    if (!mapping) continue;
    const agg = ensureAgg(mapping.study_id);
    agg.rawVotes++;
    agg.participants.add(event.profile_id);
    agg.voteCounts.set(event.vote_value, (agg.voteCounts.get(event.vote_value) ?? 0) + 1);
    if (POSITIVE_VOTES.has(event.vote_value)) agg.rawPositive++;
    const key = interactionKey(event.profile_id, mapping.id, event.session_id);
    const prior = votedByKey.get(key);
    if (!prior || POSITIVE_VOTES.has(event.vote_value)) votedByKey.set(key, event);
  }
  const interactions: Interaction[] = [];
  for (const key of navByKey.keys()) {
    const nav = navByKey.get(key)!;
    const mappingId = nav.study_caption_mapping_id!;
    const vote = votedByKey.get(key);
    const interaction = { profileId: nav.profile_id, mappingId, sessionId: nav.session_id!, liked: Boolean(vote && POSITIVE_VOTES.has(vote.vote_value)) };
    interactions.push(interaction);
    if (interaction.liked) ensureAgg(mapById.get(mappingId)!.study_id).likeKeys.add(key);
  }

  const studyFlags = (study: Study, demographicCoverage?: number) => {
    const agg = studyAgg.get(study.id);
    return getStudyQualityFlags({ participants: agg?.participants.size ?? 0, interactions: agg?.navKeys.size ?? 0, rawVotes: agg?.rawVotes ?? 0, voteCategories: agg?.voteCounts.size ?? 0, demographicCoverage });
  };
  const hasData = (study: Study) => Boolean(studyAgg.get(study.id)?.navKeys.size || studyAgg.get(study.id)?.rawVotes);
  const visibleStudies = studies.filter((study) => {
    if (search && !`${study.id} ${study.slug ?? ""} ${study.description ?? ""} ${formatStudyDisplayName(study)}`.toLocaleLowerCase().includes(search)) return false;
    if (qualityFilter === "flagged") return studyFlags(study).length > 0;
    if (qualityFilter === "clean") return studyFlags(study).length === 0;
    return true;
  });
  const flaggedCount = studies.filter((study) => studyFlags(study).length > 0).length;
  const requestedId = Number(params.studyId);
  const defaultStudyId = pickDefaultStudyId(studies, (study) => studyFlags(study), hasData);
  const selectedStudy = studies.find((study) => study.id === requestedId) ?? studies.find((study) => study.id === defaultStudyId);

  // ---- Demographics for the selected study ---------------------------------------------------
  const questionsResult = await db.from("demographic_questions").select("id,question").order("id");
  const questions = (questionsResult.data ?? []) as Question[];
  const requestedQuestionId = Number(params.questionId);
  const selectedQuestion = questions.find((question) => question.id === requestedQuestionId) ?? questions.find((question) => question.id === 4) ?? questions[0];
  let demographicAvailable = Boolean(selectedQuestion);
  let demographicError = questionsResult.error?.message as string | undefined;
  const latestResponseByUser = new Map<string, { value: string; updated: string; id: number }>();
  const selectedVoteRows = voteRows.filter((vote) => vote.study_caption_mapping_id && mapById.get(vote.study_caption_mapping_id)?.study_id === selectedStudy?.id);
  const selectedInteractions = interactions.filter((interaction) => mapById.get(interaction.mappingId)?.study_id === selectedStudy?.id);
  // Voters count as participants too, so vote-only studies (no navigation events) still get demographics.
  const participantIds = new Set([...selectedInteractions.map((item) => item.profileId), ...selectedVoteRows.map((vote) => vote.profile_id)]);
  if (selectedQuestion) {
    const { data: answerMappings, error: answerMappingError } = await db.from("demographic_answer_question_mapping").select("id,question_id,answer_id").eq("question_id", selectedQuestion.id);
    if (answerMappingError) { demographicAvailable = false; demographicError = answerMappingError.message; }
    const mappingsForQuestion = (answerMappings ?? []) as AnswerMapping[];
    const { data: answerData, error: answerError } = mappingsForQuestion.length
      ? await db.from("demographic_answers").select("id,answer").in("id", mappingsForQuestion.map((row) => row.answer_id))
      : { data: [], error: null };
    if (answerError) { demographicAvailable = false; demographicError = answerError.message; }
    const answerById = new Map(((answerData ?? []) as Answer[]).map((answer) => [answer.id, answer.answer]));
    const mappingToAnswer = new Map(mappingsForQuestion.map((row) => [row.id, answerById.get(row.answer_id) ?? "Unknown"]));
    const ids = [...participantIds];
    for (let start = 0; start < ids.length && mappingsForQuestion.length; start += 100) {
      const { data: responses, error } = await db.from("demographic_user_responses").select("id,user_id,answer_question_mapping_id,modified_datetime_utc").in("user_id", ids.slice(start, start + 100)).in("answer_question_mapping_id", mappingsForQuestion.map((row) => row.id));
      if (error) { demographicAvailable = false; demographicError = error.message; break; }
      for (const response of (responses ?? []) as DemographicResponse[]) {
        const label = mappingToAnswer.get(response.answer_question_mapping_id);
        if (!label) continue;
        const current = latestResponseByUser.get(response.user_id);
        const candidate = { value: label, updated: response.modified_datetime_utc ?? "", id: response.id };
        if (!current || candidate.updated.localeCompare(current.updated) > 0 || (candidate.updated === current.updated && candidate.id > current.id)) latestResponseByUser.set(response.user_id, candidate);
      }
    }
  }
  const segmentOf = (profileId: string) => latestResponseByUser.get(profileId)?.value ?? UNKNOWN_SEGMENT;

  // ---- Group and caption aggregates ----------------------------------------------------------
  const groups = new Map<string, { participants: Set<string>; interactions: number; likes: number; votes: Map<string, number> }>();
  const ensureGroup = (segment: string) => {
    let group = groups.get(segment);
    if (!group) { group = { participants: new Set(), interactions: 0, likes: 0, votes: new Map() }; groups.set(segment, group); }
    return group;
  };
  const byCaption = new Map<number, Record<string, { interactions: number; likes: number }>>();
  for (const interaction of selectedInteractions) {
    const segment = segmentOf(interaction.profileId);
    const group = ensureGroup(segment);
    group.participants.add(interaction.profileId); group.interactions++; if (interaction.liked) group.likes++;
    const cells = byCaption.get(interaction.mappingId) ?? {};
    const cell = cells[segment] ?? { interactions: 0, likes: 0 };
    cell.interactions++; if (interaction.liked) cell.likes++;
    cells[segment] = cell;
    byCaption.set(interaction.mappingId, cells);
  }
  for (const vote of selectedVoteRows) {
    const group = ensureGroup(segmentOf(vote.profile_id));
    group.participants.add(vote.profile_id);
    group.votes.set(vote.vote_value, (group.votes.get(vote.vote_value) ?? 0) + 1);
  }
  const knownParticipants = [...participantIds].filter((id) => latestResponseByUser.has(id)).length;
  const coverage = participantIds.size ? (100 * knownParticipants) / participantIds.size : 0;
  const selectedAgg = selectedStudy ? studyAgg.get(selectedStudy.id) : undefined;
  const selectedVotes = summarizeVotes(selectedAgg?.voteCounts ?? new Map());
  const selectedFlags = selectedStudy ? studyFlags(selectedStudy, selectedQuestion && demographicAvailable ? coverage : undefined) : [];
  const totalNav = selectedInteractions.length;
  const totalLikes = selectedInteractions.filter((item) => item.liked).length;
  const sortedGroups = [...groups.entries()]
    .map(([name, group]) => ({ name, participants: group.participants.size, interactions: group.interactions, likes: group.likes, votes: summarizeVotes(group.votes) }))
    .sort((a, b) => Number(a.name === UNKNOWN_SEGMENT) - Number(b.name === UNKNOWN_SEGMENT) || b.participants - a.participants);
  const knownGroups = sortedGroups.filter((group) => group.name !== UNKNOWN_SEGMENT && group.participants >= MIN_GROUP_PARTICIPANTS && group.interactions > 0);
  const tableGroups = sortedGroups.filter((group) => group.interactions > 0).slice(0, 6);
  const captionInputs = [...byCaption.entries()].map(([mappingId, cells]) => ({ key: String(mappingId), groups: cells }));
  const rankedCaptions = rankCaptionsByAudienceGap(captionInputs, MIN_CAPTION_CELL);
  const captionIds = [...new Set([...byCaption.keys()].map((id) => mapById.get(id)?.caption_id).filter((id): id is string => Boolean(id)))];
  const contentById = new Map<string, string | null>();
  for (let start = 0; start < captionIds.length; start += 200) {
    const { data } = await supabase.from("captions").select("id,content").in("id", captionIds.slice(start, start + 200));
    for (const caption of data ?? []) contentById.set(caption.id, caption.content);
  }
  const captionText = (mappingKey: string) => contentById.get(mapById.get(Number(mappingKey))?.caption_id ?? "") || "Caption text unavailable";
  const splitCaptions = rankedCaptions.filter((caption) => caption.gap !== null && caption.gap >= 0.2).slice(0, 3);
  const simulatorCaptions = captionInputs.map((caption) => ({ ...caption, label: captionText(caption.key) }));
  const filterHref = (quality: QualityFilter) => `/reports/humorlens?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), ...(selectedStudy ? { studyId: String(selectedStudy.id) } : {}), ...(quality === "all" ? {} : { quality }) })}`;

  return <div className="min-h-screen bg-background"><TopNavbar/><main className="page-shell mx-auto max-w-7xl px-5 py-10">
    <Link href="/" className="app-muted text-sm hover:underline">← Dashboard</Link>
    <header className="mt-5 flex flex-wrap items-end justify-between gap-5">
      <div><p className="app-kicker text-xs font-semibold uppercase tracking-[0.22em]">HumorLens · Audience intelligence &amp; data quality</p><h1 className="mt-2 text-4xl font-semibold">Study Explorer</h1><p className="app-muted mt-2 max-w-2xl">Find a study, check whether its numbers can be trusted, then see which audiences found which captions funny.</p></div>
      <div className="flex gap-3 text-sm"><div className="app-card rounded-xl px-4 py-3"><strong>{studies.length}</strong><span className="app-muted"> studies</span></div><div className="app-card rounded-xl px-4 py-3"><strong>{flaggedCount}</strong><span className="app-muted"> with data-quality flags</span></div></div>
    </header>

    <details className="app-card mt-6 rounded-xl p-4 text-sm"><summary className="cursor-pointer font-semibold">How to read these numbers</summary>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <Term name="Like rate (views)">Share of caption views where the participant voted Funny or Very funny. A view with no vote counts as “not liked”, not as a downvote.</Term>
        <Term name="Positive vote rate">Share of recorded votes that were Funny or Very funny. Ignores views without a vote, so it is usually higher than the like rate.</Term>
        <Term name="“Didn’t get it” rate">Share of recorded votes saying the participant didn’t understand the joke: a comprehension problem, not a taste problem.</Term>
        <Term name="Demographic coverage">Share of the study’s participants who answered the selected demographic question. Low coverage means group comparisons describe only part of the audience.</Term>
        <Term name="Audience gap">For one caption, the difference in like rate between the audience group that liked it most and the group that liked it least (groups with at least {MIN_CAPTION_CELL} views).</Term>
        <Term name="Data-quality flags">Warnings shown before you trust a headline rate: no responses, fewer than 10 participants, every vote the same value, or under 50% demographic coverage.</Term>
      </dl>
    </details>

    <section className="app-panel mt-6 rounded-2xl p-5">
      <h2 className="text-xl font-semibold">1 · Find a study</h2>
      <form action="/reports/humorlens" className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="text-sm">Search by name or ID<input name="q" defaultValue={params.q} placeholder="e.g. pun, 118" className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm"/></label>
        <label className="text-sm">Data quality<select name="quality" defaultValue={qualityFilter} className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm"><option value="all">All studies</option><option value="clean">No flags</option><option value="flagged">Flagged only</option></select></label>
        <button className="app-button app-button-primary self-end rounded-lg px-5 py-2 text-sm font-semibold">Filter list</button>
      </form>
      <p className="app-muted mt-3 text-xs">Showing {visibleStudies.length} of {studies.length} · Quick filters: {(["all", "clean", "flagged"] as QualityFilter[]).map((q, i) => <span key={q}>{i ? " · " : ""}<a className={`hover:underline ${qualityFilter === q ? "font-semibold text-foreground" : ""}`} href={filterHref(q)}>{q === "all" ? "All" : q === "clean" ? "No flags" : "Flagged only"}</a></span>)}. Click a study name to analyze it below.</p>
      <div className="mt-3 max-h-[420px] overflow-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="app-muted sticky top-0 border-b border-[var(--border)] bg-[var(--background)] text-xs uppercase"><tr><th className="py-3 pr-4">Study</th><th className="py-3 pr-4">Data quality</th><th className="py-3 pr-4">Participants</th><th className="py-3 pr-4">Caption views</th><th className="py-3 pr-4">Like rate (views)</th><th className="py-3">Positive vote rate</th></tr></thead>
        <tbody>{visibleStudies.map((study) => { const agg = studyAgg.get(study.id); const nav = agg?.navKeys.size ?? 0; const likes = agg?.likeKeys.size ?? 0; const flags = studyFlags(study); const isSelected = study.id === selectedStudy?.id; return <tr key={study.id} className={`border-b border-[var(--border)] ${isSelected ? "bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]" : ""}`}>
          <td className="py-3 pr-4"><a href={`/reports/humorlens?studyId=${study.id}${qualityFilter !== "all" ? `&quality=${qualityFilter}` : ""}#analysis`} className="font-medium hover:underline">{formatStudyDisplayName(study)}</a>{isSelected && <span className="app-muted ml-2 text-xs">(analyzing)</span>}<span className="app-muted block text-xs" title={study.slug ?? study.description ?? undefined}>#{study.id}{study.slug ? ` · ${study.slug.length > 40 ? `${study.slug.slice(0, 40)}…` : study.slug}` : ""}{study.start_datetime_utc ? ` · ${new Date(study.start_datetime_utc).toLocaleDateString()}` : ""}</span></td>
          <td className="py-3 pr-4"><FlagBadges flags={flags}/></td>
          <td className="py-3 pr-4">{agg?.participants.size ?? 0}</td>
          <td className="py-3 pr-4">{nav ? nav.toLocaleString() : "—"}</td>
          <td className="py-3 pr-4">{nav ? `${(100 * likes / nav).toFixed(1)}%` : "—"}</td>
          <td className="py-3">{agg?.rawVotes ? `${(100 * agg.rawPositive / agg.rawVotes).toFixed(1)}%` : "—"}<span className="app-muted block text-xs">{agg?.rawVotes ? `${agg.rawVotes.toLocaleString()} votes` : ""}</span></td>
        </tr>; })}</tbody></table>{visibleStudies.length === 0 && <p className="app-muted py-4">No studies match. <a className="underline" href="/reports/humorlens">Clear filters</a></p>}</div>
    </section>

    {selectedStudy && <>
      <section id="analysis" className="mt-8 scroll-mt-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">2 · Check data quality</p><h2 className="mt-2 text-2xl font-semibold">{formatStudyDisplayName(selectedStudy)}</h2><p className="app-muted mt-1 text-sm">Study #{selectedStudy.id}{selectedStudy.slug ? ` · ${selectedStudy.slug}` : ""}</p></div>
          <form action="/reports/humorlens#analysis" className="flex flex-wrap items-end gap-2"><input type="hidden" name="studyId" value={selectedStudy.id}/>{qualityFilter !== "all" && <input type="hidden" name="quality" value={qualityFilter}/>}<label className="app-muted text-xs">Compare audiences by<select name="questionId" defaultValue={selectedQuestion?.id} className="app-button mt-1 block rounded-lg px-3 py-2 text-sm text-foreground">{questions.map((question) => <option key={question.id} value={question.id}>{question.question}</option>)}</select></label><button className="app-button rounded-lg px-3 py-2 text-sm">Apply</button></form>
        </div>
        {selectedFlags.length > 0
          ? <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Interpret this study with care</p><ul className="mt-2 list-disc space-y-1 pl-5">{selectedFlags.map((flag) => <li key={flag.code}><strong>{flag.label}:</strong> {flag.explanation}</li>)}</ul></div>
          : <p className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">No data-quality flags for this study and question.</p>}
        {!demographicAvailable && <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">Demographic responses could not be loaded. {demographicError ? `Database: ${demographicError}` : "Check the configured demographic table names."}</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Metric label="Participants" value={participantIds.size.toLocaleString()} note="viewed or voted"/>
          <Metric label="Like rate (views)" value={totalNav ? `${(100 * totalLikes / totalNav).toFixed(1)}%` : "—"} note={totalNav ? `${totalLikes.toLocaleString()} of ${totalNav.toLocaleString()} views` : "no view tracking in this study"}/>
          <Metric label="Positive vote rate" value={pct(selectedVotes.positiveRate)} note={`${selectedVotes.total.toLocaleString()} recorded votes`}/>
          <Metric label="“Didn’t get it” rate" value={pct(selectedVotes.comprehensionFailureRate)} note="comprehension failures"/>
          <Metric label="Demographic coverage" value={`${coverage.toFixed(0)}%`} note={`${knownParticipants} of ${participantIds.size} answered`}/>
        </div>
        <div className="app-card mt-3 rounded-xl p-4"><p className="text-sm font-semibold">Vote distribution</p><VoteBar summary={selectedVotes}/></div>
      </section>

      <section className="mt-8"><p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">3 · Compare audiences</p>
        <div className="mt-3 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="app-panel rounded-2xl p-5"><h3 className="text-xl font-semibold">Response by {selectedQuestion?.question ?? "demographic"}</h3><p className="app-muted mt-1 text-sm">Groups with fewer than {MIN_GROUP_PARTICIPANTS} participants are shown but marked, and left out of the simulator.</p>
            <div className="mt-4 space-y-3">{sortedGroups.length === 0 && <p className="app-muted text-sm">No participant activity recorded for this study.</p>}{sortedGroups.map((group) => { const likeRate = group.interactions ? group.likes / group.interactions : null; const isUnknown = group.name === UNKNOWN_SEGMENT; const small = !isUnknown && group.participants < MIN_GROUP_PARTICIPANTS; return <div key={group.name} className={`rounded-lg border border-[var(--border)] p-3 ${isUnknown ? "opacity-75" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2"><strong>{group.name}{small && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-900">small group</span>}</strong><span className="text-sm"><span className="text-lg font-semibold">{pct(likeRate ?? group.votes.positiveRate)}</span><span className="app-muted"> {likeRate !== null ? "like rate" : "positive votes"}</span></span></div>
              <VoteBar summary={group.votes} compact/>
              <p className="app-muted mt-2 text-xs">{group.participants} participants{group.interactions ? ` · ${group.likes.toLocaleString()} likes / ${group.interactions.toLocaleString()} views` : ""} · {group.votes.total.toLocaleString()} votes · didn’t get it {pct(group.votes.comprehensionFailureRate)}{isUnknown ? " · kept visible as missing data" : ""}</p>
            </div>; })}</div>
          </div>
          <HumorLensBiasSimulator key={`${selectedStudy.id}-${selectedQuestion?.id}`} groups={knownGroups.map(({ name, participants, interactions, likes }) => ({ name, participants, interactions, likes }))} captions={simulatorCaptions}/>
        </div>
      </section>

      <section className="mt-8"><p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">4 · Find captions that split audiences</p>
        {splitCaptions.length > 0 && <div className="mt-3 grid gap-3 md:grid-cols-3">{splitCaptions.map((caption) => <div key={caption.key} className="app-card rounded-xl p-4"><p className="font-medium">“{captionText(caption.key)}”</p><p className="mt-2 text-sm"><strong>{pct(caption.highRate)}</strong> {caption.highGroup} vs <strong>{pct(caption.lowRate)}</strong> {caption.lowGroup}</p><p className="app-muted text-xs">{Math.round(100 * (caption.gap ?? 0))}-point gap · {caption.totalInteractions} views</p></div>)}</div>}
        <div className="app-panel mt-3 overflow-hidden rounded-2xl"><div className="px-5 py-4"><h3 className="text-xl font-semibold">Caption × audience</h3><p className="app-muted mt-1 text-sm">Sorted by audience gap (largest first). Cells with fewer than {MIN_CAPTION_CELL} views are greyed out and not used for the gap. Showing {Math.min(CAPTION_ROWS, rankedCaptions.length)} of {rankedCaptions.length} captions.</p></div>
          {rankedCaptions.length === 0 ? <p className="app-muted px-5 pb-5 text-sm">This study has no view-tracked captions, so per-caption audience comparison isn’t available. See the vote distribution above.</p> :
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="app-muted border-y border-[var(--border)] bg-black/5 text-xs uppercase"><tr><th className="px-5 py-3">Caption</th><th className="px-3 py-3">Gap</th>{tableGroups.map((group) => <th key={group.name} className="px-3 py-3">{group.name}</th>)}</tr></thead>
            <tbody>{rankedCaptions.slice(0, CAPTION_ROWS).map((caption) => { const cells = byCaption.get(Number(caption.key)) ?? {}; return <tr key={caption.key} className="border-b border-[var(--border)]"><td className="max-w-sm px-5 py-3"><p className="font-medium">{captionText(caption.key)}</p><p className="app-muted mt-1 font-mono text-xs">{mapById.get(Number(caption.key))?.caption_id}</p></td><td className="px-3 py-3">{caption.gap === null ? <span className="app-muted">—</span> : <strong>{Math.round(100 * caption.gap)} pts</strong>}</td>{tableGroups.map((group) => { const stat = cells[group.name]; const thin = !stat || stat.interactions < MIN_CAPTION_CELL; return <td key={group.name} className={`px-3 py-3 ${thin ? "opacity-50" : ""}`}>{stat ? <><strong>{(100 * stat.likes / stat.interactions).toFixed(0)}%</strong><span className="app-muted block text-xs">n={stat.interactions}</span></> : "—"}</td>; })}</tr>; })}</tbody></table></div>}
        </div>
      </section>
    </>}
  </main></div>;
}

const pct = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `${(100 * value).toFixed(1)}%`);

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase tracking-wide">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="app-muted mt-1 text-xs">{note}</p></div>;
}

function Term({ name, children }: { name: string; children: React.ReactNode }) {
  return <div><dt className="font-semibold">{name}</dt><dd className="app-muted mt-1">{children}</dd></div>;
}

function FlagBadges({ flags }: { flags: QualityFlag[] }) {
  if (!flags.length) return <span className="app-muted text-xs">No flags</span>;
  return <div className="flex flex-wrap gap-1">{flags.map((flag) => <span key={flag.code} title={flag.explanation} className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">{flag.label}</span>)}</div>;
}

const VOTE_COLORS: Record<string, string> = { "very funny": "#0f766e", funny: "#14b8a6", meh: "#a8a29e", "not very funny": "#fb923c", "not funny at all": "#dc2626", "didnt get it": "#7c3aed" };

function VoteBar({ summary, compact = false }: { summary: VoteSummary; compact?: boolean }) {
  if (!summary.total) return <p className="app-muted mt-2 text-xs">No recorded votes.</p>;
  return <div className="mt-2">
    <div className={`flex overflow-hidden rounded-full bg-black/10 ${compact ? "h-2" : "h-3"}`} role="img" aria-label={summary.rows.map((row) => `${row.label} ${(100 * row.share).toFixed(0)}%`).join(", ")}>{summary.rows.map((row) => <div key={row.value} style={{ width: `${100 * row.share}%`, background: VOTE_COLORS[row.value] ?? "#64748b" }}/>)}</div>
    {!compact && <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{summary.rows.map((row) => <li key={row.value} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: VOTE_COLORS[row.value] ?? "#64748b" }}/>{row.label} <span className="app-muted">{(100 * row.share).toFixed(1)}% ({row.count.toLocaleString()})</span></li>)}</ul>}
  </div>;
}
