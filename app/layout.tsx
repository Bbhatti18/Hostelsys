import type { Metadata, Viewport } from "next";
import AppShell from "@/components/layout/AppShell";
import { PORTAL_NAME, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${PORTAL_NAME} | ${SITE_NAME}`,
    template: `%s | ${PORTAL_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: PORTAL_NAME,
  keywords: [
    "Alriwaaq portal",
    "Al Riwaaq portal",
    "Al Riwaaq Girls Hostel",
    "Al Riwaaq resident portal",
    "Alriwaaq resident login",
    "Al Riwaaq Girls Hostel login",
    "resident.alriwaaq.com",
  ],
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  openGraph: {
    type: "website",
    locale: "en_PK",
    url: SITE_URL,
    siteName: PORTAL_NAME,
    title: `${PORTAL_NAME} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/logo.jpg",
        width: 512,
        height: 512,
        alt: `${SITE_NAME} Logo`,
      },
    ],
  },
  twitter: {
    card: "summary",
    title: `${PORTAL_NAME} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    images: ["/logo.jpg"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0E432C",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
