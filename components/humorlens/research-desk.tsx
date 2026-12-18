"use client";

import { StudyLink } from "@/components/humorlens/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * "Research desk": the parts of HumorLens that remember a researcher between visits.
 * Pinned studies, recently viewed studies and "new since your last visit" live in this
 * browser's localStorage only. Nothing is written to the database.
 */

const PINS = "humorlens:pins";
const RECENT = "humorlens:recent";
const LAST_VISIT = "humorlens:last-visit";
const PREVIOUS_VISIT = "humorlens:previous-visit"; // sessionStorage: last visit before this session
const CHANGE = "humorlens:change";

export type DeskStudy = { id: number; name: string; start: string | null; format: string; headline: string | null; flagged: boolean };

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(CHANGE));
  } catch {
    // Private mode or storage full: the desk simply doesn't remember.
  }
};
const subscribe = (callback: () => void) => {
  window.addEventListener(CHANGE, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener("storage", callback);
  };
};
/** Snapshot as a string so useSyncExternalStore can compare it cheaply. */
const useStored = (key: string) => useSyncExternalStore(subscribe, () => window.localStorage.getItem(key) ?? "", () => "");
const parse = <T,>(raw: string, fallback: T): T => {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

export function PinButton({ studyId, name }: { studyId: number; name: string }) {
  const pins = parse<number[]>(useStored(PINS), []);
  const pinned = pins.includes(studyId);
  return <button
    type="button"
    aria-pressed={pinned}
    onClick={() => write(PINS, pinned ? pins.filter((id) => id !== studyId) : [studyId, ...pins].slice(0, 12))}
    className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${pinned ? "border-amber-400 bg-amber-100 text-amber-900" : "app-button"}`}
    title={pinned ? `Unpin ${name}` : `Pin ${name} to your research desk`}
  >{pinned ? "★ Pinned" : "☆ Pin study"}</button>;
}

export function CopyLinkButton() {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  return <button
    type="button"
    className="app-button rounded-lg px-3 py-1.5 text-sm font-medium"
    onClick={async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setStatus("copied");
        window.setTimeout(() => setStatus("idle"), 2000);
      } catch {
        setStatus("error");
      }
    }}
    title="Copy a link that reopens exactly this study, question and filters"
  >{status === "copied" ? "✓ Link copied" : status === "error" ? "Copy failed" : "🔗 Copy link to this view"}</button>;
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export function ResearchDesk({ studies, selectedId }: { studies: DeskStudy[]; selectedId?: number }) {
  const pins = parse<number[]>(useStored(PINS), []);
  const recent = parse<number[]>(useStored(RECENT), []);
  const [previousVisit, setPreviousVisit] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    // Remember the visit before this browser session started, then stamp this visit.
    let previous = window.sessionStorage.getItem(PREVIOUS_VISIT);
    if (previous === null) {
      previous = read<string | null>(LAST_VISIT, null) ?? "";
      window.sessionStorage.setItem(PREVIOUS_VISIT, previous);
    }
    write(LAST_VISIT, new Date().toISOString());
    // Reading browser-only storage after mount is intentional: the server has no access to it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviousVisit(previous || null);
  }, []);

  useEffect(() => {
    if (selectedId === undefined) return;
    const current = read<number[]>(RECENT, []);
    if (current[0] !== selectedId) write(RECENT, [selectedId, ...current.filter((id) => id !== selectedId)].slice(0, 6));
  }, [selectedId]);

  const byId = new Map(studies.map((study) => [study.id, study]));
  const pinned = pins.map((id) => byId.get(id)).filter((study): study is DeskStudy => Boolean(study));
  const recents = recent.filter((id) => id !== selectedId && !pins.includes(id)).map((id) => byId.get(id)).filter((study): study is DeskStudy => Boolean(study)).slice(0, 4);
  const fresh = previousVisit ? studies.filter((study) => study.start && study.start > previousVisit).slice(0, 6) : [];

  if (previousVisit === undefined) return <div className="app-card mt-4 h-[52px] animate-pulse rounded-2xl" aria-busy="true"/>;

  // An empty desk is one quiet line, not three empty cards pushing the results down.
  if (!pinned.length && !fresh.length && !recents.length) {
    return <section aria-label="Your research desk" className="app-card mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-3 text-sm">
      <span className="text-xs font-semibold uppercase tracking-wide">Your research desk</span>
      <span className="app-muted">{previousVisit ? `No new studies since ${formatDate(previousVisit)}. ` : ""}Pin a study with ☆ and it stays one click away; studies you open and new studies since your last visit show up here too.</span>
    </section>;
  }

  const columns = [
    pinned.length > 0 && <DeskColumn key="pinned" title="★ Pinned studies">{pinned.map((study) => <DeskLink key={study.id} study={study} active={study.id === selectedId}/>)}</DeskColumn>,
    fresh.length > 0 && <DeskColumn key="fresh" title={`New since ${formatDate(previousVisit!)}`}>{fresh.map((study) => <DeskLink key={study.id} study={study} active={study.id === selectedId} badge="New"/>)}</DeskColumn>,
    recents.length > 0 && <DeskColumn key="recent" title="Recently viewed">{recents.map((study) => <DeskLink key={study.id} study={study} active={false}/>)}</DeskColumn>,
  ].filter(Boolean);
  return <section className={`mt-4 grid gap-3 ${columns.length === 3 ? "lg:grid-cols-3" : columns.length === 2 ? "lg:grid-cols-2" : ""}`} aria-label="Your research desk">{columns}</section>;
}

function DeskColumn({ title, children }: { title: string; children: React.ReactNode[] }) {
  return <div className="app-card rounded-2xl p-4">
    <p className="text-xs font-semibold uppercase tracking-wide">{title}</p>
    <ul className="mt-2 space-y-1.5">{children}</ul>
  </div>;
}

function DeskLink({ study, active, badge }: { study: DeskStudy; active: boolean; badge?: string }) {
  return <li><StudyLink studyId={study.id} className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-black/5 ${active ? "bg-black/5 font-semibold" : ""}`}>
    <span className="truncate">{badge && <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-900">{badge}</span>}{study.name}<span className="app-muted ml-1.5 text-xs">#{study.id}</span></span>
    <span className="app-muted shrink-0 text-xs">{study.headline ?? study.format}{study.flagged ? " ⚠" : ""}</span>
  </StudyLink></li>;
}
