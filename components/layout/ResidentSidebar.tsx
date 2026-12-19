"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { resolveAuthenticatedResident, type AuthenticatedResident } from "@/lib/residentPortalAuth";

type NavItem = {
  href: string;
  label: string;
  icon: (props: { className?: string }) => React.JSX.Element;
  exact?: boolean;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const ROUTE_TITLES: Array<{ match: (path: string) => boolean; title: string }> = [
  { match: (p) => p === "/resident-portal", title: "Dashboard" },
  { match: (p) => p.startsWith("/resident-portal/bills"), title: "Bills & Late Fines" },
  { match: (p) => p.startsWith("/resident-portal/payments"), title: "Payments & Receipts" },
  { match: (p) => p.startsWith("/resident-portal/room"), title: "My Room & Bed" },
  { match: (p) => p.startsWith("/resident-portal/contract"), title: "Contract & Rules" },
  { match: (p) => p.startsWith("/resident-portal/maintenance"), title: "Maintenance Requests" },
  { match: (p) => p.startsWith("/resident-portal/inspections"), title: "Room Inspections" },
  { match: (p) => p.startsWith("/resident-portal/notices"), title: "Notices & Updates" },
  { match: (p) => p.startsWith("/resident-portal/profile"), title: "My Profile & Documents" },
  { match: (p) => p.startsWith("/resident-portal/change-password"), title: "Change Password" },
];

export default function ResidentPortalShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full flex-col bg-slate-50 lg:flex-row">
          <div className="h-14 w-full bg-[#090d16] lg:hidden" />
          <aside className="hidden h-screen w-64 shrink-0 bg-[#090d16] lg:block" />
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      }
    >
      <ResidentPortalShellContent>{children}</ResidentPortalShellContent>
    </Suspense>
  );
}

function ResidentPortalShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [resident, setResident] = useState<AuthenticatedResident | null>(null);

  const fetchResidentInfo = useCallback(async () => {
    try {
      const auth = await resolveAuthenticatedResident();
      if (auth.resident) {
        setResident(auth.resident);
      }
    } catch {
      // Ignore background fetch error
    }
  }, []);

  useEffect(() => {
    void fetchResidentInfo();
  }, [fetchResidentInfo]);

  async function handleLogout() {
    try {
      await supabase.auth.signOut();
    } finally {
      router.replace("/login");
    }
  }

  const navSections: NavSection[] = [
    {
      title: "Home",
      items: [
        { href: "/resident-portal", label: "Dashboard", icon: OverviewIcon, exact: true },
      ],
    },
    {
      title: "Fees & Payments",
      items: [
        { href: "/resident-portal/bills", label: "My Bills & Fines", icon: BillsIcon },
        { href: "/resident-portal/payments", label: "Pay & Receipts", icon: PaymentsIcon },
      ],
    },
    {
      title: "Stay & Room",
      items: [
        { href: "/resident-portal/room", label: "My Room & Bed", icon: RoomIcon },
        { href: "/resident-portal/contract", label: "Contract & Rules", icon: ContractIcon },
      ],
    },
    {
      title: "Requests & Notices",
      items: [
        { href: "/resident-portal/maintenance", label: "Maintenance", icon: MaintenanceIcon },
        { href: "/resident-portal/inspections", label: "Inspections", icon: InspectionIcon },
        { href: "/resident-portal/notices", label: "Notices", icon: NoticesIcon },
      ],
    },
    {
      title: "Account",
      items: [
        { href: "/resident-portal/profile", label: "My Profile", icon: ProfileIcon },
        { href: "/resident-portal/change-password", label: "Change Password", icon: SecurityIcon },
      ],
    },
  ];

  function isItemActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const currentPageTitle =
    ROUTE_TITLES.find((entry) => entry.match(pathname))?.title || "Resident Portal";

  const residentInitial = resident?.full_name?.trim()?.charAt(0)?.toUpperCase() || "R";
  const residentDisplayName = resident?.full_name || "Resident";

  function renderNavList(compact = false) {
    return (
      <div className={compact ? "space-y-3.5" : "space-y-4"}>
        {navSections.map((section) => (
          <div key={section.title}>
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400/80">
              {section.title}
            </div>
            <nav className="space-y-0.5">
              {section.items.map((item) => {
                const active = isItemActive(item);
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                      active
                        ? "bg-indigo-600 text-white font-semibold shadow-sm"
                        : "text-slate-300 hover:bg-slate-800/90 hover:text-white"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active ? "text-white" : "text-slate-400 group-hover:text-indigo-300"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>
                    {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />}
                  </Link>
                );
              })}
            </nav>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-slate-50 text-slate-900 lg:flex-row">
      {/* Mobile Sticky Top Header */}
      <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-slate-800 bg-[#090d16] px-4 text-white lg:hidden print:hidden">
        <Link
          href="/resident-portal"
          className="flex min-w-0 items-center gap-2.5"
          onClick={() => setMobileOpen(false)}
        >
          <img
            src="/logo.jpg"
            alt="University Girls Hostel Logo"
            className="h-8 w-8 shrink-0 rounded-full bg-white object-cover ring-2 ring-indigo-500/40"
          />
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-bold text-white">University Girls Hostel</span>
            <span className="block truncate text-[11px] font-semibold text-indigo-300">{currentPageTitle}</span>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/resident-portal/payments"
            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
          >
            Pay
          </Link>
          <button
            type="button"
            aria-label="Open resident navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-100 transition hover:bg-slate-700"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="4" x2="20" y1="6" y2="6" />
              <line x1="4" x2="20" y1="12" y2="12" />
              <line x1="4" x2="20" y1="18" y2="18" />
            </svg>
          </button>
        </div>
      </header>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-800 bg-[#090d16] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 p-4">
              <Link
                href="/resident-portal"
                onClick={() => setMobileOpen(false)}
                className="flex min-w-0 items-center gap-3"
              >
                <img
                  src="/logo.jpg"
                  alt="Logo"
                  className="h-9 w-9 shrink-0 rounded-full bg-white object-cover ring-2 ring-indigo-500/40"
                />
                <div className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold text-white">University Girls Hostel</span>
                  <span className="block text-xs font-semibold text-indigo-300">Resident Portal</span>
                </div>
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">{renderNavList()}</div>

            <div className="border-t border-slate-800 bg-slate-950/80 p-3.5">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600/30 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/40">
                    {residentInitial}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-xs font-semibold text-white">{residentDisplayName}</p>
                    <p className="mt-0.5 text-[10px] text-emerald-400">Signed in</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-900/50 bg-red-950/40 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-900/60"
                >
                  <LogoutIcon className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Left Sidebar (Clean Dark Style inspired by University Portal) */}
      {!desktopCollapsed && (
        <aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-slate-800 bg-[#090d16] text-slate-100 shadow-lg lg:sticky lg:top-0 lg:flex print:hidden">
          <div className="border-b border-slate-800/90 px-4 py-3.5">
            <Link href="/resident-portal" className="group flex items-center gap-3 focus:outline-none">
              <img
                src="/logo.jpg"
                alt="University Girls Hostel Logo"
                className="h-10 w-10 shrink-0 rounded-full bg-white object-cover ring-2 ring-indigo-500/40"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-white group-hover:text-indigo-200">
                  University Girls
                </p>
                <p className="text-xs font-bold text-indigo-400">Hostel Portal</p>
              </div>
            </Link>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">{renderNavList(true)}</div>

          <div className="border-t border-slate-800/90 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600/30 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/40">
                  {residentInitial}
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-xs font-semibold text-white">{residentDisplayName}</p>
                  <p className="text-[10px] text-emerald-400">Active Session</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-950/50 hover:text-red-400"
              >
                <LogoutIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Column */}
      <div className="min-w-0 flex-1 flex flex-col">
        {/* Clean White Desktop Top Bar (UMT-style breadcrumb + toggle) */}
        <header className="hidden h-14 items-center justify-between border-b border-slate-200 bg-white px-6 lg:flex print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDesktopCollapsed((prev) => !prev)}
              aria-label={desktopCollapsed ? "Show navigation sidebar" : "Hide navigation sidebar"}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B1F4D] text-white transition hover:bg-indigo-900"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            </button>
            <span className="text-sm font-semibold text-sky-600">{currentPageTitle}</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/resident-portal/payments"
              className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
            >
              Pay Fee / Upload Receipt
            </Link>
            <Link
              href="/resident-portal/profile"
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                {residentInitial}
              </span>
              <span className="max-w-[160px] truncate">{residentDisplayName}</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-red-600"
            >
              Logout
            </button>
          </div>
        </header>

        {/* Page Body (Extra bottom padding on mobile for fixed thumb bar) */}
        <div className="min-w-0 flex-1 pb-20 lg:pb-0 print:pb-0">
          {children}
        </div>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 px-1 py-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden print:hidden"
      >
        {[
          { href: "/resident-portal", label: "Home", icon: OverviewIcon, exact: true },
          { href: "/resident-portal/bills", label: "Bills", icon: BillsIcon },
          { href: "/resident-portal/payments", label: "Pay", icon: PaymentsIcon },
          { href: "/resident-portal/maintenance", label: "Requests", icon: MaintenanceIcon },
        ].map((item) => {
          const active = isItemActive(item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition ${
                active ? "text-indigo-700" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <span className={`rounded-lg px-2.5 py-1 ${active ? "bg-indigo-50" : ""}`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900"
        >
          <span className="rounded-lg px-2.5 py-1">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="5" r="1.5" />
              <circle cx="12" cy="12" r="1.5" />
              <circle cx="12" cy="19" r="1.5" />
            </svg>
          </span>
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}

/* =========================================================================
   SVG Navigation Icons
   ========================================================================= */

function OverviewIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="7" height="9" x="3" y="3" rx="1.5" />
      <rect width="7" height="5" x="14" y="3" rx="1.5" />
      <rect width="7" height="9" x="14" y="12" rx="1.5" />
      <rect width="7" height="5" x="3" y="16" rx="1.5" />
    </svg>
  );
}

function BillsIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function PaymentsIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="14" x="2" y="5" rx="2" />
      <line x1="2" x2="22" y1="10" y2="10" />
      <circle cx="7" cy="15" r="1" />
      <circle cx="11" cy="15" r="1" />
    </svg>
  );
}

function RoomIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 4v16" />
      <path d="M2 8h18a2 2 0 0 1 2 2v10" />
      <path d="M2 17h20" />
      <path d="M6 8v9" />
    </svg>
  );
}

function ContractIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect width="8" height="4" x="8" y="2" rx="1" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

function MaintenanceIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}

function InspectionIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect width="8" height="4" x="8" y="2" rx="1" />
      <circle cx="12" cy="13" r="2.5" />
      <path d="m14 15 2 2" />
    </svg>
  );
}

function NoticesIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  );
}

function ProfileIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function SecurityIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function LogoutIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
