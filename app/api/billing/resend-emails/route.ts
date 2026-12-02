import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  BILLING_STAFF_ROLES,
  apiError,
  apiJson,
  requireStaff,
} from "@/lib/adminApiAuth";
import { buildBillApprovalEmail } from "@/lib/email/billApprovalEmail";
import { sendTransactionalEmail } from "@/lib/email/resendClient";
import { isUnapprovedBill } from "@/lib/billApproval";

function text(value: unknown) {
  return String(value ?? "").trim();
}

function money(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function portalUrl() {
  const base = text(
    process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL,
  ).replace(/\/$/, "");
  return base ? `${base}/resident-portal/bills` : "/resident-portal/bills";
}

function hostelName() {
  return text(process.env.NEXT_PUBLIC_HOSTEL_NAME) || "University Girls Hostel";
}

export async function POST(request: NextRequest) {
  try {
    const { staff, response } = await requireStaff(request, BILLING_STAFF_ROLES);
    if (!staff) return response;

    const body = (await request.json().catch(() => null)) as {
      billIds?: unknown;
      billingMonth?: unknown;
    } | null;

    const explicitBillIds = Array.isArray(body?.billIds)
      ? [
          ...new Set(
            body.billIds
              .filter((v): v is string => typeof v === "string")
              .map((v) => v.trim())
              .filter(Boolean),
          ),
        ]
      : [];
    const targetMonth = text(body?.billingMonth).slice(0, 7);

    let billsQuery = supabaseAdmin
      .from("bills")
      .select(
        "id, bill_number, resident_id, admission_id, billing_month, due_date, rent_amount, electricity_amount, ac_amount, other_amount, discount_amount, total_amount, paid_amount, balance_amount, bill_status, bill_type, notes, additional_receipt_id",
      )
      .neq("bill_status", "Cancelled")
      .neq("bill_type", "Security Deposit");

    if (explicitBillIds.length > 0) {
      billsQuery = billsQuery.in("id", explicitBillIds.slice(0, 200));
    } else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(targetMonth)) {
      billsQuery = billsQuery.eq("billing_month", targetMonth);
    } else {
      billsQuery = billsQuery.order("created_at", { ascending: false }).limit(200);
    }

    const { data: candidateBills, error: billsError } = await billsQuery;
    if (billsError) {
      return apiError("Bills could not be loaded.", 500);
    }

    const eligibleBills = (candidateBills ?? []).filter(
      (b) =>
        !isUnapprovedBill(b.bill_status) &&
        !b.additional_receipt_id &&
        !text(b.bill_number).startsWith("ADD-"),
    );

    if (eligibleBills.length === 0) {
      return apiJson({ attempted: 0, sentCount: 0, failedCount: 0, skippedCount: 0 });
    }

    const billIds = eligibleBills.map((b) => text(b.id));
    const residentIds = [...new Set(eligibleBills.map((b) => text(b.resident_id)).filter(Boolean))];

    const [residentsRes, deliveriesRes] = await Promise.all([
      supabaseAdmin
        .from("residents")
        .select("id, full_name, email, status")
        .in("id", residentIds),
      supabaseAdmin
        .from("notification_deliveries")
        .select("entity_id, email_status")
        .eq("event_type", "bill_generated")
        .in("entity_id", billIds),
    ]);

    if (residentsRes.error) {
      return apiError("Residents could not be loaded.", 500);
    }

    const alreadySentSet = new Set(
      (deliveriesRes.data ?? [])
        .filter((d) => text(d.email_status).toLowerCase() === "sent")
        .map((d) => text(d.entity_id)),
    );
    const residentMap = new Map(
      (residentsRes.data ?? []).map((r) => [text(r.id), r]),
    );

    const unsentBills =
      explicitBillIds.length > 0
        ? eligibleBills
        : eligibleBills.filter((b) => !alreadySentSet.has(text(b.id)));

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let configurationRequired = false;
    let firstError: string | null = null;

    for (const bill of unsentBills) {
      const resident = residentMap.get(text(bill.resident_id));
      const email = text(resident?.email).toLowerCase();
      if (!resident || text(resident.status).toLowerCase() === "archived" || !email) {
        skippedCount += 1;
        continue;
      }

      const billId = text(bill.id);
      const { subject, html, text: plain } = buildBillApprovalEmail({
        residentName: text(resident.full_name) || "Resident",
        billNumber: text(bill.bill_number) || billId,
        billingMonth: text(bill.billing_month).slice(0, 7),
        dueDate: text(bill.due_date).slice(0, 10),
        rentAmount: money(bill.rent_amount),
        electricityAmount: money(bill.electricity_amount),
        acAmount: money(bill.ac_amount),
        otherAmount: money(bill.other_amount),
        discountAmount: money(bill.discount_amount),
        totalAmount: money(bill.total_amount),
        paidAmount: money(bill.paid_amount),
        balanceAmount: money(bill.balance_amount),
        notes: text(bill.notes) || null,
        portalUrl: portalUrl(),
        hostelName: hostelName(),
      });

      const dispatch = await sendTransactionalEmail({
        to: email,
        subject,
        html,
        text: plain,
      });

      const nowIso = new Date().toISOString();
      await supabaseAdmin
        .from("notification_deliveries")
        .upsert(
          {
            event_key: `bill_generated:${billId}`,
            event_type: "bill_generated",
            entity_id: billId,
            resident_id: text(bill.resident_id),
            requested_channels: ["email"],
            email_status: dispatch.status,
            email_provider_message_id: dispatch.providerMessageId,
            status:
              dispatch.status === "sent"
                ? "complete"
                : dispatch.status === "configuration_required"
                  ? "configuration_required"
                  : "failed",
            last_error_code: dispatch.status === "sent" ? null : dispatch.error,
            completed_at: dispatch.status === "sent" ? nowIso : null,
            updated_at: nowIso,
          },
          { onConflict: "event_key" },
        );

      if (dispatch.status === "sent") {
        sentCount += 1;
      } else {
        failedCount += 1;
        if (dispatch.status === "configuration_required") configurationRequired = true;
        if (!firstError && dispatch.error) firstError = dispatch.error;
      }
    }

    return apiJson({
      attempted: unsentBills.length,
      sentCount,
      failedCount,
      skippedCount,
      configurationRequired,
      firstError,
    });
  } catch (err) {
    console.error("[billing] Resend emails error:", err);
    return apiError("Failed to resend unsent bill emails.", 500);
  }
}
