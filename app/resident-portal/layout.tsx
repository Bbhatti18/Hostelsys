import type { Metadata } from "next";
import { type ReactNode } from "react";
import ResidentPortalShell from "@/components/layout/ResidentSidebar";

export const metadata: Metadata = {
  title: "Resident Portal",
  description: "Resident portal for bills, payments, room details, contracts, notices, and requests.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function ResidentPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <ResidentPortalShell>{children}</ResidentPortalShell>;
}
