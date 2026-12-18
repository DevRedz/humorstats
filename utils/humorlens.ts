/**
 * Pure helpers for the HumorLens report (app/reports/humorlens).
 * Kept free of React/Supabase imports so they can be unit tested with `node --test`.
 */

export const UNKNOWN_SEGMENT = "Unknown / no response";
export const MIN_GROUP_PARTICIPANTS = 5;
export const SMALL_STUDY_PARTICIPANTS = 10;
export const LOW_COVERAGE_PERCENT = 50;

export const VOTE_ORDER = ["very funny", "funny", "meh", "not very funny", "not funny at all", "didnt get it"] as const;
export const POSITIVE_VOTES = new Set<string>(["funny", "very funny"]);
export const COMPREHENSION_FAILURE_VOTE = "didnt get it";

const VOTE_LABELS: Record<string, string> = {
  "very funny": "Very funny",
  funny: "Funny",
  meh: "Meh",
  "not very funny": "Not very funny",
  "not funny at all": "Not funny at all",
  "didnt get it": "Didn't get it",
};

export const voteLabel = (value: string) => VOTE_LABELS[value] ?? value;

type StudyNameSource = { id: number; slug: string | null; description: string | null; start_datetime_utc?: string | null };

const formatShortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * Turns a raw study slug/description into a short, readable name.
 * Strips UUIDs, timestamps, leading date codes (e.g. "10-10-22-"), long hex/number runs and a
 * leading "captions" word, then title-cases the rest. Slugs that are only a date fall back to
 * "Study of <date>". The original identifier is always shown next to it on the page.
 */
export function formatStudyDisplayName(study: StudyNameSource, maxLength = 60): string {
  const raw = (study.slug || study.description || "").trim();
  const cleaned = raw
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, " ")
    .replace(/\d{4}-\d{2}-\d{2}(?:[t ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?z?)?/gi, " ")
    .replace(/[_\-./]+/g, " ")
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi, " ")
    .replace(/\b\d{6,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:\d{1,4} )+/, "")
    .replace(/^\d{1,4}$/, "")
    .replace(/^captions\b\s*/i, "")
    .trim();
  if (!cleaned) {
    const date = study.start_datetime_utc ?? (/^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null);
    return date ? `Study of ${formatShortDate(date)}` : `Study #${study.id}`;
  }
  const titled = cleaned
    .split(" ")
    .map((word) => (word.length <= 3 && word === word.toUpperCase() && /[A-Z]/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
  return titled.length > maxLength ? `${titled.slice(0, maxLength - 1).trimEnd()}…` : titled;
}

/**
 * Makes names that occur more than once unique by adding the start date and the number of captions,
 * e.g. "Extra Credit · Feb 9 · 270 captions". Adds the year, then the study ID, only if still needed.
 */
export function disambiguateStudyNames(studies: { id: number; name: string; start: string | null; captions: number | null }[]): Map<number, string> {
  const result = new Map(studies.map((study) => [study.id, study.name]));
  const countBy = (names: Map<number, string>) => {
    const counts = new Map<string, number>();
    for (const name of names.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  };
  const duplicated = countBy(result);
  const date = (iso: string, year: boolean) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  const label = (study: (typeof studies)[number], year: boolean) => [study.name, study.start ? date(study.start, year) : null, study.captions ? `${study.captions} caption${study.captions === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
  for (const study of studies) if ((duplicated.get(study.name) ?? 0) > 1) result.set(study.id, label(study, false));
  let counts = countBy(result);
  for (const study of studies) if ((counts.get(result.get(study.id)!) ?? 0) > 1 && (duplicated.get(study.name) ?? 0) > 1) result.set(study.id, label(study, true));
  counts = countBy(result);
  for (const study of studies) if ((counts.get(result.get(study.id)!) ?? 0) > 1) result.set(study.id, `${result.get(study.id)} · #${study.id}`);
  return result;
}

// ---- Study formats ------------------------------------------------------------------------

/** Per-study totals, as returned by the `humorlens_study_summary` view or computed from events. */
export type StudySummary = {
  studyId: number;
  captions: number;
  votes: number;
  positiveVotes: number;
  didntGetItVotes: number;
  voteValues: string[];
  /** Distinct participant × caption × session views (navigation-tracked studies only). */
  views: number;
  /** Views that received a positive vote in the same session. */
  likes: number;
  participants: number;
  /** Participants with at least one demographic survey answer. */
  withDemographics: number;
};

export type StudyFormat = "like-skip" | "binary" | "rating-scale" | "single-vote" | "no-data";

export const STUDY_FORMATS: Record<StudyFormat, { label: string; explanation: string }> = {
  "like-skip": {
    label: "Like / skip",
    explanation: "Participants swipe through captions and tap like on the ones they find funny. Only likes are stored, so every recorded vote is “funny” by design. The meaningful number is the like rate: likes ÷ captions viewed.",
  },
  binary: { label: "Funny / not funny", explanation: "Each caption gets one of two votes: Funny or Not very funny. The headline number is the share of Funny votes." },
  "rating-scale": { label: "6-point scale", explanation: "Each caption gets a rating from Very funny to Not funny at all, or “Didn’t get it”. The headline number is the share of Funny + Very funny votes." },
  "single-vote": { label: "Votes, one value only", explanation: "Votes were recorded without caption views and they all have the same value, so the positive rate is 0% or 100% by construction." },
  "no-data": { label: "No responses", explanation: "No caption views or votes were recorded for this study." },
};

/** Works out how a study collected responses from what was actually recorded. */
export function classifyStudyFormat(summary: Pick<StudySummary, "votes" | "views" | "voteValues">): StudyFormat {
  const values = summary.voteValues;
  if (summary.votes === 0 && summary.views === 0) return "no-data";
  // Any study that tracked caption views used the swipe interface: a view without a like is a skip.
  if (summary.views > 0) return "like-skip";
  if (values.length >= 3) return "rating-scale";
  if (values.length === 2) return "binary";
  return "single-vote";
}

export type HeadlineRate = { label: "Like rate" | "Positive vote rate"; value: number | null; positives: number; total: number; unit: "views" | "votes" };

/** The one number a researcher should read first, chosen to fit the study format. */
export function headlineRate(summary: StudySummary): HeadlineRate {
  if (classifyStudyFormat(summary) === "like-skip") {
    return { label: "Like rate", value: summary.views ? summary.likes / summary.views : null, positives: summary.likes, total: summary.views, unit: "views" };
  }
  return { label: "Positive vote rate", value: summary.votes ? summary.positiveVotes / summary.votes : null, positives: summary.positiveVotes, total: summary.votes, unit: "votes" };
}

export const demographicCoverage = (summary: Pick<StudySummary, "participants" | "withDemographics">) =>
  summary.participants ? (100 * summary.withDemographics) / summary.participants : 0;

/**
 * `reliability` flags question the study's own numbers; `audience` flags only limit the
 * demographic comparison (e.g. studies run before the survey existed).
 */
export type QualityFlag = { code: "no-data" | "small-sample" | "single-vote-category" | "low-coverage"; kind: "reliability" | "audience"; label: string; explanation: string };

/**
 * Data-quality warnings a researcher should see before trusting a study's numbers.
 * `coveragePercent` overrides the survey-wide coverage (e.g. for one specific demographic question).
 */
export function getStudyQualityFlags(summary: StudySummary, coveragePercent = demographicCoverage(summary)): QualityFlag[] {
  const format = classifyStudyFormat(summary);
  if (format === "no-data") return [{ code: "no-data", kind: "reliability", label: "No responses", explanation: STUDY_FORMATS["no-data"].explanation }];
  const flags: QualityFlag[] = [];
  if (summary.participants < SMALL_STUDY_PARTICIPANTS) {
    flags.push({ code: "small-sample", kind: "reliability", label: "Small sample", explanation: `Only ${summary.participants} participant${summary.participants === 1 ? "" : "s"}. Rates can swing a lot with one person’s votes.` });
  }
  if (format === "single-vote") flags.push({ code: "single-vote-category", kind: "reliability", label: "One vote value only", explanation: STUDY_FORMATS["single-vote"].explanation });
  if (coveragePercent < LOW_COVERAGE_PERCENT) {
    flags.push({ code: "low-coverage", kind: "audience", label: "Few survey answers", explanation: `Only ${Math.round(coveragePercent)}% of participants answered the demographic survey, so audience comparisons describe a small slice of who took part.` });
  }
  return flags;
}

export const reliabilityFlags = (flags: QualityFlag[]) => flags.filter((flag) => flag.kind === "reliability");

// ---- Votes --------------------------------------------------------------------------------

export type VoteDistributionRow = { value: string; label: string; count: number; share: number };
export type VoteSummary = { total: number; rows: VoteDistributionRow[]; positiveRate: number | null; comprehensionFailureRate: number | null };

/** Orders vote counts by the study scale (very funny → didn't get it) and computes shares. */
export function summarizeVotes(counts: Map<string, number> | Record<string, number>): VoteSummary {
  const entries = counts instanceof Map ? [...counts.entries()] : Object.entries(counts);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  const rank = (value: string) => {
    const index = (VOTE_ORDER as readonly string[]).indexOf(value);
    return index === -1 ? VOTE_ORDER.length : index;
  };
  const rows = entries
    .filter(([, count]) => count > 0)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, label: voteLabel(value), count, share: total ? count / total : 0 }));
  const positive = entries.filter(([value]) => POSITIVE_VOTES.has(value)).reduce((sum, [, count]) => sum + count, 0);
  const failures = entries.filter(([value]) => value === COMPREHENSION_FAILURE_VOTE).reduce((sum, [, count]) => sum + count, 0);
  return { total, rows, positiveRate: total ? positive / total : null, comprehensionFailureRate: total ? failures / total : null };
}

// ---- Statistics ---------------------------------------------------------------------------

/** 95% Wilson score interval for a proportion; stays inside [0, 1] even for tiny samples. */
export function wilsonInterval(successes: number, n: number, z = 1.96): { low: number; high: number } | null {
  if (n <= 0) return null;
  const p = successes / n;
  const denominator = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) };
}

/**
 * Two-proportion z-test. `likelyReal` means the gap is bigger than chance would usually produce
 * (|z| ≥ 1.96, about p < 0.05). It does not account for many comparisons, so it is a guide only.
 */
export function compareRates(a: { positives: number; total: number }, b: { positives: number; total: number }) {
  if (!a.total || !b.total) return { difference: null, z: null, likelyReal: false };
  const p1 = a.positives / a.total;
  const p2 = b.positives / b.total;
  const pooled = (a.positives + b.positives) / (a.total + b.total);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.total + 1 / b.total));
  const z = se ? (p1 - p2) / se : 0;
  return { difference: p1 - p2, z, likelyReal: Math.abs(z) >= 1.96 };
}

// ---- Captions -----------------------------------------------------------------------------

/** One caption × audience cell: `interactions` are views (like/skip) or votes (rating studies). */
export type CaptionGroupStat = { interactions: number; likes: number };
export type CaptionInput = { key: string; groups: Record<string, CaptionGroupStat> };
export type CaptionDivergence = {
  key: string;
  gap: number | null;
  highGroup: string | null;
  lowGroup: string | null;
  highRate: number | null;
  lowRate: number | null;
  likelyReal: boolean;
  totalInteractions: number;
};

/**
 * For each caption, the gap between the audience group that liked it most and least,
 * counting only groups with at least `minCellSize` responses. Captions without two
 * qualifying groups get gap = null and sort last.
 */
export function rankCaptionsByAudienceGap(captions: CaptionInput[], minCellSize = 5): CaptionDivergence[] {
  return captions
    .map((caption) => {
      const totalInteractions = Object.values(caption.groups).reduce((sum, stat) => sum + stat.interactions, 0);
      const rates = Object.entries(caption.groups)
        .filter(([name, stat]) => name !== UNKNOWN_SEGMENT && stat.interactions >= minCellSize)
        .map(([name, stat]) => ({ name, stat, rate: stat.likes / stat.interactions }))
        .sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name));
      if (rates.length < 2) return { key: caption.key, gap: null, highGroup: null, lowGroup: null, highRate: null, lowRate: null, likelyReal: false, totalInteractions };
      const high = rates[0];
      const low = rates[rates.length - 1];
      const test = compareRates({ positives: high.stat.likes, total: high.stat.interactions }, { positives: low.stat.likes, total: low.stat.interactions });
      return { key: caption.key, gap: high.rate - low.rate, highGroup: high.name, lowGroup: low.name, highRate: high.rate, lowRate: low.rate, likelyReal: test.likelyReal, totalInteractions };
    })
    .sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1) || b.totalInteractions - a.totalInteractions || a.key.localeCompare(b.key));
}

/** Scales arbitrary non-negative slider values so they sum to 100. All-zero input stays all zero. */
export function normalizeShares(weights: number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  return total ? weights.map((weight) => (100 * Math.max(0, weight)) / total) : weights.map(() => 0);
}

/** Overall like rate if the audience were made of the groups in the given shares. */
export function weightedRate(groups: CaptionGroupStat[], weights: number[]): number | null {
  let weightSum = 0;
  let value = 0;
  groups.forEach((group, index) => {
    const weight = Math.max(0, weights[index] ?? 0);
    if (!weight || !group.interactions) return;
    weightSum += weight;
    value += weight * (group.likes / group.interactions);
  });
  return weightSum ? value / weightSum : null;
}

export type CaptionRanking = { key: string; observedRate: number; adjustedRate: number; observedRank: number; adjustedRank: number };

/**
 * Re-ranks captions under a hypothetical audience mix. Each caption's adjusted rate uses only
 * the groups that actually saw it (cells below `minCellSize` are ignored), so a caption is
 * never scored on a group with no evidence.
 */
export function rankCaptionsByMix(captions: CaptionInput[], groupNames: string[], weights: number[], minCellSize = 3): CaptionRanking[] {
  const scored = captions
    .map((caption) => {
      const cells = groupNames.map((name) => caption.groups[name] ?? { interactions: 0, likes: 0 });
      const usable = cells.map((cell) => (cell.interactions >= minCellSize ? cell : { interactions: 0, likes: 0 }));
      const observedInteractions = cells.reduce((sum, cell) => sum + cell.interactions, 0);
      const observedLikes = cells.reduce((sum, cell) => sum + cell.likes, 0);
      const adjusted = weightedRate(usable, weights);
      return observedInteractions && adjusted !== null ? { key: caption.key, observedRate: observedLikes / observedInteractions, adjustedRate: adjusted } : null;
    })
    .filter((item): item is { key: string; observedRate: number; adjustedRate: number } => item !== null);
  const observedOrder = [...scored].sort((a, b) => b.observedRate - a.observedRate || a.key.localeCompare(b.key));
  const observedRank = new Map(observedOrder.map((item, index) => [item.key, index + 1]));
  return [...scored]
    .sort((a, b) => b.adjustedRate - a.adjustedRate || a.key.localeCompare(b.key))
    .map((item, index) => ({ ...item, observedRank: observedRank.get(item.key)!, adjustedRank: index + 1 }));
}

/** Picks the default study: newest one with data and no data-quality flags, else newest with data, else newest. */
export function pickDefaultStudyId<T extends { id: number }>(studies: T[], flagsFor: (study: T) => QualityFlag[], hasData: (study: T) => boolean): number | undefined {
  return (studies.find((study) => hasData(study) && flagsFor(study).length === 0) ?? studies.find(hasData) ?? studies[0])?.id;
}

// ---- Insights -----------------------------------------------------------------------------

export type Insight = { tone: "good" | "warn" | "info"; title: string; detail: string };
export type InsightGroup = { name: string; participants: number; positives: number; total: number };

const pct = (value: number) => `${Math.round(100 * value)}%`;

/**
 * Plain-language "at a glance" findings for the selected study, so a returning researcher sees
 * what matters without reading every table. Returns at most three insights, most useful first.
 * The most divisive caption is not repeated here: it has its own cards (with images) below.
 */
export function buildStudyInsights(input: {
  summary: StudySummary;
  question: string | null;
  coveragePercent: number;
  groups: InsightGroup[];
}): Insight[] {
  const insights: Insight[] = [];
  const format = classifyStudyFormat(input.summary);
  const headline = headlineRate(input.summary);
  if (format === "no-data") return [{ tone: "warn", title: "Nothing recorded yet", detail: "This study has no caption views or votes. Pick another study or check back later." }];

  if (headline.value !== null) {
    const unit = headline.unit === "views" ? "captions they saw" : "of their votes";
    insights.push({
      tone: "info",
      title: `${pct(headline.value)} ${headline.label.toLowerCase()}`,
      detail: headline.unit === "views"
        ? `Participants liked ${pct(headline.value)} of the ${unit} (${headline.positives.toLocaleString("en-US")} likes over ${headline.total.toLocaleString("en-US")} views). ${STUDY_FORMATS[format].label} study.`
        : `${pct(headline.value)} ${unit} were Funny or Very funny (${headline.total.toLocaleString("en-US")} votes). ${STUDY_FORMATS[format].label} study.`,
    });
  }

  const eligible = input.groups.filter((group) => group.name !== UNKNOWN_SEGMENT && group.participants >= MIN_GROUP_PARTICIPANTS && group.total > 0);
  if (eligible.length >= 2) {
    const sorted = [...eligible].sort((a, b) => b.positives / b.total - a.positives / a.total);
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    const test = compareRates(high, low);
    const gap = Math.round(100 * (test.difference ?? 0));
    insights.push({
      tone: test.likelyReal ? "good" : "info",
      title: test.likelyReal ? `${high.name} vs ${low.name}: a real ${gap}-point gap` : `Audiences respond similarly`,
      detail: test.likelyReal
        ? `${high.name} rated ${pct(high.positives / high.total)} of captions positively vs ${pct(low.positives / low.total)} for ${low.name}. The gap is larger than chance would usually produce.`
        : `The biggest gap between groups (${high.name} ${pct(high.positives / high.total)} vs ${low.name} ${pct(low.positives / low.total)}) is within what chance alone could produce.`,
    });
  }

  if (input.coveragePercent < LOW_COVERAGE_PERCENT && input.summary.participants > 0) {
    insights.push({ tone: "warn", title: `Only ${Math.round(input.coveragePercent)}% answered the survey`, detail: "Audience comparisons describe a small part of who took part. Read group results as hints, not conclusions." });
  }
  return insights.slice(0, 3);
}

// ---- Event analysis for one study ---------------------------------------------------------

export type MappingRow = { id: number; study_id: number; caption_id: string };
export type NavigationRow = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null };
export type VoteRow = { profile_id: string; study_caption_mapping_id: number | null; session_id: string | null; vote_value: string };

export type GroupStats = { participants: Set<string>; total: number; positives: number; votes: Map<string, number> };
export type StudyAnalysis = {
  summary: StudySummary;
  format: StudyFormat;
  participantIds: Set<string>;
  /** Audience group → responses. `total`/`positives` are views/likes (like/skip) or votes/positive votes. */
  groups: Map<string, GroupStats>;
  /** Mapping id → audience group → responses, using the same unit as `groups`. */
  byCaption: Map<number, Record<string, CaptionGroupStat>>;
  voteCounts: Map<string, number>;
};

/**
 * Turns one study's raw navigation and vote events into the numbers HumorLens shows.
 * - Like/skip studies: the unit is a distinct participant × caption × session view; it is
 *   "liked" when a positive vote exists for the same key.
 * - Rating studies (no views): the unit is a vote, including the older votes that have no session.
 * `segmentOf` maps a participant to an audience group; `hasDemographics` marks survey respondents.
 */
export function analyzeStudyEvents(input: {
  studyId: number;
  mappings: MappingRow[];
  navigation: NavigationRow[];
  votes: VoteRow[];
  segmentOf: (profileId: string) => string;
  hasDemographics: (profileId: string) => boolean;
}): StudyAnalysis {
  const mappingIds = new Set(input.mappings.filter((mapping) => mapping.study_id === input.studyId).map((mapping) => mapping.id));
  const key = (profile: string, mapping: number, session: string) => `${profile}::${mapping}::${session}`;
  const views = new Map<string, { profileId: string; mappingId: number }>();
  for (const event of input.navigation) {
    if (!event.session_id || event.study_caption_mapping_id === null || !mappingIds.has(event.study_caption_mapping_id)) continue;
    views.set(key(event.profile_id, event.study_caption_mapping_id, event.session_id), { profileId: event.profile_id, mappingId: event.study_caption_mapping_id });
  }
  const likedKeys = new Set<string>();
  const voteCounts = new Map<string, number>();
  const studyVotes = input.votes.filter((vote) => vote.study_caption_mapping_id !== null && mappingIds.has(vote.study_caption_mapping_id));
  const participantIds = new Set<string>();
  let positiveVotes = 0;
  for (const vote of studyVotes) {
    participantIds.add(vote.profile_id);
    voteCounts.set(vote.vote_value, (voteCounts.get(vote.vote_value) ?? 0) + 1);
    if (POSITIVE_VOTES.has(vote.vote_value)) {
      positiveVotes++;
      if (vote.session_id) likedKeys.add(key(vote.profile_id, vote.study_caption_mapping_id!, vote.session_id));
    }
  }
  for (const view of views.values()) participantIds.add(view.profileId);
  let likes = 0;
  for (const viewKey of views.keys()) if (likedKeys.has(viewKey)) likes++;

  const summary: StudySummary = {
    studyId: input.studyId,
    captions: mappingIds.size,
    votes: studyVotes.length,
    positiveVotes,
    didntGetItVotes: voteCounts.get(COMPREHENSION_FAILURE_VOTE) ?? 0,
    voteValues: [...voteCounts.keys()].sort(),
    views: views.size,
    likes,
    participants: participantIds.size,
    withDemographics: [...participantIds].filter(input.hasDemographics).length,
  };
  const format = classifyStudyFormat(summary);

  const groups = new Map<string, GroupStats>();
  const group = (profileId: string) => {
    const name = input.segmentOf(profileId);
    let stats = groups.get(name);
    if (!stats) { stats = { participants: new Set(), total: 0, positives: 0, votes: new Map() }; groups.set(name, stats); }
    stats.participants.add(profileId);
    return { name, stats };
  };
  const byCaption = new Map<number, Record<string, CaptionGroupStat>>();
  const addCell = (mappingId: number, segment: string, positive: boolean) => {
    const cells = byCaption.get(mappingId) ?? {};
    const cell = cells[segment] ?? { interactions: 0, likes: 0 };
    cell.interactions++;
    if (positive) cell.likes++;
    cells[segment] = cell;
    byCaption.set(mappingId, cells);
  };
  for (const vote of studyVotes) {
    const { name, stats } = group(vote.profile_id);
    stats.votes.set(vote.vote_value, (stats.votes.get(vote.vote_value) ?? 0) + 1);
    if (format !== "like-skip") {
      stats.total++;
      if (POSITIVE_VOTES.has(vote.vote_value)) stats.positives++;
      addCell(vote.study_caption_mapping_id!, name, POSITIVE_VOTES.has(vote.vote_value));
    }
  }
  if (format === "like-skip") {
    for (const [viewKey, view] of views) {
      const { name, stats } = group(view.profileId);
      const liked = likedKeys.has(viewKey);
      stats.total++;
      if (liked) stats.positives++;
      addCell(view.mappingId, name, liked);
    }
  }
  return { summary, format, participantIds, groups, byCaption, voteCounts };
}

// ---- URL state ------------------------------------------------------------------------------

export const HUMORLENS_PATH = "/reports/humorlens";
/** Every piece of view state HumorLens keeps in the URL. Unknown parameters are dropped. */
export const HUMORLENS_PARAMS = ["studyId", "questionId", "q", "quality", "hidden"] as const;
export type HumorLensParam = (typeof HUMORLENS_PARAMS)[number];

/**
 * Builds a HumorLens URL from the current query string plus overrides, so changing one control
 * (study, question, search, quality filter) never drops another. `null`, `undefined` or "" removes
 * a parameter; `quality=all` and `hidden` other than "1" are defaults and are left out.
 */
export function humorLensHref(currentSearch: string, overrides: Partial<Record<HumorLensParam, string | null | undefined>> = {}, hash?: string): string {
  const current = new URLSearchParams(currentSearch);
  const next = new URLSearchParams();
  for (const key of HUMORLENS_PARAMS) {
    const value = key in overrides ? overrides[key] : current.get(key);
    const trimmed = value?.trim();
    if (!trimmed) continue;
    if (key === "quality" && trimmed === "all") continue;
    if (key === "hidden" && trimmed !== "1") continue;
    next.set(key, trimmed);
  }
  const query = next.toString();
  return `${HUMORLENS_PATH}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}

// ---- Small audience groups ------------------------------------------------------------------

/**
 * Splits audience groups into those big enough to judge and the rest, and combines the rest into
 * one "Other" total so charts lead with groups that can carry a conclusion.
 */
export function splitSmallGroups<T extends { participants: number; positives: number; total: number }>(groups: T[], isSmall: (group: T) => boolean) {
  const main = groups.filter((group) => !isSmall(group));
  const small = groups.filter(isSmall);
  const other = small.length < 2 ? null : small.reduce((sum, group) => ({ groups: sum.groups + 1, participants: sum.participants + group.participants, positives: sum.positives + group.positives, total: sum.total + group.total }), { groups: 0, participants: 0, positives: 0, total: 0 });
  // A single small group is shown as itself: an "Other (1)" row would hide its name for nothing.
  return { main: other ? main : groups, small: other ? small : [], other };
}

// ---- Humor flavors --------------------------------------------------------------------------

export type FlavorResult = { flavorId: number | null; captions: number; positives: number; total: number; rate: number | null; interval: { low: number; high: number } | null; verdict: "higher" | "lower" | "same" };

/**
 * Headline rate per humor flavor within one study, compared with the study's other flavors.
 * Captions without a flavor are reported under `flavorId: null`.
 */
export function flavorResults(captions: { flavorId: number | null; positives: number; total: number }[]): FlavorResult[] {
  const byFlavor = new Map<number | null, { captions: number; positives: number; total: number }>();
  for (const caption of captions) {
    const current = byFlavor.get(caption.flavorId) ?? { captions: 0, positives: 0, total: 0 };
    byFlavor.set(caption.flavorId, { captions: current.captions + 1, positives: current.positives + caption.positives, total: current.total + caption.total });
  }
  const all = [...byFlavor.values()].reduce((sum, flavor) => ({ positives: sum.positives + flavor.positives, total: sum.total + flavor.total }), { positives: 0, total: 0 });
  return [...byFlavor.entries()].map(([flavorId, flavor]) => {
    const rest = { positives: all.positives - flavor.positives, total: all.total - flavor.total };
    const test = byFlavor.size > 1 ? compareRates(flavor, rest) : null;
    return {
      flavorId, ...flavor,
      rate: flavor.total ? flavor.positives / flavor.total : null,
      interval: wilsonInterval(flavor.positives, flavor.total),
      verdict: !test?.likelyReal ? "same" as const : (test.difference ?? 0) > 0 ? "higher" as const : "lower" as const,
    };
  }).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
}
