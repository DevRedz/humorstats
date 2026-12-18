import "server-only";

import type { MappingRow, NavigationRow, StudySummary, VoteRow } from "@/utils/humorlens";

/**
 * Supabase access for HumorLens. All reads use the signed-in user's JWT (no service role).
 * Paging always orders by primary key: unordered `.range()` pages can repeat or skip rows,
 * which made Iteration 1-2 double-count some votes.
 */

// The demographic tables and the summary view are newer than the generated types in src/types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };
type PageResult<T> = { data: T[] | null; error: { message: string; code?: string } | null; count?: number | null };

const PAGE_SIZE = 1000;
const ID_CHUNK = 100;
const CONCURRENCY = 6;

export type StudyRow = { id: number; slug: string | null; description: string | null; start_datetime_utc: string | null; is_hidden: boolean | null };

async function inBatches<T>(tasks: (() => Promise<T>)[], limit = CONCURRENCY): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  }));
  return results;
}

/** Reads every row of a query: one count request, then the pages in parallel. */
async function fetchAll<T>(build: () => { range: (from: number, to: number) => PromiseLike<PageResult<T>> } & Record<string, unknown>, countQuery: () => PromiseLike<PageResult<T>>): Promise<T[]> {
  const { count, error } = await countQuery();
  if (error) throw new Error(error.message);
  const pages = Math.ceil((count ?? 0) / PAGE_SIZE);
  const chunks = await inBatches(Array.from({ length: pages }, (_, page) => async () => {
    const { data, error: pageError } = await build().range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (pageError) throw new Error(pageError.message);
    return data ?? [];
  }));
  return chunks.flat();
}

export async function loadStudies(db: Db): Promise<StudyRow[]> {
  const { data, error } = await db.from("studies").select("id,slug,description,start_datetime_utc,is_hidden").order("id", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as StudyRow[];
}

type SummaryRow = { study_id: number; captions: number; votes: number; positive_votes: number; didnt_get_it_votes: number; vote_values: string[] | null; views: number; likes: number; participants: number; with_demographics: number };

/**
 * Per-study totals from the `humorlens_study_summary` view (supabase/humorlens_study_summary.sql).
 * Returns `available: false` instead of throwing when the view has not been created yet.
 */
export async function loadStudySummaries(db: Db): Promise<{ available: boolean; byId: Map<number, StudySummary>; error?: string }> {
  const { data, error } = await db.from("humorlens_study_summary").select("study_id,captions,votes,positive_votes,didnt_get_it_votes,vote_values,views,likes,participants,with_demographics");
  if (error) return { available: false, byId: new Map(), error: error.message };
  const byId = new Map<number, StudySummary>();
  for (const row of (data ?? []) as SummaryRow[]) {
    byId.set(Number(row.study_id), {
      studyId: Number(row.study_id),
      captions: Number(row.captions),
      votes: Number(row.votes),
      positiveVotes: Number(row.positive_votes),
      didntGetItVotes: Number(row.didnt_get_it_votes),
      voteValues: row.vote_values ?? [],
      views: Number(row.views),
      likes: Number(row.likes),
      participants: Number(row.participants),
      withDemographics: Number(row.with_demographics),
    });
  }
  return { available: true, byId };
}

/** All caption mappings, navigation events and votes for one study (votes include session-less ones). */
export async function loadStudyEvents(db: Db, studyId: number): Promise<{ mappings: MappingRow[]; navigation: NavigationRow[]; votes: VoteRow[] }> {
  const mappings = await fetchAll<MappingRow>(
    () => db.from("study_caption_mappings").select("id,study_id,caption_id").eq("study_id", studyId).order("id"),
    () => db.from("study_caption_mappings").select("id", { count: "exact", head: true }).eq("study_id", studyId),
  );
  const ids = mappings.map((mapping) => mapping.id);
  const chunks: number[][] = [];
  for (let start = 0; start < ids.length; start += ID_CHUNK) chunks.push(ids.slice(start, start + ID_CHUNK));
  const perChunk = await inBatches(chunks.map((chunk) => async () => {
    const [navigation, votes] = await Promise.all([
      fetchAll<NavigationRow>(
        () => db.from("study_caption_navigation_events").select("id,profile_id,study_caption_mapping_id,session_id").in("study_caption_mapping_id", chunk).not("session_id", "is", null).order("id"),
        () => db.from("study_caption_navigation_events").select("id", { count: "exact", head: true }).in("study_caption_mapping_id", chunk).not("session_id", "is", null),
      ),
      fetchAll<VoteRow>(
        () => db.from("study_caption_vote_events").select("id,profile_id,study_caption_mapping_id,session_id,vote_value").in("study_caption_mapping_id", chunk).order("id"),
        () => db.from("study_caption_vote_events").select("id", { count: "exact", head: true }).in("study_caption_mapping_id", chunk),
      ),
    ]);
    return { navigation, votes };
  }), 3);
  return { mappings, navigation: perChunk.flatMap((chunk) => chunk.navigation), votes: perChunk.flatMap((chunk) => chunk.votes) };
}

export type Question = { id: number; question: string };

/** Demographic questions plus, for one question, each participant's latest answer. */
export async function loadDemographics(db: Db, questionId: number | undefined, participantIds: string[]) {
  const { data: questionData, error: questionError } = await db.from("demographic_questions").select("id,question").order("id");
  if (questionError) return { questions: [] as Question[], answers: new Map<string, string>(), respondents: new Set<string>(), error: questionError.message as string };
  const questions = (questionData ?? []) as Question[];
  const question = questions.find((item) => item.id === questionId) ?? questions.find((item) => item.id === 4) ?? questions[0];
  const answers = new Map<string, string>();
  const respondents = new Set<string>();
  if (!question || participantIds.length === 0) return { questions, question, answers, respondents };

  const [{ data: mappingData, error: mappingError }, { data: answerData, error: answerError }] = await Promise.all([
    db.from("demographic_answer_question_mapping").select("id,question_id,answer_id").eq("question_id", question.id),
    db.from("demographic_answers").select("id,answer"),
  ]);
  if (mappingError || answerError) return { questions, question, answers, respondents, error: (mappingError ?? answerError).message as string };
  const answerById = new Map(((answerData ?? []) as { id: number; answer: string }[]).map((answer) => [answer.id, answer.answer]));
  const labelByMapping = new Map(((mappingData ?? []) as { id: number; answer_id: number }[]).map((row) => [row.id, answerById.get(row.answer_id) ?? "Unknown"]));

  const chunks: string[][] = [];
  for (let start = 0; start < participantIds.length; start += ID_CHUNK) chunks.push(participantIds.slice(start, start + ID_CHUNK));
  type Response = { id: number; user_id: string; answer_question_mapping_id: number; modified_datetime_utc: string | null };
  const rows = (await inBatches(chunks.map((chunk) => async () => {
    const { data, error } = await db.from("demographic_user_responses").select("id,user_id,answer_question_mapping_id,modified_datetime_utc").in("user_id", chunk).order("id");
    if (error) throw new Error(error.message);
    return (data ?? []) as Response[];
  }))).flat();
  const latest = new Map<string, Response>();
  for (const row of rows) {
    respondents.add(row.user_id);
    if (!labelByMapping.has(row.answer_question_mapping_id)) continue;
    const current = latest.get(row.user_id);
    if (!current || (row.modified_datetime_utc ?? "").localeCompare(current.modified_datetime_utc ?? "") > 0 || (row.modified_datetime_utc === current.modified_datetime_utc && row.id > current.id)) latest.set(row.user_id, row);
  }
  for (const [userId, row] of latest) answers.set(userId, labelByMapping.get(row.answer_question_mapping_id)!);
  return { questions, question, answers, respondents };
}

export type CaptionDetails = { text: string; imageUrl: string | null; imageAlt: string | null; flavorId: number | null };

/** Caption text plus the image each caption was written for (captions are jokes about a picture). */
export async function loadCaptions(db: Db, captionIds: string[]): Promise<Map<string, CaptionDetails>> {
  const chunk = <T,>(ids: T[]) => Array.from({ length: Math.ceil(ids.length / ID_CHUNK) }, (_, index) => ids.slice(index * ID_CHUNK, index * ID_CHUNK + ID_CHUNK));
  const captions = (await inBatches(chunk(captionIds).map((ids) => async () => {
    const { data } = await db.from("captions").select("id,content,image_id,humor_flavor_id").in("id", ids);
    return (data ?? []) as { id: string; content: string | null; image_id: string | null; humor_flavor_id: number | string | null }[];
  }))).flat();
  const imageIds = [...new Set(captions.map((caption) => caption.image_id).filter((id): id is string => Boolean(id)))];
  // Images are a nice-to-have: if they can't be read, captions still show as text.
  const images = (await inBatches(chunk(imageIds).map((ids) => async () => {
    const { data } = await db.from("images").select("id,url,image_description").in("id", ids);
    return (data ?? []) as { id: string; url: string | null; image_description: string | null }[];
  }))).flat();
  const imageById = new Map(images.map((image) => [image.id, image]));
  return new Map(captions.map((caption) => {
    const image = caption.image_id ? imageById.get(caption.image_id) : undefined;
    const url = image?.url && /^https:\/\//.test(image.url) ? image.url : null;
    return [caption.id, { text: caption.content ?? "", imageUrl: url, imageAlt: image?.image_description?.slice(0, 300) || null, flavorId: caption.humor_flavor_id === null ? null : Number(caption.humor_flavor_id) }];
  }));
}

export type FlavorStep = { order: number; title: string | null; model: string | null; systemPrompt: string | null; userPrompt: string | null };
export type Flavor = { id: number; slug: string; description: string | null; steps: FlavorStep[] };

/**
 * Humor flavors (the prompt recipes that generated captions) with their visible prompt steps.
 * Returns `error` instead of throwing so the rest of the analysis still renders.
 */
export async function loadFlavors(db: Db, flavorIds: number[]): Promise<{ flavors: Map<number, Flavor>; error?: string }> {
  const flavors = new Map<number, Flavor>();
  if (!flavorIds.length) return { flavors };
  const [{ data: flavorData, error: flavorError }, { data: stepData, error: stepError }] = await Promise.all([
    db.from("humor_flavors").select("id,slug,description").in("id", flavorIds),
    db.from("humor_flavor_steps").select("id,humor_flavor_id,order_by,description,llm_model_id,llm_system_prompt,llm_user_prompt,is_hidden").in("humor_flavor_id", flavorIds).order("id"),
  ]);
  if (flavorError) return { flavors, error: flavorError.message };
  type StepRow = { humor_flavor_id: number | string; order_by: number | string | null; description: string | null; llm_model_id: number | string | null; llm_system_prompt: string | null; llm_user_prompt: string | null; is_hidden: boolean | string | null };
  const steps = stepError ? [] : ((stepData ?? []) as StepRow[]).filter((step) => step.is_hidden !== true && step.is_hidden !== "t" && step.is_hidden !== "true");
  const modelIds = [...new Set(steps.map((step) => step.llm_model_id).filter((id) => id !== null).map(Number))];
  const { data: modelData } = modelIds.length ? await db.from("llm_models").select("id,name").in("id", modelIds) : { data: [] };
  const modelName = new Map(((modelData ?? []) as { id: number | string; name: string }[]).map((model) => [Number(model.id), model.name]));
  for (const flavor of (flavorData ?? []) as { id: number | string; slug: string; description: string | null }[]) {
    flavors.set(Number(flavor.id), { id: Number(flavor.id), slug: flavor.slug, description: flavor.description?.trim() || null, steps: [] });
  }
  for (const step of steps) {
    flavors.get(Number(step.humor_flavor_id))?.steps.push({ order: Number(step.order_by ?? 0), title: step.description, model: step.llm_model_id === null ? null : modelName.get(Number(step.llm_model_id)) ?? null, systemPrompt: step.llm_system_prompt, userPrompt: step.llm_user_prompt });
  }
  for (const flavor of flavors.values()) flavor.steps.sort((a, b) => a.order - b.order);
  return { flavors, error: stepError?.message };
}
