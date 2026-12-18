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

type StudyNameSource = { id: number; slug: string | null; description: string | null };

/**
 * Turns a raw study slug/description into a short, readable name.
 * Strips UUIDs, long hex/number runs and ISO timestamps, swaps separators for spaces
 * and title-cases the result. The original identifier is shown next to it on the page.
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
    .trim();
  if (!cleaned) return `Study #${study.id}`;
  const titled = cleaned
    .split(" ")
    .map((word) => (word.length <= 3 && word === word.toUpperCase() && /[A-Z]/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
  return titled.length > maxLength ? `${titled.slice(0, maxLength - 1).trimEnd()}…` : titled;
}

export type QualityFlag = { code: "no-data" | "small-sample" | "single-vote-category" | "low-coverage"; label: string; explanation: string };

export type StudyQualityInput = {
  participants: number;
  interactions: number;
  rawVotes: number;
  voteCategories: number;
  /** Percent (0-100) of participants with a demographic response; omit when not computed. */
  demographicCoverage?: number;
};

/** Data-quality warnings a researcher should see before trusting a study's headline rate. */
export function getStudyQualityFlags(input: StudyQualityInput): QualityFlag[] {
  const flags: QualityFlag[] = [];
  if (input.interactions === 0 && input.rawVotes === 0) {
    flags.push({ code: "no-data", label: "No responses", explanation: "No caption views or votes were recorded for this study yet." });
    return flags;
  }
  if (input.participants > 0 && input.participants < SMALL_STUDY_PARTICIPANTS) {
    flags.push({ code: "small-sample", label: "Small sample", explanation: `Fewer than ${SMALL_STUDY_PARTICIPANTS} participants. Rates can swing a lot with one person's votes.` });
  }
  if (input.rawVotes > 0 && input.voteCategories === 1) {
    flags.push({ code: "single-vote-category", label: "One vote type only", explanation: "Every recorded vote has the same value, so the positive rate is 100% or 0% by construction. Check how votes were collected before comparing it with other studies." });
  }
  if (input.demographicCoverage !== undefined && input.demographicCoverage < LOW_COVERAGE_PERCENT) {
    flags.push({ code: "low-coverage", label: "Low demographic coverage", explanation: `Under ${LOW_COVERAGE_PERCENT}% of participants answered this demographic question, so group comparisons describe only part of the audience.` });
  }
  return flags;
}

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

export type CaptionGroupStat = { interactions: number; likes: number };
export type CaptionInput = { key: string; groups: Record<string, CaptionGroupStat> };
export type CaptionDivergence = {
  key: string;
  gap: number | null;
  highGroup: string | null;
  lowGroup: string | null;
  highRate: number | null;
  lowRate: number | null;
  totalInteractions: number;
};

/**
 * For each caption, the gap between the audience group that liked it most and least,
 * counting only groups with at least `minCellSize` interactions. Captions without two
 * qualifying groups get gap = null and sort last.
 */
export function rankCaptionsByAudienceGap(captions: CaptionInput[], minCellSize = 5): CaptionDivergence[] {
  return captions
    .map((caption) => {
      const totalInteractions = Object.values(caption.groups).reduce((sum, stat) => sum + stat.interactions, 0);
      const rates = Object.entries(caption.groups)
        .filter(([name, stat]) => name !== UNKNOWN_SEGMENT && stat.interactions >= minCellSize)
        .map(([name, stat]) => ({ name, rate: stat.likes / stat.interactions }))
        .sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name));
      if (rates.length < 2) return { key: caption.key, gap: null, highGroup: null, lowGroup: null, highRate: null, lowRate: null, totalInteractions };
      const high = rates[0];
      const low = rates[rates.length - 1];
      return { key: caption.key, gap: high.rate - low.rate, highGroup: high.name, lowGroup: low.name, highRate: high.rate, lowRate: low.rate, totalInteractions };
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
