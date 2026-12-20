import Link from "next/link";
import AuthHashRedirect from "@/components/auth/AuthHashRedirect";

export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF9F5] p-4">
      <AuthHashRedirect />
      <div className="w-full max-w-xl rounded-3xl border border-[#C9A057]/30 bg-white p-6 text-center shadow-xl sm:p-10">
        <img
          src="/logo.jpg"
          alt="Al Riwaaq Girls Hostel logo"
          className="mx-auto mb-5 h-24 w-24 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/60 shadow-md"
        />
        <h1 className="font-serif text-3xl font-semibold text-[#0E432C] sm:text-5xl">
          Al Riwaaq Girls Hostel
        </h1>

        <h2 className="mt-4 text-xl font-semibold text-slate-800">
          Smart Hostel Management System
        </h2>

        <p className="mx-auto mt-3 max-w-md text-slate-600">
          Manage Residents, Rooms, Bills, Contracts and Payments
          from one dashboard.
        </p>

        <Link
          href="/dashboard"
          className="mt-8 inline-flex rounded-xl bg-[#0E432C] px-8 py-3 font-semibold text-[#FAF9F5] transition hover:bg-[#093220]"
        >
          Get Started
        </Link>
      </div>
    </main>
  );
}