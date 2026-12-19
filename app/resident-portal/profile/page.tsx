"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import ProfileCompletion from "@/components/residents/ProfileCompletion";
import { supabase } from "@/lib/supabase";
import { resolveAuthenticatedResident } from "@/lib/residentPortalAuth";

type Resident = {
  id: string;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  cnic?: string | null;
  emergency_contact?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_relationship?: string | null;
  permanent_address?: string | null;
  status?: string | null;
  photo_url?: string | null;
};

function residentName(resident: Resident | null) {
  return resident?.full_name || "Resident";
}

export default function ResidentProfilePage() {
  const [resident, setResident] = useState<Resident | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sessionMissing, setSessionMissing] = useState(false);

  useEffect(() => {
    let active = true;
    setPhotoPreview(null);
    if (/^data:image\/(jpeg|png|webp);base64,/.test(resident?.photo_url || "")) {
      setPhotoPreview(resident?.photo_url || null);
      return;
    }
    if (resident?.photo_url) {
      void (async () => {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return;
        const response = await fetch("/api/resident-portal/profile/documents", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        if (!response.ok) return;
        const result = await response.json();
        if (active) {
          setPhotoPreview(
            result.documents?.find((document: { slot: string; url: string | null }) => document.slot === "photo")
              ?.url || null,
          );
        }
      })().catch(() => {
        /* fallback to initials */
      });
    }
    return () => {
      active = false;
    };
  }, [resident?.id, resident?.photo_url]);

  useEffect(() => {
    async function loadProfile() {
      const authenticated = await resolveAuthenticatedResident();
      if (!authenticated.resident) {
        setError(authenticated.error ?? "Please sign in to access your profile.");
        setSessionMissing(true);
        setLoading(false);
        return;
      }

      const { data, error: profileError } = await supabase
        .from("residents")
        .select("*")
        .eq("id", authenticated.resident.id)
        .maybeSingle();

      if (profileError) {
        setError("Your resident profile could not be loaded. Please try again.");
      } else if (!data) {
        setError("Resident profile was not found.");
      } else {
        setResident(data as Resident);
      }
      setLoading(false);
    }

    void loadProfile();
  }, []);

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-5xl space-y-5">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      </main>
    );
  }

  if (sessionMissing) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 sm:p-8">
        <div className="mx-auto max-w-xl rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">Portal login required</h1>
          <p className="mt-2 text-sm text-slate-600">Please sign in to view or complete your profile.</p>
          <Link href="/login" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">
            Go to Login
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <ResidentPageHeader
          title="My Profile & Documents"
          description="View your recorded hostel details, complete missing fields, and upload required CNIC/guardian documents."
          actions={
            <Link
              href="/resident-portal/change-password"
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Change Password
            </Link>
          }
        />

        {error && (
          <section className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </section>
        )}

        {resident && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:rounded-3xl sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-indigo-100 text-2xl font-bold text-indigo-700 sm:h-24 sm:w-24 sm:text-3xl">
                {photoPreview ? (
                  <Image
                    src={photoPreview}
                    alt={residentName(resident)}
                    width={96}
                    height={96}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                ) : (
                  residentName(resident).charAt(0).toUpperCase()
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-bold text-slate-900">{residentName(resident)}</h2>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <InfoCard label="Phone" value={resident.phone || "Not recorded"} />
                  <InfoCard label="Email" value={resident.email || "Not recorded"} />
                  <InfoCard label="CNIC" value={resident.cnic || "Not recorded"} />
                  <InfoCard label="Status" value={resident.status || "Active"} />
                </div>
              </div>
            </div>
          </section>
        )}

        {resident && (
          <ProfileCompletion
            onSubmitted={(values) =>
              setResident((current) => (current ? { ...current, ...values, id: current.id } : current))
            }
          />
        )}
      </div>
    </main>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-900">{value}</p>
    </article>
  );
}
