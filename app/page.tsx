import type { Metadata } from "next";
import Link from "next/link";
import AuthHashRedirect from "@/components/auth/AuthHashRedirect";
import { PORTAL_NAME, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: `${PORTAL_NAME} | Official Resident Portal — ${SITE_NAME}`,
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const structuredData = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: PORTAL_NAME,
    alternateName: ["Alriwaaq Portal", "Al Riwaaq Girls Hostel Portal"],
    url: SITE_URL,
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    alternateName: "Alriwaaq Girls Hostel",
    url: SITE_URL,
    logo: `${SITE_URL}/logo.jpg`,
  },
];

export default function HomePage() {
  return (
    <main className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#04150e] px-4 py-10 sm:px-6">
      <AuthHashRedirect />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />

      {/* Background ambient video + rich dark emerald gradient */}
      <video
        src="/login-bg.mp4"
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover scale-[1.02]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-[#04150e]/90 via-[#072418]/78 to-[#020b08]/92"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_28%,rgba(201,160,87,0.18),transparent_55%)]"
      />

      <section className="relative z-10 w-full max-w-2xl overflow-hidden rounded-[28px] border border-[#C9A057]/40 bg-[#FCFBF8]/95 text-center shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0E432C] via-[#C9A057] to-[#0E432C]" />

        <div className="p-7 sm:p-11">
          <div className="relative mx-auto mb-5 w-fit">
            <div
              aria-hidden="true"
              className="absolute -inset-2 rounded-full bg-[#C9A057]/25 blur-lg"
            />
            <img
              src="/logo.jpg"
              alt="Al Riwaaq Girls Hostel logo"
              className="relative h-24 w-24 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/80 shadow-md sm:h-28 sm:w-28"
            />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0E432C]/15 bg-[#0E432C]/8 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[#0E432C]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C9A057]" />
            Official Resident Portal
          </span>

          <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-[#0E432C] sm:text-5xl">
            Al Riwaaq Portal
          </h1>
          <p className="mt-1.5 text-base font-semibold text-[#9A7432] sm:text-lg">
            Al Riwaaq Girls Hostel
          </p>

          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-slate-600 sm:text-[15px]">
            Welcome to the official Al Riwaaq Girls Hostel Resident Portal (Alriwaaq
            Portal). Sign in online to view your monthly rent bills and fines, submit
            payment receipts, download verified PDF vouchers, check your room allocation,
            and stay updated with hostel notices.
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/login"
              className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#0E432C] px-8 py-3 text-sm font-semibold text-[#FAF9F5] shadow-md shadow-[#0E432C]/25 ring-1 ring-[#C9A057]/30 transition hover:bg-[#093220] sm:w-auto"
            >
              Sign In to Resident Portal
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
              </svg>
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-6 text-left sm:grid-cols-3">
            <div className="rounded-xl bg-[#0E432C]/[0.04] p-3.5">
              <p className="text-xs font-bold text-[#0E432C]">Bills &amp; Fines</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Track monthly rent, utilities, and late fines clearly.
              </p>
            </div>
            <div className="rounded-xl bg-[#0E432C]/[0.04] p-3.5">
              <p className="text-xs font-bold text-[#0E432C]">Pay &amp; Receipts</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Upload payment proof and download verified PDF receipts.
              </p>
            </div>
            <div className="rounded-xl bg-[#0E432C]/[0.04] p-3.5">
              <p className="text-xs font-bold text-[#0E432C]">Notices &amp; Requests</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Read announcements and submit maintenance requests.
              </p>
            </div>
          </div>

          <p className="mt-6 text-[11px] text-slate-500">
            resident.alriwaaq.com · Al Riwaaq Girls Hostel Resident Portal
          </p>
        </div>
      </section>
    </main>
  );
}
