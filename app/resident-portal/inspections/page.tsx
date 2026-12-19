/* eslint-disable @next/next/no-img-element -- Existing Supabase photo URLs are not restricted to a configured image host. */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import { supabase } from "@/lib/supabase";
import { resolveAuthenticatedResident } from "@/lib/residentPortalAuth";
import { inspectionPhotoUrl } from "@/lib/inspectionStorage";
import { formatBedDisplay, formatMoneyPKR, formatShortDate } from "@/lib/residentPortalLabels";

type ResidentInspection = {
  id: string;
  inspection_number: string | null;
  inspection_date: string;
  inspection_type: string | null;
  inspector_name: string | null;
  room_id: string | null;
  bed_id: string | null;
  cleanliness: string | null;
  electrical_status: string | null;
  plumbing_status: string | null;
  furniture_condition: string | null;
  wall_floor_status: string | null;
  overall_status: string | null;
  notes: string | null;
  damage_found: boolean | null;
  damage_description: string | null;
  estimated_damage_cost: number | null;
  actual_damage_cost: number | null;
  status: string | null;
  before_photos: unknown;
  after_photos: unknown;
  photos: unknown;
  created_at: string;
  room_number?: string;
  bed_number?: string;
};

type LegacyInspection = {
  id: string;
  inspection_date: string;
  damage_notes: string | null;
};

const photos = (input: unknown) =>
  (Array.isArray(input)
    ? input.filter((item): item is string => typeof item === "string" && item.length > 0)
    : []
  ).map(inspectionPhotoUrl);
const unique = (values: string[]) => Array.from(new Set(values));

function money(value: unknown) {
  return formatMoneyPKR(value);
}

function statusBadgeClass(status: string | null) {
  const s = String(status || "").toLowerCase();
  if (s === "completed") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (s === "pending") return "bg-amber-100 text-amber-800 border-amber-200";
  if (s === "cancelled") return "bg-slate-200 text-slate-700 border-slate-300";
  return "bg-blue-100 text-blue-800 border-blue-200";
}

export default function ResidentInspectionsPage() {
  const [inspections, setInspections] = useState<ResidentInspection[]>([]);
  const [legacy, setLegacy] = useState<LegacyInspection[]>([]);
  const [selectedInspection, setSelectedInspection] = useState<ResidentInspection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const auth = await resolveAuthenticatedResident();
      if (!auth.resident) {
        setError(auth.error || "Your resident profile could not be verified.");
        setLoading(false);
        return;
      }

      const [currentResult, legacyResult, roomsResult, bedsResult] = await Promise.all([
        supabase
          .from("room_inspections")
          .select(
            "id,inspection_number,inspection_date,inspection_type,inspector_name,room_id,bed_id,cleanliness,electrical_status,plumbing_status,furniture_condition,wall_floor_status,overall_status,notes,damage_found,damage_description,estimated_damage_cost,actual_damage_cost,status,before_photos,after_photos,photos,created_at",
          )
          .eq("resident_id", auth.resident.id)
          .order("inspection_date", { ascending: false }),
        supabase
          .from("inspections")
          .select("id,inspection_date,damage_notes")
          .eq("resident_id", auth.resident.id)
          .order("inspection_date", { ascending: false }),
        supabase.from("rooms").select("id,room_number"),
        supabase.from("beds").select("id,bed_number"),
      ]);

      if (currentResult.error) {
        setError("Your inspection records could not be loaded. Please refresh and try again.");
        setLoading(false);
        return;
      }

      const roomMap = new Map((roomsResult.data ?? []).map((r) => [r.id, String(r.room_number ?? "")]));
      const bedMap = new Map((bedsResult.data ?? []).map((b) => [b.id, String(b.bed_number ?? "")]));

      const enriched: ResidentInspection[] = (currentResult.data ?? []).map((item) => ({
        ...item,
        room_number: item.room_id ? roomMap.get(item.room_id) || "—" : "—",
        bed_number: item.bed_id ? formatBedDisplay(bedMap.get(item.bed_id) || "") : "—",
      }));

      setInspections(enriched);
      setLegacy((legacyResult.data ?? []) as LegacyInspection[]);
    } catch {
      setError("Failed to load inspection history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const modalGalleries = useMemo(() => {
    if (!selectedInspection) return [];
    return [
      { title: "Before / Check-in Photos", urls: unique(photos(selectedInspection.before_photos)) },
      { title: "After / Check-out Photos", urls: unique(photos(selectedInspection.after_photos)) },
      { title: "Damage & Inspection Evidence", urls: unique(photos(selectedInspection.photos)) },
    ];
  }, [selectedInspection]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <ResidentPageHeader
          title="Room Inspections"
          description="View room condition checks, inspector notes, and any damage reports."
        />

        {error && (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 shadow-2xs">
            ⚠️ {error}
          </section>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((k) => (
              <div key={k} className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : inspections.length + legacy.length === 0 ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-2xs sm:rounded-3xl">
            <h3 className="text-lg font-bold text-slate-800">No Inspection Records Found</h3>
            <p className="mt-1 text-sm text-slate-500">
              Your room does not have any inspection reports recorded yet.
            </p>
          </section>
        ) : (
          <section className="space-y-4">
            {inspections.map((item) => {
              const allPhotos = [
                ...photos(item.before_photos),
                ...photos(item.after_photos),
                ...photos(item.photos),
              ];

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <p className="font-mono text-xs font-bold uppercase tracking-wider text-indigo-600">
                        {item.inspection_number || "Inspection Report"}
                      </p>
                      <h2 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
                        {item.inspection_type || "Room Inspection"}
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Date: <strong>{formatShortDate(item.inspection_date)}</strong> · Room:{" "}
                        <strong>{item.room_number || "—"}</strong> · Bed:{" "}
                        <strong>{item.bed_number || "—"}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${statusBadgeClass(
                          item.status,
                        )}`}
                      >
                        {item.status || "Completed"}
                      </span>

                      <button
                        type="button"
                        onClick={() => setSelectedInspection(item)}
                        className="min-h-[38px] rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
                      >
                        View Report
                      </button>

                      <Link
                        href={`/resident-portal/inspections/${item.id}`}
                        className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Print
                      </Link>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                    <ScoreCard label="Overall" value={item.overall_status || "Good"} />
                    <ScoreCard label="Cleanliness" value={item.cleanliness || "Good"} />
                    <ScoreCard label="Electrical" value={item.electrical_status || "Good"} />
                    <ScoreCard label="Plumbing" value={item.plumbing_status || "Good"} />
                    <ScoreCard label="Furniture" value={item.furniture_condition || "Good"} />
                    <ScoreCard label="Wall & Floor" value={item.wall_floor_status || "Good"} />
                  </div>

                  {Boolean(item.damage_found) && (
                    <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                      <p className="font-bold">⚠️ Damage Noted: {item.damage_description || "Damage detected during inspection."}</p>
                      {(Number(item.estimated_damage_cost || 0) > 0 || Number(item.actual_damage_cost || 0) > 0) && (
                        <div className="mt-1.5 text-xs font-semibold">
                          Estimated Cost: {money(item.estimated_damage_cost)} · Actual Cost: {money(item.actual_damage_cost)}
                        </div>
                      )}
                    </div>
                  )}

                  {item.notes && (
                    <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
                      <strong>Inspector Notes:</strong> {item.notes}
                    </p>
                  )}

                  {allPhotos.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Photos ({allPhotos.length})
                      </p>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {allPhotos.slice(0, 4).map((url, index) => (
                          <a
                            key={`${url}-${index}`}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="overflow-hidden rounded-xl border border-slate-200"
                          >
                            <img
                              src={url}
                              alt={`Inspection Evidence ${index + 1}`}
                              className="h-24 w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}

            {legacy.map((item) => (
              <article
                key={`legacy-${item.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <p className="text-xs font-bold uppercase text-slate-500">Historical Inspection</p>
                <h2 className="mt-1 text-base font-bold text-slate-900">{formatShortDate(item.inspection_date)}</h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  {item.damage_notes || "No damage notes recorded."}
                </p>
              </article>
            ))}
          </section>
        )}

        {selectedInspection && (
          <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-900/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
            <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600">
                    Official Inspection Report
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold text-slate-900">
                    {selectedInspection.inspection_number || "Room Inspection Report"}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInspection(null)}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-4">
                  <div>
                    <span className="font-bold uppercase text-slate-500">Type</span>
                    <p className="mt-1 text-sm font-bold text-slate-900">{selectedInspection.inspection_type || "—"}</p>
                  </div>
                  <div>
                    <span className="font-bold uppercase text-slate-500">Date</span>
                    <p className="mt-1 text-sm font-bold text-slate-900">{formatShortDate(selectedInspection.inspection_date)}</p>
                  </div>
                  <div>
                    <span className="font-bold uppercase text-slate-500">Room &amp; Bed</span>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      Room {selectedInspection.room_number || "—"} ({selectedInspection.bed_number || "—"})
                    </p>
                  </div>
                  <div>
                    <span className="font-bold uppercase text-slate-500">Inspector</span>
                    <p className="mt-1 text-sm font-bold text-slate-900">{selectedInspection.inspector_name || "Hostel Staff"}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <ScoreCard label="Overall Condition" value={selectedInspection.overall_status || "Good"} />
                  <ScoreCard label="Cleanliness" value={selectedInspection.cleanliness || "Good"} />
                  <ScoreCard label="Electrical" value={selectedInspection.electrical_status || "Good"} />
                  <ScoreCard label="Plumbing & Water" value={selectedInspection.plumbing_status || "Good"} />
                  <ScoreCard label="Furniture" value={selectedInspection.furniture_condition || "Good"} />
                  <ScoreCard label="Walls & Floor" value={selectedInspection.wall_floor_status || "Good"} />
                </div>

                <div
                  className={`rounded-2xl border p-4 text-sm ${
                    selectedInspection.damage_found
                      ? "border-red-200 bg-red-50 text-red-800"
                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                  }`}
                >
                  <p className="font-bold">
                    {selectedInspection.damage_found ? "⚠️ Damage Detected" : "✓ No Damage Found"}
                  </p>
                  {selectedInspection.damage_found && (
                    <>
                      <p className="mt-1 text-xs leading-relaxed text-red-700">
                        {selectedInspection.damage_description || "No specific damage description recorded."}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs font-bold">
                        <span>Estimated: {money(selectedInspection.estimated_damage_cost)}</span>
                        <span>Actual: {money(selectedInspection.actual_damage_cost)}</span>
                      </div>
                    </>
                  )}
                </div>

                {selectedInspection.notes && (
                  <p className="whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                    {selectedInspection.notes}
                  </p>
                )}

                {modalGalleries.map((gal) => {
                  if (gal.urls.length === 0) return null;
                  return (
                    <div key={gal.title}>
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                        {gal.title}
                      </h3>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {gal.urls.map((url, i) => (
                          <a key={`${url}-${i}`} href={url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-slate-200">
                            <img src={url} alt={`${gal.title} ${i + 1}`} className="h-28 w-full object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <Link href={`/resident-portal/inspections/${selectedInspection.id}`} className="text-xs font-bold text-indigo-600 hover:underline">
                  Open Dedicated Report Page →
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedInspection(null)}
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function ScoreCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-bold text-slate-900">{value}</p>
    </div>
  );
}
