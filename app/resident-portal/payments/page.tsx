"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import PaymentFollowups from "@/components/payments/PaymentFollowups";
import HistoricalEvidence from "@/components/payments/HistoricalEvidence";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import { paymentBillAmounts } from "@/lib/paymentAllocations";
import {
  buildResidentFinancialSummary,
  calculateBillFineSummary,
  type FineWaiverSummary,
} from "@/lib/residentFinancialSummary";
import { supabase } from "@/lib/supabase";
import {
  resolveAuthenticatedResident,
  type AuthenticatedResident,
} from "@/lib/residentPortalAuth";
import { loadResidentPortalData } from "@/lib/residentPortalData";
import { deriveBillStatus, roundMoney } from "@/lib/financials";
import {
  allocatedPaymentLabel,
  securityDepositAdmissionId,
  receiptPaymentMethod,
  residentReceiptNotes,
} from "@/lib/paymentReceiptPurpose";
import {
  formatMoneyPKR,
  formatReadableBillTitle,
  formatShortBillRef,
  formatShortDate,
} from "@/lib/residentPortalLabels";

type GenericRow = Record<string, unknown>;

type Bill = {
  admission_id: string;
  rent_amount: number;
  electricity_amount: number;
  ac_amount: number;
  other_amount: number;
  discount_amount: number;
  id: string;
  resident_id: string;
  bill_number: string;
  billing_month: string;
  due_date: string;
  total_amount: number;
  bill_status: string;
  bill_type?: string;
  notes?: string | null;
  paid: number;
  outstanding: number;
  displayStatus: string;
};

type Payment = {
  id: string;
  bill_id: string | null;
  resident_id: string;
  payment_number: string | null;
  payment_date: string;
  amount: number;
  payment_method: string;
  reference_number: string | null;
  payment_status: string;
  verified: boolean;
  notes: string | null;
  created_at: string;
  allocations?: Array<{ bill_id: string; amount: number }>;
};

type Receipt = {
  payment_id: string | null;
  id: string;
  bill_id: string | null;
  resident_id: string;
  amount: number;
  reference_number: string | null;
  status: string;
  notes: string | null;
  created_at: string;
};

type CardEntry = {
  id: string;
  title: string;
  subtitle: string;
  amount: string;
  status: string;
  meta: Array<[string, string]>;
  note?: string;
};

function text(value: unknown) {
  return value == null ? "" : String(value);
}

function normalized(value: unknown) {
  return text(value).trim().toLowerCase();
}

function isPayableBill(status: unknown) {
  return !["cancelled", "archived", "draft", "pending approval"].includes(normalized(status));
}

function isSecurityDepositBill(bill: { bill_type?: unknown }) {
  return normalized(bill.bill_type) === "security deposit";
}

function money(value: unknown) {
  return formatMoneyPKR(value);
}

function statusClass(status: string) {
  const value = normalized(status);
  if (value === "verified" || value === "paid") return "bg-emerald-100 text-emerald-700";
  if (value === "rejected" || value === "overdue") return "bg-red-100 text-red-700";
  if (value === "cancelled") return "bg-slate-200 text-slate-700";
  if (value === "partially paid") return "bg-blue-100 text-blue-700";
  return "bg-amber-100 text-amber-700";
}

function firstText(row: GenericRow | undefined, keys: string[]) {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (value !== null && value !== undefined && text(value).trim()) return text(value);
  }
  return "";
}

export default function ResidentPaymentsPage() {
  const [resident, setResident] = useState<AuthenticatedResident | null>(null);
  const [admission, setAdmission] = useState<GenericRow | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [fineWaivers, setFineWaivers] = useState<FineWaiverSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

    const paymentRows = portalResult.data.payments as Payment[];
    const verifiedByBill = new Map<string, number>();
    for (const payment of paymentRows) {
      if (normalized(payment.payment_status) !== "verified") continue;
      for (const allocation of paymentBillAmounts(payment, payment.allocations ?? [])) {
        verifiedByBill.set(
          allocation.bill_id,
          roundMoney((verifiedByBill.get(allocation.bill_id) ?? 0) + Number(allocation.amount || 0)),
        );
      }
    }

    const calculatedBills = portalResult.data.bills
      .filter((row) => !["draft", "pending approval"].includes(normalized(row.bill_status)))
      .map((row) => {
        const id = text(row.id);
        const paid = verifiedByBill.get(id) ?? 0;
        const total = Number(row.total_amount || 0);
        const cancelled = normalized(row.bill_status) === "cancelled";
        return {
          ...row,
          id,
          resident_id: text(row.resident_id),
          bill_number: firstText(row, ["bill_number"]) || "Bill",
          billing_month: firstText(row, ["billing_month"]),
          due_date: firstText(row, ["due_date"]),
          total_amount: total,
          bill_status: firstText(row, ["bill_status"]),
          bill_type: firstText(row, ["bill_type"]),
          notes: firstText(row, ["notes"]) || null,
          paid,
          outstanding: Math.max(roundMoney(total - paid), 0),
          displayStatus: cancelled
            ? "Cancelled"
            : deriveBillStatus(
                total,
                paid,
                firstText(row, ["due_date"]),
                firstText(row, ["bill_status"]),
              ),
        } as Bill;
      });

    setResident(portalResult.data.resident);
    setAdmission(portalResult.data.admission);
    setBills(calculatedBills);
    setPayments(paymentRows);
    setReceipts(portalResult.data.receipts as Receipt[]);
    setFineWaivers(portalResult.data.fineWaivers ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadData]);

  const currentBills = useMemo(
    () =>
      admission?.id
        ? bills.filter((bill) => bill.admission_id === admission.id)
        : bills,
    [bills, admission],
  );

  const regularBills = useMemo(
    () => currentBills.filter((bill) => !isSecurityDepositBill(bill)),
    [currentBills],
  );

  const financial = useMemo(
    () =>
      buildResidentFinancialSummary({
        admission,
        room: null,
        bed: null,
        bills,
        payments,
        fineWaivers,
      }),
    [admission, bills, fineWaivers, payments],
  );

  const depositOutstanding = financial.depositBalance;

  const pendingAmount = useMemo(() => {
    const pendingReceiptsAmt = receipts
      .filter((receipt) => normalized(receipt.status) === "pending verification")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const pendingPaymentsAmt = payments
      .filter(
        (payment) =>
          normalized(payment.payment_status) === "pending" &&
          !receipts.some(
            (r) => r.payment_id === payment.id && normalized(r.status) === "pending verification",
          ),
      )
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return roundMoney(pendingReceiptsAmt + pendingPaymentsAmt);
  }, [payments, receipts]);

  const summary = {
    outstanding: financial.totalOutstanding,
    pendingBills: regularBills.filter((bill) => isPayableBill(bill.bill_status) && bill.outstanding > 0).length,
    overdueBills: regularBills.filter((bill) => bill.displayStatus === "Overdue").length,
    verifiedPayments: financial.appliedPayments,
  };

  const billRows = useMemo(() => {
    return currentBills.map((bill) => {
      const fine = calculateBillFineSummary(bill, bill.outstanding, fineWaivers);
      const totalWithFine = roundMoney(bill.total_amount + fine.payableFine);
      const outstandingWithFine = roundMoney(bill.outstanding + fine.payableFine);
      return {
        bill,
        fine,
        totalWithFine,
        outstandingWithFine,
      };
    });
  }, [currentBills, fineWaivers]);

  const paymentHistoryEntries = useMemo(() => {
    const entries: { id: string; sortDate: string; row: ReactNode[]; card: CardEntry }[] = [];

    for (const payment of payments) {
      if (normalized(payment.payment_status) === "cancelled") continue;
      const bill = bills.find((item) => item.id === payment.bill_id);
      const isDeposit = bill && isSecurityDepositBill(bill);
      const isPending = normalized(payment.payment_status) === "pending";
      const purpose = isDeposit
        ? `Security Deposit (${formatShortBillRef(bill.bill_number)})`
        : payment.notes?.match(/^Payment purpose:[ \t]*(.+)$/im)?.[1] ||
          allocatedPaymentLabel(payment.allocations ?? [], bills) ||
          (bill ? formatReadableBillTitle(bill) : "Account Payment");
      const statusText = isPending ? "Pending Verification" : payment.payment_status;
      const dateStr = payment.payment_date || payment.created_at?.slice(0, 10) || "";

      entries.push({
        id: `payment-${payment.id}`,
        sortDate: payment.payment_date || payment.created_at,
        row: [
          payment.payment_number ? formatShortBillRef(payment.payment_number) : "—",
          purpose,
          formatShortDate(dateStr),
          money(payment.amount),
          payment.payment_method || "Payment Method",
          payment.reference_number ?? "—",
          <Status key="status" value={statusText} />,
        ],
        card: {
          id: `payment-${payment.id}`,
          title: purpose,
          subtitle: `${formatShortDate(dateStr)} · ${payment.payment_method || "Payment"}`,
          amount: money(payment.amount),
          status: statusText,
          meta: [
            ["Reference", payment.reference_number || "—"],
            ["Receipt No.", payment.payment_number ? formatShortBillRef(payment.payment_number) : "—"],
          ],
          note: payment.notes || undefined,
        },
      });
    }

    for (const receipt of receipts) {
      if (receipt.payment_id && payments.some((payment) => payment.id === receipt.payment_id)) continue;
      if (normalized(receipt.status) === "cancelled") continue;
      const bill = bills.find((item) => item.id === receipt.bill_id);
      const isDeposit =
        (!receipt.bill_id && securityDepositAdmissionId(receipt.notes) === admission?.id) ||
        (bill && isSecurityDepositBill(bill));
      const purpose = isDeposit
        ? "Security Deposit"
        : receipt.notes?.match(/^Payment purpose:[ \t]*(.+)$/im)?.[1] ||
          (bill ? formatReadableBillTitle(bill) : "Receipt Submission");
      const method = receiptPaymentMethod(receipt.notes) || "Payment Method";
      const note = residentReceiptNotes(receipt.notes);

      entries.push({
        id: `receipt-${receipt.id}`,
        sortDate: receipt.created_at,
        row: [
          "—",
          purpose,
          formatShortDate(receipt.created_at),
          money(receipt.amount),
          method,
          receipt.reference_number ?? "—",
          <Status key="status" value={receipt.status} />,
        ],
        card: {
          id: `receipt-${receipt.id}`,
          title: purpose,
          subtitle: `${formatShortDate(receipt.created_at)} · ${method}`,
          amount: money(receipt.amount),
          status: receipt.status,
          meta: [["Reference", receipt.reference_number || "—"]],
          note: note || undefined,
        },
      });
    }

    return entries.sort((left, right) => {
      const dateDifference = new Date(right.sortDate).getTime() - new Date(left.sortDate).getTime();
      return dateDifference || right.id.localeCompare(left.id);
    });
  }, [admission, bills, payments, receipts]);

  const receiptCardEntries: CardEntry[] = useMemo(() => {
    return receipts.map((receipt) => {
      const bill = bills.find((item) => item.id === receipt.bill_id);
      const depositReceipt =
        (!receipt.bill_id && securityDepositAdmissionId(receipt.notes) === admission?.id) ||
        (bill && isSecurityDepositBill(bill));
      const label = depositReceipt
        ? "Security Deposit"
        : receipt.notes?.match(/^Payment purpose:[ \t]*(.+)$/im)?.[1] ||
          (bill ? formatReadableBillTitle(bill) : "Bill Receipt");
      return {
        id: receipt.id,
        title: label,
        subtitle: `Submitted ${formatShortDate(receipt.created_at)}`,
        amount: money(receipt.amount),
        status: receipt.status,
        meta: [["Reference", receipt.reference_number || "—"]],
        note: residentReceiptNotes(receipt.notes) || undefined,
      };
    });
  }, [admission, bills, receipts]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <ResidentPageHeader
          title="Pay Fee & Receipts"
          description={
            resident
              ? `Submit your payment receipt and track verification status for ${resident.full_name ?? "Resident"}.`
              : "Submit receipts and review verification history."
          }
          actions={
            <Link
              href="/resident-portal/bills"
              className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-100"
            >
              View My Bills &amp; Fines
            </Link>
          }
        />

        {error && (
          <section className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </section>
        )}

        {/* Primary Payment Upload Flow */}
        <PaymentFollowups onSubmitted={loadData} />

        {/* Payment Summary Strip */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6">
          <h2 className="mb-3 text-base font-bold text-slate-900 sm:text-lg">Your Payment Summary</h2>
          {loading ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {[
                  ["Rent Due", money(financial.monthlyRentDue), false],
                  ["Deposit Due", money(depositOutstanding), false],
                  ["Late Fines", money(financial.fineDue), financial.fineDue > 0],
                  ["Total Payable", money(financial.totalPayableWithFines), false],
                  ["Pending Review", money(pendingAmount), false],
                ].map(([label, value, danger]) => (
                  <div key={String(label)} className="rounded-xl bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {label}
                    </p>
                    <p className={`mt-1 text-lg font-black sm:text-xl ${danger ? "text-red-700" : "text-slate-900"}`}>
                      {value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:text-sm">
                <span>Verified Paid: <strong>{money(summary.verifiedPayments)}</strong></span>
                <span>Charges Balance: <strong>{money(summary.outstanding)}</strong></span>
                {financial.fineDue > 0 && (
                  <span className="font-semibold text-red-700">
                    Total incl. fines: {money(financial.totalOutstandingWithFines)}
                  </span>
                )}
              </div>
            </>
          )}
        </section>

        {!loading && financial.fineDue > 0 && (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-2xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold sm:text-base">
                  ⚠️ Late Fines Implemented: {money(financial.fineDue)}
                </p>
                <p className="mt-1 text-xs text-red-700">
                  Rs 300/day overdue fine applies to:{" "}
                  {financial.fineItems
                    .filter((f) => f.amount > 0)
                    .map((f) => `${formatShortBillRef(f.billNumber)} (${f.overdueDays}d: ${money(f.amount)})`)
                    .join(", ")}
                </p>
              </div>
              <Link
                href="/resident-portal/bills?tab=waivers"
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-700"
              >
                Request Fine Waiver
              </Link>
            </div>
          </section>
        )}

        {!loading && pendingAmount > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 shadow-2xs">
            <div className="flex items-center gap-2 font-bold">
              <span className="flex h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
              <span>Pending Receipt Verification: {money(pendingAmount)}</span>
            </div>
            <p className="mt-1 text-xs text-amber-800">
              Your receipt is waiting for staff review. Once verified, your balance updates automatically.
            </p>
          </section>
        )}

        {/* Security Deposit Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6">
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl">Security Deposit</h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Your security deposit obligation and payment status.
          </p>
          <div className="mt-4">
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-500">Loading...</p>
            ) : currentBills.filter((b) => isSecurityDepositBill(b)).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                No security deposit bill on your current admission.
              </div>
            ) : (
              <div className="space-y-3">
                {currentBills
                  .filter((b) => isSecurityDepositBill(b))
                  .map((dep) => (
                    <div
                      key={dep.id}
                      className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          Security Deposit ({formatShortBillRef(dep.bill_number)})
                        </p>
                        <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                          Total: {money(dep.total_amount)} · Paid: {money(dep.paid)} · Balance:{" "}
                          <strong>{money(dep.outstanding)}</strong>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Status value={dep.displayStatus} />
                        {isPayableBill(dep.bill_status) && dep.outstanding > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent("select-payment-obligation", { detail: dep.id }),
                              )
                            }
                            className="min-h-[38px] rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-700"
                          >
                            Select to Pay
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </section>

        {/* Current Admission Bills (Responsive Cards on Mobile + Clean Table on Desktop) */}
        <HistorySection
          id="my-bills"
          title="My Current Bills"
          headers={["Bill & Month", "Due Date", "Total", "Paid", "Balance", "Status"]}
          loading={loading}
          empty="No bills found for your current stay."
          cards={billRows.map(({ bill, fine, totalWithFine, outstandingWithFine }) => ({
            id: bill.id,
            title: formatReadableBillTitle(bill),
            subtitle: `${formatShortBillRef(bill.bill_number)} · Due ${formatShortDate(bill.due_date)}`,
            amount: money(outstandingWithFine),
            status: bill.displayStatus,
            meta: [
              ["Bill Total", money(totalWithFine)],
              ["Paid", money(bill.paid)],
              ...(fine.payableFine > 0 ? [["Late Fine", `${money(fine.payableFine)} (${fine.overdueDays}d)`] as [string, string]] : []),
            ],
            note: bill.notes || undefined,
          }))}
          rows={billRows.map(({ bill, fine, totalWithFine, outstandingWithFine }) => [
            <div key={`b-${bill.id}`}>
              <p className="font-bold text-slate-900">{formatReadableBillTitle(bill)}</p>
              <p className="text-[11px] text-slate-500">{formatShortBillRef(bill.bill_number)}</p>
            </div>,
            formatShortDate(bill.due_date),
            <div key={`tot-${bill.id}`}>
              <span className="font-semibold">{money(totalWithFine)}</span>
              {fine.payableFine > 0 && (
                <p className="text-[10px] text-red-600">Incl. fine {money(fine.payableFine)}</p>
              )}
            </div>,
            money(bill.paid),
            <span
              key={`out-${bill.id}`}
              className={outstandingWithFine > 0 ? "font-bold text-red-700" : "font-semibold text-emerald-700"}
            >
              {money(outstandingWithFine)}
            </span>,
            <Status key="status" value={bill.displayStatus} />,
          ])}
        />

        {/* Payment History */}
        <HistorySection
          id="payment-history"
          title="Payment History"
          headers={["Receipt", "Payment For", "Date", "Amount", "Method", "Reference", "Status"]}
          loading={loading}
          empty="No payment history found."
          cards={paymentHistoryEntries.map((entry) => entry.card)}
          rows={paymentHistoryEntries.map((entry) => entry.row)}
        />

        {/* Uploaded Receipt Submissions */}
        <HistorySection
          id="receipt-history"
          title="Uploaded Receipt History"
          headers={["Date", "Payment For", "Amount", "Reference", "Status", "Notes"]}
          loading={loading}
          empty="No receipt submissions found."
          cards={receiptCardEntries}
          rows={receipts.map((receipt) => {
            const bill = bills.find((item) => item.id === receipt.bill_id);
            const depositReceipt =
              (!receipt.bill_id && securityDepositAdmissionId(receipt.notes) === admission?.id) ||
              (bill && isSecurityDepositBill(bill));
            const label = depositReceipt
              ? "Security Deposit"
              : receipt.notes?.match(/^Payment purpose:[ \t]*(.+)$/im)?.[1] ||
                (bill ? formatReadableBillTitle(bill) : "Bill Receipt");
            return [
              formatShortDate(receipt.created_at),
              label,
              money(receipt.amount),
              receipt.reference_number ?? "—",
              <Status key="status" value={receipt.status} />,
              residentReceiptNotes(receipt.notes) || "—",
            ];
          })}
        />

        <details className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-slate-800">
            Submit Previous / Old Payment Evidence (Optional)
          </summary>
          <div className="mt-4">
            <HistoricalEvidence />
          </div>
        </details>
      </div>
    </main>
  );
}

function Status({ value }: { value: string }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${statusClass(value)}`}>
      {value}
    </span>
  );
}

function HistorySection({
  id,
  title,
  headers,
  rows,
  cards,
  loading,
  empty,
}: {
  id?: string;
  title: string;
  headers: string[];
  rows: ReactNode[][];
  cards: CardEntry[];
  loading: boolean;
  empty: string;
}) {
  return (
    <details
      id={id}
      open
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs sm:rounded-3xl"
    >
      <summary className="cursor-pointer border-b border-slate-100 p-4 text-base font-bold text-slate-900 sm:p-5 sm:text-lg">
        {title}
      </summary>

      {/* Mobile Card List (Zero Horizontal Overflow!) */}
      <div className="divide-y divide-slate-100 md:hidden">
        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Loading...</p>
        ) : cards.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">{empty}</p>
        ) : (
          cards.map((card) => (
            <article key={card.id} className="space-y-2.5 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">{card.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{card.subtitle}</p>
                </div>
                <Status value={card.status} />
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                <div>
                  <p className="text-slate-500">Amount</p>
                  <p className="mt-0.5 font-black text-slate-900">{card.amount}</p>
                </div>
                {card.meta.map(([label, val]) => (
                  <div key={label}>
                    <p className="text-slate-500">{label}</p>
                    <p className="mt-0.5 truncate font-semibold text-slate-800">{val}</p>
                  </div>
                ))}
              </div>
              {card.note && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{card.note}</p>
              )}
            </article>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {headers.map((header) => (
                <th
                  key={header}
                  className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={headers.length} className="px-5 py-10 text-center text-sm text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-5 py-10 text-center text-sm text-slate-500">
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr key={`${title}-${index}`} className="hover:bg-slate-50/60">
                  {row.map((cell, cellIndex) => (
                    <td key={`${title}-${index}-${cellIndex}`} className="px-4 py-3.5 text-sm text-slate-700">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}
