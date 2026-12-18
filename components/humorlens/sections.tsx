import Link from "next/link";
import {
  MIN_CAPTION_CELL_DEFAULT,
  type CaptionView,
  type GroupView,
} from "@/components/humorlens/types";
import { STUDY_FORMATS, type Insight, type QualityFlag, type StudyFormat, type VoteSummary } from "@/utils/humorlens";

export const pct = (value: number | null | undefined, digits = 1) => (value === null || value === undefined ? "—" : `${(100 * value).toFixed(digits)}%`);

/** HumorLens mark: a lens over a smile. */
export function LensMark({ className = "h-10 w-10" }: { className?: string }) {
  return <svg viewBox="0 0 40 40" className={className} aria-hidden="true"><circle cx="17" cy="17" r="12" fill="none" stroke="currentColor" strokeWidth="3.5"/><path d="M11.5 19c1.6 3 3.4 4.2 5.5 4.2s3.9-1.2 5.5-4.2" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/><circle cx="13.2" cy="14" r="1.6" fill="currentColor"/><circle cx="20.8" cy="14" r="1.6" fill="currentColor"/><path d="M26 26l9 9" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/></svg>;
}

export function Hero({ studiesWithData, votes, views, actions }: { studiesWithData: number | null; votes: number | null; views: number | null; actions: React.ReactNode }) {
  return <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1e1b4b] via-[#3b2f80] to-[#0f766e] px-6 py-8 text-white shadow-xl sm:px-10">
    <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl"/>
    <div className="relative flex flex-wrap items-start justify-between gap-6">
      <div className="max-w-2xl">
        <div className="flex items-center gap-3 text-amber-300"><LensMark/><span className="text-sm font-semibold uppercase tracking-[0.3em] text-white/80">HumorLens</span></div>
        <h1 className="mt-4 text-3xl font-semibold leading-tight sm:text-4xl">Who finds AI humor funny, and can you trust the numbers?</h1>
        <p className="mt-3 text-white/80">Pick a study, check its data quality, and see which audiences each caption works for. Built for researchers improving AI humor generation.</p>
        <div className="mt-5 flex flex-wrap gap-2">{actions}</div>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-center sm:min-w-[340px]">
        <HeroStat label="studies with data" value={studiesWithData}/>
        <HeroStat label="votes recorded" value={votes}/>
        <HeroStat label="caption views" value={views}/>
      </dl>
    </div>
  </header>;
}

function HeroStat({ label, value }: { label: string; value: number | null }) {
  return <div className="rounded-2xl bg-white/10 px-3 py-4 backdrop-blur"><dd className="text-2xl font-semibold tabular-nums">{value === null ? "—" : value >= 10000 ? `${Math.round(value / 1000)}k` : value.toLocaleString("en-US")}</dd><dt className="mt-1 text-xs text-white/70">{label}</dt></div>;
}

const FORMAT_STYLES: Record<StudyFormat, string> = {
  "like-skip": "bg-sky-100 text-sky-900",
  binary: "bg-violet-100 text-violet-900",
  "rating-scale": "bg-fuchsia-100 text-fuchsia-900",
  "single-vote": "bg-amber-100 text-amber-900",
  "no-data": "bg-stone-200 text-stone-700",
};

export function FormatPill({ format }: { format: StudyFormat }) {
  return <span title={STUDY_FORMATS[format].explanation} className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${FORMAT_STYLES[format]}`}>{STUDY_FORMATS[format].label}</span>;
}

export function FlagBadges({ flags }: { flags: QualityFlag[] }) {
  if (!flags.length) return <span className="text-xs font-medium text-emerald-700">✓ Looks reliable</span>;
  return <div className="flex flex-wrap gap-1">{flags.map((flag) => <span key={flag.code} title={flag.explanation} className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">⚠ {flag.label}</span>)}</div>;
}

const TONE: Record<Insight["tone"], string> = {
  good: "border-emerald-300 bg-emerald-50 text-emerald-950",
  warn: "border-amber-300 bg-amber-50 text-amber-950",
  info: "border-indigo-200 bg-indigo-50 text-indigo-950",
};
const TONE_ICON: Record<Insight["tone"], string> = { good: "◆", warn: "⚠", info: "●" };

export function InsightCards({ insights }: { insights: Insight[] }) {
  if (!insights.length) return null;
  const columns = insights.length >= 4 ? "xl:grid-cols-4" : insights.length === 3 ? "xl:grid-cols-3" : "xl:grid-cols-2";
  return <div className={`mt-4 grid gap-3 md:grid-cols-2 ${columns}`}>{insights.map((insight) => <div key={insight.title} className={`rounded-2xl border p-4 ${TONE[insight.tone]}`}>
    <p className="text-sm font-semibold"><span aria-hidden="true" className="mr-1.5">{TONE_ICON[insight.tone]}</span>{insight.title}</p>
    <p className="mt-1.5 text-sm opacity-90">{insight.detail}</p>
  </div>)}</div>;
}

export function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="app-card rounded-xl p-4"><p className="app-muted text-xs uppercase tracking-wide">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p><p className="app-muted mt-1 text-xs">{note}</p></div>;
}

const VOTE_COLORS: Record<string, string> = { "very funny": "#0f766e", funny: "#14b8a6", meh: "#a8a29e", "not very funny": "#fb923c", "not funny at all": "#dc2626", "didnt get it": "#7c3aed" };

export function VoteBar({ summary, compact = false }: { summary: VoteSummary; compact?: boolean }) {
  if (!summary.total) return <p className="app-muted mt-2 text-xs">No recorded votes.</p>;
  return <div className="mt-2">
    <div className={`flex overflow-hidden rounded-full bg-black/10 ${compact ? "h-2" : "h-3"}`} role="img" aria-label={summary.rows.map((row) => `${row.label} ${(100 * row.share).toFixed(0)}%`).join(", ")}>{summary.rows.map((row) => <div key={row.value} style={{ width: `${100 * row.share}%`, background: VOTE_COLORS[row.value] ?? "#64748b" }}/>)}</div>
    {!compact && <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{summary.rows.map((row) => <li key={row.value} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: VOTE_COLORS[row.value] ?? "#64748b" }}/>{row.label} <span className="app-muted">{(100 * row.share).toFixed(1)}% ({row.count.toLocaleString("en-US")})</span></li>)}</ul>}
  </div>;
}

/** Horizontal bars with 95% intervals, and a plain-language verdict against the rest of the audience. */
export function GroupChart({ groups, overall, rateLabel, unit }: { groups: GroupView[]; overall: number | null; rateLabel: string; unit: string }) {
  if (!groups.length) return <p className="app-muted mt-4 text-sm">No participant activity recorded for this study.</p>;
  const max = Math.min(1, Math.max(0.05, ...groups.map((group) => group.interval?.high ?? group.rate ?? 0)) * 1.1);
  const x = (value: number) => `${(100 * value) / max}%`;
  return <div className="mt-4">
    <div className="app-muted mb-2 flex justify-between text-[11px]"><span>0%</span><span>{rateLabel} (line = 95% range)</span><span>{Math.round(100 * max)}%</span></div>
    <ul className="space-y-3">{groups.map((group) => <li key={group.name} className={group.isUnknown ? "opacity-70" : ""}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{group.name}{group.small && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-normal text-amber-900">small group</span>}</span>
        <span><strong className="tabular-nums">{pct(group.rate)}</strong> <span className={`ml-1 text-xs ${group.verdict === "higher" ? "text-emerald-700" : group.verdict === "lower" ? "text-rose-700" : "app-muted"}`}>{group.verdict === "higher" ? "▲ higher than the rest" : group.verdict === "lower" ? "▼ lower than the rest" : group.isUnknown ? "no survey answer" : group.small ? "too few people to judge" : "in line with the rest"}</span></span>
      </div>
      <div className="relative mt-1.5 h-4 rounded-full bg-black/5">
        {overall !== null && <div className="absolute inset-y-[-3px] w-px bg-foreground/40" style={{ left: x(overall) }} title={`Everyone: ${pct(overall)}`}/>}
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-indigo-500 to-teal-500" style={{ width: x(group.rate ?? 0) }}/>
        {group.interval && <div className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-foreground/70" style={{ left: x(group.interval.low), width: `calc(${x(group.interval.high)} - ${x(group.interval.low)})` }}/>}
      </div>
      <p className="app-muted mt-1 text-xs">{group.participants} participants · {group.positives.toLocaleString("en-US")} / {group.total.toLocaleString("en-US")} {unit}{group.didntGetIt !== null ? ` · didn’t get it ${pct(group.didntGetIt)}` : ""}</p>
    </li>)}</ul>
    {overall !== null && <p className="app-muted mt-3 text-xs">Vertical line: everyone ({pct(overall)}). “Higher/lower than the rest” means the gap is larger than chance would usually produce (two-proportion test, 95%).</p>}
  </div>;
}

export function SplitCaptionCards({ captions }: { captions: CaptionView[] }) {
  if (!captions.length) return null;
  return <div className="mt-3 grid gap-3 md:grid-cols-3">{captions.map((caption) => <div key={caption.key} className="app-card rounded-2xl p-4">
    <p className="font-medium">“{caption.text}”</p>
    <div className="mt-3 space-y-1 text-sm">
      <p className="flex justify-between"><span>{caption.highGroup}</span><strong className="text-emerald-700">{pct(caption.highRate, 0)}</strong></p>
      <p className="flex justify-between"><span>{caption.lowGroup}</span><strong className="text-rose-700">{pct(caption.lowRate, 0)}</strong></p>
    </div>
    <p className="app-muted mt-2 text-xs">{Math.round(100 * (caption.gap ?? 0))}-point gap · {caption.totalInteractions} responses · {caption.likelyReal ? "larger than chance" : "could be chance"}</p>
  </div>)}</div>;
}

export function CaptionTable({ captions, groupNames, cells, unit, minCell = MIN_CAPTION_CELL_DEFAULT }: { captions: CaptionView[]; groupNames: string[]; cells: Map<string, Record<string, { interactions: number; likes: number }>>; unit: string; minCell?: number }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="app-muted border-y border-[var(--border)] bg-black/5 text-xs uppercase"><tr><th className="px-5 py-3">Caption</th><th className="px-3 py-3">Gap</th>{groupNames.map((name) => <th key={name} className="px-3 py-3">{name}</th>)}</tr></thead>
    <tbody>{captions.map((caption) => { const row = cells.get(caption.key) ?? {}; return <tr key={caption.key} className="border-b border-[var(--border)]">
      <td className="max-w-sm px-5 py-3"><p className="font-medium">{caption.text}</p><p className="app-muted mt-1 font-mono text-[11px]">{caption.captionId}</p></td>
      <td className="px-3 py-3">{caption.gap === null ? <span className="app-muted">—</span> : <><strong>{Math.round(100 * caption.gap)} pts</strong>{caption.likelyReal && <span className="block text-[11px] text-emerald-700">beyond chance</span>}</>}</td>
      {groupNames.map((name) => { const stat = row[name]; const thin = !stat || stat.interactions < minCell; return <td key={name} className={`px-3 py-3 ${thin ? "opacity-45" : ""}`}>{stat ? <><strong>{(100 * stat.likes / stat.interactions).toFixed(0)}%</strong><span className="app-muted block text-xs">n={stat.interactions} {unit}</span></> : "—"}</td>; })}
    </tr>; })}</tbody></table></div>;
}

/** Side-by-side answer to "how is this different from the original LOL Report?" */
export function ClassicComparison({ studyId }: { studyId?: number }) {
  const rows: [string, string, string][] = [
    ["Finding a study", "Dropdown of “ID - raw slug” (e.g. 122 - 10-10-22-captions-multi-person-scene-sad-girl-4); reports open on the newest study ID, even a hidden test study with no data", "Readable names, search, format and quality filters, test studies hidden, plus pinned, recent and new-since-last-visit studies"],
    ["Which number to trust", "Study detail shows the upvote % of recorded votes, so like/skip studies read 100% “funny” (a separate new-style report covers views)", "Detects the study format and shows the right headline (like rate vs positive vote rate) with an explanation"],
    ["Data quality", "Not shown", "Warnings for no data, small samples, one-value vote studies and low survey coverage, before you read results"],
    ["Who found it funny", "Per-user and whole-study totals only; demographics are never used", "Compare by school, major, class year, campus housing and more, with 95% ranges and ‘higher/lower than the rest’ verdicts"],
    ["Caption insights", "Caption gallery sortable by vote count or upvote rate, for everyone combined", "Captions ranked by how much audiences disagree, with significance; “what if the audience were different?” simulator"],
    ["Summary", "Tables and charts to interpret yourself", "‘At a glance’ insight cards in plain language"],
  ];
  return <section id="whats-different" className="app-panel mt-10 scroll-mt-6 rounded-3xl p-6">
    <p className="app-kicker text-xs font-semibold uppercase tracking-[0.2em]">What HumorLens adds</p>
    <h2 className="mt-2 text-2xl font-semibold">Classic LOL Report vs HumorLens</h2>
    <p className="app-muted mt-1 max-w-3xl text-sm">The classic reports answer “how many votes did this study get, and how did each rater behave?” HumorLens answers “<em>who</em> found these captions funny, and how far can we trust that?” They work together: use the links below to open this study in the classic reports.</p>
    <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="app-muted border-b border-[var(--border)] text-xs uppercase"><tr><th className="py-2 pr-4">Question</th><th className="py-2 pr-4">Classic LOL Report</th><th className="py-2">HumorLens</th></tr></thead>
      <tbody>{rows.map(([question, classic, lens]) => <tr key={question} className="border-b border-[var(--border)] align-top"><td className="py-3 pr-4 font-medium">{question}</td><td className="app-muted py-3 pr-4">{classic}</td><td className="py-3">{lens}</td></tr>)}</tbody></table></div>
    {studyId !== undefined && <div className="mt-4 flex flex-wrap gap-2 text-sm">
      <span className="app-muted self-center">Open study #{studyId} in classic reports:</span>
      <Link className="app-button rounded-lg px-3 py-1.5" href={`/study/${studyId}/study-detail`}>Study detail</Link>
      <Link className="app-button rounded-lg px-3 py-1.5" href={`/study/${studyId}/engagement-risk`}>Engagement risk</Link>
      <Link className="app-button rounded-lg px-3 py-1.5" href={`/study/${studyId}/user-upvote-rate`}>Upvote rate by user</Link>
      <Link className="app-button rounded-lg px-3 py-1.5" href={`/reports/study-comparison?studyA=${studyId}`}>Compare with another study</Link>
    </div>}
  </section>;
}
