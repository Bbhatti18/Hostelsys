"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import {
  resolveAuthenticatedResident,
  type AuthenticatedResident,
} from "@/lib/residentPortalAuth";
import { loadResidentPortalData } from "@/lib/residentPortalData";
import {
  deriveBillStatus,
  roundMoney,
  type BillLifecycleStatus,
} from "@/lib/financials";
import { calculateBillFineSummary } from "@/lib/residentFinancialSummary";
import { paymentBillAmounts } from "@/lib/paymentAllocations";
import type { FineWaiverRequest, FineWaiverStatus } from "@/lib/fineWaivers";
import {
  formatMoneyPKR,
  formatMonthYear,
  formatReadableBillTitle,
  formatShortBillRef,
  formatShortDate,
} from "@/lib/residentPortalLabels";

type BillStatus = BillLifecycleStatus;

type Bill = {
  id: string;
  admission_id?: string | null;
  bill_number: string;
  resident_id: string;
  billing_month: string;
  due_date: string;
  rent_amount: number;
  electricity_amount: number;
  ac_amount: number;
  other_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  pending_amount?: number;
  balance_amount: number;
  bill_type?: string;
  bill_status: BillStatus;
  notes: string | null;
  remaining_payment_date?: string | null;
  remaining_payment_amount?: number | null;
  remaining_payment_note?: string | null;
  remaining_payment_status?: string | null;
  accrued_fine: number;
  payable_fine: number;
  overdue_days: number;
  waiver_request?: FineWaiverRequest;
};

type Payment = {
  bill_id: string | null;
  amount: number;
  payment_status: string;
  allocations?: Array<{ bill_id: string; amount: number }>;
};

const inputClass =
  "w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

function normalized(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function money(value: unknown) {
  return formatMoneyPKR(value);
}

function statusClass(status: BillStatus) {
  if (status === "Paid") return "bg-emerald-100 text-emerald-700";
  if (status === "Partially Paid") return "bg-blue-100 text-blue-700";
  if (status === "Overdue") return "bg-red-100 text-red-700";
  if (status === "Cancelled") return "bg-slate-200 text-slate-700";
  return "bg-amber-100 text-amber-700";
}

function waiverBadgeClass(status: FineWaiverStatus) {
  switch (status) {
    case "Approved":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "Partially Approved":
      return "bg-blue-100 text-blue-800 border-blue-200";
    case "Rejected":
      return "bg-red-100 text-red-800 border-red-200";
    default:
      return "bg-amber-100 text-amber-800 border-amber-200";
  }
}

export default function ResidentBillsPage() {
  const [resident, setResident] = useState<AuthenticatedResident | null>(null);
  const [currentAdmissionId, setCurrentAdmissionId] = useState<string | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [waiverRequests, setWaiverRequests] = useState<FineWaiverRequest[]>([]);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"bills" | "waivers">("bills");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Waiver request modal state
  const [requestingWaiverBill, setRequestingWaiverBill] = useState<Bill | null>(null);
  const [waiverType, setWaiverType] = useState<"FULL" | "PARTIAL">("FULL");
  const [partialAmount, setPartialAmount] = useState<string>("");
  const [waiverReason, setWaiverReason] = useState<string>("");
  const [submittingWaiver, setSubmittingWaiver] = useState(false);
  const [waiverSuccessMsg, setWaiverSuccessMsg] = useState<string | null>(null);
  const [waiverErrorMsg, setWaiverErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (tabParam === "waivers") {
      setActiveTab("waivers");
    }
  }, []);

  const loadBills = useCallback(async () => {
    setLoading(true);
    setError("");

    const resolved = await resolveAuthenticatedResident();
    if (!resolved.resident) {
      setResident(null);
      setBills([]);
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

    let residentWaivers: FineWaiverRequest[] = portalResult.data.fineWaivers ?? [];
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (token) {
        const waiverRes = await fetch("/api/resident-portal/fine-waivers", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (waiverRes.ok) {
          const wData = await waiverRes.json();
          residentWaivers = wData.requests || residentWaivers;
        }
      }
    } catch {
      // non-blocking
    }
    setWaiverRequests(residentWaivers);

    const payments = (portalResult.data.payments ?? []) as Payment[];
    const verifiedByBill = new Map<string, number>();
    const pendingByBill = new Map<string, number>();

    for (const payment of payments) {
      const isVerified = normalized(payment.payment_status) === "verified";
      const isPending = normalized(payment.payment_status) === "pending";
      if (!isVerified && !isPending) continue;

      const targetMap = isVerified ? verifiedByBill : pendingByBill;
      const allocs = paymentBillAmounts(
        payment,
        Array.isArray(payment.allocations) ? payment.allocations : [],
      );

      for (const allocation of allocs) {
        if (!allocation.bill_id) continue;
        targetMap.set(
          allocation.bill_id,
          roundMoney((targetMap.get(allocation.bill_id) ?? 0) + Number(allocation.amount || 0)),
        );
      }
    }

    let followupsData: Array<Record<string, unknown>> = [];
    try {
      const followupsResult = await supabase.rpc("payment_followup_data");
      if (Array.isArray(followupsResult.data)) {
        followupsData = followupsResult.data;
      }
    } catch {
      // non-blocking
    }

    const followupsByBill = new Map<
      string,
      {
        remaining_payment_date: string | null;
        remaining_payment_amount: number | null;
        remaining_payment_note: string | null;
        remaining_payment_status: string | null;
      }
    >();

    for (const item of followupsData) {
      const billId = String(item.bill_id || "");
      if (!billId) continue;
      if (Number(item.pending || 0) > 0 && !(pendingByBill.get(billId) ?? 0)) {
        pendingByBill.set(billId, Number(item.pending));
      }
      if (Number(item.verified || 0) > 0 && !(verifiedByBill.get(billId) ?? 0)) {
        verifiedByBill.set(billId, Number(item.verified));
      }
      const followupsList = Array.isArray(item.followups) ? item.followups : [];
      const commitment =
        followupsList.find(
          (f: Record<string, unknown>) => f.kind === "commitment" && f.status !== "Resolved",
        ) ||
        followupsList.find((f: Record<string, unknown>) => f.kind === "commitment") ||
        followupsList[0];

      if (commitment) {
        followupsByBill.set(billId, {
          remaining_payment_date: commitment.due_date ? String(commitment.due_date) : null,
          remaining_payment_amount: commitment.amount ? Number(commitment.amount) : null,
          remaining_payment_note: commitment.note ? String(commitment.note) : null,
          remaining_payment_status: commitment.status ? String(commitment.status) : null,
        });
      }
    }

    const admissionId = portalResult.data.admission?.id
      ? String(portalResult.data.admission.id)
      : null;
    setCurrentAdmissionId(admissionId);

    const calculatedBills = (portalResult.data.bills as Bill[])
      .filter((bill) => !["draft", "pending approval"].includes(normalized(bill.bill_status)))
      .map((bill) => {
        const paid = verifiedByBill.get(bill.id) ?? 0;
        const pending = pendingByBill.get(bill.id) ?? 0;
        const total = Number(bill.total_amount || 0);
        const balance = Math.max(roundMoney(total - paid), 0);
        const cancelled = normalized(bill.bill_status) === "cancelled";
        const followup = followupsByBill.get(bill.id);
        const effectiveDue =
          balance > 0 && followup?.remaining_payment_date
            ? followup.remaining_payment_date
            : bill.due_date;

        let computedStatus: BillStatus;
        if (cancelled) {
          computedStatus = "Cancelled";
        } else if (total > 0 && balance === 0) {
          computedStatus = "Paid";
        } else if (paid > 0 && balance > 0) {
          computedStatus = "Partially Paid";
        } else if (pending > 0 && pending < total) {
          computedStatus = "Partially Paid";
        } else {
          computedStatus = deriveBillStatus(total, paid, effectiveDue, bill.bill_status);
        }

        const fine = calculateBillFineSummary(bill, balance, residentWaivers);
        const matchingWaiver = residentWaivers.find((w) => w.bill_id === bill.id);

        return {
          ...bill,
          paid_amount: paid,
          pending_amount: pending,
          balance_amount: balance,
          bill_status: computedStatus,
          remaining_payment_date: followup?.remaining_payment_date ?? null,
          remaining_payment_amount: followup?.remaining_payment_amount ?? null,
          remaining_payment_note: followup?.remaining_payment_note ?? null,
          remaining_payment_status: followup?.remaining_payment_status ?? null,
          accrued_fine: fine.accruedFine,
          payable_fine: fine.payableFine,
          overdue_days: fine.overdueDays,
          waiver_request: matchingWaiver,
        } as Bill;
      });

    setResident(portalResult.data.resident);
    setBills(calculatedBills);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadBills(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadBills]);

  function openWaiverModal(bill: Bill) {
    setRequestingWaiverBill(bill);
    setWaiverType("FULL");
    setPartialAmount(String(Math.round(bill.accrued_fine / 2)));
    setWaiverReason("");
    setWaiverErrorMsg(null);
    setWaiverSuccessMsg(null);
  }

  function closeWaiverModal() {
    if (submittingWaiver) return;
    setRequestingWaiverBill(null);
    setWaiverReason("");
    setPartialAmount("");
  }

  async function handleSubmitWaiver(e: React.FormEvent) {
    e.preventDefault();
    if (!requestingWaiverBill) return;

    const fineAmount = requestingWaiverBill.accrued_fine;
    if (fineAmount <= 0) {
      setWaiverErrorMsg("There is no fine on this bill to waive.");
      return;
    }

    if (!waiverReason.trim()) {
      setWaiverErrorMsg("Please explain why you are requesting a fine waiver.");
      return;
    }

    let reqAmount = fineAmount;
    if (waiverType === "PARTIAL") {
      reqAmount = Number(partialAmount);
      if (!Number.isFinite(reqAmount) || reqAmount <= 0) {
        setWaiverErrorMsg("Please enter a valid partial waiver amount greater than 0.");
        return;
      }
      if (reqAmount > fineAmount) {
        setWaiverErrorMsg(`Partial waiver cannot exceed the total fine of Rs ${fineAmount}.`);
        return;
      }
    }

    setSubmittingWaiver(true);
    setWaiverErrorMsg(null);
    setWaiverSuccessMsg(null);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error("Please sign in again to submit your waiver request.");

      const res = await fetch("/api/resident-portal/fine-waivers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          billId: requestingWaiverBill.id,
          fineAmount,
          requestedAmount: reqAmount,
          reason: waiverReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit waiver request.");
      }

      setWaiverSuccessMsg("Your fine waiver request has been sent to administration for review.");
      closeWaiverModal();
      await loadBills();
    } catch (err: unknown) {
      setWaiverErrorMsg(err instanceof Error ? err.message : "Failed to submit fine waiver request.");
    } finally {
      setSubmittingWaiver(false);
    }
  }

  // Scope current bills to active admission (matches Dashboard & Payments 100%)
  const currentAdmissionBills = useMemo(
    () =>
      currentAdmissionId
        ? bills.filter((bill) => String(bill.admission_id ?? "") === currentAdmissionId)
        : bills,
    [bills, currentAdmissionId],
  );

  const previousAdmissionBills = useMemo(
    () =>
      currentAdmissionId
        ? bills.filter((bill) => String(bill.admission_id ?? "") !== currentAdmissionId)
        : [],
    [bills, currentAdmissionId],
  );

  const billTotals = useMemo(() => {
    const activeBills = currentAdmissionBills.filter(
      (b) => normalized(b.bill_status) !== "cancelled",
    );
    const billsBalance = roundMoney(
      activeBills.reduce((sum, b) => sum + Number(b.balance_amount || 0), 0),
    );
    const finesPayable = roundMoney(
      activeBills.reduce((sum, b) => sum + Number(b.payable_fine || 0), 0),
    );
    return {
      billsBalance,
      finesPayable,
      totalPayableWithFines: roundMoney(billsBalance + finesPayable),
    };
  }, [currentAdmissionBills]);

  const filteredBills = useMemo(() => {
    const query = search.trim().toLowerCase();
    return currentAdmissionBills.filter((bill) => {
      const isPartiallyPaid =
        bill.bill_status === "Partially Paid" ||
        (Number(bill.paid_amount) > 0 && Number(bill.balance_amount) > 0) ||
        (Number(bill.pending_amount) > 0 && Number(bill.pending_amount) < Number(bill.total_amount)) ||
        (Boolean(bill.remaining_payment_date) && Number(bill.balance_amount) > 0);

      const isCompletelyPaid =
        bill.bill_status === "Paid" ||
        (Number(bill.balance_amount) <= 0 && Number(bill.total_amount) > 0) ||
        (Number(bill.paid_amount) >= Number(bill.total_amount) && Number(bill.total_amount) > 0);

      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Partially Paid"
          ? isPartiallyPaid
          : statusFilter === "Paid"
            ? isCompletelyPaid
            : bill.bill_status === statusFilter);

      const matchesSearch =
        !query ||
        bill.bill_number.toLowerCase().includes(query) ||
        formatShortBillRef(bill.bill_number).toLowerCase().includes(query) ||
        formatReadableBillTitle(bill).toLowerCase().includes(query) ||
        formatMonthYear(bill.billing_month).toLowerCase().includes(query) ||
        (bill.remaining_payment_note ?? "").toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [currentAdmissionBills, search, statusFilter]);

  function openBill(billId: string, print = false) {
    const found = bills.find((b) => b.id === billId);
    if (!found) {
      setError("This bill could not be opened. Please refresh and try again.");
      return;
    }
    setSelectedBill(found);
    if (print) window.setTimeout(() => window.print(), 100);
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <ResidentPageHeader
          title="My Bills & Late Fines"
          description={
            resident
              ? `Monthly bills and fines for ${resident.full_name ?? "Resident"}. Overdue rent carries a Rs 300/day late fine.`
              : "Review your monthly rent bills, utility charges, and late fines."
          }
          actions={
            <Link
              href="/resident-portal/payments"
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-2xs transition hover:bg-indigo-700"
            >
              Pay Fee / Upload Receipt
            </Link>
          }
        />

        {waiverSuccessMsg && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            <span>✓ {waiverSuccessMsg}</span>
            <button
              type="button"
              onClick={() => setWaiverSuccessMsg(null)}
              className="text-xs text-emerald-700 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <section className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 print:hidden">
            {error}
          </section>
        )}

        {/* Summary Strip */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden">
          {loading ? (
            [1, 2, 3].map((k) => (
              <div key={k} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Bills Outstanding
                </p>
                <p className="mt-1 text-2xl font-black text-slate-900">
                  {money(billTotals.billsBalance)}
                </p>
              </div>
              <div
                className={`rounded-2xl border p-4 shadow-2xs ${
                  billTotals.finesPayable > 0
                    ? "border-red-200 bg-red-50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Late Fines Due
                </p>
                <p
                  className={`mt-1 text-2xl font-black ${
                    billTotals.finesPayable > 0 ? "text-red-700" : "text-slate-900"
                  }`}
                >
                  {money(billTotals.finesPayable)}
                </p>
              </div>
              <div
                className={`rounded-2xl border p-4 shadow-2xs ${
                  billTotals.totalPayableWithFines > 0
                    ? "border-indigo-200 bg-indigo-50/70"
                    : "border-emerald-200 bg-emerald-50"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Total Payable Now
                </p>
                <p
                  className={`mt-1 text-2xl font-black ${
                    billTotals.totalPayableWithFines > 0 ? "text-indigo-900" : "text-emerald-700"
                  }`}
                >
                  {money(billTotals.totalPayableWithFines)}
                </p>
              </div>
            </>
          )}
        </section>

        {/* Tab Navigation */}
        <div className="flex gap-2 border-b border-slate-200 print:hidden">
          <button
            type="button"
            onClick={() => setActiveTab("bills")}
            className={`min-h-[44px] border-b-2 px-4 text-sm font-bold transition ${
              activeTab === "bills"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            My Bills ({currentAdmissionBills.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("waivers")}
            className={`flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-bold transition ${
              activeTab === "waivers"
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Fine Waiver Requests
            {waiverRequests.length > 0 && (
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700">
                {waiverRequests.length}
              </span>
            )}
          </button>
        </div>

        {/* TAB 1: MY BILLS */}
        {activeTab === "bills" && (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs sm:rounded-3xl print:hidden">
            <div className="grid gap-3 border-b border-slate-200 p-4 sm:p-5 md:grid-cols-[1fr_200px_auto]">
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className={inputClass}
                placeholder="Search month or bill (e.g. December)"
              />
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className={inputClass}
              >
                {["All", "Pending", "Partially Paid", "Paid", "Overdue", "Cancelled"].map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadBills()}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Refresh
              </button>
            </div>

            {/* Mobile Bill Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {loading ? (
                <p className="px-4 py-12 text-center text-sm text-slate-500">Loading your bills...</p>
              ) : filteredBills.length === 0 ? (
                <p className="px-4 py-12 text-center text-sm text-slate-500">No bills found.</p>
              ) : (
                filteredBills.map((bill) => {
                  const isSettled = Number(bill.balance_amount) <= 0 && Number(bill.total_amount) > 0;
                  const totalWithFine = roundMoney(Number(bill.total_amount || 0) + Number(bill.payable_fine || 0));
                  const outstandingWithFine = roundMoney(Number(bill.balance_amount || 0) + Number(bill.payable_fine || 0));

                  return (
                    <article key={bill.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">
                            {formatReadableBillTitle(bill)}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Ref: {formatShortBillRef(bill.bill_number)} · Due {formatShortDate(bill.due_date)}
                          </p>
                          {bill.remaining_payment_date && (
                            <p className={`mt-1 text-xs font-semibold ${isSettled ? "text-emerald-700" : "text-indigo-700"}`}>
                              {isSettled
                                ? `Settled (${formatShortDate(bill.remaining_payment_date)})`
                                : `Remaining Due: ${formatShortDate(bill.remaining_payment_date)}`}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            isSettled ? "bg-emerald-100 text-emerald-800" : statusClass(bill.bill_status)
                          }`}
                        >
                          {isSettled ? "Paid" : bill.bill_status}
                        </span>
                      </div>

                      {bill.accrued_fine > 0 && Number(bill.balance_amount) > 0 && (
                        <div className="space-y-1 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-red-800">
                              Late Fine ({bill.overdue_days}d @ Rs 300/day)
                            </span>
                            <span className="font-bold text-red-900">{money(bill.payable_fine)}</span>
                          </div>
                          {bill.waiver_request && (
                            <div className="flex items-center justify-between border-t border-red-200 pt-1">
                              <span className="text-slate-600">Waiver Status:</span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${waiverBadgeClass(
                                  bill.waiver_request.status,
                                )}`}
                              >
                                {bill.waiver_request.status}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-xs">
                        <div>
                          <p className="text-slate-500">Total</p>
                          <p className="mt-1 font-bold text-slate-900">{money(totalWithFine)}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Paid</p>
                          <p className="mt-1 font-bold text-emerald-700">{money(bill.paid_amount)}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Balance Due</p>
                          <p className={`mt-1 font-bold ${outstandingWithFine <= 0 ? "text-emerald-700" : "text-red-700"}`}>
                            {money(outstandingWithFine)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                        <button
                          type="button"
                          onClick={() => openBill(bill.id)}
                          className="min-h-[40px] rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => openBill(bill.id, true)}
                          className="min-h-[40px] rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          Print Voucher
                        </button>
                        {!isSettled && normalized(bill.bill_status) !== "cancelled" && (
                          <Link
                            href="/resident-portal/payments"
                            className="col-span-2 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                          >
                            Pay This Bill
                          </Link>
                        )}
                        {bill.accrued_fine > 0 &&
                          Number(bill.balance_amount) > 0 &&
                          bill.waiver_request?.status !== "Pending" &&
                          bill.waiver_request?.status !== "Approved" && (
                            <button
                              type="button"
                              onClick={() => openWaiverModal(bill)}
                              className="col-span-2 min-h-[40px] rounded-xl border border-purple-300 bg-purple-50 px-3 py-2 text-xs font-bold text-purple-700 hover:bg-purple-100"
                            >
                              Request Fine Waiver
                            </button>
                          )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop Clean Table (Fits 1280px cleanly with zero horizontal cutoff) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-slate-200 text-left">
                <thead className="bg-slate-50">
                  <tr>
                    {[
                      "Bill & Month",
                      "Due Date",
                      "Rent",
                      "Utilities & Other",
                      "Late Fine",
                      "Total",
                      "Paid",
                      "Balance",
                      "Status",
                      "Actions",
                    ].map((heading) => (
                      <th
                        key={heading}
                        className="px-3.5 py-3 text-xs font-bold uppercase tracking-wider text-slate-500"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-12 text-center text-sm text-slate-500">
                        Loading your bills...
                      </td>
                    </tr>
                  ) : filteredBills.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-12 text-center text-sm text-slate-500">
                        No bills found.
                      </td>
                    </tr>
                  ) : (
                    filteredBills.map((bill) => {
                      const totalWithFine = roundMoney(
                        Number(bill.total_amount || 0) + Number(bill.payable_fine || 0),
                      );
                      const outstandingWithFine = roundMoney(
                        Number(bill.balance_amount || 0) + Number(bill.payable_fine || 0),
                      );
                      const extrasNet = roundMoney(
                        Number(bill.electricity_amount || 0) +
                          Number(bill.ac_amount || 0) +
                          Number(bill.other_amount || 0) -
                          Number(bill.discount_amount || 0),
                      );
                      const isSettled = Number(bill.balance_amount) <= 0 && Number(bill.total_amount) > 0;

                      return (
                        <tr key={bill.id} className="transition hover:bg-slate-50/70">
                          <td className="px-3.5 py-3.5">
                            <p className="text-sm font-bold text-slate-900">
                              {formatReadableBillTitle(bill)}
                            </p>
                            <p className="text-[11px] font-medium text-slate-500" title={bill.bill_number}>
                              {formatShortBillRef(bill.bill_number)}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm text-slate-700">
                            {formatShortDate(bill.due_date)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm text-slate-800">
                            {money(bill.rent_amount)}
                          </td>
                          <td className="px-3.5 py-3.5 text-sm text-slate-800">
                            <span>{money(extrasNet)}</span>
                            {(Number(bill.electricity_amount) > 0 ||
                              Number(bill.ac_amount) > 0 ||
                              Number(bill.other_amount) > 0 ||
                              Number(bill.discount_amount) > 0) && (
                              <p className="text-[10px] text-slate-500">
                                {[
                                  Number(bill.electricity_amount) > 0 ? `Elec ${money(bill.electricity_amount)}` : "",
                                  Number(bill.ac_amount) > 0 ? `AC ${money(bill.ac_amount)}` : "",
                                  Number(bill.other_amount) > 0 ? `Other ${money(bill.other_amount)}` : "",
                                  Number(bill.discount_amount) > 0 ? `Disc -${money(bill.discount_amount)}` : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm">
                            {bill.accrued_fine > 0 && Number(bill.balance_amount) > 0 ? (
                              <div className="flex flex-col gap-0.5">
                                <span
                                  className={`font-bold ${
                                    bill.payable_fine > 0 ? "text-red-600" : "text-emerald-700"
                                  }`}
                                >
                                  {money(bill.payable_fine)}
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {bill.overdue_days}d @ Rs 300
                                </span>
                                {bill.waiver_request && (
                                  <span
                                    className={`inline-flex w-fit rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${waiverBadgeClass(
                                      bill.waiver_request.status,
                                    )}`}
                                  >
                                    {bill.waiver_request.status === "Approved"
                                      ? "✓ Waived"
                                      : bill.waiver_request.status === "Partially Approved"
                                        ? `Waived ${money(bill.waiver_request.waived_amount)}`
                                        : bill.waiver_request.status}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm font-semibold text-slate-900">
                            {money(totalWithFine)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm text-emerald-700">
                            {money(bill.paid_amount)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5 text-sm font-bold">
                            {isSettled ? (
                              <span className="text-emerald-700">✓ Settled</span>
                            ) : (
                              <span className="text-red-700">{money(outstandingWithFine)}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3.5">
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                                isSettled ? "bg-emerald-100 text-emerald-800" : statusClass(bill.bill_status)
                              }`}
                            >
                              {isSettled ? "Paid" : bill.bill_status}
                            </span>
                          </td>
                          <td className="px-3.5 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openBill(bill.id)}
                                className="rounded-lg border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => openBill(bill.id, true)}
                                className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                              >
                                Print
                              </button>
                              {bill.accrued_fine > 0 &&
                                Number(bill.balance_amount) > 0 &&
                                bill.waiver_request?.status !== "Pending" &&
                                bill.waiver_request?.status !== "Approved" && (
                                  <button
                                    type="button"
                                    onClick={() => openWaiverModal(bill)}
                                    className="whitespace-nowrap rounded-lg border border-purple-300 bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100"
                                  >
                                    Request Waiver
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Collapsible Previous Admission Bills if any exist */}
        {activeTab === "bills" && previousAdmissionBills.length > 0 && (
          <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs print:hidden">
            <summary className="cursor-pointer text-sm font-bold text-slate-700">
              Previous Stay / Past Admission Bills ({previousAdmissionBills.length})
            </summary>
            <div className="mt-3 space-y-2">
              {previousAdmissionBills.map((bill) => (
                <div
                  key={bill.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-800">{formatReadableBillTitle(bill)}</p>
                    <p className="text-slate-500">
                      {formatShortBillRef(bill.bill_number)} · Total {money(bill.total_amount)} · Paid{" "}
                      {money(bill.paid_amount)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 font-bold ${statusClass(bill.bill_status)}`}>
                    {bill.bill_status}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}

        {/* TAB 2: FINE WAIVER REQUESTS */}
        {activeTab === "waivers" && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 sm:text-xl">Fine Waiver Requests</h2>
                <p className="text-xs text-slate-500">
                  Track fine waiver requests reviewed by hostel administration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadBills()}
                className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ↻ Refresh Status
              </button>
            </div>

            {waiverRequests.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                You have not submitted any fine waiver requests yet. Overdue bills with an active fine
                show a &ldquo;Request Waiver&rdquo; button.
              </div>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {waiverRequests.map((req) => (
                    <article key={req.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {formatMonthYear(req.billing_month || "")}
                          </p>
                          <p className="text-slate-500">{formatShortBillRef(req.bill_number)}</p>
                        </div>
                        <span className={`rounded-full border px-2.5 py-0.5 font-bold ${waiverBadgeClass(req.status)}`}>
                          {req.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-2.5">
                        <div>
                          <p className="text-slate-500">Fine Amount</p>
                          <p className="font-bold text-red-700">{money(req.fine_amount)}</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Requested Waiver</p>
                          <p className="font-bold text-indigo-700">{money(req.requested_amount)}</p>
                        </div>
                      </div>
                      <p className="italic text-slate-700">&ldquo;{req.reason}&rdquo;</p>
                      {req.admin_notes && (
                        <p className="rounded-lg bg-white p-2 text-slate-700">
                          <strong>Admin Note:</strong> {req.admin_notes}
                        </p>
                      )}
                    </article>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Bill</th>
                        <th className="px-4 py-3">Fine</th>
                        <th className="px-4 py-3">Requested</th>
                        <th className="px-4 py-3">My Reason</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Admin Notes</th>
                        <th className="px-4 py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {waiverRequests.map((req) => (
                        <tr key={req.id} className="transition hover:bg-slate-50/70">
                          <td className="px-4 py-3.5 font-medium">
                            <p className="font-semibold text-slate-900">
                              {formatMonthYear(req.billing_month || "")}
                            </p>
                            <p className="text-xs text-slate-500">{formatShortBillRef(req.bill_number)}</p>
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-red-700">{money(req.fine_amount)}</td>
                          <td className="px-4 py-3.5 font-semibold text-indigo-700">{money(req.requested_amount)}</td>
                          <td className="max-w-xs px-4 py-3.5 text-xs italic text-slate-700">
                            &ldquo;{req.reason}&rdquo;
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${waiverBadgeClass(req.status)}`}>
                              {req.status}
                            </span>
                          </td>
                          <td className="max-w-xs px-4 py-3.5 text-xs text-slate-700">
                            {req.admin_notes || (req.status === "Pending" ? "Pending review" : "No notes")}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">
                            {formatShortDate(req.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* Selected Bill Voucher Detail */}
        {selectedBill && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:rounded-3xl sm:p-6 print:border-0 print:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/logo.jpg"
                  alt="Al Riwaaq Girls Hostel logo"
                  className="h-14 w-14 shrink-0 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/55"
                />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0E432C]">
                    Al Riwaaq Girls Hostel Voucher
                  </p>
                  <h2 className="mt-1 text-xl font-bold sm:text-2xl">
                    {formatReadableBillTitle(selectedBill)}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Ref: {selectedBill.bill_number} · Due {formatShortDate(selectedBill.due_date)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  Print Voucher
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBill(null)}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Monthly Rent", selectedBill.rent_amount],
                ["Electricity", selectedBill.electricity_amount],
                ["AC Charges", selectedBill.ac_amount],
                ["Other Charges", selectedBill.other_amount],
                ["Discount", -selectedBill.discount_amount],
                [
                  selectedBill.accrued_fine > 0
                    ? `Late Fine (${selectedBill.overdue_days}d @ Rs 300)`
                    : "Late Fine",
                  selectedBill.payable_fine,
                ],
                [
                  selectedBill.payable_fine > 0 ? "Total (Incl. Fine)" : "Total",
                  roundMoney(Number(selectedBill.total_amount || 0) + Number(selectedBill.payable_fine || 0)),
                ],
                ["Verified Paid", selectedBill.paid_amount],
                [
                  selectedBill.payable_fine > 0 ? "Balance (Incl. Fine)" : "Balance Due",
                  roundMoney(Number(selectedBill.balance_amount || 0) + Number(selectedBill.payable_fine || 0)),
                ],
              ].map(([label, value]) => {
                const isFineOrOutstanding =
                  String(label).startsWith("Late Fine") || String(label).startsWith("Balance");
                const numericVal = Number(value || 0);
                return (
                  <article
                    key={String(label)}
                    className={`rounded-2xl p-3.5 ${
                      isFineOrOutstanding && numericVal > 0
                        ? "border border-red-200 bg-red-50/70"
                        : "bg-slate-50"
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase text-slate-500">{label}</p>
                    <p className={`mt-1.5 font-bold ${isFineOrOutstanding && numericVal > 0 ? "text-red-700" : ""}`}>
                      {money(value)}
                    </p>
                  </article>
                );
              })}
            </div>

            {selectedBill.notes && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Charge Description / Notes
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{selectedBill.notes}</p>
              </div>
            )}
          </section>
        )}

        {/* Waiver Request Modal */}
        {requestingWaiverBill && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4">
            <div className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
              <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Request Fine Waiver</h3>
                  <p className="text-xs text-slate-500">
                    {formatReadableBillTitle(requestingWaiverBill)} · {formatShortBillRef(requestingWaiverBill.bill_number)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeWaiverModal}
                  disabled={submittingWaiver}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  ✕
                </button>
              </div>

              {waiverErrorMsg && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  ✕ {waiverErrorMsg}
                </div>
              )}

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Due Date:</span>
                  <span className="font-semibold text-slate-800">{formatShortDate(requestingWaiverBill.due_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Overdue Days:</span>
                  <span className="font-bold text-slate-800">{requestingWaiverBill.overdue_days} days</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                  <span className="font-bold text-slate-700">Total Accrued Fine:</span>
                  <span className="font-bold text-red-700">{money(requestingWaiverBill.accrued_fine)}</span>
                </div>
              </div>

              <form onSubmit={handleSubmitWaiver} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Waiver Request Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setWaiverType("FULL")}
                      className={`min-h-[54px] rounded-xl border p-3 text-left transition ${
                        waiverType === "FULL"
                          ? "border-indigo-600 bg-indigo-50/60 font-bold text-indigo-900 ring-2 ring-indigo-200"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <p className="text-xs font-bold">Full Waiver (100%)</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        All {money(requestingWaiverBill.accrued_fine)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaiverType("PARTIAL")}
                      className={`min-h-[54px] rounded-xl border p-3 text-left transition ${
                        waiverType === "PARTIAL"
                          ? "border-indigo-600 bg-indigo-50/60 font-bold text-indigo-900 ring-2 ring-indigo-200"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <p className="text-xs font-bold">Partial Waiver</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">Custom amount</p>
                    </button>
                  </div>
                </div>

                {waiverType === "PARTIAL" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Requested Waiver Amount (PKR) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      max={requestingWaiverBill.accrued_fine}
                      step="1"
                      value={partialAmount}
                      onChange={(e) => setPartialAmount(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Reason for Late Payment *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={waiverReason}
                    onChange={(e) => setWaiverReason(e.target.value)}
                    placeholder="Please explain why payment was delayed..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  />
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeWaiverModal}
                    disabled={submittingWaiver}
                    className="min-h-[42px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingWaiver}
                    className="min-h-[42px] rounded-xl bg-purple-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-purple-700 disabled:opacity-50"
                  >
                    {submittingWaiver ? "Submitting..." : "Submit Waiver Request"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
