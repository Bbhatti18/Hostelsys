import Link from "next/link";
import type { ReactNode } from "react";

export default function ResidentPageHeader({
  title,
  description,
  backHref = "/resident-portal",
  backLabel = "Back to Home",
  actions,
}: {
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:rounded-3xl sm:p-6 print:border-0 print:shadow-none">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link
              href={backHref}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              {backLabel}
            </Link>
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-600">
              University Girls Hostel
            </span>
          </div>

          <h1 className="mt-2.5 text-xl font-bold text-slate-900 sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            {description}
          </p>
        </div>

        {actions ? (
          <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0 print:hidden">
            {actions}
          </div>
        ) : null}
      </div>
    </section>
  );
}
