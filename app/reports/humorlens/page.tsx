import Link from "next/link";
import { HumorLensBiasSimulator } from "@/components/humorlens-bias-simulator";
import { TopNavbar } from "@/components/top-navbar";
import { createClient } from "@/utils/supabase/server";

type Study = { id: number; slug: string | null; description: string | null; start_datetime_utc: string | null };
type Mapping = { id: number; study_id: number; caption_id: string };
type Navigation = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null };
type Vote = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null; vote_value: string };
type DemographicResponse = { id: number; user_id: string; answer_question_mapping_id: number; modified_datetime_utc: string | null };
type AnswerMapping = { id: number; question_id: number; answer_id: number };
type Answer = { id: number; answer: string };
type Question = { id: number; question: string };
type Interaction = { profileId: string; mappingId: number; sessionId: string; liked: boolean };

const PAGE_SIZE = 1000;
const positiveVotes = new Set(["funny", "very funny"]);

export const dynamic = "force-dynamic";

export default async function HumorLensPage({ searchParams }: { searchParams: Promise<{ q?: string; studyId?: string; questionId?: string }> }) {
  const params = await searchParams;
  const search = (params.q ?? "").trim().toLocaleLowerCase();
  const supabase = await createClient();
  // The demographic response tables exist in the teaching database but are newer than the checked-in generated types.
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

  const studyById = new Map(studies.map((study) => [study.id, study]));
  const studyAgg = new Map<number, { participants: Set<string>; navKeys: Set<string>; likeKeys: Set<string>; voteCategories: Set<string>; rawPositive: number; rawVotes: number }>();
  const ensureAgg = (id: number) => {
    let agg = studyAgg.get(id);
    if (!agg) { agg = { participants: new Set(), navKeys: new Set(), likeKeys: new Set(), voteCategories: new Set(), rawPositive: 0, rawVotes: 0 }; studyAgg.set(id, agg); }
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
    agg.voteCategories.add(event.vote_value);
    if (positiveVotes.has(event.vote_value)) agg.rawPositive++;
    const key = interactionKey(event.profile_id, mapping.id, event.session_id);
    const prior = votedByKey.get(key);
    if (!prior || positiveVotes.has(event.vote_value)) votedByKey.set(key, event);
  }
  const interactions: Interaction[] = [];
  for (const key of navByKey.keys()) {
    const nav = navByKey.get(key)!;
    const mappingId = nav.study_caption_mapping_id!;
    const vote = votedByKey.get(key);
    const interaction = { profileId: nav.profile_id, mappingId, sessionId: nav.session_id!, liked: Boolean(vote && positiveVotes.has(vote.vote_value)) };
    interactions.push(interaction);
    if (interaction.liked) ensureAgg(mapById.get(mappingId)!.study_id).likeKeys.add(key);
  }

  const visibleStudies = studies.filter((study) => !search || `${study.id} ${study.slug ?? ""} ${study.description ?? ""}`.toLocaleLowerCase().includes(search));
  const requestedId = Number(params.studyId);
  const selectedStudy = studies.find((study) => study.id === requestedId) ?? studies.find((study) => study.id === 122) ?? studies[0];
  const questionsResult = await db.from("demographic_questions").select("id,question").order("id");
  const questions = (questionsResult.data ?? []) as Question[];
  const requestedQuestionId = Number(params.questionId);
  const selectedQuestion = questions.find((question) => question.id === requestedQuestionId) ?? questions.find((question) => question.id === 4) ?? questions[0];
  let demographicAvailable = Boolean(selectedQuestion);
  let demographicError = questionsResult.error?.message as string | undefined;
  let latestResponseByUser = new Map<string, { value: string; updated: string; id: number }>();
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
    const participantIds = [...new Set(interactions.filter((item) => item && mapById.get(item.mappingId)?.study_id === selectedStudy?.id).map((item) => item.profileId))];
    for (let start = 0; start < participantIds.length; start += 100) {
      const ids = participantIds.slice(start, start + 100);
      const { data: responses, error } = await db.from("demographic_user_responses").select("id,user_id,answer_question_mapping_id,modified_datetime_utc").in("user_id", ids).in("answer_question_mapping_id", mappingsForQuestion.map((row) => row.id));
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

  const selectedInteractions = interactions.filter((interaction) => mapById.get(interaction.mappingId)?.study_id === selectedStudy?.id);
  const participantIds = new Set(selectedInteractions.map((interaction) => interaction.profileId));
  const groups = new Map<string, { participants: Set<string>; interactions: number; likes: number; captions: Map<number, { interactions: number; likes: number }> }>();
  const byCaption = new Map<number, Map<string, { interactions: number; likes: number }>>();
  for (const interaction of selectedInteractions) {
    const segment = latestResponseByUser.get(interaction.profileId)?.value ?? "Unknown / no response";
    let group = groups.get(segment);
    if (!group) { group = { participants: new Set(), interactions: 0, likes: 0, captions: new Map() }; groups.set(segment, group); }
    group.participants.add(interaction.profileId); group.interactions++; if (interaction.liked) group.likes++;
    const captionId = mapById.get(interaction.mappingId)!.id;
    const captionAgg = group.captions.get(captionId) ?? { interactions: 0, likes: 0 };
    captionAgg.interactions++; if (interaction.liked) captionAgg.likes++;
    group.captions.set(captionId, captionAgg);
    if (!byCaption.has(captionId)) byCaption.set(captionId, new Map());
    const captionGroup = byCaption.get(captionId)!;
    const segmentAgg = captionGroup.get(segment) ?? { interactions: 0, likes: 0 };
    segmentAgg.interactions++; if (interaction.liked) segmentAgg.likes++;
    captionGroup.set(segment, segmentAgg);
  }
  const selectedAgg = selectedStudy ? ensureAgg(selectedStudy.id) : null;
  const totalNav = selectedInteractions.length;
  const totalLikes = selectedInteractions.filter((item) => item.liked).length;
  const knownParticipants = new Set(selectedInteractions.filter((item) => latestResponseByUser.has(item.profileId)).map((item) => item.profileId)).size;
  const coverage = participantIds.size ? Math.round(10000 * knownParticipants / participantIds.size) / 100 : 0;
  const sortedGroups = [...groups.entries()].sort((a, b) => b[1].interactions - a[1].interactions);
  const knownGroups = sortedGroups.filter(([name, group]) => name !== "Unknown / no response" && group.participants.size >= 5).map(([name, group]) => ({ name, participants: group.participants.size, interactions: group.interactions, likes: group.likes }));
  const captions = [...byCaption.entries()].map(([mappingId, segments]) => ({ mappingId, captionId: mapById.get(mappingId)?.caption_id ?? "", groups: [...segments.entries()] })).sort((a, b) => a.captionId.localeCompare(b.captionId));
  const captionIds = [...new Set(captions.map((caption) => caption.captionId))];
  const { data: captionContent } = captionIds.length ? await supabase.from("captions").select("id,content").in("id", captionIds) : { data: [] };
  const contentById = new Map((captionContent ?? []).map((caption) => [caption.id, caption.content]));

  return <div className="min-h-screen bg-background"><TopNavbar/><main className="page-shell mx-auto max-w-7xl px-5 py-10">
    <Link href="/" className="app-muted text-sm hover:underline">← Dashboard</Link>
    <header className="mt-5 flex flex-wrap items-end justify-between gap-5"><div><p className="app-kicker text-xs font-semibold uppercase tracking-[0.22em]">HumorLens · Evaluation-aware analytics</p><h1 className="mt-2 text-4xl font-semibold">Study Explorer</h1><p className="app-muted mt-2 max-w-2xl">Interpret each study using its recorded interaction format, audience coverage, and cohort-level response patterns.</p></div><div className="app-card rounded-xl px-4 py-3 text-sm"><strong>{studies.length}</strong><span className="app-muted"> studies</span></div></header>
    <section className="app-panel mt-8 rounded-2xl p-5"><form action="/reports/humorlens" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><label className="text-sm">Find a study<input name="q" defaultValue={params.q} placeholder="Search study name or ID" className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm"/></label><label className="text-sm">Analyze study<select name="studyId" defaultValue={selectedStudy?.id} className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm">{studies.map((study) => <option key={study.id} value={study.id}>#{study.id} · {study.slug || study.description?.slice(0, 48) || `Study ${study.id}`}</option>)}</select></label><button className="app-button app-button-primary self-end rounded-lg px-5 py-2 text-sm font-semibold">Update view</button></form>
      <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="app-muted border-b border-[var(--border)] text-xs uppercase"><tr><th className="py-3 pr-4">Study</th><th className="py-3 pr-4">Evaluation signal</th><th className="py-3 pr-4">Participants</th><th className="py-3 pr-4">Navigation interactions</th><th className="py-3 pr-4">Navigation like rate</th><th className="py-3">Recorded vote rate</th></tr></thead><tbody>{visibleStudies.map((study) => { const agg = studyAgg.get(study.id); const nav = agg?.navKeys.size ?? 0; const likes = agg?.likeKeys.size ?? 0; const categories = agg?.voteCategories.size ?? 0; const signal = nav ? "Navigation + vote" : categories > 1 ? "Multi-category rating" : "Recorded votes"; return <tr key={study.id} className="border-b border-[var(--border)]"><td className="py-3 pr-4"><a href={`/reports/humorlens?studyId=${study.id}`} className="font-medium hover:underline">{study.slug || study.description?.slice(0, 56) || `Study ${study.id}`}</a><span className="app-muted block text-xs">Study #{study.id}{study.start_datetime_utc ? ` · ${new Date(study.start_datetime_utc).toLocaleDateString()}` : ""}</span></td><td className="py-3 pr-4">{signal}{categories === 1 && agg?.rawVotes ? <span className="ml-2 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">one vote category</span> : null}</td><td className="py-3 pr-4">{agg?.participants.size ?? 0}</td><td className="py-3 pr-4">{nav.toLocaleString()}</td><td className="py-3 pr-4">{nav ? `${(100 * likes / nav).toFixed(2)}%` : "—"}{nav ? <span className="app-muted block text-xs">No vote ≠ negative rating</span> : null}</td><td className="py-3">{agg?.rawVotes ? `${(100 * agg.rawPositive / agg.rawVotes).toFixed(2)}%` : "—"}</td></tr>; })}</tbody></table>{visibleStudies.length === 0 && <p className="app-muted py-4">No studies match that search.</p>}</div></section>
    {selectedStudy && <><section className="mt-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">Audience intelligence</p><h2 className="mt-2 text-2xl font-semibold">{selectedStudy.slug || selectedStudy.description || `Study ${selectedStudy.id}`}</h2><p className="app-muted mt-1 text-sm">Study #{selectedStudy.id} · Rates are based on distinct user × caption mapping × session interactions.</p></div><form action="/reports/humorlens" className="flex flex-wrap gap-2"><input type="hidden" name="studyId" value={selectedStudy.id}/><label className="app-muted text-xs">Group by demographic question<select name="questionId" defaultValue={selectedQuestion?.id} className="app-button ml-2 rounded-lg px-3 py-2 text-sm text-foreground">{questions.map((question) => <option key={question.id} value={question.id}>{question.question}</option>)}</select></label><button className="app-button rounded-lg px-3 py-2 text-sm">Compare groups</button></form></div>
      {!demographicAvailable && <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">Demographic responses could not be loaded. {demographicError ? `Database: ${demographicError}` : "Check the configured demographic table names."}</p>}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Metric label="Participants" value={participantIds.size.toLocaleString()} note="with navigation"/><Metric label="Caption interactions" value={totalNav.toLocaleString()} note="deduplicated by session"/><Metric label="Navigation-based like rate" value={totalNav ? `${(100*totalLikes/totalNav).toFixed(2)}%` : "—"} note={`${totalLikes.toLocaleString()} interactions with a positive vote`}/><Metric label="Demographic coverage" value={`${coverage.toFixed(2)}%`} note={`${knownParticipants.toLocaleString()} of ${participantIds.size.toLocaleString()} participants have a response`}/></div>
      {selectedAgg && selectedAgg.rawVotes > 0 && <p className="app-muted mt-3 text-sm">Recorded-vote positive rate: <strong className="text-foreground">{(100*selectedAgg.rawPositive/selectedAgg.rawVotes).toFixed(2)}%</strong> ({selectedAgg.rawPositive.toLocaleString()} positive of {selectedAgg.rawVotes.toLocaleString()} recorded votes). This answers a different question than the navigation-based rate.</p>}
    </section>
    <section className="mt-8 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]"><div className="app-panel rounded-2xl p-5"><h3 className="text-xl font-semibold">Audience response by {selectedQuestion?.question ?? "demographic"}</h3><p className="app-muted mt-1 text-sm">No recorded like is shown as no vote for that interaction, not a downvote. Small groups stay visible and are excluded from the equal-group simulator.</p><div className="mt-4 space-y-3">{sortedGroups.map(([name, group]) => { const rate = group.likes/group.interactions; const isUnknown = name === "Unknown / no response"; return <div key={name} className="rounded-lg border border-[var(--border)] p-3"><div className="flex flex-wrap items-baseline justify-between gap-2"><strong>{name}</strong><span className="text-lg font-semibold">{(100*rate).toFixed(2)}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full rounded-full bg-[var(--accent)]" style={{width:`${100*rate}%`}}/></div><p className="app-muted mt-2 text-xs">{group.participants.size} participants · {group.likes.toLocaleString()} likes / {group.interactions.toLocaleString()} interactions{isUnknown ? " · retained as missing data" : ""}</p></div>; })}</div></div>
      <HumorLensBiasSimulator groups={knownGroups}/></section>
    <section className="app-panel mt-8 overflow-hidden rounded-2xl"><div className="px-5 py-4"><h3 className="text-xl font-semibold">Caption × audience</h3><p className="app-muted mt-1 text-sm">Interaction counts and like rates for each caption mapping across audience groups. Small audience cells are reported with their sample count.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="app-muted border-y border-[var(--border)] bg-black/5 text-xs uppercase"><tr><th className="px-5 py-3">Caption</th>{sortedGroups.slice(0,6).map(([name])=><th key={name} className="px-3 py-3">{name}</th>)}</tr></thead><tbody>{captions.slice(0,60).map((caption)=><tr key={caption.mappingId} className="border-b border-[var(--border)]"><td className="max-w-sm px-5 py-3"><p className="font-medium">{contentById.get(caption.captionId) || "Caption text unavailable"}</p><p className="app-muted mt-1 font-mono text-xs">{caption.captionId}</p></td>{sortedGroups.slice(0,6).map(([name])=>{const stat=caption.groups.find(([groupName])=>groupName===name)?.[1];return <td key={name} className="px-3 py-3">{stat? <><strong>{(100*stat.likes/stat.interactions).toFixed(0)}%</strong><span className="app-muted block text-xs">n={stat.interactions}</span></>:"—"}</td>;})}</tr>)}</tbody></table></div></section></>}
  </main></div>;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase tracking-wide">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p><p className="app-muted mt-1 text-xs">{note}</p></div>;
}
