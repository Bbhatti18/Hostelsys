"use client";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { roundMoney } from "@/lib/financialMath";
import { paymentSubmissionPreview } from "@/lib/paymentSubmissionPreview";
import type { FineLineItem } from "@/lib/residentFinancialSummary";
import { formatMonthYear, formatShortBillRef, formatShortDate } from "@/lib/residentPortalLabels";

type Followup = { id: string; receipt_id: string | null; kind: string; amount: number; due_date: string; note: string; status: string; receipt_status: string | null };
type Obligation = { bill_id: string; admission_id: string; resident: string; purpose: string; billing_month: string;
  original: number; verified: number; pending: number; remaining: number; available: number;
  followups: Followup[]; pending_receipts: { id: string; amount: number }[] };
const money = (value: number) => `Rs ${Number(value).toLocaleString("en-PK")}`;
const input = "block w-full rounded-lg border p-2 text-sm";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const ACCEPTED_RECEIPT_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const PAYMENT_METHODS = [
  { value: "Bank Transfer", label: "Bank Transfer", hint: "IBFT / Online app" },
  { value: "Cash Deposit", label: "Cash Deposit", hint: "Branch slip" },
  { value: "Card / Online Payment", label: "Card / Online", hint: "JazzCash / Easypaisa" },
  { value: "Other", label: "Other", hint: "Any other method" },
] as const;

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PaymentFollowups({
  staff = false,
  tasks = false,
  onSubmitted,
  onGoToHistory,
  fineItems = [],
  additionalPaymentForm,
  onSelectAdditional,
}: {
  staff?: boolean;
  tasks?: boolean;
  onSubmitted?: () => Promise<void>;
  onGoToHistory?: () => void;
  fineItems?: FineLineItem[];
  additionalPaymentForm?: ReactNode;
  onSelectAdditional?: () => void;
}) {
  void additionalPaymentForm;
  void onSelectAdditional;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [residentPurpose, setResidentPurpose] = useState("");
  const [rows, setRows] = useState<Obligation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [includeFine, setIncludeFine] = useState(true);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [submittedInfo, setSubmittedInfo] = useState<{
    amount: number;
    label: string;
    isHistorical: boolean;
  } | null>(null);
  const [requestBill, setRequestBill] = useState("");
  const [requestAmount, setRequestAmount] = useState("");
  const [replace, setReplace] = useState("");
  const [against, setAgainst] = useState("current");
  const [historyPurpose, setHistoryPurpose] = useState("Previous Rent");
  const [historyDate, setHistoryDate] = useState("");
  const [evidenceAmount, setEvidenceAmount] = useState("");
  const [formVersion, setFormVersion] = useState(0);

  const load = useCallback(async () => {
    const result = await supabase.rpc("payment_followup_data");
    if (result.error) {
      setError(result.error.message);
      setRows([]);
      setLoaded(true);
      return;
    }
    setRows(result.data || []);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const selected = rows.filter((r) => Number(amounts[r.bill_id]) > 0);
  const preview = (r: Obligation) =>
    paymentSubmissionPreview(Number(r.remaining), Number(r.pending), Number(amounts[r.bill_id]));
  const selectedRent = selected.find((r) => r.purpose === "Rent") ?? null;
  const selectedDeposit = selected.find((r) => r.purpose === "Security Deposit") ?? null;
  const selectedRentFine = selectedRent
    ? fineItems.find((f) => f.billId === selectedRent.bill_id && f.amount > 0) ?? null
    : null;
  const canBundleFine = Boolean(
    against === "current" &&
      selectedRent &&
      selectedRentFine &&
      Number(selectedRent.pending) === 0 &&
      (!selectedDeposit || Number(selectedDeposit.pending) === 0) &&
      Math.abs(Number(amounts[selectedRent.bill_id] || 0) - Number(selectedRent.available)) < 0.01 &&
      (!selectedDeposit ||
        Math.abs(Number(amounts[selectedDeposit.bill_id] || 0) - Number(selectedDeposit.available)) < 0.01),
  );
  const useLateFeeSubmission = canBundleFine && includeFine;
  const bundledFineAmount = useLateFeeSubmission ? selectedRentFine?.amount ?? 0 : 0;
  const partial = !useLateFeeSubmission && selected.some((r) => preview(r).requiresCommitment);
  const baseTotal = roundMoney(selected.reduce((sum, r) => sum + Number(amounts[r.bill_id]), 0));
  const total = roundMoney(baseTotal + bundledFineAmount);
  const request = rows.find((r) => r.bill_id === requestBill);
  const payable = rows.filter((r) => Number(r.remaining) > 0);
  const rents = payable.filter((r) => r.purpose === "Rent");
  const deposits = payable.filter((r) => r.purpose === "Security Deposit");
  const otherPayable = payable.filter((r) => !["Rent", "Security Deposit"].includes(r.purpose));
  const month = (value: string) =>
    /^\d{4}-\d{2}$/.test(value)
      ? new Date(`${value}-01T12:00:00Z`).toLocaleDateString("en-PK", {
          month: "long",
          year: "numeric",
          timeZone: "Asia/Karachi",
        })
      : value;

  function choosePurpose(value: string, billId?: string, scrollToForm = false) {
    setResidentPurpose(value);
    setAgainst(value === "historical" ? "historical" : "current");
    setIncludeFine(true);
    setAck(false);
    setError("");
    setMessage("");
    setSubmittedInfo(null);
    const selectedRentId = value.startsWith("rent:")
      ? value.slice(5)
      : value.startsWith("combined:")
        ? value.split(":")[1]
        : billId;
    const rent = rents.find((r) => r.bill_id === selectedRentId);
    const deposit = value.startsWith("combined:")
      ? deposits.find((r) => r.bill_id === value.split(":")[2] && r.admission_id === rent?.admission_id)
      : deposits.find((r) => r.bill_id === billId) ||
        deposits.find((r) => Number(r.available) > 0) ||
        deposits[0];
    const chosen =
      value === "rent" || value.startsWith("rent:")
        ? [rent]
        : value === "deposit"
          ? [deposit]
          : value === "combined" || value.startsWith("combined:")
            ? rent && deposit
              ? [rent, deposit]
              : []
            : value.startsWith("bill:")
              ? [rows.find((r) => r.bill_id === value.slice(5))]
              : [];
    setAmounts(
      Object.fromEntries(
        chosen
          .filter((r): r is Obligation => !!r)
          .map((r) => [r.bill_id, Number(r.available) > 0 ? String(r.available) : ""]),
      ),
    );
    if (scrollToForm) {
      window.setTimeout(() => {
        document
          .getElementById("payment-step-2")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] || null;
    if (!picked) {
      setFile(null);
      return;
    }
    if (!ACCEPTED_RECEIPT_TYPES.has(picked.type)) {
      setError("Please upload a JPG photo, PNG screenshot, or PDF file.");
      setFile(null);
      event.target.value = "";
      return;
    }
    if (picked.size > MAX_RECEIPT_BYTES) {
      setError("Receipt file must be 5 MB or smaller. Please compress or retake the photo.");
      setFile(null);
      event.target.value = "";
      return;
    }
    setError("");
    setFile(picked);
  }

  function clearFile() {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function resetAll() {
    setResidentPurpose("");
    setAgainst("current");
    setAmounts({});
    setMethod("");
    setReference("");
    clearFile();
    setReason("");
    setDate("");
    setAck(false);
    setHistoryPurpose("Previous Rent");
    setHistoryDate("");
    setEvidenceAmount("");
    setError("");
    setMessage("");
    setSubmittedInfo(null);
    setFormVersion((v) => v + 1);
  }

  useEffect(() => {
    if (staff || tasks) return;
    const select = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const row = rows.find((r) => r.bill_id === id);
      if (row) {
        choosePurpose(
          row.purpose === "Rent"
            ? `rent:${id}`
            : row.purpose === "Security Deposit"
              ? "deposit"
              : `bill:${id}`,
          id,
          true,
        );
      }
    };
    window.addEventListener("select-payment-obligation", select);
    return () => window.removeEventListener("select-payment-obligation", select);
  }, [rows, staff, tasks]);

  async function submit() {
    setError("");
    setMessage("");
    if (
      !method ||
      (against === "current" &&
        (!selected.length ||
          selected.length > 2 ||
          new Set(selected.map((r) => r.admission_id)).size !== 1))
    ) {
      setError("Please select a bill, choose how you paid, and enter an amount.");
      return;
    }
    if (!file) {
      setError("Please upload a photo or PDF of your payment receipt before submitting.");
      return;
    }
    if (
      against === "current" &&
      (residentPurpose.startsWith("combined:")
        ? selected.length !== 2 ||
          !residentPurpose
            .split(":")
            .slice(1)
            .every((id) => selected.some((r) => r.bill_id === id))
        : residentPurpose.startsWith("rent:") &&
          (selected.length !== 1 || selected[0].bill_id !== residentPurpose.slice(5)))
    ) {
      setError("The selected bill changed. Please choose it again from Step 1.");
      return;
    }
    if (against === "current" && selected.some((r) => Number(amounts[r.bill_id]) > Number(r.available))) {
      setError("Submitted amount exceeds the available balance. Please review pending receipts.");
      return;
    }
    if (
      against === "current" &&
      selected.length === 2 &&
      !["Rent", "Security Deposit"].every((p) => selected.some((r) => r.purpose === p))
    ) {
      setError("Combine Rent with Security Deposit, or submit another charge separately.");
      return;
    }
    if (against === "current" && partial && (!ack || !date || !reason.trim())) {
      setError(
        "Since this is a partial payment, please pick a date for the remaining amount, add a short note, and tick the confirmation box.",
      );
      return;
    }
    if (against !== "current" && (!historyDate || !reason.trim() || Number(evidenceAmount) <= 0)) {
      setError("Please enter the payment date, amount, and a brief description.");
      return;
    }

    const submittedAmount = against === "current" ? total : Number(evidenceAmount);
    const submittedLabel =
      against === "historical"
        ? historyPurpose
        : [
            ...selected.map((r) => (r.purpose === "Rent" ? `Rent (${month(r.billing_month)})` : r.purpose)),
            ...(useLateFeeSubmission && selectedRentFine ? [`Late Fine (${money(selectedRentFine.amount)})`] : []),
          ].join(" + ");

    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      const body = new FormData();
      body.set("admissionId", selected[0]?.admission_id || rows[0]?.admission_id || "");
      if (against === "current" && useLateFeeSubmission && selectedRent) {
        body.set("rentBillId", selectedRent.bill_id);
        body.set("rentBillingMonth", selectedRent.billing_month);
        if (selectedDeposit) {
          body.set("depositBillId", selectedDeposit.bill_id);
        }
        body.set("includeLateFee", "true");
        body.set("includeRent", "true");
      } else if (against === "current") {
        body.set(
          "obligationItems",
          JSON.stringify(
            selected.map((r) => ({
              bill_id: r.bill_id,
              amount: Number(amounts[r.bill_id]),
              purpose: r.purpose,
              billing_month: r.billing_month,
            })),
          ),
        );
      } else {
        body.set("historical", "true");
        body.set("historicalPurpose", historyPurpose);
        body.set("historicalDate", historyDate);
      }
      body.set("notes", reason);
      body.set("amount", String(submittedAmount));
      body.set("paymentMethod", method);
      body.set("referenceNumber", reference);
      body.set("commitmentDate", date);
      body.set("commitmentReason", reason);
      body.set("acknowledged", String(ack));
      body.set("file", file);

      const response = await fetch("/api/resident-portal/combined-payment", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);

      setSubmittedInfo({
        amount: submittedAmount,
        label: submittedLabel,
        isHistorical: against === "historical",
      });
      setMessage(
        against === "historical"
          ? "Your previous payment receipt has been submitted for review."
          : "Your payment receipt has been submitted for verification.",
      );
      setResidentPurpose("");
      setAgainst("current");
      setAmounts({});
      setMethod("");
      setReference("");
      clearFile();
      setReason("");
      setDate("");
      setAck(false);
      setHistoryPurpose("Previous Rent");
      setHistoryDate("");
      setEvidenceAmount("");
      setFormVersion((version) => version + 1);
      await load();
      await onSubmitted?.();
      window.dispatchEvent(new Event("payment-workflow-changed"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submission failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function requestPayment() {
    if (
      !request ||
      !window.confirm(
        replace
          ? "Reject the selected pending receipt (including all its allocations) and request a corrected payment? Its evidence and history will be retained."
          : "Create a payment request with no financial effect?",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    const result = await supabase.rpc("request_obligation_payment", {
      p_bill: requestBill,
      p_amount: Number(requestAmount),
      p_due: date,
      p_note: reason,
      p_replace_receipt: replace || null,
    });
    if (result.error) setError(result.error.message);
    else {
      setMessage("Payment request recorded. No bill or payment was created.");
      setReplace("");
      await load();
    }
    setBusy(false);
  }

  if (!staff && !tasks) {
    const chosen = rows.filter((r) => Object.prototype.hasOwnProperty.call(amounts, r.bill_id));
    const remainder = roundMoney(selected.reduce((sum, r) => sum + preview(r).projectedAvailableRemainder, 0));
    const currentStep = submittedInfo ? 3 : residentPurpose ? 2 : 1;

    const combinedOptions = rents
      .filter((r) => Number(r.available) > 0)
      .map((r) => {
        const dep = deposits.find((d) => d.admission_id === r.admission_id && Number(d.available) > 0);
        return dep ? { rent: r, deposit: dep } : null;
      })
      .filter((pair): pair is { rent: Obligation; deposit: Obligation } => Boolean(pair));

    const selectionLabel =
      against === "historical"
        ? "Older / Past Payment Receipt"
        : residentPurpose.startsWith("combined:")
          ? "Rent + Security Deposit Together"
          : chosen[0]
            ? chosen[0].purpose === "Rent"
              ? `Monthly Rent · ${month(chosen[0].billing_month)}`
              : chosen[0].purpose
            : "";

    const activeFollowups = rows.flatMap((r) =>
      r.followups
        .filter((f) => f.status !== "Resolved")
        .map((f) => ({ row: r, followup: f })),
    );

    return (
      <div className="space-y-4">
        {/* Progress Stepper */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs sm:px-5 sm:py-3.5">
          {[
            { num: 1, title: "Pick Bill", mobileTitle: "Bill" },
            { num: 2, title: "Upload Slip", mobileTitle: "Upload" },
            { num: 3, title: "Done", mobileTitle: "Done" },
          ].map((step) => {
            const done = currentStep > step.num;
            const active = currentStep === step.num;
            return (
              <div key={step.num} className="flex items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black transition sm:h-7 sm:w-7 ${
                    done
                      ? "bg-emerald-600 text-white"
                      : active
                        ? "bg-indigo-600 text-white ring-4 ring-indigo-100"
                        : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {done ? "✓" : step.num}
                </span>
                <span
                  className={`whitespace-nowrap text-xs font-bold sm:text-sm ${
                    done ? "text-emerald-700" : active ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  <span className="sm:hidden">{step.mobileTitle}</span>
                  <span className="hidden sm:inline">{step.title}</span>
                </span>
              </div>
            );
          })}
        </div>

        {/* Step 3: Confirmation Card after Submit */}
        {submittedInfo ? (
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center shadow-2xs sm:rounded-3xl sm:p-8">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-2xl font-bold text-white shadow-sm">
              ✓
            </div>
            <h2 className="mt-4 text-xl font-black text-emerald-950 sm:text-2xl">
              Receipt Submitted Successfully!
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-emerald-900/90">
              We received your proof for <strong>{submittedInfo.label}</strong> (
              <strong>{money(submittedInfo.amount)}</strong>). Hostel staff will verify it soon and
              update your balance &amp; PDF receipt automatically.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              {onGoToHistory && (
                <button
                  type="button"
                  onClick={onGoToHistory}
                  className="min-h-[46px] rounded-xl bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
                >
                  View Receipt Status
                </button>
              )}
              <button
                type="button"
                onClick={resetAll}
                className="min-h-[46px] rounded-xl border border-emerald-300 bg-white px-6 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-50"
              >
                Submit Another Receipt
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Active Staff Payment Requests / Commitments (only shown when present) */}
            {activeFollowups.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-2xs sm:p-5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-amber-900">
                  Action Needed · Active Payment Requests
                </h2>
                <div className="mt-3 space-y-2.5">
                  {activeFollowups.map(({ row: r, followup: f }) => (
                    <article
                      key={f.id}
                      className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">
                          {f.kind === "request" ? "Requested by Hostel" : "Your Payment Plan"} · {r.purpose}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          <strong>{money(f.amount)}</strong> · Due {f.due_date} ({f.status})
                        </p>
                        {f.note && <p className="mt-1 text-xs text-slate-500">{f.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          choosePurpose(
                            r.purpose === "Rent"
                              ? `rent:${r.bill_id}`
                              : r.purpose === "Security Deposit"
                                ? "deposit"
                                : `bill:${r.bill_id}`,
                            r.bill_id,
                            true,
                          )
                        }
                        className="min-h-[40px] shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
                      >
                        Pay This Now
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Step 1: Visual Tap-to-Select Bill Cards */}
            <section
              id="make-payment"
              className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                    1. Choose What You Are Paying
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                    Tap any card below to enter the amount and upload your payment slip.
                  </p>
                </div>
                {residentPurpose && (
                  <button
                    type="button"
                    onClick={() => {
                      setResidentPurpose("");
                      setAmounts({});
                      setError("");
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {error && !residentPurpose && (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
                  {error}
                </p>
              )}

              {!loaded ? (
                <div className="mt-4 space-y-3">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
                  ))}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {payable.length === 0 && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center sm:p-5">
                      <p className="text-sm font-bold text-emerald-900">
                        ✓ You have no unpaid bills right now!
                      </p>
                      <p className="mt-1 text-xs text-emerald-800">
                        You can still upload an older receipt below or check verified receipts in History.
                      </p>
                    </div>
                  )}

                  {/* Combined Rent + Deposit Card (Recommended) */}
                  {combinedOptions.map(({ rent, deposit }) => {
                    const value = `combined:${rent.bill_id}:${deposit.bill_id}`;
                    const sum = roundMoney(Number(rent.available) + Number(deposit.available));
                    const rentFine = fineItems.find((f) => f.billId === rent.bill_id);
                    const fineAmt = rentFine && rentFine.amount > 0 ? rentFine.amount : 0;
                    const sumWithFine = roundMoney(sum + fineAmt);
                    return (
                      <PickerCard
                        key={value}
                        selected={residentPurpose === value}
                        badge={
                          fineAmt > 0
                            ? `+ ${money(fineAmt)} Fine (${rentFine?.overdueDays}d)`
                            : "1 Transfer · Best"
                        }
                        badgeClass={fineAmt > 0 ? "bg-red-100 text-red-700" : "bg-indigo-100 text-indigo-700"}
                        title={`Rent (${month(rent.billing_month)}) + Security Deposit`}
                        subtitle={
                          fineAmt > 0
                            ? `Rent ${money(Number(rent.available))} + Deposit ${money(Number(deposit.available))} + Late Fine ${money(fineAmt)}`
                            : "Pay both together with a single bank slip or receipt"
                        }
                        amount={money(sumWithFine)}
                        amountNote={fineAmt > 0 ? `Bill: ${money(sum)}` : undefined}
                        amountTone={fineAmt > 0 ? "danger" : "default"}
                        onClick={() => choosePurpose(value, undefined, true)}
                      />
                    );
                  })}

                  {/* Individual Rent Cards */}
                  {rents.map((r) => {
                    const value = `rent:${r.bill_id}`;
                    const pendingReview = Number(r.available) <= 0;
                    const rentFine = fineItems.find((f) => f.billId === r.bill_id);
                    const fineAmt = rentFine && rentFine.amount > 0 ? rentFine.amount : 0;
                    const fineWaived = Boolean(rentFine && rentFine.accruedAmount > 0 && rentFine.amount === 0);
                    const baseAmt = pendingReview ? Number(r.remaining) : Number(r.available);
                    const displayTotal = roundMoney(baseAmt + fineAmt);
                    return (
                      <PickerCard
                        key={value}
                        selected={residentPurpose === value}
                        disabled={pendingReview}
                        badge={
                          pendingReview
                            ? "Pending Review"
                            : fineAmt > 0
                              ? `+ ${money(fineAmt)} Fine (${rentFine?.overdueDays}d)`
                              : fineWaived
                                ? "Fine Waived"
                                : Number(r.pending) > 0
                                  ? "Part Under Review"
                                  : undefined
                        }
                        badgeClass={
                          pendingReview || (!fineAmt && !fineWaived && Number(r.pending) > 0)
                            ? "bg-amber-100 text-amber-800"
                            : fineAmt > 0
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-100 text-emerald-700"
                        }
                        title={`Monthly Rent · ${month(r.billing_month)}`}
                        subtitle={
                          pendingReview
                            ? `Receipt of ${money(r.pending)} is awaiting staff verification`
                            : fineAmt > 0
                              ? `Rent ${money(baseAmt)} + Late Fine ${money(fineAmt)} (${rentFine?.overdueDays}d @ Rs 300/day)`
                              : Number(r.pending) > 0
                                ? `Balance ${money(r.remaining)} (${money(r.pending)} already under review)`
                                : "Monthly room rent & utilities"
                        }
                        amount={money(displayTotal)}
                        amountNote={fineAmt > 0 ? `Rent: ${money(baseAmt)}` : undefined}
                        amountTone={fineAmt > 0 ? "danger" : "default"}
                        onClick={() => choosePurpose(value, r.bill_id, true)}
                      />
                    );
                  })}

                  {/* Security Deposit Card */}
                  {deposits.map((dep) => {
                    const pendingReview = Number(dep.available) <= 0;
                    return (
                      <PickerCard
                        key={`deposit:${dep.bill_id}`}
                        selected={residentPurpose === "deposit"}
                        disabled={pendingReview}
                        badge={pendingReview ? "Pending Review" : undefined}
                        badgeClass="bg-amber-100 text-amber-800"
                        title="Security Deposit"
                        subtitle={
                          pendingReview
                            ? `Receipt of ${money(dep.pending)} is awaiting staff verification`
                            : "Refundable admission security deposit"
                        }
                        amount={pendingReview ? money(dep.remaining) : money(dep.available)}
                        onClick={() => choosePurpose("deposit", dep.bill_id, true)}
                      />
                    );
                  })}

                  {/* Other / Additional Bills */}
                  {otherPayable.map((r) => {
                    const value = `bill:${r.bill_id}`;
                    const pendingReview = Number(r.available) <= 0;
                    return (
                      <PickerCard
                        key={value}
                        selected={residentPurpose === value}
                        disabled={pendingReview}
                        badge={pendingReview ? "Pending Review" : undefined}
                        badgeClass="bg-amber-100 text-amber-800"
                        title={`${r.purpose} · ${month(r.billing_month)}`}
                        subtitle={
                          pendingReview
                            ? "Receipt awaiting staff verification"
                            : "Additional hostel charge"
                        }
                        amount={pendingReview ? money(r.remaining) : money(r.available)}
                        onClick={() => choosePurpose(value, r.bill_id, true)}
                      />
                    );
                  })}

                  {/* Historical / Older Receipt Card */}
                  <div className="pt-1">
                    <PickerCard
                      selected={residentPurpose === "historical"}
                      title="Upload an Older / Past Receipt"
                      subtitle="For a payment you already made before using this portal"
                      amount="Past Slip"
                      muted
                      onClick={() => choosePurpose("historical", undefined, true)}
                    />
                  </div>
                </div>
              )}

              {fineItems.length > 0 && (
                <div className="mt-4 rounded-2xl border border-red-200 bg-red-50/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-red-900">
                        ⚠️ Late Fines Implemented ({money(roundMoney(fineItems.reduce((sum, f) => sum + f.amount, 0)))})
                      </h3>
                      <p className="mt-0.5 text-xs text-red-700">
                        Rs 300/day overdue fine applies to unpaid rent bills after the due date.
                      </p>
                    </div>
                    <Link
                      href="/resident-portal/bills?tab=waivers"
                      className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                    >
                      Request Waiver
                    </Link>
                  </div>

                  <div className="mt-3 space-y-2">
                    {fineItems.map((fine) => (
                      <div
                        key={fine.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-white px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900">
                            {formatMonthYear(fine.month)} ({formatShortBillRef(fine.billNumber)})
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            Due {formatShortDate(fine.dueDate)} · {fine.overdueDays} day
                            {fine.overdueDays === 1 ? "" : "s"} overdue × Rs 300/day
                            {fine.waivedAmount > 0 ? ` · Waived: ${money(fine.waivedAmount)}` : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-black ${fine.amount > 0 ? "text-red-700" : "text-emerald-700"}`}>
                            {money(fine.amount)}
                          </p>
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              fine.amount === 0
                                ? "bg-emerald-100 text-emerald-700"
                                : fine.status === "Partially Waived"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-red-100 text-red-700"
                            }`}
                          >
                            {fine.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {fineItems.length === 0 && (
                <p className="mt-4 text-xs text-slate-500">
                  No late fines are currently imposed on your account. View full bill details in{" "}
                  <Link href="/resident-portal/bills" className="font-semibold text-indigo-700 underline">
                    My Bills &amp; Fines
                  </Link>
                  .
                </p>
              )}
            </section>

            {/* Step 2: Amount, Method Pills, Slip Upload & Preview */}
            {residentPurpose && (
              <section
                id="payment-step-2"
                className="scroll-mt-6 rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-6"
              >
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-600">
                      Step 2 of 2
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold text-slate-900 sm:text-xl">
                      {selectionLabel}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setResidentPurpose("");
                      setAmounts({});
                      document
                        .getElementById("make-payment")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Change Bill
                  </button>
                </div>

                {error && (
                  <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
                    {error}
                  </p>
                )}

                <form
                  key={formVersion}
                  className="space-y-6"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                  }}
                >
                  <fieldset disabled={busy} className="space-y-6">
                    {/* Current Obligation Amounts */}
                    {against === "current" && (
                      <div className="space-y-4">
                        <div className={`grid gap-3 ${chosen.length > 1 ? "sm:grid-cols-2" : ""}`}>
                          {chosen.map((r) => {
                            const maxAvail = Number(r.available);
                            const currentVal = Number(amounts[r.bill_id] || 0);
                            const isFull = Math.abs(currentVal - maxAvail) < 0.01;
                            return (
                              <div
                                key={r.bill_id}
                                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="text-sm font-bold text-slate-900">
                                    {r.purpose}
                                    {r.purpose === "Rent" ? ` · ${month(r.billing_month)}` : ""}
                                  </h3>
                                  <span className="text-xs font-semibold text-slate-500">
                                    Due: {money(maxAvail)}
                                  </span>
                                </div>

                                {Number(r.pending) > 0 && (
                                  <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                                    {money(r.pending)} is already awaiting staff review. Remaining available: {money(maxAvail)}.
                                  </p>
                                )}

                                {(() => {
                                  const matchingFine = fineItems.find((f) => f.billId === r.bill_id && f.amount > 0);
                                  if (!matchingFine || r.purpose !== "Rent") return null;
                                  const fullWithFine = roundMoney(maxAvail + matchingFine.amount);
                                  const isFineBundledHere = includeFine && canBundleFine;
                                  return (
                                    <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                                      <p className="font-bold">
                                        Late Fine Included: {money(matchingFine.amount)} ({matchingFine.overdueDays}d @ Rs 300/day)
                                      </p>
                                      <p className="mt-0.5 text-red-700">
                                        {isFineBundledHere
                                          ? `Total shown below includes rent (${money(maxAvail)}) + late fine (${money(matchingFine.amount)}) = ${money(fullWithFine)}.`
                                          : Number(r.pending) > 0
                                            ? `A prior receipt is pending review. Total incl. fine is ${money(fullWithFine)}.`
                                            : `Total incl. fine is ${money(fullWithFine)}. You can also request a waiver under `}{" "}
                                        <Link href="/resident-portal/bills?tab=waivers" className="font-bold underline">
                                          Fine Waiver
                                        </Link>
                                        .
                                      </p>
                                    </div>
                                  );
                                })()}

                                {maxAvail > 0 ? (() => {
                                  const matchingFine =
                                    r.purpose === "Rent"
                                      ? fineItems.find((f) => f.billId === r.bill_id && f.amount > 0) ?? null
                                      : null;
                                  const fineAllowed = Boolean(matchingFine && Number(r.pending) === 0 && (!selectedDeposit || Number(selectedDeposit.pending) === 0));
                                  const isFullWithFine = Boolean(fineAllowed && includeFine && isFull);
                                  const fullInclFineAmount = matchingFine ? roundMoney(maxAvail + matchingFine.amount) : maxAvail;
                                  const displayInputValue = isFullWithFine
                                    ? String(fullInclFineAmount)
                                    : amounts[r.bill_id] || "";
                                  return (
                                    <>
                                      <div className="mt-3 grid grid-cols-2 gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAmounts((a) => ({ ...a, [r.bill_id]: String(maxAvail) }));
                                            if (fineAllowed) setIncludeFine(true);
                                          }}
                                          className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                            (fineAllowed ? isFullWithFine : isFull)
                                              ? "border-indigo-600 bg-indigo-600 text-white"
                                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                          }`}
                                        >
                                          {fineAllowed
                                            ? `Pay Full (${money(fullInclFineAmount)})`
                                            : `Pay Full (${money(maxAvail)})`}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (fineAllowed) {
                                              setIncludeFine(false);
                                              setAmounts((a) => ({ ...a, [r.bill_id]: String(maxAvail) }));
                                            } else if (isFull) {
                                              setAmounts((a) => ({ ...a, [r.bill_id]: "" }));
                                            }
                                          }}
                                          className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                            (fineAllowed ? !includeFine || !isFull : !isFull)
                                              ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                          }`}
                                        >
                                          {fineAllowed ? "Bill Only / Partial" : "Custom / Partial"}
                                        </button>
                                      </div>
                                      <label className="mt-3 block text-xs font-semibold text-slate-700">
                                        {isFullWithFine
                                          ? "Amount You Paid (PKR — Incl. Fine)"
                                          : "Amount You Paid (PKR)"}
                                        <input
                                          required
                                          readOnly={isFullWithFine}
                                          className={`mt-1 block min-h-[46px] w-full rounded-xl border px-3.5 py-2.5 text-base font-bold outline-none ${
                                            isFullWithFine
                                              ? "border-red-200 bg-red-50/60 text-red-800"
                                              : "border-slate-300 bg-white text-slate-900 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                                          }`}
                                          type="number"
                                          inputMode="decimal"
                                          min="0.01"
                                          step="0.01"
                                          max={isFullWithFine ? fullInclFineAmount : maxAvail}
                                          placeholder="Enter amount"
                                          value={displayInputValue}
                                          onChange={(e) => {
                                            if (isFullWithFine) return;
                                            setAmounts((a) => ({ ...a, [r.bill_id]: e.target.value }));
                                          }}
                                        />
                                        {isFullWithFine && matchingFine && (
                                          <span className="mt-1 block text-[11px] font-medium text-slate-600">
                                            Rent {money(maxAvail)} + Late Fine {money(matchingFine.amount)} ({matchingFine.overdueDays}d @ Rs 300/day). Tap &ldquo;Bill Only / Partial&rdquo; to enter a different amount without the fine.
                                          </span>
                                        )}
                                      </label>
                                    </>
                                  );
                                })() : (
                                  <p className="mt-2 text-xs font-medium text-amber-800">
                                    Your receipt is already under staff review.
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-3 text-white">
                          <div>
                            <span className="block text-sm font-medium text-slate-300">
                              Total Submitting Now
                            </span>
                            {bundledFineAmount > 0 && (
                              <span className="block text-[11px] text-red-300">
                                Bills {money(baseTotal)} + Late Fine {money(bundledFineAmount)}
                              </span>
                            )}
                          </div>
                          <span className="text-lg font-black">{money(total)}</span>
                        </div>

                        {partial && (
                          <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50/70 p-4">
                            <div>
                              <h3 className="text-sm font-bold text-amber-950">
                                Remaining Balance: {money(remainder)}
                              </h3>
                              <p className="mt-0.5 text-xs text-amber-800">
                                Because you are paying part of the bill, tell us when you will pay the rest.
                              </p>
                            </div>
                            <label className="block text-xs font-semibold text-slate-800">
                              When will you pay the remaining {money(remainder)}? *
                              <input
                                required
                                type="date"
                                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                              />
                            </label>
                            <label className="block text-xs font-semibold text-slate-800">
                              Short Reason / Note *
                              <textarea
                                required
                                rows={2}
                                placeholder="e.g. Paying the rest after receiving stipend/salary..."
                                className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                              />
                            </label>
                            <label className="flex items-start gap-2.5 text-xs font-medium text-slate-800 sm:text-sm">
                              <input
                                required
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 shrink-0"
                                checked={ack}
                                onChange={(e) => setAck(e.target.checked)}
                              />
                              I understand {money(remainder)} will remain due until paid and verified.
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Historical / Older Receipt Fields */}
                    {against === "historical" && (
                      <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs text-slate-600 sm:text-sm">
                          Use this only for payments you made <strong>before</strong> your current portal records. It does not reduce your current pending bill automatically.
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-xs font-semibold text-slate-800">
                            What was this payment for?
                            <select
                              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              value={historyPurpose}
                              onChange={(e) => setHistoryPurpose(e.target.value)}
                            >
                              {[
                                "Previous Rent",
                                "Previous Security Deposit",
                                "Previous Rent + Security Deposit",
                                "Other Charges",
                              ].map((p) => (
                                <option key={p}>{p}</option>
                              ))}
                            </select>
                          </label>
                          <label className="block text-xs font-semibold text-slate-800">
                            Date You Paid *
                            <input
                              required
                              type="date"
                              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              value={historyDate}
                              onChange={(e) => setHistoryDate(e.target.value)}
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-800">
                            Amount Paid (PKR) *
                            <input
                              required
                              type="number"
                              inputMode="decimal"
                              min="0.01"
                              step="0.01"
                              placeholder="e.g. 17000"
                              className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              value={evidenceAmount}
                              onChange={(e) => setEvidenceAmount(e.target.value)}
                            />
                          </label>
                          <label className="block text-xs font-semibold text-slate-800 sm:col-span-2">
                            Short Description / Month *
                            <textarea
                              required
                              rows={2}
                              placeholder="e.g. Paid October rent directly at hostel office..."
                              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Payment Method Tap Buttons */}
                    <div>
                      <p className="mb-2 text-sm font-bold text-slate-900">
                        How did you pay? <span className="text-red-500">*</span>
                      </p>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {PAYMENT_METHODS.map((pm) => {
                          const active = method === pm.value;
                          return (
                            <button
                              key={pm.value}
                              type="button"
                              onClick={() => {
                                setMethod(pm.value);
                                setError("");
                              }}
                              className={`min-h-[60px] rounded-2xl border p-3 text-left transition ${
                                active
                                  ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200"
                                  : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50"
                              }`}
                            >
                              <p
                                className={`text-xs font-bold sm:text-sm ${
                                  active ? "text-indigo-900" : "text-slate-900"
                                }`}
                              >
                                {pm.label}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">{pm.hint}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Optional Reference Number */}
                    <label className="block text-sm font-bold text-slate-900">
                      Transaction / Reference No.{" "}
                      <span className="text-xs font-normal text-slate-500">(optional)</span>
                      <input
                        placeholder="e.g. Bank TID or slip #"
                        className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-normal outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                      />
                    </label>

                    {/* Receipt Upload Dropzone with Live Preview */}
                    <div>
                      <p className="mb-2 text-sm font-bold text-slate-900">
                        Upload Payment Receipt / Screenshot <span className="text-red-500">*</span>
                      </p>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png"
                        onChange={handleFileChange}
                        className="sr-only"
                      />

                      {!file ? (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex min-h-[124px] w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-6 text-center transition hover:border-indigo-500 hover:bg-indigo-50"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M12 12V4m0 0l-4 4m4-4l4 4" />
                            </svg>
                          </span>
                          <span className="mt-2.5 text-sm font-bold text-indigo-900">
                            Tap to choose receipt photo or PDF
                          </span>
                          <span className="mt-1 text-xs text-slate-500">
                            JPG, PNG, or PDF · Maximum 5 MB
                          </span>
                        </button>
                      ) : (
                        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            {filePreviewUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={filePreviewUrl}
                                alt="Selected receipt preview"
                                className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                              />
                            ) : (
                              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-white text-xs font-black text-red-600 ring-1 ring-slate-200">
                                PDF
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900">{file.name}</p>
                              <p className="mt-0.5 text-xs text-emerald-700">
                                Ready to upload · {formatFileSize(file.size)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 sm:shrink-0">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Change
                            </button>
                            <button
                              type="button"
                              onClick={clearFile}
                              className="min-h-[38px] rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Submit CTA */}
                    <div className="space-y-2 border-t border-slate-100 pt-4">
                      <button
                        disabled={
                          busy ||
                          (against === "current" &&
                            (!selected.length || chosen.some((r) => Number(r.available) <= 0)))
                        }
                        className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 sm:w-auto sm:text-base"
                        type="submit"
                      >
                        {busy
                          ? "Uploading Receipt..."
                          : against === "current" && total > 0
                            ? `Submit ${money(total)} Receipt for Verification`
                            : "Submit Receipt for Verification"}
                      </button>
                      <p className="text-xs text-slate-500">
                        Your balance updates automatically after hostel staff verifies your receipt.
                      </p>
                    </div>
                  </fieldset>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    );
  }

  // Staff Payments uses a contained request panel; resident and Dashboard views stay unchanged.
  if (staff && !tasks)
    return (
      <details className="my-4 rounded-xl border bg-white text-slate-900">
        <summary className="cursor-pointer px-4 py-3 font-semibold text-indigo-700">
          Request Payment
        </summary>
        <div className="max-w-2xl space-y-3 border-t p-4">
          {error && <p role="alert" className="text-red-700">{error}</p>}
          {message && <p role="status">{message}</p>}
          <fieldset disabled={busy} className="space-y-3">
            <label className="block">
              Resident / obligation
              <select
                className={input}
                value={requestBill}
                onChange={(e) => {
                  setRequestBill(e.target.value);
                  setReplace("");
                  setRequestAmount(String(rows.find((r) => r.bill_id === e.target.value)?.remaining || ""));
                }}
              >
                <option value="">Select resident and obligation</option>
                {rows
                  .filter((r) => Number(r.remaining) > 0)
                  .map((r) => (
                    <option key={r.bill_id} value={r.bill_id}>
                      {r.resident} / {r.purpose} / {r.billing_month}
                    </option>
                  ))}
              </select>
            </label>
            {request && (
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-4">
                <p>Original: {money(request.original)}</p>
                <p>Paid: {money(request.verified)}</p>
                <p>Pending: {money(request.pending)}</p>
                <p>Remaining: {money(request.remaining)}</p>
              </div>
            )}
            <label className="block">
              Requested amount
              <input
                className={input}
                type="number"
                min="0.01"
                step="0.01"
                max={request?.remaining}
                value={requestAmount}
                onChange={(e) => setRequestAmount(e.target.value)}
              />
            </label>
            <label className="block">
              Due date
              <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block">
              Notes
              <textarea className={input} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {!!request?.pending_receipts.length && (
              <label className="block">
                Pending receipt / replacement
                <select className={input} value={replace} onChange={(e) => setReplace(e.target.value)}>
                  <option value="">Keep pending proof; send follow-up only</option>
                  {request.pending_receipts.map((r, i) => (
                    <option key={r.id} value={r.id}>
                      Reject / replace pending receipt {i + 1} / full receipt {money(r.amount)}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-slate-600">
                  Replacement rejects the selected receipt and all its allocations; proof and history are retained.
                </span>
              </label>
            )}
            {!!request?.followups.length && (
              <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Existing requests and commitments</summary>
                {request.followups.map((f) => (
                  <div key={f.id} className="mt-2 break-words border-t pt-2">
                    <p>
                      {f.kind === "request" ? "Payment Requested" : "Payment Commitment"} / {f.status} /{" "}
                      {money(f.amount)} / {f.due_date}
                    </p>
                    <p className="whitespace-pre-wrap">{f.note}</p>
                    {f.receipt_status && <p>Receipt: {f.receipt_status}</p>}
                  </div>
                ))}
              </details>
            )}
            <button
              className="rounded bg-indigo-600 px-4 py-2 text-white disabled:opacity-50"
              disabled={!request}
              type="button"
              onClick={() => void requestPayment()}
            >
              {busy ? "Working..." : "Request Payment"}
            </button>
          </fieldset>
        </div>
      </details>
    );

  const visible = tasks
    ? rows.filter(
        (r) => Number(r.remaining) > 0 && r.followups.some((f) => ["Due Today", "Overdue"].includes(f.status)),
      )
    : rows;
  return (
    <section className="my-6 space-y-4 rounded-2xl border bg-white p-5 text-slate-900">
      <h2 className="text-xl font-bold">
        {tasks
          ? "Payment Follow-ups Due Today / Overdue"
          : staff
            ? "Request Payment / Re-send Due"
            : "Pay an Obligation / Payment Commitments"}
      </h2>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {message && <p role="status">{message}</p>}
      {visible.map((row) => (
        <article key={row.bill_id} className="space-y-2 rounded-lg border p-3">
          <h3 className="font-semibold">
            {staff && `${row.resident} — `}
            {row.purpose} · {row.billing_month}
          </h3>
          <p>
            Original: {money(row.original)} · Verified: {money(row.verified)} · Pending Verification:{" "}
            {money(row.pending)} · Remaining Due: {money(row.remaining)} · Available to submit now:{" "}
            {money(row.available)}
          </p>
          {row.followups.some((f) => f.status !== "Resolved") && (
            <p>
              Next Commitment / Requested Due Date:{" "}
              {row.followups
                .filter((f) => f.status !== "Resolved")
                .map((f) => f.due_date)
                .sort()[0]}
            </p>
          )}
          {row.followups
            .filter((f) => !tasks || ["Due Today", "Overdue"].includes(f.status))
            .map((f) => (
              <div key={f.id} className="rounded bg-slate-50 p-2 text-sm">
                <strong>
                  {f.kind === "request" ? "Payment Requested" : "Payment Commitment"} — {f.status}
                </strong>
                <p>
                  {f.kind === "request" ? "Requested Now" : "Acknowledged Remainder"}: {money(f.amount)} · Current
                  Outstanding: {money(row.remaining)} · Due: {f.due_date}
                </p>
                <p>
                  {f.note}
                  {f.receipt_status ? ` · Receipt: ${f.receipt_status}` : ""}
                </p>
              </div>
            ))}
          {staff && (
            <Link className="text-indigo-700 underline" href="/payment-verification">
              Review payments / receipts
            </Link>
          )}
        </article>
      ))}
      {tasks && !visible.length && !error && <p>No outstanding payment follow-ups due today.</p>}
      {!tasks && (
        <fieldset disabled={busy} className="space-y-3">
          {staff && (
            <>
              <label>
                Obligation
                <select
                  className={input}
                  value={requestBill}
                  onChange={(e) => {
                    setRequestBill(e.target.value);
                    setReplace("");
                    setRequestAmount(String(rows.find((r) => r.bill_id === e.target.value)?.remaining || ""));
                  }}
                >
                  <option value="">Select obligation</option>
                  {rows
                    .filter((r) => Number(r.remaining) > 0)
                    .map((r) => (
                      <option key={r.bill_id} value={r.bill_id}>
                        {r.resident} — {r.purpose} — {r.billing_month}
                      </option>
                    ))}
                </select>
              </label>
              {request && (
                <p>
                  Verified: {money(request.verified)} · Pending: {money(request.pending)} · Genuine Outstanding:{" "}
                  {money(request.remaining)}
                </p>
              )}
              {!!request?.pending_receipts.length && (
                <label>
                  Pending proof already exists
                  <select className={input} value={replace} onChange={(e) => setReplace(e.target.value)}>
                    <option value="">Keep pending proof; send follow-up only</option>
                    {request.pending_receipts.map((r) => (
                      <option key={r.id} value={r.id}>
                        Explicitly reject/replace receipt {r.id} — full receipt {money(r.amount)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Requested amount
                <input
                  className={input}
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={request?.remaining}
                  value={requestAmount}
                  onChange={(e) => setRequestAmount(e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            Requested due date
            <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Message / notes
            <textarea className={input} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button
            className="rounded bg-indigo-600 px-4 py-2 text-white"
            type="button"
            onClick={() => void requestPayment()}
          >
            {busy ? "Working..." : "Request Payment"}
          </button>
        </fieldset>
      )}
    </section>
  );
}

function PickerCard({
  selected,
  disabled = false,
  muted = false,
  badge,
  badgeClass,
  title,
  subtitle,
  amount,
  amountNote,
  amountTone = "default",
  onClick,
}: {
  selected: boolean;
  disabled?: boolean;
  muted?: boolean;
  badge?: string;
  badgeClass?: string;
  title: string;
  subtitle: string;
  amount: string;
  amountNote?: string;
  amountTone?: "default" | "danger";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
        disabled
          ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-75"
          : selected
            ? "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200"
            : muted
              ? "border-dashed border-slate-300 bg-slate-50/50 hover:border-indigo-300 hover:bg-indigo-50/30"
              : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
            disabled
              ? "border-slate-300 bg-slate-100"
              : selected
                ? "border-indigo-600 bg-indigo-600"
                : "border-slate-300 bg-white"
          }`}
        >
          {selected && <span className="h-2 w-2 rounded-full bg-white" />}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className={`text-sm font-bold ${muted && !selected ? "text-slate-700" : "text-slate-900"}`}>
              {title}
            </p>
            {badge && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass || "bg-slate-100 text-slate-700"}`}>
                {badge}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <span
          className={`block text-sm font-black sm:text-base ${
            disabled
              ? "text-slate-400"
              : amountTone === "danger"
                ? "text-red-700"
                : muted
                  ? "text-xs font-bold text-indigo-700"
                  : "text-slate-900"
          }`}
        >
          {amount}
        </span>
        {amountNote && (
          <span className="block text-[10px] font-semibold text-slate-500">
            {amountNote}
          </span>
        )}
      </div>
    </button>
  );
}
