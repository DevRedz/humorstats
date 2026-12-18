import { TopNavbar } from "@/components/top-navbar";

/** Shown while a study's events load, so the page never looks frozen. */
export default function Loading() {
  return <div className="min-h-screen bg-background"><TopNavbar/><main className="page-shell mx-auto max-w-7xl px-5 py-8" aria-busy="true" aria-label="Loading HumorLens">
    <div className="mt-8 h-56 animate-pulse rounded-3xl bg-gradient-to-br from-[#1e1b4b] via-[#3b2f80] to-[#0f766e] opacity-80"/>
    <div className="mt-6 grid gap-3 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="app-card h-24 animate-pulse rounded-2xl"/>)}</div>
    <div className="app-card mt-6 h-80 animate-pulse rounded-2xl"/>
    <p className="app-muted mt-4 text-center text-sm">Loading study responses and audience data…</p>
  </main></div>;
}
