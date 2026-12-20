"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ResidentNoticePopup from "@/components/notices/ResidentNoticePopup";
import ResidentDuesPopup from "@/components/resident/ResidentDuesPopup";
import FinancialSummary from "@/components/resident/FinancialSummary";
import PaymentHistory from "@/components/resident/PaymentHistory";
import { supabase } from "@/lib/supabase";
import {
  isContractSignedAndAccepted,
  getAdmissionDeposit,
  depositStateLabel,
} from "@/lib/contractWorkflow";
import { resolveAuthenticatedResident } from "@/lib/residentPortalAuth";
import { loadResidentPortalData } from "@/lib/residentPortalData";
import {
  isNoticeVisibleToResident,
  type NoticeVisibilityRecord,
} from "@/lib/noticeVisibility";
import {
  buildResidentFinancialSummary,
  type FineWaiverSummary,
} from "@/lib/residentFinancialSummary";
import {
  formatBedDisplay,
  formatMoneyPKR,
  formatShortDate,
} from "@/lib/residentPortalLabels";

type GenericRow = Record<string, unknown>;
type PortalNotice = GenericRow & NoticeVisibilityRecord;
type AccordionKey = "fees" | "payments" | "stay";

function text(value: unknown) {
  return value == null ? "" : String(value);
}

function firstText(row: GenericRow | null, keys: string[]) {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (value !== null && value !== undefined && String(value).trim() !== "") {
      return String(value);
    }
  }
  return "";
}

function residentName(row: GenericRow | null) {
  return String(row?.full_name || "Resident");
}

function roomName(row: GenericRow | null) {
  return firstText(row, ["room_number"]) || "—";
}

function bedName(row: GenericRow | null) {
  return formatBedDisplay(firstText(row, ["bed_number"]));
}

export default function ResidentPortalPage() {
  const router = useRouter();
  const [resident, setResident] = useState<GenericRow | null>(null);
  const [admission, setAdmission] = useState<GenericRow | null>(null);
  const [room, setRoom] = useState<GenericRow | null>(null);
  const [bed, setBed] = useState<GenericRow | null>(null);
  const [contract, setContract] = useState<GenericRow | null>(null);
  const [bills, setBills] = useState<GenericRow[]>([]);
  const [payments, setPayments] = useState<GenericRow[]>([]);
  const [receipts, setReceipts] = useState<GenericRow[]>([]);
  const [fineWaivers, setFineWaivers] = useState<FineWaiverSummary[]>([]);
  const [notices, setNotices] = useState<PortalNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openAccordion, setOpenAccordion] = useState<AccordionKey | null>(null);

  const loadPortalData = useCallback(async (residentId: string) => {
    setLoading(true);
    setError("");

    const portalResult = await loadResidentPortalData();
    if (!portalResult.data) {
      setError(portalResult.error);
      setLoading(false);
      return;
    }

    const protectedData = portalResult.data;
    if (protectedData.resident.id !== residentId) {
      setError("Your resident account could not be verified.");
      setLoading(false);
      return;
    }

    const [noticesResult, noticeRecipientsResult] = await Promise.all([
      supabase
        .from("notices")
        .select(
          "id::text,title,description,notice_type,audience,resident_id,room_id,status,publish_date,expiry_date,priority,pinned,show_as_popup,created_at",
        )
        .eq("status", "Published")
        .order("pinned", { ascending: false })
        .order("publish_date", { ascending: false }),
      supabase
        .from("notice_recipients")
        .select("notice_id::text")
        .eq("resident_id", residentId),
    ]);

    const activeAdmission = protectedData.admission;

    if (noticesResult.error || noticeRecipientsResult.error) {
      setError("Your portal notices could not be loaded. Please refresh and try again.");
      setLoading(false);
      return;
    }

    const currentRoomId = firstText(activeAdmission, ["room_id"]);
    const selectedNoticeIds = new Set(
      (noticeRecipientsResult.data ?? []).map((row) => text(row.notice_id)),
    );
    const filteredNotices = ((noticesResult.data ?? []) as PortalNotice[]).filter(
      (notice) =>
        isNoticeVisibleToResident(notice, residentId, currentRoomId, undefined, selectedNoticeIds),
    );

    let followupsData: Array<{ bill_id?: string; followups?: Array<Record<string, unknown>> }> = [];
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

    const billsWithFollowups = (protectedData.bills ?? []).map((bill) => {
      const followup = followupsByBill.get(String(bill.id || ""));
      return {
        ...bill,
        remaining_payment_date: followup?.remaining_payment_date ?? null,
        remaining_payment_amount: followup?.remaining_payment_amount ?? null,
        remaining_payment_note: followup?.remaining_payment_note ?? null,
        remaining_payment_status: followup?.remaining_payment_status ?? null,
      };
    });

    setResident(protectedData.resident);
    setAdmission(activeAdmission);
    setRoom(protectedData.room);
    setBed(protectedData.bed);
    setContract(protectedData.contract);
    setBills(billsWithFollowups);
    setPayments(protectedData.payments);
    setReceipts(protectedData.receipts);
    setFineWaivers(protectedData.fineWaivers ?? []);
    setNotices(filteredNotices);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function initializePortal() {
      setLoading(true);
      setError("");

      try {
        const resolved = await resolveAuthenticatedResident();
        if (!active) return;
        if (!resolved.resident) {
          setResident(null);
          setLoading(false);
          setError(
            resolved.error ||
              "No resident record exists for your account. Please contact the hostel administrator.",
          );
          return;
        }

        await loadPortalData(resolved.resident.id);
      } catch {
        if (active) {
          setError("Unable to load your resident portal right now. Please try again.");
          setLoading(false);
        }
      }
    }

    void initializePortal();
    return () => {
      active = false;
    };
  }, [loadPortalData]);

  async function logout() {
    setLoading(true);
    setError("");
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const admissionStatus = firstText(admission, ["status"]);
  const hasActiveAdmission = admissionStatus === "Active";
  const contractSigned = isContractSignedAndAccepted(contract);
  const deposit = getAdmissionDeposit(admission, bills, payments);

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

  function toggleAccordion(key: AccordionKey) {
    setOpenAccordion((prev) => (prev === key ? null : key));
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl space-y-5">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="grid gap-5 md:grid-cols-2">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (!resident) {
    return (
      <main className="min-h-screen bg-slate-100 p-4 sm:p-6">
        <div className="mx-auto flex min-h-[75vh] max-w-md items-center">
          <section className="w-full rounded-3xl border border-slate-200 bg-white p-7 shadow-xl">
            <div className="flex flex-col items-center justify-center text-center">
              <img
                src="/logo.jpg"
                alt="Al Riwaaq Girls Hostel logo"
                className="mb-4 h-16 w-16 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/60 shadow-sm"
              />
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0E432C]">
                Al Riwaaq Girls Hostel
              </p>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">Resident Portal</h1>
              <p className="mt-2 text-sm text-slate-500">
                {error || "Sign in with your account to access your resident portal."}
              </p>
            </div>
            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Go to Login
              </button>
              <button
                type="button"
                onClick={logout}
                className="w-full rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Logout
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const totalDue = financial.totalPayableWithFines;
  const isOverdue = financial.accountStatus === "Overdue" || financial.fineDue > 0;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <ResidentNoticePopup notices={notices} residentId={text(resident.id)} />
      <ResidentDuesPopup
        residentId={text(resident.id)}
        residentName={residentName(resident)}
        roomName={roomName(room)}
        bedName={bedName(bed)}
        admission={admission}
        room={room}
        bed={bed}
        bills={bills}
        payments={payments}
        fineWaivers={fineWaivers}
      />

      <div className="mx-auto max-w-6xl space-y-5">
        {/* 1. Simple Top Summary Strip */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-center gap-3.5">
              <img
                src="/logo.jpg"
                alt="Al Riwaaq Girls Hostel logo"
                className="hidden h-14 w-14 shrink-0 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/55 sm:block"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0E432C]">
                  Al Riwaaq Girls Hostel
                </p>
                <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
                  Welcome, {residentName(resident)}
                </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 sm:text-sm">
                <span className="rounded-lg bg-slate-100 px-2 py-0.5">
                  Room: <strong className="text-slate-900">{roomName(room)}</strong>
                </span>
                <span className="rounded-lg bg-slate-100 px-2 py-0.5">
                  Bed: <strong className="text-slate-900">{bedName(bed)}</strong>
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    hasActiveAdmission
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      hasActiveAdmission ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                  {hasActiveAdmission ? "Active Resident" : "Pending Admission"}
                </span>
              </div>
              </div>
            </div>

            {/* Single Clear Account Balance Box */}
            <div
              className={`flex flex-col gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between md:min-w-[330px] ${
                totalDue > 0
                  ? isOverdue
                    ? "border-red-200 bg-red-50/70"
                    : "border-amber-200 bg-amber-50/70"
                  : "border-emerald-200 bg-emerald-50/70"
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  {totalDue > 0 ? "Total Payable Now" : "Account Status"}
                </p>
                <p
                  className={`mt-0.5 text-xl font-black sm:text-2xl ${
                    totalDue > 0
                      ? isOverdue
                        ? "text-red-700"
                        : "text-amber-800"
                      : "text-emerald-700"
                  }`}
                >
                  {totalDue > 0 ? formatMoneyPKR(totalDue) : "All Clear (Rs 0)"}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {totalDue > 0
                    ? financial.paymentDeadline
                      ? `Due by ${formatShortDate(financial.paymentDeadline)}`
                      : "Pending payment on account"
                    : "No overdue bills or fines"}
                </p>
              </div>
              <Link
                href={totalDue > 0 ? "/resident-portal/payments" : "/resident-portal/bills"}
                className={`inline-flex min-h-[42px] items-center justify-center rounded-xl px-4 py-2 text-sm font-bold text-white shadow-xs transition ${
                  totalDue > 0
                    ? "bg-indigo-600 hover:bg-indigo-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {totalDue > 0 ? "Pay Now" : "View Bills"}
              </Link>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Onboarding Notice only when admission is not yet Active */}
        {!hasActiveAdmission && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wide text-amber-900">
              Complete These Steps to Activate Your Stay
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <Link
                href="/resident-portal/profile"
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 hover:border-indigo-300"
              >
                <span>1. Complete Profile</span>
                <span className="text-xs font-bold text-indigo-600">Open →</span>
              </Link>
              <Link
                href="/resident-portal/contract"
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 hover:border-indigo-300"
              >
                <span>2. Sign Contract ({contractSigned ? "Done" : "Pending"})</span>
                <span className="text-xs font-bold text-indigo-600">Open →</span>
              </Link>
              <Link
                href="/resident-portal/payments"
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 hover:border-indigo-300"
              >
                <span>3. Deposit ({depositStateLabel(deposit.state)})</span>
                <span className="text-xs font-bold text-indigo-600">Pay →</span>
              </Link>
            </div>
          </section>
        )}

        {/* 2. UMT-Style 2x2 Category Directory Cards */}
        <section className="grid gap-4 md:grid-cols-2 sm:gap-5">
          <DirectoryCard
            title="FEES & PAYMENTS"
            accent="from-sky-400 to-indigo-600"
            titleColor="text-sky-700"
            icon={<CardWalletIcon className="h-7 w-7 text-sky-600" />}
            watermark={<CardWalletIcon className="h-28 w-28 text-sky-500/10" />}
            links={[
              {
                label: "Pay Monthly Fee / Upload Receipt",
                hint: "Submit bank transfer slip or receipt photo",
                href: "/resident-portal/payments",
              },
              {
                label: "View My Bills & Late Fines",
                hint: "Check rent, electricity, AC, and overdue fine details",
                href: "/resident-portal/bills",
              },
              {
                label: "Download Payment Receipts",
                hint: "Get verified PDF receipts for your payments",
                href: "/resident-portal/payments#receipt-history",
              },
              {
                label: "Request a Late Fine Waiver",
                hint: "Submit a waiver request for overdue bill fines",
                href: "/resident-portal/bills?tab=waivers",
              },
            ]}
          />

          <DirectoryCard
            title="MY ROOM & STAY"
            accent="from-emerald-400 to-teal-600"
            titleColor="text-emerald-700"
            icon={<BedStayIcon className="h-7 w-7 text-emerald-600" />}
            watermark={<BedStayIcon className="h-28 w-28 text-emerald-500/10" />}
            links={[
              {
                label: "My Room & Bed Details",
                hint: `Room ${roomName(room)} · Bed ${bedName(bed)} · Monthly rent`,
                href: "/resident-portal/room",
              },
              {
                label: "Contract Agreement & Hostel Rules",
                hint: contractSigned ? "View active contract & PDF" : "Review and sign your agreement",
                href: "/resident-portal/contract",
              },
              {
                label: "Room Inspection Reports",
                hint: "Check check-in, routine & condition reports",
                href: "/resident-portal/inspections",
              },
            ]}
          />

          <DirectoryCard
            title="REQUESTS & NOTICES"
            accent="from-amber-400 to-orange-500"
            titleColor="text-amber-700"
            icon={<WrenchAlertIcon className="h-7 w-7 text-amber-600" />}
            watermark={<WrenchAlertIcon className="h-28 w-28 text-amber-500/10" />}
            links={[
              {
                label: "Submit a Maintenance Request",
                hint: "Report electrical, plumbing, furniture, or Wi-Fi issues",
                href: "/resident-portal/maintenance",
              },
              {
                label: "Track My Maintenance Status",
                hint: "View live repair progress and staff updates",
                href: "/resident-portal/maintenance#my-requests",
              },
              {
                label: `Hostel Notices & Announcements${notices.length > 0 ? ` (${notices.length})` : ""}`,
                hint: "Read important updates shared by hostel management",
                href: "/resident-portal/notices",
              },
            ]}
          />

          <DirectoryCard
            title="MY ACCOUNT & PROFILE"
            accent="from-violet-500 to-fuchsia-600"
            titleColor="text-violet-700"
            icon={<UserShieldIcon className="h-7 w-7 text-violet-600" />}
            watermark={<UserShieldIcon className="h-28 w-28 text-violet-500/10" />}
            links={[
              {
                label: "My Profile & Emergency Contacts",
                hint: "View or complete your personal & guardian info",
                href: "/resident-portal/profile",
              },
              {
                label: "CNIC & Hostel Documents",
                hint: "Upload photo, resident CNIC & guardian ID",
                href: "/resident-portal/profile#documents",
              },
              {
                label: "Change Portal Password",
                hint: "Update your resident login password securely",
                href: "/resident-portal/change-password",
              },
            ]}
          />
        </section>

        {/* 3. Expandable Details Bars (UMT-style bottom accordions) */}
        <section className="space-y-2.5 pt-1">
          <AccordionSection
            title="Fee Breakdown & Late Fines"
            subtitle={
              totalDue > 0
                ? `Total payable: ${formatMoneyPKR(totalDue)} (tap to view breakdown)`
                : "No unpaid balance on your account"
            }
            open={openAccordion === "fees"}
            onToggle={() => toggleAccordion("fees")}
          >
            <FinancialSummary
              admission={admission}
              room={room}
              bed={bed}
              bills={bills}
              payments={payments}
              fineWaivers={fineWaivers}
            />
          </AccordionSection>

          <AccordionSection
            title="My Payment History & Receipts"
            subtitle="Tap to view past verified payments and download receipts"
            open={openAccordion === "payments"}
            onToggle={() => toggleAccordion("payments")}
          >
            <PaymentHistory
              admission={admission}
              room={room}
              bed={bed}
              bills={bills}
              payments={payments}
              receipts={receipts}
              fineWaivers={fineWaivers}
              onViewFinancialSummary={() => setOpenAccordion("fees")}
            />
          </AccordionSection>

          <AccordionSection
            title="Room, Admission & Latest Notices"
            subtitle="Tap to check your admission dates, security deposit, and recent notices"
            open={openAccordion === "stay"}
            onToggle={() => toggleAccordion("stay")}
          >
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <MiniInfo label="Room" value={roomName(room)} />
                <MiniInfo label="Bed" value={bedName(bed)} />
                <MiniInfo
                  label="Monthly Rent"
                  value={formatMoneyPKR(admission?.monthly_rent ?? room?.monthly_rent ?? 0)}
                />
                <MiniInfo
                  label="Deposit"
                  value={formatMoneyPKR(admission?.security_deposit ?? 0)}
                />
                <MiniInfo
                  label="Admission Date"
                  value={formatShortDate(firstText(admission, ["admission_date"]))}
                />
                <MiniInfo
                  label="Expected Leaving"
                  value={formatShortDate(firstText(admission, ["expected_leaving_date"]))}
                />
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Recent Notices</h3>
                  <Link
                    href="/resident-portal/notices"
                    className="text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    View all →
                  </Link>
                </div>
                {notices.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                    No hostel notices posted right now.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {notices.slice(0, 3).map((notice) => (
                      <article
                        key={text(notice.id)}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900">
                            {notice.pinned ? "📌 " : ""}
                            {firstText(notice, ["title"]) || "Notice"}
                          </h4>
                          <span className="shrink-0 text-[11px] text-slate-500">
                            {formatShortDate(firstText(notice, ["publish_date"]))}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {firstText(notice, ["description"])}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </AccordionSection>
        </section>
      </div>
    </main>
  );
}

function DirectoryCard({
  title,
  accent,
  titleColor,
  icon,
  watermark,
  links,
}: {
  title: string;
  accent: string;
  titleColor: string;
  icon: ReactNode;
  watermark: ReactNode;
  links: Array<{ label: string; hint: string; href: string }>;
}) {
  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition hover:shadow-md">
      {/* Right Colored Accent Bar (UMT-style) */}
      <div className={`absolute inset-y-0 right-0 w-3 bg-gradient-to-b ${accent}`} />

      {/* Subtle Watermark Graphic */}
      <div className="pointer-events-none absolute right-6 bottom-3 hidden sm:block">
        {watermark}
      </div>

      <div className="relative p-5 pr-8 sm:p-6 sm:pr-10">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-100">
            {icon}
          </div>
          <h2
            className={`border-b-2 border-current/20 pb-0.5 text-sm font-extrabold tracking-wide uppercase ${titleColor}`}
          >
            {title}
          </h2>
        </div>

        <ul className="mt-4 space-y-2">
          {links.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition hover:bg-slate-50 active:bg-slate-100"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 group-hover:text-indigo-700">
                    {item.label}
                  </p>
                  <p className="truncate text-xs text-slate-500">{item.hint}</p>
                </div>
                <span className="shrink-0 text-sm font-bold text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-600">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function AccordionSection({
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 bg-slate-100/80 px-4 py-3 text-left transition hover:bg-slate-100 sm:px-5"
      >
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900">{title}</p>
          <p className="truncate text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-base font-bold text-slate-700 shadow-2xs ring-1 ring-slate-200">
          {open ? "−" : "+"}
        </span>
      </button>
      {open && <div className="border-t border-slate-200 p-4 sm:p-5">{children}</div>}
    </div>
  );
}

function MiniInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-slate-900">{value}</p>
    </div>
  );
}

function CardWalletIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
      <path d="M6 15h4" />
    </svg>
  );
}

function BedStayIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7v11" />
      <path d="M3 11h18v7" />
      <path d="M3 16h18" />
      <path d="M7 11V7h5v4" />
    </svg>
  );
}

function WrenchAlertIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  );
}

function UserShieldIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}
