"use client";

import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { FlagBadges, FormatPill, pct } from "@/components/humorlens/sections";
import { StudyLink, useHumorLensNav } from "@/components/humorlens/navigation";
import { humorLensHref, type QualityFlag, type StudyFormat } from "@/utils/humorlens";

export type StudyListRow = {
  id: number;
  name: string;
  meta: string;
  hidden: boolean;
  format: StudyFormat | null;
  participants: number | null;
  headline: { value: number; label: string } | null;
  coverage: number | null;
  flags: QualityFlag[] | null;
  searchText: string;
};

type Quality = "all" | "clean" | "flagged";

/**
 * Study list with live filtering. Search, quality and hidden-study filters run in the browser
 * (the list is small) and are mirrored into the URL with replaceState, so "Copy link" still
 * reproduces the view but nothing reloads.
 */
export function StudyList({ rows, selectedId, summariesAvailable }: { rows: StudyListRow[]; selectedId?: number; summariesAvailable: boolean }) {
  const params = useSearchParams();
  const { pending } = useHumorLensNav();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [quality, setQuality] = useState<Quality>(() => { const value = params.get("quality"); return value === "clean" || value === "flagged" ? value : "all"; });
  const [showHidden, setShowHidden] = useState(params.get("hidden") === "1");
  const deferredQuery = useDeferredValue(query);

  const sync = (next: { q?: string; quality?: Quality; hidden?: boolean }) => {
    const href = humorLensHref(window.location.search, {
      q: next.q ?? query,
      quality: next.quality ?? quality,
      hidden: (next.hidden ?? showHidden) ? "1" : null,
    }, window.location.hash.slice(1) || undefined);
    window.history.replaceState(window.history.state, "", href);
  };

  const listed = rows.filter((row) => showHidden || !row.hidden);
  const hiddenCount = rows.length - rows.filter((row) => !row.hidden).length;
  const terms = deferredQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = listed.filter((row) => {
    if (terms.some((term) => !row.searchText.includes(term))) return false;
    if (quality === "flagged") return (row.flags?.length ?? 0) > 0;
    if (quality === "clean") return (row.flags?.length ?? 0) === 0;
    return true;
  });
  const clear = () => { setQuery(""); setQuality("all"); setShowHidden(false); sync({ q: "", quality: "all", hidden: false }); };

  return <section id="study-list" className="app-panel mt-6 scroll-mt-6 rounded-2xl p-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="text-xl font-semibold">Studies</h2><p className="app-muted text-xs" aria-live="polite">Showing {visible.length} of {listed.length}{!showHidden && hiddenCount ? ` · ${hiddenCount} hidden/test studies not shown` : ""}</p></div>
    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_200px_auto]">
      <label className="text-sm">Search by name or ID<input type="search" value={query} onChange={(event) => { setQuery(event.target.value); sync({ q: event.target.value }); }} placeholder="e.g. sad girl, extra credit, 95" className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm"/></label>
      <label className="text-sm">Data quality<select value={quality} onChange={(event) => { const value = event.target.value as Quality; setQuality(value); sync({ quality: value }); }} className="app-button mt-1 block w-full rounded-lg px-3 py-2 text-sm"><option value="all">All studies</option><option value="clean">Reliable only</option><option value="flagged">With warnings</option></select></label>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={showHidden} onChange={(event) => { setShowHidden(event.target.checked); sync({ hidden: event.target.checked }); }}/>Include hidden/test</label>
    </div>
    <div className="mt-4 max-h-[440px] overflow-auto rounded-xl border border-[var(--border)]"><table className="w-full min-w-[900px] text-left text-sm"><thead className="app-muted sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--background)] text-xs uppercase"><tr><th className="px-4 py-3">Study</th><th className="px-3 py-3">Format</th><th className="px-3 py-3">Participants</th><th className="px-3 py-3">Headline rate</th><th className="px-3 py-3">Survey coverage</th><th className="px-3 py-3">Quality</th></tr></thead>
      <tbody>{visible.map((row) => {
        const isSelected = row.id === selectedId;
        return <tr key={row.id} className={`border-b border-[var(--border)] ${isSelected ? "bg-indigo-500/10" : "hover:bg-black/[0.03]"}`}>
          <td className="px-4 py-3"><StudyLink studyId={row.id} className="font-medium hover:underline">{row.name}</StudyLink>{isSelected && <span className="ml-2 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold uppercase text-white">{pending ? "loading…" : "analyzing"}</span>}{row.hidden && <span className="ml-2 rounded bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-700">hidden</span>}<span className="app-muted block text-xs">{row.meta}</span></td>
          <td className="px-3 py-3">{summariesAvailable && row.format ? <FormatPill format={row.format}/> : "—"}</td>
          <td className="px-3 py-3 tabular-nums">{row.participants !== null ? row.participants.toLocaleString("en-US") : "—"}</td>
          <td className="px-3 py-3">{row.headline ? <><strong className="tabular-nums">{pct(row.headline.value)}</strong><span className="app-muted block text-xs">{row.headline.label.toLowerCase()}</span></> : "—"}</td>
          <td className="px-3 py-3 tabular-nums">{row.coverage !== null ? <span className={row.coverage < 50 ? "text-amber-700" : ""} title={row.coverage < 50 ? "Few participants answered the demographic survey: audience comparisons will be thin" : undefined}>{Math.round(row.coverage)}%</span> : "—"}</td>
          <td className="px-3 py-3">{row.flags ? <FlagBadges flags={row.flags}/> : "—"}</td>
        </tr>;
      })}</tbody></table>{visible.length === 0 && <p className="app-muted p-4">No studies match. <button type="button" className="underline" onClick={clear}>Clear filters</button></p>}</div>
  </section>;
}
