import { Suspense } from "react";
import type { Metadata } from "next";
import RevenueModule from "@/components/revenue/RevenueModule";

export const metadata: Metadata = {
  title: "Revenue Analytics | University Girls Hostel",
  description: "Monthly revenue analytics, collections, outstanding dues, and financial breakdowns.",
};

export default function RevenuePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[400px] items-center justify-center">
          <div className="flex items-center gap-3 text-slate-500">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
            <span className="text-sm font-medium">Loading Revenue Analytics...</span>
          </div>
        </div>
      }
    >
      <RevenueModule />
    </Suspense>
  );
}
