export const UNAPPROVED_BILL_STATUSES = ["Pending Approval", "Draft"] as const;

export type UnapprovedBillStatus = (typeof UNAPPROVED_BILL_STATUSES)[number];

const unapprovedStatusSet = new Set<string>(
  UNAPPROVED_BILL_STATUSES.map((status) => status.toLowerCase()),
);

function normalized(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

/** A bill an admin has generated but not yet released to the resident. */
export function isUnapprovedBill(status: unknown) {
  return unapprovedStatusSet.has(normalized(status));
}

export function billingMonthOf(date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
    });
    return formatter.format(date);
  } catch {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }
}

export function todayDateString(date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(date);
  } catch {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
}

export function isBillingMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthStartDate(billingMonth: string) {
  return `${billingMonth.slice(0, 7)}-01`;
}

/**
 * Initial rent is immediate on admission date.
 * For recurring monthly rent:
 * - If admitted on the 1st of the month, deadline is the 3rd of the billing month (e.g. 1st Oct -> 3 Nov).
 * - For other days (e.g. 15th), deadline is 3 days after the cycle day (e.g. 15th Oct -> 18 Nov).
 */
export function rentDueDate(admissionDate: string, billingMonth: string) {
  const admission = admissionDate.slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(admission) ||
    !Number.isFinite(Date.parse(admission + "T00:00:00Z")) ||
    new Date(admission + "T00:00:00Z").toISOString().slice(0, 10) !== admission ||
    !isBillingMonth(billingMonth) ||
    billingMonth < admission.slice(0, 7)
  ) {
    throw new Error(
      "A valid admission date and current or later billing month are required.",
    );
  }

  // Initial rent for admission month is due on admission date
  if (billingMonth === admission.slice(0, 7)) return admission;

  const [year, month] = billingMonth.split("-").map(Number);
  const admissionDay = Number(admission.slice(8, 10));

  // If admitted on the 1st, deadline is the 3rd of the billing month
  // Otherwise, deadline is 3 days after the admission day (e.g. 15 -> 18)
  const targetDay = admissionDay === 1 ? 3 : admissionDay + 3;

  // Clamp target day to the last day of the billing month if needed (e.g. 28 + 3 = 31 in a 30-day month -> 30)
  const daysInBillingMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.min(targetDay, daysInBillingMonth);

  return new Date(Date.UTC(year, month - 1, clampedDay))
    .toISOString()
    .slice(0, 10);
}

export function billingMonthLabel(value: string) {
  const parsed = new Date(`${monthStartDate(value)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString("en-PK", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}
