"use client";

import { useMemo, useState } from "react";
import { normalizeShares, rankCaptionsByMix, weightedRate, type CaptionGroupStat } from "@/utils/humorlens";

type Group = { name: string; participants: number; interactions: number; likes: number };
type Caption = { key: string; label: string; groups: Record<string, CaptionGroupStat> };

const TOP_N = 5;

/**
 * "What if the audience were different?" sensitivity tool. Researchers move sliders for each
 * audience group; the overall like rate and the caption leaderboard are recomputed from each
 * group's observed rates. It is a reweighting of observed data, not a prediction.
 */
export function HumorLensBiasSimulator({ groups, captions = [], rateLabel = "like rate" }: { groups: Group[]; captions?: Caption[]; rateLabel?: string }) {
  const eligible = useMemo(() => groups.filter((group) => group.participants >= 5 && group.interactions > 0), [groups]);
  const observedShares = useMemo(() => normalizeShares(eligible.map((group) => group.interactions)), [eligible]);
  const [weights, setWeights] = useState<number[]>(observedShares);
  const shares = normalizeShares(weights);
  const observedRate = weightedRate(eligible, observedShares) ?? 0;
  const adjustedRate = weightedRate(eligible, shares);
  const delta = adjustedRate === null ? null : 100 * (adjustedRate - observedRate);
  const names = eligible.map((group) => group.name);
  const ranking = useMemo(() => rankCaptionsByMix(captions, names, shares), [captions, names, shares]);
  const labelByKey = useMemo(() => new Map(captions.map((caption) => [caption.key, caption.label])), [captions]);
  const isObserved = shares.every((share, index) => Math.abs(share - observedShares[index]) < 0.5);

  if (eligible.length < 2) {
    return <div className="app-panel self-start rounded-2xl p-5"><h3 className="text-xl font-semibold">What-if audience simulator</h3><p className="app-muted mt-2 text-sm">Needs at least two audience groups with 5+ participants who answered this question. Try a different demographic question, or a study from autumn 2026 when survey coverage is high.</p></div>;
  }

  return <div className="app-panel rounded-2xl p-5">
    <h3 className="text-xl font-semibold">What-if audience simulator</h3>
    <p className="app-muted mt-1 text-sm">Drag the sliders to change who is in the audience. Shares always add up to 100%. See how the overall {rateLabel} and the top captions would change.</p>
    <div className="mt-3 flex flex-wrap gap-2 text-xs">
      <button type="button" className="app-button rounded-lg px-3 py-1.5" onClick={() => setWeights(observedShares)} disabled={isObserved}>Reset to actual mix</button>
      <button type="button" className="app-button rounded-lg px-3 py-1.5" onClick={() => setWeights(eligible.map(() => 100 / eligible.length))}>Equal shares</button>
    </div>
    <div className="mt-3 space-y-3">{eligible.map((group, index) => <label key={group.name} className="block rounded-lg border border-[var(--border)] p-3">
      <span className="flex items-center justify-between gap-3 text-sm"><span className="font-medium">{group.name}<span className="app-muted ml-2 text-xs">{rateLabel} {(100 * group.likes / group.interactions).toFixed(1)}% · actual share {observedShares[index].toFixed(0)}%</span></span><span className="font-semibold tabular-nums">{shares[index].toFixed(0)}%</span></span>
      <input className="mt-2 w-full accent-[var(--accent)]" type="range" min="0" max="100" step="1" value={Math.round(shares[index])} aria-label={`${group.name} audience share`} onChange={(event) => {
        const target = Number(event.target.value);
        // Keep the other groups in their current proportions so the total stays at 100%.
        setWeights(() => {
          const othersTotal = shares.reduce((sum, share, i) => (i === index ? sum : sum + share), 0);
          return shares.map((share, i) => (i === index ? target : othersTotal ? (share / othersTotal) * (100 - target) : (100 - target) / (shares.length - 1)));
        });
      }}/>
    </label>)}</div>
    <div className="mt-4 grid grid-cols-2 gap-3"><div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase">Actual audience</p><p className="app-muted text-[11px]">survey respondents only</p><p className="mt-2 text-2xl font-semibold">{(100 * observedRate).toFixed(1)}%</p><p className="app-muted text-xs">{rateLabel}</p></div><div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase">Your audience</p><p className="mt-2 text-2xl font-semibold">{adjustedRate === null ? "—" : `${(100 * adjustedRate).toFixed(1)}%`}</p><p className="app-muted text-xs">{delta === null ? "set at least one slider above 0" : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} pts vs actual`}</p></div></div>
    {ranking.length > 0 && <div className="mt-4"><p className="text-sm font-semibold">Top {Math.min(TOP_N, ranking.length)} captions for your audience</p><ol className="mt-2 space-y-2">{ranking.slice(0, TOP_N).map((item) => { const move = item.observedRank - item.adjustedRank; return <li key={item.key} className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] p-2 text-sm"><span><span className="app-muted mr-2 tabular-nums">#{item.adjustedRank}</span>{labelByKey.get(item.key)}</span><span className="shrink-0 text-right text-xs"><strong>{(100 * item.adjustedRate).toFixed(0)}%</strong><span className={`block ${move > 0 ? "text-emerald-700" : move < 0 ? "text-red-700" : "app-muted"}`}>{move > 0 ? `▲ ${move}` : move < 0 ? `▼ ${-move}` : "no change"} (was #{item.observedRank})</span></span></li>; })}</ol></div>}
    <p className="app-muted mt-3 text-xs">Reweights each group’s observed {rateLabel}; it is not a prediction and does not establish causation. Unknown responses and groups under five participants are excluded; caption cells with fewer than three responses are ignored.</p>
  </div>;
}
