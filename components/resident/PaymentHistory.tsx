"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { buildResidentFinancialSummary, type FinancialRow, type FineWaiverSummary } from "@/lib/residentFinancialSummary";
import {
  buildResidentPaymentHistory,
  type ResidentPaymentHistoryEntry,
  type ResidentPaymentStatus,
} from "@/lib/residentPaymentHistory";
import { formatMoneyPKR, formatShortBillRef, formatShortDate } from "@/lib/residentPortalLabels";

function money(value: number) {
  return formatMoneyPKR(value);
}

function statusClass(status: ResidentPaymentStatus) {
  if (status === "Paid") return "bg-emerald-100 text-emerald-700";
  if (status === "Rejected") return "bg-red-100 text-red-700";
  if (status === "Refunded") return "bg-blue-100 text-blue-700";
  if (status === "Cancelled") return "bg-slate-200 text-slate-700";
  return "bg-amber-100 text-amber-800";
}

function cleanRef(raw: string) {
  const value = String(raw || "").trim();
  if (!value) return "—";
  if (/^[A-Za-z]+-[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value)) {
    return formatShortBillRef(value);
  }
  return value;
}

export default function PaymentHistory({
  admission,
  room,
  bed,
  bills,
  payments,
  receipts,
  fineWaivers = [],
  onViewFinancialSummary,
  compact = false,
}: {
  admission: FinancialRow | null;
  room: FinancialRow | null;
  bed: FinancialRow | null;
  bills: FinancialRow[];
  payments: FinancialRow[];
  receipts: FinancialRow[];
  fineWaivers?: FineWaiverSummary[];
  onViewFinancialSummary?: () => void;
  compact?: boolean;
}) {
  const { entries, summary } = useMemo(
    () => buildResidentPaymentHistory({ bills, payments, receipts }),
    [bills, payments, receipts],
  );
  const financial = useMemo(
    () => buildResidentFinancialSummary({ admission, room, bed, bills, payments, fineWaivers }),
    [admission, bed, bills, fineWaivers, payments, room],
  );
  const pendingAmount = useMemo(
    () =>
      entries
        .filter((entry) => entry.status === "Pending")
        .reduce((sum, entry) => sum + Number(entry.amount || 0), 0),
    [entries],
  );

  const [statusFilter, setStatusFilter] = useState<"All" | ResidentPaymentStatus>("All");
  const [downloading, setDownloading] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const filteredEntries = useMemo(() => {
    if (statusFilter === "All") return entries;
    return entries.filter((entry) => entry.status === statusFilter);
  }, [entries, statusFilter]);

  async function downloadReceipt(entry: ResidentPaymentHistoryEntry) {
    if (!entry.downloadable || downloading) return;
    setDownloading(entry.key);
    setDownloadError("");
    try {
      const { data, error } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (error || !token) throw new Error("Your session has expired. Please sign in again.");
      const response = await fetch(
        `/api/resident-portal/payment-receipts/${entry.source}/${entry.sourceId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || "The receipt could not be generated.");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename =
        disposition.match(/filename="([^"]+)"/)?.[1] ||
        `University-Girls-Hostel-Receipt-${entry.sourceId.slice(0, 8)}.pdf`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : "The receipt could not be downloaded.",
      );
    } finally {
      setDownloading("");
    }
  }

  return (
    <section className="space-y-4">
      {!compact && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard
            label="Total Verified Paid"
            value={money(summary.totalPaid)}
            note="All verified payments"
          />
          <SummaryCard
            label={`${new Date().getFullYear()} Paid`}
            value={money(summary.currentYearPaid)}
            note="Verified this year"
          />
          <SummaryCard
            label="Last Payment"
            value={summary.lastPaymentDate ? formatShortDate(summary.lastPaymentDate) : "None yet"}
            note={summary.lastPaymentDate ? money(summary.lastPaymentAmount) : "No verified payment yet"}
          />
          <article className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 shadow-2xs">
            <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
              {financial.fineDue > 0 ? "Total Balance (Incl. Fines)" : "Total Balance Due"}
            </p>
            <p className="mt-1.5 text-xl font-black text-indigo-950 sm:text-2xl">
              {money(financial.totalOutstandingWithFines)}
            </p>
            {financial.fineDue > 0 && (
              <p className="mt-0.5 text-[11px] font-semibold text-red-700">
                Includes {money(financial.fineDue)} late fines
              </p>
            )}
            {onViewFinancialSummary && (
              <button
                type="button"
                onClick={onViewFinancialSummary}
                className="mt-1.5 inline-flex text-xs font-bold text-indigo-700 hover:underline"
              >
                View Breakdown →
              </button>
            )}
          </article>
        </div>
      )}

      {financial.fineDue > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
            <span>⚠️ Late Fines Due: {money(financial.fineDue)}</span>
            <Link
              href="/resident-portal/bills?tab=waivers"
              className="rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700"
            >
              View / Request Waiver
            </Link>
          </div>
          <p className="mt-1 text-xs text-red-700">
            {financial.fineItems
              .filter((f) => f.amount > 0)
              .map((f) => `${formatShortBillRef(f.billNumber)} (${f.overdueDays}d: ${money(f.amount)})`)
              .join(" · ")}
          </p>
        </div>
      )}

      {pendingAmount > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 shadow-2xs">
          <div className="flex items-center gap-2 text-sm font-bold">
            <span className="flex h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
            <span>Awaiting Staff Review: {money(pendingAmount)}</span>
          </div>
          <p className="mt-1 text-xs text-amber-800">
            Your submitted receipt is being verified. Once approved, your PDF receipt unlocks here and your balance updates automatically.
          </p>
        </div>
      )}

      {downloadError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {downloadError}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs sm:rounded-3xl">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
              Payment &amp; Receipt History
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              Track uploaded slips and download official PDF receipts for verified payments.
            </p>
          </div>

          {entries.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {(["All", "Paid", "Pending", "Rejected"] as const).map((filter) => {
                const count =
                  filter === "All"
                    ? entries.length
                    : entries.filter((e) => e.status === filter).length;
                if (filter !== "All" && count === 0) return null;
                const active = statusFilter === filter;
                return (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {filter} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {filteredEntries.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">No matching payments found</p>
            <p className="mt-1 text-xs text-slate-500">
              {entries.length === 0
                ? "Once you submit a payment receipt, it will appear here."
                : "Try selecting a different filter above."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredEntries.map((entry) => (
                <MobilePayment
                  key={entry.key}
                  entry={entry}
                  downloading={downloading === entry.key}
                  onDownload={downloadReceipt}
                />
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {["Date", "Payment For", "Bill Ref", "Amount", "Method", "Status", "Receipt"].map(
                      (heading) => (
                        <th
                          key={heading}
                          className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500"
                        >
                          {heading}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((entry) => (
                    <tr key={entry.key} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-slate-700">
                        {entry.date ? formatShortDate(entry.date) : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-slate-900">
                        {entry.paymentType}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs font-medium text-slate-600">
                        {cleanRef(entry.billReference) === entry.paymentType
                          ? "Combined Bills"
                          : cleanRef(entry.billReference)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm font-bold text-slate-900">
                        {money(entry.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-sm text-slate-700">{entry.method}</td>
                      <td className="px-4 py-3.5">
                        <Status value={entry.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        {entry.downloadable ? (
                          <DownloadButton
                            downloading={downloading === entry.key}
                            onClick={() => void downloadReceipt(entry)}
                          />
                        ) : (
                          <span className="text-xs text-slate-400">
                            {entry.status === "Pending" ? "After verification" : "Unavailable"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function SummaryCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1.5 text-xl font-black text-slate-900 sm:text-2xl">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{note}</p>
    </article>
  );
}

function Status({ value }: { value: ResidentPaymentStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusClass(value)}`}>
      {value === "Paid" ? "✓ Verified" : value}
    </span>
  );
}

function DownloadButton({
  downloading,
  onClick,
  fullWidth = false,
}: {
  downloading: boolean;
  onClick: () => void;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={downloading}
      onClick={onClick}
      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-wait disabled:opacity-60 ${
        fullWidth ? "w-full" : ""
      }`}
    >
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
      </svg>
      {downloading ? "Preparing PDF..." : "Download PDF Receipt"}
    </button>
  );
}

function MobilePayment({
  entry,
  downloading,
  onDownload,
}: {
  entry: ResidentPaymentHistoryEntry;
  downloading: boolean;
  onDownload: (entry: ResidentPaymentHistoryEntry) => void;
}) {
  return (
    <article className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">{entry.paymentType}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {entry.date ? formatShortDate(entry.date) : "No date"} · {cleanRef(entry.billReference)}
          </p>
        </div>
        <Status value={entry.status} />
      </div>
      <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs">
        <div>
          <p className="text-slate-500">Amount</p>
          <p className="mt-0.5 text-sm font-black text-slate-900">{money(entry.amount)}</p>
        </div>
        <div>
          <p className="text-slate-500">Method</p>
          <p className="mt-0.5 truncate font-semibold text-slate-800">{entry.method}</p>
        </div>
      </div>
      {entry.downloadable ? (
        <DownloadButton
          downloading={downloading}
          onClick={() => onDownload(entry)}
          fullWidth
        />
      ) : entry.status === "Pending" ? (
        <p className="text-xs font-medium text-amber-700">
          PDF receipt will unlock once staff verifies this payment.
        </p>
      ) : null}
    </article>
  );
}
