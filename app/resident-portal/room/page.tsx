"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import { loadResidentPortalData, type ResidentPortalData } from "@/lib/residentPortalData";
import { formatBedDisplay, formatMoneyPKR, formatShortDate } from "@/lib/residentPortalLabels";

function text(value: unknown) {
  return value == null ? "" : String(value);
}

export default function ResidentRoomPage() {
  const [data, setData] = useState<ResidentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function fetchData() {
      setLoading(true);
      setError("");

      const result = await loadResidentPortalData();
      if (!active) return;

      if (result.error || !result.data) {
        setError(result.error || "Unable to load room information.");
      } else {
        setData(result.data);
      }
      setLoading(false);
    }

    void fetchData();
    return () => {
      active = false;
    };
  }, []);

  const room = data?.room;
  const bed = data?.bed;
  const admission = data?.admission;

  const roomNumber = text(room?.room_number) || "—";
  const bedDisplay = formatBedDisplay(text(bed?.bed_number));
  const roomType = text(room?.room_type) || "Standard";
  const admissionStatus = text(admission?.status) || "Active";
  const monthlyRent = admission?.monthly_rent ?? room?.monthly_rent ?? 0;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <ResidentPageHeader
          title="My Room & Bed"
          description="Your current room allocation, bed assignment, and stay details."
          actions={
            <Link
              href="/resident-portal/maintenance"
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
            >
              Report Room Issue
            </Link>
          }
        />

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : !admission ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs sm:rounded-3xl">
            <h2 className="text-lg font-bold text-slate-900">No Active Room Allocation</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              You do not currently have an active room or bed assignment on file. Please contact hostel administration.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-white p-4 shadow-2xs sm:p-5">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  Room Number
                </span>
                <p className="mt-1.5 text-2xl font-black text-slate-900 sm:text-3xl">{roomNumber}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {roomType.toLowerCase() === roomNumber.toLowerCase() ? "Allocated Room" : roomType}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-4 shadow-2xs sm:p-5">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Assigned Bed
                </span>
                <p className="mt-1.5 text-2xl font-black text-slate-900 sm:text-3xl">{bedDisplay}</p>
                <p className="mt-1 text-xs text-slate-500">Status: {admissionStatus}</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Monthly Rent
                </span>
                <p className="mt-1.5 text-2xl font-black text-indigo-700 sm:text-3xl">
                  {formatMoneyPKR(monthlyRent)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Per billing month</p>
              </div>
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6">
              <h2 className="mb-4 text-lg font-bold text-slate-900">Stay &amp; Agreement Summary</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <InfoTile label="Admission Date" value={formatShortDate(text(admission.admission_date))} />
                <InfoTile label="Expected Leaving" value={formatShortDate(text(admission.expected_leaving_date))} />
                <InfoTile label="Security Deposit" value={formatMoneyPKR(admission.security_deposit || 0)} />
                <InfoTile label="Contract Status" value={text(data?.contract?.status) || "Active"} />
              </div>

              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                <Link
                  href="/resident-portal/maintenance"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Report Maintenance Issue
                </Link>
                <Link
                  href="/resident-portal/inspections"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  View Room Inspections
                </Link>
                <Link
                  href="/resident-portal/contract"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  View Hostel Contract
                </Link>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-bold text-slate-900">{value}</p>
    </div>
  );
}
