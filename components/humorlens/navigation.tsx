"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, useTransition } from "react";
import { humorLensHref, type HumorLensParam } from "@/utils/humorlens";

/**
 * In-page navigation for HumorLens. Changing the study or the audience question used to submit a
 * form: a full reload that landed at the top of the page and dropped the other filters. Now every
 * change is a client-side transition that merges into the current URL, keeps the scroll position
 * (unless asked to jump to a section) and keeps the old view on screen, dimmed, until the new data
 * arrives.
 */

type Overrides = Partial<Record<HumorLensParam, string | null>>;
type NavContext = { pending: boolean; navigate: (overrides: Overrides, options?: { hash?: string }) => void };

const Context = createContext<NavContext>({ pending: false, navigate: () => undefined });
export const useHumorLensNav = () => useContext(Context);

export function HumorLensNavProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const navigate: NavContext["navigate"] = (overrides, options) => {
    const href = humorLensHref(window.location.search, overrides);
    startTransition(() => router.push(href, { scroll: false }));
    if (options?.hash) {
      // Scroll now rather than after the load, so the researcher sees the section update in place.
      document.getElementById(options.hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  return <Context.Provider value={{ pending, navigate }}>
    {pending && <div role="status" className="fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-indigo-200/60"><div className="h-full w-1/3 animate-[humorlens-progress_1.1s_ease-in-out_infinite] bg-gradient-to-r from-indigo-500 to-teal-500"/><span className="sr-only">Updating results…</span></div>}
    {children}
  </Context.Provider>;
}

/** Dims its content while new results load, so stale numbers are never mistaken for fresh ones. */
export function PendingDim({ children }: { children: React.ReactNode }) {
  const { pending } = useHumorLensNav();
  return <div aria-busy={pending} className={`transition-opacity duration-200 ${pending ? "pointer-events-none opacity-50" : ""}`}>{children}</div>;
}

/** Audience question picker: switches as soon as a question is chosen, no Compare button. */
export function QuestionSelect({ questions, currentId, label = "Compare audiences by" }: { questions: { id: number; question: string }[]; currentId?: number; label?: string }) {
  const { navigate, pending } = useHumorLensNav();
  const [chosen, setChosen] = useState<string | null>(null);
  const value = pending && chosen ? chosen : String(currentId ?? "");
  if (!questions.length) return null;
  return <label className="app-muted min-w-0 text-xs">{label}
    <select
      value={value}
      onChange={(event) => { setChosen(event.target.value); navigate({ questionId: event.target.value }); }}
      className="app-button mt-1 block w-full max-w-full rounded-lg px-3 py-2 text-sm text-foreground sm:w-auto"
    >{questions.map((question) => <option key={question.id} value={question.id}>{question.question}</option>)}</select>
  </label>;
}

/** Link that changes the selected study in place (still a real link: new-tab and copy work). */
export function StudyLink({ studyId, className, children, title }: { studyId: number; className?: string; children: React.ReactNode; title?: string }) {
  const { navigate } = useHumorLensNav();
  const search = useSearchParams().toString();
  return <a
    href={humorLensHref(search, { studyId: String(studyId) }, "analysis")}
    onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      navigate({ studyId: String(studyId) }, { hash: "analysis" });
    }}
    className={className}
    title={title}
  >{children}</a>;
}
