import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UNKNOWN_SEGMENT,
  formatStudyDisplayName,
  getStudyQualityFlags,
  normalizeShares,
  pickDefaultStudyId,
  rankCaptionsByAudienceGap,
  rankCaptionsByMix,
  type CaptionInput,
  summarizeVotes,
  voteLabel,
  weightedRate,
} from "./humorlens.ts";

describe("formatStudyDisplayName", () => {
  it("strips UUIDs, timestamps and separators and title-cases", () => {
    assert.equal(
      formatStudyDisplayName({ id: 1, slug: "pun_flavor-test-3f2b9c1a-1111-2222-3333-444455556666-2026-10-01T12:00:00Z", description: null }),
      "Pun Flavor Test",
    );
  });
  it("removes long hex and number runs but keeps short acronyms", () => {
    assert.equal(formatStudyDisplayName({ id: 2, slug: "AI_jokes_a1b2c3d4e5_20261001", description: null }), "AI Jokes");
  });
  it("falls back to description, then to the study id", () => {
    assert.equal(formatStudyDisplayName({ id: 3, slug: null, description: "dad jokes round two" }), "Dad Jokes Round Two");
    assert.equal(formatStudyDisplayName({ id: 4, slug: "2026-10-01", description: null }), "Study #4");
    assert.equal(formatStudyDisplayName({ id: 5, slug: null, description: null }), "Study #5");
  });
  it("truncates long names with an ellipsis", () => {
    const name = formatStudyDisplayName({ id: 6, slug: "a ".repeat(50) + "end", description: null }, 20);
    assert.equal(name.length, 20);
    assert.ok(name.endsWith("…"));
  });
});

describe("getStudyQualityFlags", () => {
  it("returns only no-data when nothing was recorded", () => {
    assert.deepEqual(getStudyQualityFlags({ participants: 0, interactions: 0, rawVotes: 0, voteCategories: 0, demographicCoverage: 0 }).map((f) => f.code), ["no-data"]);
  });
  it("flags single-category studies such as 99/115/122", () => {
    const codes = getStudyQualityFlags({ participants: 40, interactions: 0, rawVotes: 900, voteCategories: 1 }).map((f) => f.code);
    assert.deepEqual(codes, ["single-vote-category"]);
  });
  it("flags small samples and low coverage, and nothing for a healthy study", () => {
    assert.deepEqual(getStudyQualityFlags({ participants: 4, interactions: 50, rawVotes: 30, voteCategories: 5, demographicCoverage: 20 }).map((f) => f.code), ["small-sample", "low-coverage"]);
    assert.deepEqual(getStudyQualityFlags({ participants: 40, interactions: 500, rawVotes: 300, voteCategories: 6, demographicCoverage: 80 }), []);
  });
});

describe("summarizeVotes", () => {
  it("orders by the study scale and computes positive and didn't-get-it rates", () => {
    const summary = summarizeVotes({ "didnt get it": 1, funny: 2, "very funny": 1, meh: 0, "not funny at all": 1 });
    assert.equal(summary.total, 5);
    assert.deepEqual(summary.rows.map((r) => r.value), ["very funny", "funny", "not funny at all", "didnt get it"]);
    assert.equal(summary.positiveRate, 0.6);
    assert.equal(summary.comprehensionFailureRate, 0.2);
  });
  it("returns null rates when empty and accepts a Map", () => {
    const summary = summarizeVotes(new Map());
    assert.equal(summary.positiveRate, null);
    assert.equal(summary.comprehensionFailureRate, null);
  });
  it("labels votes for display", () => {
    assert.equal(voteLabel("didnt get it"), "Didn't get it");
    assert.equal(voteLabel("other"), "other");
  });
});

describe("rankCaptionsByAudienceGap", () => {
  const captions: CaptionInput[] = [
    { key: "same", groups: { A: { interactions: 10, likes: 5 }, B: { interactions: 10, likes: 5 } } },
    { key: "split", groups: { A: { interactions: 10, likes: 9 }, B: { interactions: 10, likes: 1 }, [UNKNOWN_SEGMENT]: { interactions: 50, likes: 0 } } },
    { key: "thin", groups: { A: { interactions: 10, likes: 10 }, B: { interactions: 2, likes: 0 } } },
  ];
  it("sorts by largest group gap and ignores unknown and small cells", () => {
    const ranked = rankCaptionsByAudienceGap(captions, 5);
    assert.deepEqual(ranked.map((r) => r.key), ["split", "same", "thin"]);
    assert.equal(ranked[0].highGroup, "A");
    assert.equal(ranked[0].lowGroup, "B");
    assert.ok(Math.abs((ranked[0].gap ?? 0) - 0.8) < 1e-9);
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
    const ranked = rankCaptionsByMix(captions, ["CS", "Arts"], [80, 20]);
    assert.deepEqual(ranked.map((r) => r.key), ["csFavorite", "artsFavorite"]);
  });
  it("re-ranks captions when the audience is rebalanced", () => {
    const ranked = rankCaptionsByMix(captions, ["CS", "Arts"], [50, 50]);
    assert.deepEqual(ranked.map((r) => r.key), ["artsFavorite", "csFavorite"]);
    assert.equal(ranked[0].observedRank, 2);
    assert.equal(ranked[0].adjustedRank, 1);
  });
  it("ignores cells below the minimum size", () => {
    const ranked = rankCaptionsByMix([{ key: "x", groups: { CS: { interactions: 10, likes: 5 }, Arts: { interactions: 1, likes: 1 } } }], ["CS", "Arts"], [0, 100]);
    assert.equal(ranked.length, 0);
  });
});

describe("pickDefaultStudyId", () => {
  it("prefers the newest clean study with data", () => {
    const studies = [{ id: 122, flagged: true, data: true }, { id: 121, flagged: false, data: false }, { id: 120, flagged: false, data: true }];
    const id = pickDefaultStudyId(studies, (s) => (s.flagged ? [{ code: "single-vote-category", label: "", explanation: "" }] : []), (s) => s.data);
    assert.equal(id, 120);
  });
  it("falls back to the newest study with data, then the newest study", () => {
    assert.equal(pickDefaultStudyId([{ id: 2 }, { id: 1 }], () => [{ code: "small-sample", label: "", explanation: "" }], (s) => s.id === 1), 1);
    assert.equal(pickDefaultStudyId([{ id: 2 }, { id: 1 }], () => [], () => false), 2);
  });
});
