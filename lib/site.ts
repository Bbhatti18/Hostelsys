const DEFAULT_SITE_URL = "https://resident.alriwaaq.com";

function resolveConfiguredSiteUrl() {
  const raw = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/$/, "");
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw;
  }
  return DEFAULT_SITE_URL;
}

export const SITE_URL = resolveConfiguredSiteUrl();
export const SITE_NAME = "Al Riwaaq Girls Hostel";
export const PORTAL_NAME = "Al Riwaaq Portal";
export const SITE_DESCRIPTION =
  "Official Al Riwaaq Girls Hostel Resident Portal (Alriwaaq Portal). Sign in to check monthly bills and fines, pay fees online, download verified PDF receipts, view room allocation, and read hostel notices.";
