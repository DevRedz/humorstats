"use client";

import { useMemo, useState } from "react";

type Group = { name: string; participants: number; interactions: number; likes: number };

export function HumorLensBiasSimulator({ groups }: { groups: Group[] }) {
  const eligible = useMemo(() => groups.filter((group) => group.participants >= 5 && group.interactions > 0), [groups]);
  const [weights, setWeights] = useState<number[]>(() => {
    const total = eligible.reduce((sum, group) => sum + group.interactions, 0);
    return eligible.map((group) => total ? group.interactions / total * 100 : 0);
  });
  const normalizedTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const adjustedRate = normalizedTotal
    ? eligible.reduce((sum, group, index) => sum + (weights[index] / normalizedTotal) * group.likes / group.interactions, 0)
    : 0;
  const observedRate = eligible.reduce((sum, group) => sum + group.likes, 0) / Math.max(1, eligible.reduce((sum, group) => sum + group.interactions, 0));
  const delta = 100 * (adjustedRate - observedRate);

  if (!eligible.length) {
    return <div className="app-card rounded-xl p-4"><h3 className="font-semibold">Audience mix simulator</h3><p className="app-muted mt-2 text-sm">At least one demographic group with five or more participants is needed.</p></div>;
  }

  return <div className="app-panel rounded-2xl p-5">
    <h3 className="text-xl font-semibold">Audience mix simulator</h3>
    <p className="app-muted mt-1 text-sm">Change audience shares to see how the overall rate shifts using each group’s observed rate.</p>
    <div className="mt-4 space-y-3">{eligible.map((group, index) => <label key={group.name} className="block rounded-lg border border-[var(--border)] p-3">
      <span className="flex items-center justify-between gap-3 text-sm"><span className="font-medium">{group.name}<span className="app-muted ml-2">observed {(100 * group.likes / group.interactions).toFixed(1)}%</span></span><span className="tabular-nums">{weights[index].toFixed(0)}%</span></span>
      <input className="mt-2 w-full accent-[var(--accent)]" type="range" min="0" max="100" value={weights[index]} aria-label={`${group.name} audience share`} onChange={(event) => setWeights((current) => current.map((value, itemIndex) => itemIndex === index ? Number(event.target.value) : value))}/>
    </label>)}</div>
    <div className="mt-4 grid grid-cols-2 gap-3"><div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase">Observed mix</p><p className="mt-2 text-2xl font-semibold">{(100 * observedRate).toFixed(2)}%</p></div><div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase">Adjusted mix</p><p className="mt-2 text-2xl font-semibold">{(100 * adjustedRate).toFixed(2)}%</p></div></div>
    <p className="mt-3 rounded-lg bg-black/5 p-3 text-sm">Change from observed mix: <strong>{delta >= 0 ? "+" : ""}{delta.toFixed(2)} percentage points</strong><span className="app-muted"> · sliders are normalized to their combined share</span></p>
    <p className="app-muted mt-3 text-xs">Sensitivity analysis from observed group rates, not a prediction. Unknown and groups under five participants are excluded. Results are observational and do not establish causation.</p>
  </div>;
}
