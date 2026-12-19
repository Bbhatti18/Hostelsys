import Link from "next/link";
import { getAdmissionDeposit, depositStateLabel } from "@/lib/contractWorkflow";
import { useMemo } from "react";
import {
  buildResidentFinancialSummary,
  type FinancialLineItem,
  type FinancialRow,
  type FineWaiverSummary,
} from "@/lib/residentFinancialSummary";
import { formatMonthYear, formatShortBillRef } from "@/lib/residentPortalLabels";

function money(value: number) {
  return new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(value || 0);
}

function dateLabel(value: string | null) {
  if (!value) return "No deadline";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
}

function tone(status: string) {
  const normalized = status.trim().toLowerCase();
  if (["paid", "held", "verified"].includes(normalized)) return "bg-emerald-100 text-emerald-700";
  if (normalized === "overdue") return "bg-red-100 text-red-700";
  if (normalized === "not billed" || normalized === "not required" || normalized === "no deposit required") return "bg-slate-100 text-slate-600";
  if (normalized === "deposit verified") return "bg-emerald-100 text-emerald-700";
  return "bg-amber-100 text-amber-700";
}

export default function FinancialSummary({ admission, room, bed, bills, payments, fineWaivers = [] }: { admission: FinancialRow | null; room: FinancialRow | null; bed: FinancialRow | null; bills: FinancialRow[]; payments: FinancialRow[]; fineWaivers?: FineWaiverSummary[] }) {
  const summary = useMemo(() => buildResidentFinancialSummary({ admission, room, bed, bills, payments, fineWaivers }), [admission, bed, bills, fineWaivers, payments, room]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs sm:rounded-3xl">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 p-4 text-white sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">Account overview</p>
          <h2 className="mt-0.5 text-xl font-bold sm:text-2xl">Financial Summary</h2>
          <p className="mt-0.5 text-xs text-blue-100 sm:text-sm">Your rent, deposit, utilities, and late fines in one place.</p>
        </div>
        <Link href="/resident-portal/payments" className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-white px-4 py-2 text-sm font-bold text-indigo-700 shadow-xs hover:bg-blue-50">
          Pay / Upload Receipt
        </Link>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div className={`rounded-2xl border p-4 sm:p-5 ${summary.accountStatus === "Overdue" || summary.fineDue > 0 ? "border-red-200 bg-red-50" : summary.totalOutstanding > 0 ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                {summary.fineDue > 0 ? "Total Payable (Incl. Late Fines)" : "Total Payable Now"}
              </p>
              <p className={`mt-1 text-2xl font-black sm:text-3xl ${summary.accountStatus === "Overdue" || summary.fineDue > 0 ? "text-red-700" : summary.totalOutstanding > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {money(summary.totalPayableWithFines)}
              </p>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Payment deadline: <strong>{summary.totalOutstanding > 0 ? dateLabel(summary.paymentDeadline) : "No payment due"}</strong>
              </p>
            </div>
            <Status value={summary.accountStatus} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-4 sm:grid-cols-3 lg:grid-cols-6">
            <MiniValue label="Rent Due" value={money(summary.monthlyRentDue)} />
            <MiniValue label="Deposit Due" value={money(summary.depositBalance)} />
            <MiniValue label="Late Fines" value={money(summary.fineDue)} highlight={summary.fineDue > 0 ? "danger" : undefined} />
            <MiniValue label="Utilities" value={money(summary.utilityItems.reduce((sum, item) => sum + item.amount, 0))} />
            <MiniValue label="Other Charges" value={money(summary.otherItems.reduce((sum, item) => sum + item.amount, 0))} />
            <MiniValue label="Discount" value={`− ${money(summary.discountApplied)}`} />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200/70 pt-3 sm:grid-cols-3">
            <MiniValue label="Total Billed" value={money(summary.totalCharges)} />
            <MiniValue label="Total Paid" value={`− ${money(summary.verifiedPayments)}`} />
            <div className="col-span-2 sm:col-span-1">
              <MiniValue label={summary.fineDue > 0 ? "Balance (Incl. Fines)" : "Balance Due"} value={money(summary.totalOutstandingWithFines)} highlight={summary.fineDue > 0 ? "danger" : undefined} />
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <OverviewCard title="Monthly Rent" status={summary.rentStatus}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Outstanding rent</p>
            <Amount value={summary.monthlyRentDue} />
            <div className="grid grid-cols-3 gap-2">
              <MiniValue label="Billed" value={money(summary.rentCharges)} />
              <MiniValue label="Paid" value={money(summary.rentPaid)} />
              <MiniValue label="Balance" value={money(summary.monthlyRentDue)} />
            </div>
            <Detail label="Monthly rate" value={money(summary.monthlyRent)} />
            <Detail label="Next due date" value={summary.rentDueDate ? dateLabel(summary.rentDueDate) : summary.rentStatus === "Not Billed" ? "Not billed yet" : "No rent due"} />
          </OverviewCard>
          <OverviewCard title="Security Deposit" status={depositStateLabel(getAdmissionDeposit(admission, bills, payments).state)}>
            <div className="grid grid-cols-3 gap-2">
              <MiniValue label="Required" value={money(summary.depositRequired)} />
              <MiniValue label="Paid" value={money(summary.depositPaid)} />
              <MiniValue label="Remaining" value={money(summary.depositBalance)} />
            </div>
          </OverviewCard>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <LineItemsCard title="Utility Bills" subtitle="Electricity and AC charges on your account" items={summary.utilityItems} empty="No electricity or AC utility charges are currently due.">
            <div className="mt-3 grid grid-cols-2 gap-2"><UnavailableUtility label="Water" /><UnavailableUtility label="Internet" /></div>
          </LineItemsCard>
          <LineItemsCard title="Other Pending Amounts" subtitle="Maintenance, additional, or geyser charges" items={summary.otherItems} empty="No other pending amounts are currently due." />
          <article className={`rounded-2xl border p-4 sm:p-5 ${summary.fineDue > 0 ? "border-red-200 bg-red-50/40" : "border-slate-200"}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 sm:text-lg">Late Fines</h3>
                <p className="mt-0.5 text-xs text-slate-500">Overdue rent fines imposed at Rs 300/day after due date</p>
              </div>
              {summary.fineDue > 0 && (
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-extrabold text-red-700">
                  {money(summary.fineDue)}
                </span>
              )}
            </div>
            <div className="mt-3 space-y-2">
              {summary.fineItems.length ? summary.fineItems.map((fine) => (
                <div key={fine.id} className="rounded-xl border border-red-100 bg-white p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {formatMonthYear(fine.month)} ({formatShortBillRef(fine.billNumber)})
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Due {dateLabel(fine.dueDate)} · {fine.overdueDays} day{fine.overdueDays === 1 ? "" : "s"} overdue
                      </p>
                      {fine.waivedAmount > 0 && (
                        <p className="mt-1 text-xs font-semibold text-emerald-700">
                          Waived: {money(fine.waivedAmount)} ({fine.waiverStatus})
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-sm font-black ${fine.amount > 0 ? "text-red-700" : "text-emerald-700"}`}>{money(fine.amount)}</p>
                      <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${fine.amount === 0 ? "bg-emerald-100 text-emerald-700" : fine.status === "Partially Waived" ? "bg-blue-100 text-blue-700" : "bg-red-100 text-red-700"}`}>{fine.status}</span>
                    </div>
                  </div>
                </div>
              )) : (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">No late fines are currently imposed.</div>
              )}
            </div>
            {summary.fineItems.length > 0 && (
              <Link href="/resident-portal/bills?tab=waivers" className="mt-3 inline-flex text-xs font-bold text-indigo-700 hover:underline">
                View Fines &amp; Request Waiver →
              </Link>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}

function Status({ value }: { value: string }) { return <span className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide ${tone(value)}`}>{value}</span>; }
function MiniValue({ label, value, highlight }: { label: string; value: string; highlight?: "danger" }) { return <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className={`mt-0.5 text-sm font-bold sm:text-base ${highlight === "danger" ? "text-red-700" : "text-slate-900"}`}>{value}</p></div>; }
function Amount({ value }: { value: number }) { return <p className="text-2xl font-black text-slate-900 sm:text-3xl">{money(value)}</p>; }
function Detail({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-2.5 text-sm"><span className="text-slate-500">{label}</span><strong className="text-right text-slate-900">{value}</strong></div>; }
function OverviewCard({ title, status, children }: { title: string; status: string; children: React.ReactNode }) { return <article className="rounded-2xl border border-slate-200 p-4 sm:p-5"><div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-base font-bold text-slate-900 sm:text-lg">{title}</h3><Status value={status} /></div><div className="space-y-3">{children}</div></article>; }
function LineItemsCard({ title, subtitle, items, empty, children }: { title: string; subtitle: string; items: FinancialLineItem[]; empty: string; children?: React.ReactNode }) { return <article className="rounded-2xl border border-slate-200 p-4 sm:p-5"><h3 className="text-base font-bold text-slate-900 sm:text-lg">{title}</h3><p className="mt-0.5 text-xs text-slate-500">{subtitle}</p><div className="mt-3 space-y-2">{items.length ? items.map((item) => <div key={item.id} className="rounded-xl bg-slate-50 p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-bold text-slate-900">{item.title}</p><p className="mt-0.5 text-xs text-slate-500">Due {dateLabel(item.dueDate)}</p>{item.description && <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{item.description}</p>}</div><div className="shrink-0 text-right"><p className="text-sm font-black text-slate-900">{money(item.amount)}</p><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${tone(item.status)}`}>{item.status}</span></div></div></div>) : <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">{empty}</div>}</div>{children}</article>; }
function UnavailableUtility({ label }: { label: string }) { return <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-0.5 text-xs text-slate-400">Not billed separately</p></div>; }
