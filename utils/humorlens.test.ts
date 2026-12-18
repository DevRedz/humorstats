import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UNKNOWN_SEGMENT,
  analyzeStudyEvents,
  buildStudyInsights,
  classifyStudyFormat,
  compareRates,
  demographicCoverage,
  disambiguateStudyNames,
  flavorResults,
  formatStudyDisplayName,
  getStudyQualityFlags,
  headlineRate,
  humorLensHref,
  normalizeShares,
  pickDefaultStudyId,
  rankCaptionsByAudienceGap,
  rankCaptionsByMix,
  reliabilityFlags,
  splitSmallGroups,
  summarizeVotes,
  voteLabel,
  weightedRate,
  wilsonInterval,
  type CaptionInput,
  type StudySummary,
} from "./humorlens.ts";

const summary = (overrides: Partial<StudySummary> = {}): StudySummary => ({
  studyId: 1, captions: 50, votes: 0, positiveVotes: 0, didntGetItVotes: 0, voteValues: [], views: 0, likes: 0, participants: 0, withDemographics: 0, ...overrides,
});
// Shapes taken from the October 2026 teaching snapshot.
const likeSkip = summary({ studyId: 122, votes: 1418, positiveVotes: 1418, voteValues: ["funny"], views: 4262, likes: 1100, participants: 181, withDemographics: 180 });
const binary = summary({ studyId: 2, votes: 12314, positiveVotes: 5000, voteValues: ["funny", "not very funny"], participants: 172, withDemographics: 20 });
const scale = summary({ studyId: 20, votes: 32493, positiveVotes: 9000, didntGetItVotes: 900, voteValues: ["very funny", "funny", "meh", "not very funny", "not funny at all", "didnt get it"], participants: 167, withDemographics: 18 });

describe("formatStudyDisplayName", () => {
  it("strips UUIDs, timestamps and separators and title-cases", () => {
    assert.equal(formatStudyDisplayName({ id: 1, slug: "pun_flavor-test-3f2b9c1a-1111-2222-3333-444455556666-2026-10-01T12:00:00Z", description: null }), "Pun Flavor Test");
  });
  it("removes long hex and number runs but keeps short acronyms", () => {
    assert.equal(formatStudyDisplayName({ id: 2, slug: "AI_jokes_a1b2c3d4e5_20261001", description: null }), "AI Jokes");
  });
  it("drops leading date codes and a leading 'captions' word (real slugs)", () => {
    assert.equal(formatStudyDisplayName({ id: 122, slug: "10-10-22-captions-multi-person-scene-sad-girl-4", description: null }), "Multi Person Scene Sad Girl 4");
    assert.equal(formatStudyDisplayName({ id: 123, slug: "10-12--0--first-day-intern-energy", description: null }), "First Day Intern Energy");
    assert.equal(formatStudyDisplayName({ id: 22, slug: "2024-04-28-extra-credit", description: null }), "Extra Credit");
    assert.equal(formatStudyDisplayName({ id: 99, slug: "quick-38img-sept25", description: null }), "Quick 38img Sept25");
  });
  it("falls back to the start date, then the description, then the study id", () => {
    assert.equal(formatStudyDisplayName({ id: 3, slug: "2026-01-30", description: null, start_datetime_utc: "2026-01-30T15:00:00Z" }), "Study of Jan 30, 2026");
    assert.equal(formatStudyDisplayName({ id: 4, slug: "2026-10-01", description: null }), "Study of Oct 1, 2026");
    assert.equal(formatStudyDisplayName({ id: 5, slug: null, description: "dad jokes round two" }), "Dad Jokes Round Two");
    assert.equal(formatStudyDisplayName({ id: 6, slug: "09-27", description: null }), "Study #6");
  });
  it("truncates long names with an ellipsis", () => {
    const name = formatStudyDisplayName({ id: 6, slug: "a ".repeat(50) + "end", description: null }, 20);
    assert.equal(name.length, 20);
    assert.ok(name.endsWith("…"));
  });
});

describe("classifyStudyFormat / headlineRate", () => {
  it("recognises the three real study formats", () => {
    assert.equal(classifyStudyFormat(likeSkip), "like-skip");
    assert.equal(classifyStudyFormat(binary), "binary");
    assert.equal(classifyStudyFormat(scale), "rating-scale");
    assert.equal(classifyStudyFormat(summary()), "no-data");
    assert.equal(classifyStudyFormat(summary({ votes: 5, voteValues: ["funny"] })), "single-vote");
    assert.equal(classifyStudyFormat(summary({ views: 10 })), "like-skip");
    // Study 22 tracked views and also stored five vote values; the like rate is still the right headline.
    const transitional = summary({ votes: 2718, positiveVotes: 2651, voteValues: ["funny", "meh", "not funny at all", "not very funny", "very funny"], views: 9472, likes: 2615 });
    assert.equal(classifyStudyFormat(transitional), "like-skip");
    assert.equal(headlineRate(transitional).label, "Like rate");
  });
  it("uses the like rate for like/skip studies and the vote rate otherwise", () => {
    const like = headlineRate(likeSkip);
    assert.equal(like.label, "Like rate");
    assert.equal(like.value, 1100 / 4262);
    const vote = headlineRate(binary);
    assert.equal(vote.label, "Positive vote rate");
    assert.equal(vote.value, 5000 / 12314);
    assert.equal(headlineRate(summary()).value, null);
  });
});

describe("getStudyQualityFlags", () => {
  it("does not flag like/skip studies for having one vote value (the Iteration 2 false alarm)", () => {
    assert.deepEqual(getStudyQualityFlags(likeSkip), []);
  });
  it("flags missing data, small samples, single-value vote studies and low survey coverage", () => {
    assert.deepEqual(getStudyQualityFlags(summary()).map((f) => f.code), ["no-data"]);
    assert.deepEqual(getStudyQualityFlags(summary({ votes: 5, voteValues: ["funny"], participants: 3, withDemographics: 3 })).map((f) => f.code), ["small-sample", "single-vote-category"]);
    assert.deepEqual(getStudyQualityFlags(binary).map((f) => f.code), ["low-coverage"]);
    // Pre-survey studies are not "unreliable": their vote rates stand, only audience splits are thin.
    assert.deepEqual(reliabilityFlags(getStudyQualityFlags(binary)), []);
  });
  it("lets a question-specific coverage override the survey-wide one", () => {
    assert.deepEqual(getStudyQualityFlags(likeSkip, 20).map((f) => f.code), ["low-coverage"]);
    assert.equal(Math.round(demographicCoverage(binary)), 12);
  });
});

describe("summarizeVotes", () => {
  it("orders by the study scale and computes positive and didn't-get-it rates", () => {
    const result = summarizeVotes({ "didnt get it": 1, funny: 2, "very funny": 1, meh: 0, "not funny at all": 1 });
    assert.equal(result.total, 5);
    assert.deepEqual(result.rows.map((r) => r.value), ["very funny", "funny", "not funny at all", "didnt get it"]);
    assert.equal(result.positiveRate, 0.6);
    assert.equal(result.comprehensionFailureRate, 0.2);
  });
  it("returns null rates when empty and labels values", () => {
    assert.equal(summarizeVotes(new Map()).positiveRate, null);
    assert.equal(voteLabel("didnt get it"), "Didn't get it");
    assert.equal(voteLabel("other"), "other");
  });
});

describe("wilsonInterval / compareRates", () => {
  it("brackets the observed rate and stays within [0, 1]", () => {
    const ci = wilsonInterval(5, 10)!;
    assert.ok(ci.low < 0.5 && ci.high > 0.5);
    assert.ok(Math.abs(ci.low - 0.2366) < 0.001 && Math.abs(ci.high - 0.7634) < 0.001);
    const zero = wilsonInterval(0, 4)!;
    assert.equal(zero.low, 0);
    assert.equal(wilsonInterval(0, 0), null);
  });
  it("calls large gaps on big samples real and small-sample gaps chance", () => {
    assert.equal(compareRates({ positives: 300, total: 1000 }, { positives: 200, total: 1000 }).likelyReal, true);
    assert.equal(compareRates({ positives: 3, total: 10 }, { positives: 2, total: 10 }).likelyReal, false);
    assert.equal(compareRates({ positives: 1, total: 0 }, { positives: 2, total: 10 }).difference, null);
  });
});

describe("rankCaptionsByAudienceGap", () => {
  const captions: CaptionInput[] = [
    { key: "same", groups: { A: { interactions: 10, likes: 5 }, B: { interactions: 10, likes: 5 } } },
    { key: "split", groups: { A: { interactions: 10, likes: 9 }, B: { interactions: 10, likes: 1 }, [UNKNOWN_SEGMENT]: { interactions: 50, likes: 0 } } },
    { key: "thin", groups: { A: { interactions: 10, likes: 10 }, B: { interactions: 2, likes: 0 } } },
  ];
  it("sorts by largest group gap, ignores unknown and small cells, and tests significance", () => {
    const ranked = rankCaptionsByAudienceGap(captions, 5);
    assert.deepEqual(ranked.map((r) => r.key), ["split", "same", "thin"]);
    assert.equal(ranked[0].highGroup, "A");
    assert.equal(ranked[0].lowGroup, "B");
    assert.ok(Math.abs((ranked[0].gap ?? 0) - 0.8) < 1e-9);
    assert.equal(ranked[0].likelyReal, true);
    assert.equal(ranked[1].likelyReal, false);
    assert.equal(ranked[2].gap, null);
  });
});

describe("normalizeShares / weightedRate", () => {
  it("normalizes to 100 and handles all-zero", () => {
    assert.deepEqual(normalizeShares([1, 3]), [25, 75]);
    assert.deepEqual(normalizeShares([0, 0]), [0, 0]);
  });
  it("weights group rates and skips empty groups", () => {
    const groups = [{ interactions: 10, likes: 10 }, { interactions: 10, likes: 0 }, { interactions: 0, likes: 0 }];
    assert.equal(weightedRate(groups, [50, 50, 100]), 0.5);
    assert.equal(weightedRate(groups, [0, 0, 0]), null);
  });
});

describe("rankCaptionsByMix", () => {
  const captions = [
    { key: "csFavorite", groups: { CS: { interactions: 20, likes: 18 }, Arts: { interactions: 5, likes: 1 } } },
    { key: "artsFavorite", groups: { CS: { interactions: 20, likes: 6 }, Arts: { interactions: 5, likes: 5 } } },
  ];
  it("keeps the observed order when weights match the observed mix", () => {
    assert.deepEqual(rankCaptionsByMix(captions, ["CS", "Arts"], [80, 20]).map((r) => r.key), ["csFavorite", "artsFavorite"]);
  });
  it("re-ranks captions when the audience is rebalanced", () => {
    const ranked = rankCaptionsByMix(captions, ["CS", "Arts"], [50, 50]);
    assert.deepEqual(ranked.map((r) => r.key), ["artsFavorite", "csFavorite"]);
    assert.equal(ranked[0].observedRank, 2);
    assert.equal(ranked[0].adjustedRank, 1);
  });
  it("ignores cells below the minimum size", () => {
    assert.equal(rankCaptionsByMix([{ key: "x", groups: { CS: { interactions: 10, likes: 5 }, Arts: { interactions: 1, likes: 1 } } }], ["CS", "Arts"], [0, 100]).length, 0);
  });
});

describe("pickDefaultStudyId", () => {
  it("prefers the newest clean study with data", () => {
    const studies = [{ id: 122, flagged: true, data: true }, { id: 121, flagged: false, data: false }, { id: 120, flagged: false, data: true }];
    assert.equal(pickDefaultStudyId(studies, (s) => (s.flagged ? [{ code: "small-sample", kind: "reliability", label: "", explanation: "" }] : []), (s) => s.data), 120);
  });
  it("falls back to the newest study with data, then the newest study", () => {
    assert.equal(pickDefaultStudyId([{ id: 2 }, { id: 1 }], () => [{ code: "small-sample", kind: "reliability", label: "", explanation: "" }], (s) => s.id === 1), 1);
    assert.equal(pickDefaultStudyId([{ id: 2 }, { id: 1 }], () => [], () => false), 2);
  });
});

describe("buildStudyInsights", () => {
  it("leads with the format-appropriate headline and reports a real group gap", () => {
    const insights = buildStudyInsights({
      summary: likeSkip, question: "Which school are you associated with?", coveragePercent: 99,
      groups: [{ name: "SEAS", participants: 80, positives: 600, total: 2000 }, { name: "Barnard", participants: 20, positives: 80, total: 500 }, { name: UNKNOWN_SEGMENT, participants: 2, positives: 0, total: 40 }],
    });
    assert.equal(insights[0].title, "26% like rate");
    assert.match(insights[1].title, /^SEAS vs Barnard: a real 14-point gap$/);
    assert.equal(insights[1].tone, "good");
  });
  it("says when group differences are within chance and warns about low coverage", () => {
    const insights = buildStudyInsights({
      summary: binary, question: null, coveragePercent: 12,
      groups: [{ name: "A", participants: 6, positives: 30, total: 70 }, { name: "B", participants: 6, positives: 28, total: 70 }],
    });
    assert.equal(insights[1].title, "Audiences respond similarly");
    assert.equal(insights[2].tone, "warn");
    assert.ok(!insights.some((insight) => /divisive/i.test(insight.title)), "the split caption has its own cards");
  });
  it("returns a single warning for studies without data", () => {
    assert.deepEqual(buildStudyInsights({ summary: summary(), question: null, coveragePercent: 0, groups: [] }).map((i) => i.tone), ["warn"]);
  });
});

describe("analyzeStudyEvents", () => {
  const mappings = [{ id: 1, study_id: 7, caption_id: "c1" }, { id: 2, study_id: 7, caption_id: "c2" }, { id: 3, study_id: 8, caption_id: "c3" }];
  const segmentOf = (profile: string) => (profile.startsWith("cs") ? "CS" : profile === "x" ? UNKNOWN_SEGMENT : "Arts");
  it("scores like/skip studies per view and matches likes by session", () => {
    const result = analyzeStudyEvents({
      studyId: 7, mappings, segmentOf, hasDemographics: (p) => p !== "x",
      navigation: [
        { profile_id: "cs1", study_caption_mapping_id: 1, session_id: "s1" },
        { profile_id: "cs1", study_caption_mapping_id: 1, session_id: "s1" }, // duplicate view event
        { profile_id: "cs1", study_caption_mapping_id: 2, session_id: "s1" },
        { profile_id: "a1", study_caption_mapping_id: 1, session_id: "s2" },
        { profile_id: "x", study_caption_mapping_id: 2, session_id: null }, // no session: not a view
        { profile_id: "a1", study_caption_mapping_id: 3, session_id: "s2" }, // other study
      ],
      votes: [
        { profile_id: "cs1", study_caption_mapping_id: 1, session_id: "s1", vote_value: "funny" },
        { profile_id: "a1", study_caption_mapping_id: 1, session_id: "other", vote_value: "funny" }, // different session
      ],
    });
    assert.equal(result.format, "like-skip");
    assert.deepEqual({ views: result.summary.views, likes: result.summary.likes, votes: result.summary.votes, participants: result.summary.participants }, { views: 3, likes: 1, votes: 2, participants: 2 });
    assert.deepEqual({ total: result.groups.get("CS")!.total, positives: result.groups.get("CS")!.positives }, { total: 2, positives: 1 });
    assert.deepEqual(result.byCaption.get(1), { CS: { interactions: 1, likes: 1 }, Arts: { interactions: 1, likes: 0 } });
  });
  it("scores rating studies per vote, including votes without a session (studies 2-17)", () => {
    const result = analyzeStudyEvents({
      studyId: 7, mappings, segmentOf, hasDemographics: (p) => p.startsWith("cs"),
      navigation: [],
      votes: [
        { profile_id: "cs1", study_caption_mapping_id: 1, session_id: null, vote_value: "funny" },
        { profile_id: "cs1", study_caption_mapping_id: 2, session_id: null, vote_value: "not very funny" },
        { profile_id: "a1", study_caption_mapping_id: 1, session_id: null, vote_value: "not very funny" },
      ],
    });
    assert.equal(result.format, "binary");
    assert.equal(result.summary.positiveVotes, 1);
    assert.equal(result.summary.withDemographics, 1);
    assert.deepEqual(result.byCaption.get(1), { CS: { interactions: 1, likes: 1 }, Arts: { interactions: 1, likes: 0 } });
    assert.equal(headlineRate(result.summary).value, 1 / 3);
  });
});

describe("humorLensHref", () => {
  it("keeps the search and filters when the question changes (Iteration 3 bug)", () => {
    assert.equal(humorLensHref("?q=sad+girl&studyId=122&quality=clean", { questionId: "5" }), "/reports/humorlens?studyId=122&questionId=5&q=sad+girl&quality=clean");
  });
  it("keeps the question when the study changes, and adds a hash", () => {
    assert.equal(humorLensHref("studyId=122&questionId=5&hidden=1", { studyId: "95" }, "analysis"), "/reports/humorlens?studyId=95&questionId=5&hidden=1#analysis");
  });
  it("drops cleared and default values and unknown parameters", () => {
    assert.equal(humorLensHref("?q=x&quality=clean&utm=1&hidden=1", { q: "  ", quality: "all", hidden: null }), "/reports/humorlens");
  });
});

describe("disambiguateStudyNames", () => {
  it("adds date and size only to repeated names", () => {
    const names = disambiguateStudyNames([
      { id: 5, name: "Extra Credit", start: "2026-02-09T15:00:00Z", captions: 270 },
      { id: 7, name: "Extra Credit", start: "2026-02-17T15:00:00Z", captions: 100 },
      { id: 122, name: "Multi Person Scene Sad Girl 4", start: "2026-10-11T00:00:00Z", captions: 22 },
    ]);
    assert.equal(names.get(5), "Extra Credit · Feb 9 · 270 captions");
    assert.equal(names.get(7), "Extra Credit · Feb 17 · 100 captions");
    assert.equal(names.get(122), "Multi Person Scene Sad Girl 4");
  });
  it("falls back to year, then study ID, when date and size still collide", () => {
    const names = disambiguateStudyNames([
      { id: 1, name: "Pilot", start: "2025-03-01T12:00:00Z", captions: 10 },
      { id: 2, name: "Pilot", start: "2026-03-01T12:00:00Z", captions: 10 },
      { id: 3, name: "Pilot", start: "2026-03-01T12:00:00Z", captions: 10 },
    ]);
    assert.equal(names.get(1), "Pilot · Mar 1, 2025 · 10 captions");
    assert.equal(names.get(2), "Pilot · Mar 1, 2026 · 10 captions · #2");
    assert.equal(new Set(names.values()).size, 3);
  });
});

describe("splitSmallGroups", () => {
  const group = (name: string, participants: number) => ({ name, participants, positives: participants, total: participants * 4 });
  it("combines two or more small groups into one Other total", () => {
    const result = splitSmallGroups([group("CS", 90), group("Art", 2), group("Music", 3)], (g) => g.participants < 5);
    assert.deepEqual(result.main.map((g) => g.name), ["CS"]);
    assert.deepEqual(result.other, { groups: 2, participants: 5, positives: 5, total: 20 });
  });
  it("leaves a single small group as itself", () => {
    const result = splitSmallGroups([group("CS", 90), group("Art", 2)], (g) => g.participants < 5);
    assert.equal(result.other, null);
    assert.equal(result.main.length, 2);
  });
});

describe("flavorResults", () => {
  it("compares each flavor with the study's other flavors", () => {
    const results = flavorResults([
      { flavorId: 1, positives: 60, total: 100 }, { flavorId: 1, positives: 55, total: 100 },
      { flavorId: 2, positives: 20, total: 100 }, { flavorId: 2, positives: 25, total: 100 },
    ]);
    assert.deepEqual(results.map((r) => [r.flavorId, r.captions, r.verdict]), [[1, 2, "higher"], [2, 2, "lower"]]);
    assert.equal(results[0].rate, 0.575);
  });
  it("gives no verdict when there is only one flavor", () => {
    assert.equal(flavorResults([{ flavorId: null, positives: 1, total: 2 }])[0].verdict, "same");
  });
});
