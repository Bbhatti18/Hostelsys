"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatMoneyPKR, formatShortDate } from "@/lib/residentPortalLabels";

type Evidence = {
  id: string;
  purpose: string;
  payment_date: string;
  created_at: string;
  amount: number;
  payment_method: string;
  reference_number: string;
  description: string;
  status: string;
  review_note: string;
  residents: { full_name: string };
};

function badgeClass(status: string) {
  if (status === "Verified") return "bg-emerald-100 text-emerald-800";
  if (status === "Rejected") return "bg-red-100 text-red-700";
  return "bg-amber-100 text-amber-800";
}

export default function HistoricalEvidence({ staff = false }: { staff?: boolean }) {
  const [rows, setRows] = useState<Evidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (suffix = "", body?: unknown) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Please sign in.");
    const res = await fetch(`/api/payment-evidence${suffix}`, {
      method: body ? "PATCH" : "GET",
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error);
    return result;
  }, []);

  const load = useCallback(async () => {
    try {
      const result = await request();
      setRows(result.rows || []);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load previous receipts.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    void load();
    window.addEventListener("focus", load);
    window.addEventListener("payment-workflow-changed", load);
    const timer = setInterval(() => void load(), 60000);
    return () => {
      window.removeEventListener("focus", load);
      window.removeEventListener("payment-workflow-changed", load);
      clearInterval(timer);
    };
  }, [load]);

  async function review(row: Evidence, status: string) {
    const note = window.prompt(
      `${status} historical evidence only. This will NOT pay current bills. Enter review note:`,
    );
    if (!note?.trim()) return;
    setBusy(true);
    try {
      await request("", { id: row.id, status, note });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!staff && !loading && rows.length === 0 && !error) {
    return null;
  }

  return (
    <section
      className={
        staff
          ? "my-6 space-y-3 rounded-xl border bg-white p-5 text-slate-900"
          : "space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xs sm:rounded-3xl sm:p-5"
      }
    >
      <div>
        <h2 className={staff ? "text-xl font-bold" : "text-base font-bold sm:text-lg"}>
          {staff ? "Historical Payment Evidence — Not Collections" : "Earlier / Past Receipts Submitted"}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          {staff
            ? "Accepted historical receipts do not settle current Rent, Deposit, Additional Charges or Late Fees."
            : "Receipts you uploaded for payments made before using this portal."}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700 sm:text-sm">
          {error}
        </p>
      )}

      {loading ? (
        <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <article key={r.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <strong className="text-slate-900">
                  {staff ? `${r.residents?.full_name} — ` : ""}
                  {r.purpose}
                </strong>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeClass(r.status)}`}>
                  {r.status === "Verified"
                    ? staff
                      ? "Evidence Accepted (Non-ledger)"
                      : "Receipt Accepted"
                    : r.status}
                </span>
              </div>

              <p className="text-slate-700">
                <strong>{formatMoneyPKR(r.amount)}</strong> · Paid {formatShortDate(r.payment_date)} ·{" "}
                {r.payment_method}
                {r.reference_number ? ` · Ref: ${r.reference_number}` : ""}
              </p>

              {r.description && <p className="text-slate-600">{r.description}</p>}
              {r.review_note && (
                <p className="rounded-lg bg-white px-3 py-2 text-xs text-slate-700">
                  <strong>Staff note:</strong> {r.review_note}
                </p>
              )}

              <p className="text-[11px] text-slate-500">
                Submitted: {new Date(r.created_at).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                  onClick={() =>
                    void (async () => {
                      try {
                        const data = await request(`?id=${encodeURIComponent(r.id)}`);
                        window.open(data.url, "_blank", "noopener,noreferrer");
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Receipt unavailable.");
                      }
                    })()
                  }
                >
                  Open Uploaded Receipt
                </button>
                {staff && r.status === "Pending" && (
                  <>
                    <button
                      disabled={busy}
                      type="button"
                      className="text-xs font-bold text-emerald-700 underline"
                      onClick={() => void review(r, "Verified")}
                    >
                      Accept Historical Evidence
                    </button>
                    <button
                      disabled={busy}
                      type="button"
                      className="text-xs font-bold text-red-700 underline"
                      onClick={() => void review(r, "Rejected")}
                    >
                      Reject Evidence
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
