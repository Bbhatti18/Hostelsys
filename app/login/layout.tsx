import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PORTAL_NAME, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: `Resident Login — ${SITE_NAME}`,
  description:
    "Sign in to the official Al Riwaaq Girls Hostel Resident Portal (Alriwaaq Portal) to check monthly bills and fines, upload payment receipts, download verified PDFs, and view room notices.",
  alternates: {
    canonical: "/login",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/login`,
    siteName: PORTAL_NAME,
    title: `Resident Login | ${PORTAL_NAME}`,
    description:
      "Sign in to the official Al Riwaaq Girls Hostel Resident Portal (Alriwaaq Portal) to manage hostel bills, payments, receipts, and notices.",
    images: [{ url: "/logo.jpg", width: 512, height: 512, alt: `${SITE_NAME} Logo` }],
  },
};

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
