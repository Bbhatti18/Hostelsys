import { normalizeBedLabel } from "@/lib/bedLabels";

export function formatMoneyPKR(value: unknown): string {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

export function formatMonthYear(value: string | null | undefined): string {
  if (!value) return "—";
  const slice = String(value).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(slice)) return String(value);
  const parsed = new Date(`${slice}-01T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? slice
    : parsed.toLocaleDateString("en-PK", { month: "long", year: "numeric" });
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return String(value);
  const parsed = new Date(`${iso}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? iso
    : parsed.toLocaleDateString("en-PK", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

/**
 * Turns long UUID-based bill numbers like `RENT-2de21156-9ab6-411f-96f0-5453b7fba7c4`
 * into a human-friendly short reference like `RENT · #5453B7` while preserving
 * already short/readable codes (e.g. `INV-2026-001`).
 */
export function formatShortBillRef(billNumber: string | null | undefined): string {
  const raw = String(billNumber ?? "").trim();
  if (!raw) return "Bill";
  const uuidMatch = raw.match(
    /^([A-Za-z]+)-([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-([0-9a-f]{12})$/i,
  );
  if (uuidMatch) {
    const prefix = uuidMatch[1].toUpperCase();
    const shortTail = uuidMatch[3].slice(-6).toUpperCase();
    const labelMap: Record<string, string> = {
      RENT: "Rent",
      DEP: "Deposit",
      ADD: "Additional",
      INV: "Invoice",
    };
    return `${labelMap[prefix] || prefix} #${shortTail}`;
  }
  if (raw.length > 22) {
    return `${raw.slice(0, 10)}…${raw.slice(-6).toUpperCase()}`;
  }
  return raw;
}

export function formatReadableBillTitle(bill: {
  bill_type?: unknown;
  billing_month?: unknown;
  bill_number?: unknown;
}): string {
  const type = String(bill.bill_type ?? "").trim();
  const monthText = formatMonthYear(String(bill.billing_month ?? ""));
  if (type.toLowerCase() === "security deposit") {
    return "Security Deposit";
  }
  if (type.toLowerCase() === "additional bill" || String(bill.bill_number ?? "").toUpperCase().startsWith("ADD-")) {
    return monthText !== "—" ? `Additional Bill · ${monthText}` : "Additional Bill";
  }
  if (type.toLowerCase() === "rent" || String(bill.bill_number ?? "").toUpperCase().startsWith("RENT-")) {
    return monthText !== "—" ? `Monthly Rent · ${monthText}` : "Monthly Rent";
  }
  return type && monthText !== "—"
    ? `${type} · ${monthText}`
    : monthText !== "—"
      ? monthText
      : formatShortBillRef(String(bill.bill_number ?? ""));
}

export function formatShortContractRef(contractNumber: string | null | undefined): string {
  const raw = String(contractNumber ?? "").trim();
  if (!raw) return "—";
  const uuidMatch = raw.match(
    /^([A-Za-z]+)-([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-([0-9a-f]{12})$/i,
  );
  if (uuidMatch) {
    return `${uuidMatch[1].toUpperCase()}-${uuidMatch[3].slice(-6).toUpperCase()}`;
  }
  return raw;
}

export function formatBedDisplay(bedValue: string | null | undefined): string {
  if (!bedValue || bedValue === "—") return "—";
  const normalized = normalizeBedLabel(String(bedValue));
  const stripped = normalized.replace(/^Bed\s+/i, "").trim();
  if (!stripped) return "—";
  return stripped
    .split(/\s+/)
    .map((part) => (part.length <= 2 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join(" ");
}
