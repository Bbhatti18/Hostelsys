"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { supabase } from "@/lib/supabase";
import { usePermissions } from "@/lib/usePermissions";
import { getSupabaseErrorMessage } from "@/lib/supabaseErrors";

type GenericRow = Record<string, unknown>;

type BillRow = {
  id: string;
  bill_number: string;
  resident_id: string;
  admission_id: string | null;
  bill_type: string;
  billing_month: string;
  rent_amount: number;
  electricity_amount: number;
  ac_amount: number;
  other_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  due_date: string;
  bill_status: string;
  created_at: string;
};

type PaymentRow = {
  id: string;
  resident_id: string;
  bill_id: string | null;
  payment_number: string;
  payment_date: string | null;
  amount: number;
  payment_status: string;
  payment_method: string | null;
  reference_number: string | null;
  verified_at: string | null;
  created_at: string;
  payment_allocations?: Array<{
    payment_id: string;
    bill_id: string;
    amount: number;
  }>;
};

type ResidentRow = {
  id: string;
  resident_code: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  status: string | null;
};

type AdmissionRow = {
  id: string;
  resident_id: string;
  room_id: string | null;
  bed_id: string | null;
  status: string | null;
};

type RoomRow = {
  id: string;
  room_number: string;
};

type BedRow = {
  id: string;
  bed_number: string;
};

export type MonthSummary = {
  monthKey: string;
  label: string;
  year: string;
  totalBilled: number;
  rentBilled: number;
  electricityBilled: number;
  otherBilled: number;
  totalPaid: number;
  totalBalance: number;
  collectionRate: number;
  billsCount: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  overdueCount: number;
  overdueAmount: number;
  residentsCount: number;
};

const CHART_COLORS = {
  billed: "#6366f1", // Indigo
  collected: "#10b981", // Emerald
  balance: "#f59e0b", // Amber
  overdue: "#ef4444", // Red
  rent: "#4f46e5",
  utilities: "#06b6d4",
  other: "#8b5cf6",
};

const PIE_COLORS = ["#4f46e5", "#06b6d4", "#f59e0b", "#10b981", "#8b5cf6"];

function formatMoney(amount: number): string {
  return `Rs ${Math.round(amount || 0).toLocaleString("en-PK")}`;
}

function parseMonthLabel(monthKey: string): string {
  if (!monthKey) return "Unknown Month";
  if (monthKey.toLowerCase() === "security deposit") return "Security Deposits";
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    const [year, month] = monthKey.split("-");
    const date = new Date(Number(year), Number(month) - 1, 1);
    return date.toLocaleString("en-US", { month: "long", year: "numeric" });
  }
  return monthKey;
}

export default function RevenueModule() {
  const { isSuperAdmin, canViewRevenue, loading: permissionsLoading } = usePermissions();

  const [bills, setBills] = useState<BillRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [residents, setResidents] = useState<ResidentRow[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionRow[]>([]);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [beds, setBeds] = useState<BedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters & Active selection
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"overview" | "residents" | "cash_inflow">("overview");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortField, setSortField] = useState<"balance" | "billed" | "paid" | "name" | "dueDate">("balance");
  const [sortAsc, setSortAsc] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [
        billsRes,
        paymentsRes,
        residentsRes,
        admissionsRes,
        roomsRes,
        bedsRes,
      ] = await Promise.all([
        supabase
          .from("bills")
          .select(
            "id, bill_number, resident_id, admission_id, bill_type, billing_month, rent_amount, electricity_amount, ac_amount, other_amount, discount_amount, total_amount, paid_amount, balance_amount, due_date, bill_status, created_at",
          ),
        supabase
          .from("payments")
          .select(
            "id, resident_id, bill_id, payment_number, payment_date, amount, payment_status, payment_method, reference_number, verified_at, created_at, payment_allocations(payment_id,bill_id,amount)",
          ),
        supabase
          .from("residents")
          .select("id, resident_code, full_name, phone, email, status"),
        supabase
          .from("admissions")
          .select("id, resident_id, room_id, bed_id, status"),
        supabase.from("rooms").select("id, room_number"),
        supabase.from("beds").select("id, bed_number"),
      ]);

      if (billsRes.error) throw new Error(getSupabaseErrorMessage(billsRes.error, "Failed to load bills."));
      if (paymentsRes.error) throw new Error(getSupabaseErrorMessage(paymentsRes.error, "Failed to load payments."));

      setBills((billsRes.data ?? []) as unknown as BillRow[]);
      setPayments((paymentsRes.data ?? []) as unknown as PaymentRow[]);
      setResidents((residentsRes.data ?? []) as unknown as ResidentRow[]);
      setAdmissions((admissionsRes.data ?? []) as unknown as AdmissionRow[]);
      setRooms((roomsRes.data ?? []) as unknown as RoomRow[]);
      setBeds((bedsRes.data ?? []) as unknown as BedRow[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load revenue data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Index maps for fast lookups
  const residentsMap = useMemo(() => new Map(residents.map((r) => [r.id, r])), [residents]);
  const admissionsMap = useMemo(() => new Map(admissions.map((a) => [a.id, a])), [admissions]);
  const roomsMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const bedsMap = useMemo(() => new Map(beds.map((b) => [b.id, b])), [beds]);

  // Filter out unapproved / cancelled / draft bills for actual revenue accounting
  const accountingBills = useMemo(() => {
    return bills.filter((b) => {
      const status = (b.bill_status || "").trim().toLowerCase();
      return !["cancelled", "draft", "pending approval"].includes(status);
    });
  }, [bills]);

  // Distinct Month Summaries
  const monthlySummaries = useMemo(() => {
    const map = new Map<string, MonthSummary>();

    accountingBills.forEach((b) => {
      const mKey = (b.billing_month || "").trim() || "Unspecified";
      if (!map.has(mKey)) {
        map.set(mKey, {
          monthKey: mKey,
          label: parseMonthLabel(mKey),
          year: mKey.slice(0, 4) || "Other",
          totalBilled: 0,
          rentBilled: 0,
          electricityBilled: 0,
          otherBilled: 0,
          totalPaid: 0,
          totalBalance: 0,
          collectionRate: 0,
          billsCount: 0,
          paidCount: 0,
          partialCount: 0,
          pendingCount: 0,
          overdueCount: 0,
          overdueAmount: 0,
          residentsCount: 0,
        });
      }

      const item = map.get(mKey)!;
      const billed = Number(b.total_amount || 0);
      const paid = Number(b.paid_amount || 0);
      const balance = Number(b.balance_amount || 0);
      const status = (b.bill_status || "").toLowerCase();

      item.totalBilled += billed;
      item.rentBilled += Number(b.rent_amount || 0);
      item.electricityBilled += Number(b.electricity_amount || 0) + Number(b.ac_amount || 0);
      item.otherBilled += Math.max(0, Number(b.other_amount || 0) - Number(b.discount_amount || 0));
      item.totalPaid += paid;
      item.totalBalance += balance;
      item.billsCount += 1;

      if (status === "paid" || (balance <= 0 && billed > 0)) {
        item.paidCount += 1;
      } else if (status === "partially paid" || (paid > 0 && balance > 0)) {
        item.partialCount += 1;
      } else {
        item.pendingCount += 1;
      }

      const isOverdue = status === "overdue" || (balance > 0 && b.due_date && new Date(b.due_date) < new Date());
      if (isOverdue) {
        item.overdueCount += 1;
        item.overdueAmount += balance;
      }
    });

    // Compute collection rates and resident counts
    map.forEach((item, key) => {
      item.collectionRate = item.totalBilled > 0 ? Math.min(100, Math.round((item.totalPaid / item.totalBilled) * 100)) : 0;
      const residentIds = new Set(accountingBills.filter((b) => b.billing_month === key).map((b) => b.resident_id));
      item.residentsCount = residentIds.size;
    });

    // Sort: standard YYYY-MM descending, then other months
    return Array.from(map.values()).sort((a, b) => {
      const isDateA = /^\d{4}-\d{2}$/.test(a.monthKey);
      const isDateB = /^\d{4}-\d{2}$/.test(b.monthKey);
      if (isDateA && isDateB) return b.monthKey.localeCompare(a.monthKey);
      if (isDateA) return -1;
      if (isDateB) return 1;
      return a.label.localeCompare(b.label);
    });
  }, [accountingBills]);

  // Chronological list for trends (e.g. September -> October -> November)
  const chartTrendData = useMemo(() => {
    return [...monthlySummaries]
      .filter((m) => /^\d{4}-\d{2}$/.test(m.monthKey))
      .reverse()
      .map((m) => ({
        month: m.label.replace(/\s\d{4}$/, ""), // e.g. "Nov"
        fullMonth: m.label,
        Billed: m.totalBilled,
        Collected: m.totalPaid,
        Balance: m.totalBalance,
        rate: m.collectionRate,
      }));
  }, [monthlySummaries]);

  // Active Month or Aggregated Metrics
  const activeMetrics = useMemo(() => {
    if (selectedMonth === "all") {
      const totalBilled = monthlySummaries.reduce((sum, m) => sum + m.totalBilled, 0);
      const totalPaid = monthlySummaries.reduce((sum, m) => sum + m.totalPaid, 0);
      const totalBalance = monthlySummaries.reduce((sum, m) => sum + m.totalBalance, 0);
      const rentBilled = monthlySummaries.reduce((sum, m) => sum + m.rentBilled, 0);
      const electricityBilled = monthlySummaries.reduce((sum, m) => sum + m.electricityBilled, 0);
      const otherBilled = monthlySummaries.reduce((sum, m) => sum + m.otherBilled, 0);
      const overdueAmount = monthlySummaries.reduce((sum, m) => sum + m.overdueAmount, 0);
      const overdueCount = monthlySummaries.reduce((sum, m) => sum + m.overdueCount, 0);
      const billsCount = monthlySummaries.reduce((sum, m) => sum + m.billsCount, 0);
      const rate = totalBilled > 0 ? Math.min(100, Math.round((totalPaid / totalBilled) * 100)) : 0;

      return {
        label: "All Months (All-Time)",
        totalBilled,
        totalPaid,
        totalBalance,
        rentBilled,
        electricityBilled,
        otherBilled,
        collectionRate: rate,
        overdueAmount,
        overdueCount,
        billsCount,
        residentsCount: new Set(accountingBills.map((b) => b.resident_id)).size,
      };
    }

    const found = monthlySummaries.find((m) => m.monthKey === selectedMonth);
    if (found) return found;

    return {
      label: parseMonthLabel(selectedMonth),
      totalBilled: 0,
      totalPaid: 0,
      totalBalance: 0,
      rentBilled: 0,
      electricityBilled: 0,
      otherBilled: 0,
      collectionRate: 0,
      overdueAmount: 0,
      overdueCount: 0,
      billsCount: 0,
      residentsCount: 0,
    };
  }, [selectedMonth, monthlySummaries, accountingBills]);

  // Revenue Stream Composition Data for Pie Chart
  const revenueComposition = useMemo(() => {
    const rent = activeMetrics.rentBilled || 0;
    const utilities = activeMetrics.electricityBilled || 0;
    const other = activeMetrics.otherBilled || 0;

    const data = [
      { name: "Room Rent", value: rent },
      { name: "Electricity & AC", value: utilities },
    ];
    if (other > 0) {
      data.push({ name: "Other Fees", value: other });
    }
    return data.filter((d) => d.value > 0);
  }, [activeMetrics]);

  // Filtered resident bills for table
  const filteredResidentBills = useMemo(() => {
    let list = accountingBills;

    if (selectedMonth !== "all") {
      list = list.filter((b) => b.billing_month === selectedMonth);
    }

    if (statusFilter !== "all") {
      list = list.filter((b) => {
        const balance = Number(b.balance_amount || 0);
        const status = (b.bill_status || "").toLowerCase();
        if (statusFilter === "Paid") return status === "paid" || balance <= 0;
        if (statusFilter === "Partially Paid") return status === "partially paid" || (Number(b.paid_amount || 0) > 0 && balance > 0);
        if (statusFilter === "Overdue") return status === "overdue" || (balance > 0 && b.due_date && new Date(b.due_date) < new Date());
        if (statusFilter === "Pending") return status === "pending" && balance > 0;
        return true;
      });
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((b) => {
        const resident = residentsMap.get(b.resident_id);
        const admission = b.admission_id ? admissionsMap.get(b.admission_id) : undefined;
        const room = admission?.room_id ? roomsMap.get(admission.room_id) : undefined;
        const bed = admission?.bed_id ? bedsMap.get(admission.bed_id) : undefined;

        const nameMatch = (resident?.full_name || "").toLowerCase().includes(q);
        const codeMatch = (resident?.resident_code || "").toLowerCase().includes(q);
        const phoneMatch = (resident?.phone || "").toLowerCase().includes(q);
        const billNumMatch = (b.bill_number || "").toLowerCase().includes(q);
        const roomMatch = (room?.room_number || "").toLowerCase().includes(q);
        const bedMatch = (bed?.bed_number || "").toLowerCase().includes(q);

        return nameMatch || codeMatch || phoneMatch || billNumMatch || roomMatch || bedMatch;
      });
    }

    // Sort
    return [...list].sort((a, b) => {
      let comp = 0;
      if (sortField === "balance") {
        comp = Number(b.balance_amount || 0) - Number(a.balance_amount || 0);
      } else if (sortField === "billed") {
        comp = Number(b.total_amount || 0) - Number(a.total_amount || 0);
      } else if (sortField === "paid") {
        comp = Number(b.paid_amount || 0) - Number(a.paid_amount || 0);
      } else if (sortField === "dueDate") {
        comp = (a.due_date || "").localeCompare(b.due_date || "");
      } else if (sortField === "name") {
        const nameA = residentsMap.get(a.resident_id)?.full_name || "";
        const nameB = residentsMap.get(b.resident_id)?.full_name || "";
        comp = nameA.localeCompare(nameB);
      }
      return sortAsc ? -comp : comp;
    });
  }, [
    accountingBills,
    selectedMonth,
    statusFilter,
    search,
    sortField,
    sortAsc,
    residentsMap,
    admissionsMap,
    roomsMap,
    bedsMap,
  ]);

  // Verified cash payments in the selected month
  const verifiedCashPayments = useMemo(() => {
    let list = payments.filter((p) => (p.payment_status || "").toLowerCase() === "verified");

    if (selectedMonth !== "all") {
      list = list.filter((p) => {
        const transMonth = (p.verified_at || p.payment_date || p.created_at || "").slice(0, 7);
        return transMonth === selectedMonth;
      });
    }

    return list.sort((a, b) => {
      const dateA = a.verified_at || a.payment_date || a.created_at || "";
      const dateB = b.verified_at || b.payment_date || b.created_at || "";
      return dateB.localeCompare(dateA);
    });
  }, [payments, selectedMonth]);

  // Export to CSV
  function handleExportCsv() {
    if (!filteredResidentBills.length) {
      alert("No revenue records available to export for the current filters.");
      return;
    }

    const headers = [
      "Resident Name",
      "Resident Code",
      "Phone",
      "Room",
      "Bed",
      "Bill Number",
      "Billing Month",
      "Bill Type",
      "Rent Amount",
      "Electricity / Utilities",
      "Total Invoiced",
      "Paid / Collected",
      "Balance Due",
      "Due Date",
      "Status",
    ];

    const escape = (str: unknown) => `"${String(str ?? "").replace(/"/g, '""')}"`;

    const rows = filteredResidentBills.map((b) => {
      const res = residentsMap.get(b.resident_id);
      const adm = b.admission_id ? admissionsMap.get(b.admission_id) : undefined;
      const rm = adm?.room_id ? roomsMap.get(adm.room_id) : undefined;
      const bd = adm?.bed_id ? bedsMap.get(adm.bed_id) : undefined;

      return [
        escape(res?.full_name || "Unknown"),
        escape(res?.resident_code || ""),
        escape(res?.phone || ""),
        escape(rm?.room_number || ""),
        escape(bd?.bed_number || ""),
        escape(b.bill_number),
        escape(parseMonthLabel(b.billing_month)),
        escape(b.bill_type),
        Number(b.rent_amount || 0),
        Number(b.electricity_amount || 0) + Number(b.ac_amount || 0),
        Number(b.total_amount || 0),
        Number(b.paid_amount || 0),
        Number(b.balance_amount || 0),
        escape(b.due_date || ""),
        escape(b.bill_status),
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `revenue-report-${selectedMonth === "all" ? "all-months" : selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handlePrint() {
    window.print();
  }

  // Permission Guard
  if (!permissionsLoading && !canViewRevenue && !isSuperAdmin) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-8 shadow-xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 font-bold text-2xl">
            !
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">Restricted Access</h2>
          <p className="mt-2 text-sm text-slate-600">
            Monthly Revenue Financials are reserved for Hostel Administrators and Accounts Managers.
            Please contact the Super Admin if you need access.
          </p>
          <div className="mt-6">
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-7xl space-y-6 print:space-y-4">
        {/* Top Header Bar */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5 print:hidden">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                Return to Dashboard
              </Link>
              <Link
                href="/billing?type=Rent"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
              >
                Rent Bills
              </Link>
              <span className="text-xs text-slate-300">•</span>
              <span className="inline-flex items-center rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 border border-indigo-100">
                Finance & Accounts
              </span>
              <span className="text-xs text-slate-400">•</span>
              <span className="text-xs font-medium text-slate-500">Live Financial Ledger</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Revenue Analytics & Monthly Records
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Analyze monthly invoiced revenue, verified cash collections, outstanding balances, and resident breakdowns.
            </p>
          </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            <svg className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 21h5v-5" />
            </svg>
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || !filteredResidentBills.length}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            <svg className="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
            Export CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect width="12" height="8" x="6" y="14" />
            </svg>
            Print Statement
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Quick Month Switcher Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs print:hidden">
        <div className="flex items-center justify-between gap-3 overflow-x-auto pb-1">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-slate-400 px-2">
              Select Month:
            </span>

            {/* All Months pill */}
            <button
              type="button"
              onClick={() => setSelectedMonth("all")}
              className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedMonth === "all"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              All Months (Overview)
            </button>

            {/* Monthly Pills */}
            {monthlySummaries.map((m) => {
              const isSelected = selectedMonth === m.monthKey;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => setSelectedMonth(m.monthKey)}
                  className={`group shrink-0 inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <span>{m.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : m.collectionRate >= 80
                        ? "bg-emerald-100 text-emerald-800"
                        : m.collectionRate >= 50
                        ? "bg-amber-100 text-amber-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {m.collectionRate}%
                  </span>
                </button>
              );
            })}
          </div>

          <div className="shrink-0 text-xs text-slate-400 pl-4 border-l border-slate-200">
            Viewing: <span className="font-semibold text-slate-700">{activeMetrics.label}</span>
          </div>
        </div>
      </div>

      {/* KPI Cards for Selected Month / All-time */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Invoiced */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Invoiced
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" x2="8" y1="13" y2="13" />
                <line x1="16" x2="8" y1="17" y2="17" />
              </svg>
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {formatMoney(activeMetrics.totalBilled)}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Rent: {formatMoney(activeMetrics.rentBilled)} • Utilities: {formatMoney(activeMetrics.electricityBilled)}
          </p>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400 border-t border-slate-100 pt-2">
            <span>{activeMetrics.billsCount} bills issued</span>
            <span>•</span>
            <span>{activeMetrics.residentsCount} residents</span>
          </div>
        </div>

        {/* Card 2: Total Collected */}
        <div className="relative overflow-hidden rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Total Collected
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-emerald-700">
            {formatMoney(activeMetrics.totalPaid)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>Collection Efficiency</span>
            <span className="font-bold text-emerald-700">{activeMetrics.collectionRate}%</span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${activeMetrics.collectionRate}%` }}
            />
          </div>
        </div>

        {/* Card 3: Pending Balance */}
        <div className="relative overflow-hidden rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Pending Balance
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" x2="12" y1="8" y2="12" />
                <line x1="12" x2="12.01" y1="16" y2="16" />
              </svg>
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-amber-700">
            {formatMoney(activeMetrics.totalBalance)}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Uncollected balance for this period
          </p>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-400 border-t border-slate-100 pt-2">
            <span>Unpaid rate</span>
            <span className="font-semibold text-amber-700">
              {100 - activeMetrics.collectionRate}%
            </span>
          </div>
        </div>

        {/* Card 4: Overdue At Risk */}
        <div className="relative overflow-hidden rounded-2xl border border-red-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-red-700">
              Overdue Amount
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" x2="12" y1="9" y2="13" />
                <line x1="12" x2="12.01" y1="17" y2="17" />
              </svg>
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-red-700">
            {formatMoney(activeMetrics.overdueAmount)}
          </div>
          <p className="mt-1 text-xs text-red-600 font-medium">
            {activeMetrics.overdueCount} overdue {activeMetrics.overdueCount === 1 ? "bill" : "bills"} past deadline
          </p>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-400 border-t border-slate-100 pt-2">
            <span>Requires collection follow-up</span>
          </div>
        </div>
      </section>

      {/* Main Tabs Navigation */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-3 print:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "overview"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Monthly Comparison & Charts
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("residents")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "residents"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Resident Bill Ledger ({filteredResidentBills.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("cash_inflow")}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === "cash_inflow"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Cash Inflow Receipts ({verifiedCashPayments.length})
          </button>
        </div>

        {selectedMonth !== "all" && (
          <div className="text-xs font-medium text-slate-500">
            Showing specific data for:{" "}
            <span className="font-bold text-indigo-600">{activeMetrics.label}</span>
          </div>
        )}
      </div>

      {/* TAB 1: OVERVIEW & MONTHLY COMPARISON */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Charts Row */}
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Chart 1: Month-over-Month Billed vs Collected Bar Chart */}
            <div className="lg:col-span-2 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Monthly Revenue Trend (Billed vs Collected)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Historical comparison of total invoices issued vs payments collected.
                  </p>
                </div>
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  Monthly Cycles
                </span>
              </div>

              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 12 }} dy={10} />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#64748b", fontSize: 11 }}
                      tickFormatter={(val) => `Rs ${(val / 1000).toFixed(0)}k`}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [formatMoney(Number(val)), name]}
                      labelFormatter={(label) => `Month: ${label}`}
                      contentStyle={{ borderRadius: "12px", border: "1px solid #e2e8f0" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />
                    <Bar dataKey="Billed" fill={CHART_COLORS.billed} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Collected" fill={CHART_COLORS.collected} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Revenue Stream Breakdown */}
            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs flex flex-col justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Revenue Composition
                </h3>
                <p className="text-xs text-slate-500">
                  Breakdown by Room Rent, Electricity & other charges.
                </p>
              </div>

              <div className="h-[200px] w-full my-auto">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={revenueComposition}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {revenueComposition.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => formatMoney(Number(val))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
                {revenueComposition.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="text-slate-600">{item.name}</span>
                    </div>
                    <span className="font-bold text-slate-900">{formatMoney(item.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Every Month Specifically: Detailed Monthly Performance Grid */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Month-by-Month Revenue Breakdown
                </h3>
                <p className="text-xs text-slate-500">
                  Click on any month to examine its resident ledger, bills, and collection status specifically.
                </p>
              </div>
              <span className="text-xs text-slate-400">
                {monthlySummaries.length} billing cycles recorded
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-700">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 rounded-l-xl">Billing Month</th>
                    <th className="px-4 py-3">Residents</th>
                    <th className="px-4 py-3 text-right">Rent Invoiced</th>
                    <th className="px-4 py-3 text-right">Utilities</th>
                    <th className="px-4 py-3 text-right font-bold text-slate-900">Total Billed</th>
                    <th className="px-4 py-3 text-right font-bold text-emerald-700">Collected</th>
                    <th className="px-4 py-3 text-right font-bold text-amber-700">Balance</th>
                    <th className="px-4 py-3 text-center">Efficiency</th>
                    <th className="px-4 py-3 text-center">Overdue</th>
                    <th className="px-4 py-3 text-right rounded-r-xl">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlySummaries.map((m) => {
                    const isSelected = selectedMonth === m.monthKey;
                    return (
                      <tr
                        key={m.monthKey}
                        className={`transition hover:bg-slate-50/80 ${
                          isSelected ? "bg-indigo-50/50" : ""
                        }`}
                      >
                        <td className="px-4 py-3.5 font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span>{m.label}</span>
                            {isSelected && (
                              <span className="rounded-md bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                Active
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {m.residentsCount} residents
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium text-slate-700">
                          {formatMoney(m.rentBilled)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium text-slate-700">
                          {formatMoney(m.electricityBilled)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                          {formatMoney(m.totalBilled)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-emerald-700">
                          {formatMoney(m.totalPaid)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-amber-700">
                          {formatMoney(m.totalBalance)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  m.collectionRate >= 80
                                    ? "bg-emerald-500"
                                    : m.collectionRate >= 50
                                    ? "bg-amber-500"
                                    : "bg-red-500"
                                }`}
                                style={{ width: `${m.collectionRate}%` }}
                              />
                            </div>
                            <span className="text-xs font-bold text-slate-700">
                              {m.collectionRate}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {m.overdueCount > 0 ? (
                            <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                              {m.overdueCount} overdue
                            </span>
                          ) : (
                            <span className="text-xs text-emerald-600 font-medium">None</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMonth(m.monthKey);
                              setActiveTab("residents");
                            }}
                            className="rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 hover:text-indigo-900"
                          >
                            Drill Down →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DETAILED RESIDENT BILL LEDGER */}
      {activeTab === "residents" && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Resident Billing & Collection Ledger
              </h3>
              <p className="text-xs text-slate-500">
                Detailed record of every resident&apos;s bill, payment, and outstanding balance for{" "}
                <span className="font-semibold text-indigo-600">{activeMetrics.label}</span>.
              </p>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search resident, room, bill..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-56 rounded-xl border border-slate-300 bg-white px-3 py-1.5 pl-8 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
                <svg className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" x2="16.65" y1="21" y2="16.65" />
                </svg>
              </div>

              {/* Status Filter Dropdown */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="all">All Statuses</option>
                <option value="Paid">Fully Paid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Overdue">Overdue</option>
                <option value="Pending">Unpaid / Pending</option>
              </select>

              {/* Sort selector */}
              <select
                value={sortField}
                onChange={(e) => setSortField(e.target.value as any)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
              >
                <option value="balance">Sort by Balance Due</option>
                <option value="billed">Sort by Invoiced Total</option>
                <option value="paid">Sort by Amount Paid</option>
                <option value="dueDate">Sort by Due Date</option>
                <option value="name">Sort by Resident Name</option>
              </select>

              <button
                type="button"
                onClick={() => setSortAsc(!sortAsc)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                title={sortAsc ? "Sort Ascending" : "Sort Descending"}
              >
                {sortAsc ? "↑ Asc" : "↓ Desc"}
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 rounded-l-xl">Resident</th>
                  <th className="px-4 py-3">Room / Bed</th>
                  <th className="px-4 py-3">Bill #</th>
                  <th className="px-4 py-3 text-right">Rent</th>
                  <th className="px-4 py-3 text-right">Utilities</th>
                  <th className="px-4 py-3 text-right font-bold text-slate-900">Total Billed</th>
                  <th className="px-4 py-3 text-right font-bold text-emerald-700">Paid</th>
                  <th className="px-4 py-3 text-right font-bold text-amber-700">Balance</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-center rounded-r-xl">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredResidentBills.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                      No bills match the selected filters for {activeMetrics.label}.
                    </td>
                  </tr>
                ) : (
                  filteredResidentBills.map((b) => {
                    const resident = residentsMap.get(b.resident_id);
                    const admission = b.admission_id ? admissionsMap.get(b.admission_id) : undefined;
                    const room = admission?.room_id ? roomsMap.get(admission.room_id) : undefined;
                    const bed = admission?.bed_id ? bedsMap.get(admission.bed_id) : undefined;
                    const balance = Number(b.balance_amount || 0);
                    const paid = Number(b.paid_amount || 0);
                    const total = Number(b.total_amount || 0);
                    const status = (b.bill_status || "").toLowerCase();

                    const isPaid = status === "paid" || balance <= 0;
                    const isPartial = !isPaid && paid > 0;
                    const isOverdue = !isPaid && (status === "overdue" || (b.due_date && new Date(b.due_date) < new Date()));

                    return (
                      <tr key={b.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {resident?.full_name || "Unknown Resident"}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {resident?.resident_code || "—"} {resident?.phone ? `• ${resident.phone}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-medium">
                          {room ? `Room ${room.room_number}` : "—"}
                          {bed ? ` / Bed ${bed.bed_number}` : ""}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/billing?type=Rent&search=${encodeURIComponent(b.bill_number)}`}
                            className="font-mono text-xs font-semibold text-indigo-600 hover:underline"
                          >
                            {b.bill_number}
                          </Link>
                          <div className="text-[10px] text-slate-400">
                            {parseMonthLabel(b.billing_month)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-700">
                          {formatMoney(b.rent_amount)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-700">
                          {formatMoney(Number(b.electricity_amount || 0) + Number(b.ac_amount || 0))}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">
                          {formatMoney(total)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatMoney(paid)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-amber-700">
                          {formatMoney(balance)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {b.due_date ? b.due_date.slice(0, 10) : "—"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {isPaid ? (
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                              Paid
                            </span>
                          ) : isPartial ? (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                              Partial
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                              Overdue
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Summary Footer */}
          {filteredResidentBills.length > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600 gap-3">
              <div>
                Showing <span className="font-bold text-slate-900">{filteredResidentBills.length}</span> resident bills
              </div>
              <div className="flex items-center gap-6">
                <div>
                  Total Billed:{" "}
                  <span className="font-bold text-slate-900">
                    {formatMoney(filteredResidentBills.reduce((s, b) => s + Number(b.total_amount || 0), 0))}
                  </span>
                </div>
                <div>
                  Total Paid:{" "}
                  <span className="font-bold text-emerald-700">
                    {formatMoney(filteredResidentBills.reduce((s, b) => s + Number(b.paid_amount || 0), 0))}
                  </span>
                </div>
                <div>
                  Total Balance:{" "}
                  <span className="font-bold text-amber-700">
                    {formatMoney(filteredResidentBills.reduce((s, b) => s + Number(b.balance_amount || 0), 0))}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CASH COLLECTIONS INFLOW LOG */}
      {activeTab === "cash_inflow" && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Verified Cash Inflow Receipts
              </h3>
              <p className="text-xs text-slate-500">
                Bank transfers and cash payments verified during{" "}
                <span className="font-semibold text-indigo-600">{activeMetrics.label}</span>.
              </p>
            </div>
            <div className="text-xs text-slate-500">
              Total Receipts:{" "}
              <span className="font-bold text-emerald-700">
                {formatMoney(verifiedCashPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0))}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 rounded-l-xl">Payment #</th>
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Reference / Trans ID</th>
                  <th className="px-4 py-3 text-right font-bold text-emerald-700">Amount</th>
                  <th className="px-4 py-3 text-center rounded-r-xl">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {verifiedCashPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                      No verified payments recorded for {activeMetrics.label}.
                    </td>
                  </tr>
                ) : (
                  verifiedCashPayments.map((p) => {
                    const resident = residentsMap.get(p.resident_id);
                    const dateStr = p.verified_at || p.payment_date || p.created_at || "";

                    return (
                      <tr key={p.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-600">
                          {p.payment_number || p.id.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {resident?.full_name || "Unknown Resident"}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {resident?.resident_code || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {dateStr ? dateStr.slice(0, 10) : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-700">
                          {p.payment_method || "Direct Deposit"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {p.reference_number || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatMoney(p.amount)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            Verified
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
    </main>
  );
}
