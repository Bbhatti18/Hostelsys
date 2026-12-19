"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import PaymentFollowups from "@/components/payments/PaymentFollowups";
import HistoricalEvidence from "@/components/payments/HistoricalEvidence";
import PaymentHistory from "@/components/resident/PaymentHistory";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import {
  buildResidentFinancialSummary,
  type FineWaiverSummary,
} from "@/lib/residentFinancialSummary";
import {
  resolveAuthenticatedResident,
  type AuthenticatedResident,
} from "@/lib/residentPortalAuth";
import { loadResidentPortalData } from "@/lib/residentPortalData";
import { roundMoney } from "@/lib/financials";
import { formatMoneyPKR, formatShortDate } from "@/lib/residentPortalLabels";

type GenericRow = Record<string, unknown>;
type PaymentsTab = "pay" | "history";

function normalized(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

export default function ResidentPaymentsPage() {
  const [resident, setResident] = useState<AuthenticatedResident | null>(null);
  const [admission, setAdmission] = useState<GenericRow | null>(null);
  const [room, setRoom] = useState<GenericRow | null>(null);
  const [bed, setBed] = useState<GenericRow | null>(null);
  const [bills, setBills] = useState<GenericRow[]>([]);
  const [payments, setPayments] = useState<GenericRow[]>([]);
  const [receipts, setReceipts] = useState<GenericRow[]>([]);
  const [fineWaivers, setFineWaivers] = useState<FineWaiverSummary[]>([]);
  const [activeTab, setActiveTab] = useState<PaymentsTab>("pay");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash;
    if (
      params.get("tab") === "history" ||
      hash === "#receipt-history" ||
      hash === "#payment-history"
    ) {
      setActiveTab("history");
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    const resolved = await resolveAuthenticatedResident();
    if (!resolved.resident) {
      setResident(null);
      setError(resolved.error ?? "Your resident profile could not be verified.");
      setLoading(false);
      return;
    }

    const portalResult = await loadResidentPortalData();
    if (!portalResult.data || portalResult.data.resident.id !== resolved.resident.id) {
      setError(portalResult.error || "Your resident account could not be verified.");
      setLoading(false);
      return;
    }

    setResident(portalResult.data.resident);
    setAdmission(portalResult.data.admission);
    setRoom(portalResult.data.room);
    setBed(portalResult.data.bed);
    setBills(portalResult.data.bills ?? []);
    setPayments(portalResult.data.payments ?? []);
    setReceipts(portalResult.data.receipts ?? []);
    setFineWaivers(portalResult.data.fineWaivers ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadData]);

  const financial = useMemo(
    () =>
      buildResidentFinancialSummary({
        admission,
        room,
        bed,
        bills,
        payments,
        fineWaivers,
      }),
    [admission, room, bed, bills, payments, fineWaivers],
  );

  const pendingVerificationAmount = useMemo(() => {
    const pendingReceiptsAmt = receipts
      .filter((receipt) => normalized(receipt.status) === "pending verification")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const pendingPaymentsAmt = payments
      .filter(
        (payment) =>
          normalized(payment.payment_status) === "pending" &&
          !receipts.some(
            (r) =>
              r.payment_id === payment.id &&
              normalized(r.status) === "pending verification",
          ),
      )
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return roundMoney(pendingReceiptsAmt + pendingPaymentsAmt);
  }, [payments, receipts]);

  const historyCount = useMemo(() => {
    const paymentIds = new Set(payments.map((p) => String(p.id || "")));
    const unlinkedReceipts = receipts.filter((r) => !paymentIds.has(String(r.payment_id || "")));
    return payments.length + unlinkedReceipts.length;
  }, [payments, receipts]);

  const totalDue = financial.totalPayableWithFines;
  const isOverdue = financial.accountStatus === "Overdue" || financial.fineDue > 0;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
        <ResidentPageHeader
          title="Pay Fee & Receipts"
          description={
            resident
              ? `Submit payment proof and download verified PDF receipts for ${resident.full_name ?? "Resident"}.`
              : "Submit payment proof and download verified PDF receipts."
          }
          actions={
            <Link
              href="/resident-portal/bills"
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 sm:text-sm"
            >
              View Bill Details
            </Link>
          }
        />

        {error && (
          <section className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </section>
        )}

        {/* Compact Account Status Strip */}
        {loading ? (
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white sm:rounded-3xl" />
        ) : (
          <section
            className={`rounded-2xl border p-4 shadow-2xs sm:rounded-3xl sm:p-5 ${
              totalDue > 0
                ? isOverdue
                  ? "border-red-200 bg-red-50/70"
                  : "border-amber-200 bg-amber-50/70"
                : "border-emerald-200 bg-emerald-50/70"
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  {totalDue > 0 ? "Total Payable Now" : "Account Status"}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p
                    className={`text-2xl font-black sm:text-3xl ${
                      totalDue > 0
                        ? isOverdue
                          ? "text-red-700"
                          : "text-amber-800"
                        : "text-emerald-700"
                    }`}
                  >
                    {totalDue > 0 ? formatMoneyPKR(totalDue) : "All Clear (Rs 0)"}
                  </p>
                  {totalDue > 0 && financial.paymentDeadline && (
                    <span className="text-xs font-semibold text-slate-600">
                      Due {formatShortDate(financial.paymentDeadline)}
                    </span>
                  )}
                </div>

                {/* Inline Breakdown Pills */}
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  {financial.monthlyRentDue > 0 && (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                      Rent: {formatMoneyPKR(financial.monthlyRentDue)}
                    </span>
                  )}
                  {financial.depositBalance > 0 && (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                      Deposit: {formatMoneyPKR(financial.depositBalance)}
                    </span>
                  )}
                  {financial.fineDue > 0 && (
                    <Link
                      href="/resident-portal/bills?tab=waivers"
                      className="rounded-full bg-red-100 px-2.5 py-0.5 text-red-800 hover:bg-red-200"
                    >
                      Late Fines: {formatMoneyPKR(financial.fineDue)} · Waiver →
                    </Link>
                  )}
                  {pendingVerificationAmount > 0 && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900">
                      Under Review: {formatMoneyPKR(pendingVerificationAmount)}
                    </span>
                  )}
                </div>
              </div>

              {pendingVerificationAmount > 0 && activeTab === "pay" && (
                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50"
                >
                  Track Pending Receipt →
                </button>
              )}
            </div>
          </section>
        )}

        {/* Simple 2-Tab Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Payments view"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pay"}
            onClick={() => setActiveTab("pay")}
            className={`min-h-[44px] rounded-xl px-3 py-2 text-sm font-bold transition ${
              activeTab === "pay"
                ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Pay Now
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "history"}
            onClick={() => setActiveTab("history")}
            className={`min-h-[44px] whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold transition ${
              activeTab === "history"
                ? "bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className="sm:hidden">Receipts{historyCount > 0 ? ` (${historyCount})` : ""}</span>
            <span className="hidden sm:inline">History &amp; Receipts{historyCount > 0 ? ` (${historyCount})` : ""}</span>
          </button>
        </div>

        {/* TAB 1: Guided 2-Step Payment Flow */}
        {activeTab === "pay" && (
          <PaymentFollowups
            fineItems={financial.fineItems}
            onSubmitted={loadData}
            onGoToHistory={() => {
              setActiveTab("history");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}

        {/* TAB 2: Unified Payment History & PDF Receipts */}
        {activeTab === "history" && (
          <div id="receipt-history" className="space-y-4">
            <PaymentHistory
              admission={admission}
              room={room}
              bed={bed}
              bills={bills}
              payments={payments}
              receipts={receipts}
              fineWaivers={fineWaivers}
            />
            <HistoricalEvidence />
          </div>
        )}
      </div>
    </main>
  );
}
