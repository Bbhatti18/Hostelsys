"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  buildResidentFinancialSummary,
  type FinancialRow,
  type FineWaiverSummary,
} from "@/lib/residentFinancialSummary";
import { formatMonthYear, formatShortBillRef } from "@/lib/residentPortalLabels";

function money(value: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function formatDateLabel(dateStr: string | null) {
  if (!dateStr) return "No deadline set";
  const parsed = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? dateStr
    : parsed.toLocaleDateString("en-PK", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

function getDaysDiff(dueDateStr: string | null, today: string) {
  if (!dueDateStr) return null;
  const due = new Date(`${dueDateStr.slice(0, 10)}T00:00:00`);
  const cur = new Date(`${today}T00:00:00`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(cur.getTime())) return null;
  return Math.round((due.getTime() - cur.getTime()) / (1000 * 60 * 60 * 24));
}

export default function ResidentDuesPopup({
  residentId,
  residentName = "Resident",
  roomName,
  bedName,
  admission,
  room,
  bed,
  bills,
  payments,
  fineWaivers = [],
}: {
  residentId: string;
  residentName?: string;
  roomName?: string;
  bedName?: string;
  admission: FinancialRow | null;
  room: FinancialRow | null;
  bed: FinancialRow | null;
  bills: FinancialRow[];
  payments: FinancialRow[];
  fineWaivers?: FineWaiverSummary[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  const todayStr = useMemo(() => {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }, []);

  const financial = useMemo(
    () => buildResidentFinancialSummary({ admission, room, bed, bills, payments, fineWaivers }),
    [admission, room, bed, bills, payments, fineWaivers],
  );

  const totalOutstanding = financial.totalOutstandingWithFines;
  const hasDues = totalOutstanding > 0;
  const paymentDeadline = financial.paymentDeadline;
  const daysDiff = getDaysDiff(paymentDeadline, todayStr);

  const isOverdue =
    financial.accountStatus === "Overdue" ||
    (daysDiff !== null && daysDiff < 0);
  const isDueToday = daysDiff === 0;

  const sessionKey = `stayhub:dues-popup:${residentId}:${totalOutstanding}:${paymentDeadline || "none"}`;

  useEffect(() => {
    if (!hasDues) {
      setIsOpen(false);
      return;
    }
    const alreadySeen = window.sessionStorage.getItem(sessionKey);
    if (alreadySeen === "acknowledged") {
      setAcknowledged(true);
      setIsOpen(false);
    } else {
      setIsOpen(true);
    }
  }, [hasDues, sessionKey]);

  function handleDismiss() {
    window.sessionStorage.setItem(sessionKey, "acknowledged");
    setAcknowledged(true);
    setIsOpen(false);
  }

  if (!hasDues) return null;

  return (
    <>
      {!isOpen && acknowledged && (
        <div
          role="status"
          className={`mx-auto mb-4 flex max-w-6xl flex-col gap-3 rounded-2xl border p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
            isOverdue
              ? "border-red-300 bg-red-50 text-red-900"
              : isDueToday
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-blue-300 bg-blue-50 text-blue-900"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-base shadow-2xs">
              {isOverdue ? "⚠️" : isDueToday ? "⏰" : "📅"}
            </span>
            <div>
              <p className="text-sm font-bold">
                {isOverdue
                  ? "Overdue Payment"
                  : isDueToday
                    ? "Payment Due Today"
                    : "Upcoming Due"}
                : <span className="ml-1 text-base font-black">{money(totalOutstanding)}</span>
              </p>
              <p className="text-xs opacity-90">
                Deadline: {formatDateLabel(paymentDeadline)}
                {daysDiff !== null && (
                  <span className="ml-1 font-semibold">
                    ({daysDiff < 0
                      ? `${Math.abs(daysDiff)}d overdue`
                      : daysDiff === 0
                        ? "Due today"
                        : `In ${daysDiff}d`})
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="rounded-xl border border-current/40 bg-white/60 px-3 py-2 text-xs font-bold transition hover:bg-white"
            >
              Details
            </button>
            <Link
              href="/resident-portal/payments"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-indigo-700"
            >
              Pay Now
            </Link>
          </div>
        </div>
      )}

      {isOpen && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="dues-popup-title"
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7"
          >
            <div className="flex items-center justify-between gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide ${
                  isOverdue
                    ? "bg-red-100 text-red-700"
                    : isDueToday
                      ? "bg-amber-100 text-amber-800"
                      : "bg-blue-100 text-blue-700"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-current" />
                {isOverdue ? "Payment Overdue" : isDueToday ? "Due Today" : "Upcoming Due"}
              </span>

              <button
                type="button"
                onClick={handleDismiss}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
                aria-label="Close dialog"
              >
                ✕
              </button>
            </div>

            <div className="mt-4">
              <h2 id="dues-popup-title" className="text-xl font-black text-slate-900 sm:text-2xl">
                {isOverdue ? "Pending Dues Notice" : "Hostel Dues Reminder"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Hello <strong className="text-slate-900">{residentName}</strong>
                {roomName && roomName !== "—"
                  ? ` (Room ${roomName}${bedName && bedName !== "—" ? ` · Bed ${bedName}` : ""})`
                  : ""}
                , please review your pending balance below.
              </p>
            </div>

            <div
              className={`mt-4 rounded-2xl border p-4 ${
                isOverdue
                  ? "border-red-200 bg-red-50/70"
                  : isDueToday
                    ? "border-amber-200 bg-amber-50/70"
                    : "border-indigo-100 bg-indigo-50/70"
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Total Payable
                  </span>
                  <div
                    className={`mt-0.5 text-3xl font-black ${
                      isOverdue
                        ? "text-red-700"
                        : isDueToday
                          ? "text-amber-700"
                          : "text-indigo-700"
                    }`}
                  >
                    {money(totalOutstanding)}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-[11px] font-semibold uppercase text-slate-500">
                    Due Date
                  </span>
                  <p className="text-sm font-bold text-slate-900">
                    {formatDateLabel(paymentDeadline)}
                  </p>
                  {daysDiff !== null && (
                    <span
                      className={`inline-block text-xs font-bold ${
                        daysDiff < 0
                          ? "text-red-600"
                          : daysDiff === 0
                            ? "text-amber-700"
                            : "text-blue-600"
                      }`}
                    >
                      {daysDiff < 0
                        ? `${Math.abs(daysDiff)} day${Math.abs(daysDiff) > 1 ? "s" : ""} overdue`
                        : daysDiff === 0
                          ? "Due today"
                          : `Due in ${daysDiff} day${daysDiff > 1 ? "s" : ""}`}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                What Makes Up This Amount
              </h3>
              <div className="mt-2 space-y-2 text-sm">
                {financial.monthlyRentDue > 0 && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">Monthly Rent</p>
                      <p className="text-xs text-slate-500">
                        {financial.rentDueDate
                          ? `Due ${formatDateLabel(financial.rentDueDate)}`
                          : "Current billing cycle"}
                      </p>
                    </div>
                    <span className="shrink-0 font-black text-slate-900">
                      {money(financial.monthlyRentDue)}
                    </span>
                  </div>
                )}

                {financial.depositBalance > 0 && (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">Security Deposit</p>
                      <p className="text-xs text-slate-500">
                        Status: {financial.depositStatus}
                      </p>
                    </div>
                    <span className="shrink-0 font-black text-slate-900">
                      {money(financial.depositBalance)}
                    </span>
                  </div>
                )}

                {financial.utilityItems
                  .filter((item) => item.amount > 0)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">
                          Due {formatDateLabel(item.dueDate)}
                        </p>
                      </div>
                      <span className="shrink-0 font-black text-slate-900">
                        {money(item.amount)}
                      </span>
                    </div>
                  ))}

                {financial.otherItems
                  .filter((item) => item.amount > 0)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-500">
                          Due {formatDateLabel(item.dueDate)}
                        </p>
                      </div>
                      <span className="shrink-0 font-black text-slate-900">
                        {money(item.amount)}
                      </span>
                    </div>
                  ))}

                {financial.fineItems
                  .filter((item) => item.amount > 0)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 p-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-red-900">
                          Late Fine · {formatMonthYear(item.month)} ({formatShortBillRef(item.billNumber)})
                        </p>
                        <p className="text-xs text-red-700">
                          {item.overdueDays} day{item.overdueDays === 1 ? "" : "s"} overdue @ Rs 300/day
                        </p>
                      </div>
                      <span className="shrink-0 font-black text-red-700">
                        {money(item.amount)}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleDismiss}
                className="order-3 min-h-[44px] w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:order-1 sm:w-auto"
              >
                Remind Me Later
              </button>
              <Link
                href="/resident-portal/bills"
                onClick={handleDismiss}
                className="order-2 inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-700 transition hover:bg-indigo-100 sm:w-auto"
              >
                View My Bills
              </Link>
              <Link
                href="/resident-portal/payments"
                onClick={handleDismiss}
                className="order-1 inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:order-3 sm:w-auto"
              >
                Pay Now
              </Link>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
