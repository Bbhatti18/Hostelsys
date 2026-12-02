import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  BILLING_STAFF_ROLES,
  apiError,
  apiJson,
  requireStaff,
} from "@/lib/adminApiAuth";
import {
  billingMonthLabel,
  billingMonthOf,
  isBillingMonth,
  rentDueDate,
} from "@/lib/billApproval";
import { sendTransactionalEmail } from "@/lib/email/resendClient";

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function moneyLabel(value: number) {
  return `PKR ${roundMoney(value).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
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

function monthEndDate(billingMonth: string) {
  const [year, month] = billingMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildAdditionalChargeEmail({
  residentName,
  billNumber,
  billingMonth,
  dueDate,
  chargeAmount,
  chargeDescription,
  totalAmount,
  balanceAmount,
}: {
  residentName: string;
  billNumber: string;
  billingMonth: string;
  dueDate: string;
  chargeAmount: number;
  chargeDescription: string;
  totalAmount: number;
  balanceAmount: number;
}) {
  const host = hostelName();
  const monthText = billingMonthLabel(billingMonth);
  const link = portalUrl();
  const subject = `${host} — Additional Charge Added (${monthText}): ${moneyLabel(chargeAmount)}`;

  const plain = [
    `Hello ${residentName},`,
    "",
    `An additional charge of ${moneyLabel(chargeAmount)} has been added to your ${monthText} bill (${billNumber}).`,
    "",
    `Charge Description: ${chargeDescription}`,
    `Additional Charge Amount: ${moneyLabel(chargeAmount)}`,
    `Updated Bill Total: ${moneyLabel(totalAmount)}`,
    `Balance Due: ${moneyLabel(balanceAmount)}`,
    `Due Date: ${dueDate}`,
    "",
    `View or pay your bill in the Resident Portal: ${link}`,
    "",
    host,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
      <tr>
        <td style="padding:24px 28px;background:#4338ca;color:#ffffff">
          <p style="margin:0;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;opacity:0.85">${escapeHtml(host)}</p>
          <h1 style="margin:6px 0 0;font-size:22px;font-weight:700">Additional Charge Added</h1>
          <p style="margin:6px 0 0;font-size:14px;opacity:0.9">${escapeHtml(monthText)} · Bill ${escapeHtml(billNumber)}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:28px">
          <p style="margin:0 0 16px;font-size:15px">Hello ${escapeHtml(residentName)},</p>
          <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.6">
            An additional charge has been applied to your <strong>${escapeHtml(monthText)}</strong> hostel bill and is now visible in your Resident Portal.
          </p>

          <div style="margin:0 0 20px;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px">
            <p style="margin:0;font-size:12px;color:#92400e;font-weight:700;text-transform:uppercase;letter-spacing:0.08em">Charge Description</p>
            <p style="margin:6px 0 0;font-size:15px;font-weight:600;color:#451a03;white-space:pre-line">${escapeHtml(chargeDescription)}</p>
          </div>

          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;color:#475569;font-size:14px">Additional Charge</td>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;font-weight:700;text-align:right">${escapeHtml(moneyLabel(chargeAmount))}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;color:#475569;font-size:14px">Updated Bill Total</td>
              <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:14px;font-weight:700;text-align:right">${escapeHtml(moneyLabel(totalAmount))}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;color:#0f172a;font-size:15px;font-weight:700">Balance Due</td>
              <td style="padding:10px 0;color:#b91c1c;font-size:15px;font-weight:700;text-align:right">${escapeHtml(moneyLabel(balanceAmount))}</td>
            </tr>
          </table>

          <p style="margin:18px 0 22px;font-size:13px;color:#475569">Due date: <strong>${escapeHtml(dueDate)}</strong></p>

          <a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 22px;background:#4338ca;color:#ffffff;font-size:14px;font-weight:700;border-radius:12px;text-decoration:none">
            View Bill in Resident Portal
          </a>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text: plain };
}

type ChargeOutcome = {
  residentId: string;
  residentName: string;
  billId: string | null;
  billNumber: string | null;
  mode: "updated_existing" | "created_new" | "skipped";
  emailStatus: "sent" | "skipped" | "configuration_required" | "failed" | "not_attempted";
  reason: string | null;
};

export async function POST(request: NextRequest) {
  try {
    const { staff, response } = await requireStaff(request, BILLING_STAFF_ROLES);
    if (!staff) return response;

    const body = (await request.json().catch(() => null)) as {
      residentIds?: unknown;
      billingMonth?: unknown;
      amount?: unknown;
      description?: unknown;
      dueDate?: unknown;
      releaseImmediately?: unknown;
    } | null;

    const residentIds = Array.isArray(body?.residentIds)
      ? [
          ...new Set(
            body.residentIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        ]
      : [];

    const billingMonth =
      body?.billingMonth && typeof body.billingMonth === "string"
        ? body.billingMonth.trim().slice(0, 7)
        : billingMonthOf();
    const chargeAmount = roundMoney(Number(body?.amount));
    const description = text(body?.description).slice(0, 500);
    const customDueDate = text(body?.dueDate).slice(0, 10);
    const releaseImmediately = body?.releaseImmediately !== false;

    if (residentIds.length === 0) {
      return apiError("Select at least one resident.", 400);
    }
    if (residentIds.length > 500) {
      return apiError("Send additional charges to at most 500 residents at once.", 400);
    }
    if (!isBillingMonth(billingMonth)) {
      return apiError("A valid billing month (YYYY-MM) is required.", 400);
    }
    if (!Number.isFinite(chargeAmount) || chargeAmount <= 0) {
      return apiError("Additional charge amount must be greater than 0.", 400);
    }
    if (!description) {
      return apiError("Please enter a description for the additional charges.", 400);
    }
    if (customDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(customDueDate)) {
      return apiError("Due date must be in YYYY-MM-DD format.", 400);
    }

    const [residentsRes, admissionsRes, existingBillsRes] = await Promise.all([
      supabaseAdmin
        .from("residents")
        .select("id, full_name, email, status")
        .in("id", residentIds),
      supabaseAdmin
        .from("admissions")
        .select("id, resident_id, admission_date, status, created_at")
        .in("resident_id", residentIds)
        .in("status", ["Active", "Pending"])
        .order("admission_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("bills")
        .select(
          "id, bill_number, resident_id, admission_id, bill_type, billing_month, due_date, other_amount, total_amount, paid_amount, balance_amount, bill_status, notes, additional_receipt_id",
        )
        .in("resident_id", residentIds)
        .eq("billing_month", billingMonth)
        .neq("bill_status", "Cancelled"),
    ]);

    if (residentsRes.error || admissionsRes.error || existingBillsRes.error) {
      return apiError("Resident billing records could not be loaded.", 500);
    }

    const residentMap = new Map(
      (residentsRes.data ?? []).map((r) => [text(r.id), r]),
    );
    const admissionByResident = new Map<
      string,
      NonNullable<typeof admissionsRes.data>[number]
    >();
    for (const adm of admissionsRes.data ?? []) {
      const rid = text(adm.resident_id);
      if (!admissionByResident.has(rid)) {
        admissionByResident.set(rid, adm);
      }
    }

    const billByAdmission = new Map<
      string,
      NonNullable<typeof existingBillsRes.data>[number]
    >();
    for (const b of existingBillsRes.data ?? []) {
      if (b.bill_type === "Security Deposit" || b.additional_receipt_id) continue;
      const aid = text(b.admission_id);
      if (aid && !billByAdmission.has(aid)) {
        billByAdmission.set(aid, b);
      }
    }

    const nowIso = new Date().toISOString();
    const chargeNoteLine = `Additional Charge (Rs ${chargeAmount.toLocaleString("en-PK")}): ${description}`;
    const outcomes: ChargeOutcome[] = [];

    for (let i = 0; i < residentIds.length; i += 1) {
      const residentId = residentIds[i];
      const resident = residentMap.get(residentId);
      const residentName = text(resident?.full_name) || "Unknown resident";

      if (!resident || text(resident.status).toLowerCase() === "archived") {
        outcomes.push({
          residentId,
          residentName,
          billId: null,
          billNumber: null,
          mode: "skipped",
          emailStatus: "not_attempted",
          reason: "Resident is archived or not found.",
        });
        continue;
      }

      const admission = admissionByResident.get(residentId);
      if (!admission) {
        outcomes.push({
          residentId,
          residentName,
          billId: null,
          billNumber: null,
          mode: "skipped",
          emailStatus: "not_attempted",
          reason: "No active or pending admission found.",
        });
        continue;
      }

      const existing = billByAdmission.get(text(admission.id));
      let savedBill: {
        id: string;
        bill_number: string;
        due_date: string;
        total_amount: number;
        balance_amount: number;
        bill_status: string;
      } | null = null;
      let mode: "updated_existing" | "created_new" = "created_new";

      if (existing) {
        mode = "updated_existing";
        const nextOther = roundMoney(Number(existing.other_amount || 0) + chargeAmount);
        const nextTotal = roundMoney(Number(existing.total_amount || 0) + chargeAmount);
        const nextBalance = Math.max(
          roundMoney(nextTotal - Number(existing.paid_amount || 0)),
          0,
        );
        const nextNotes = [text(existing.notes), chargeNoteLine]
          .filter(Boolean)
          .join("\n");
        const nextStatus =
          existing.bill_status === "Pending Approval" && releaseImmediately
            ? "Pending"
            : existing.bill_status;

        const { data: updated, error: updateErr } = await supabaseAdmin
          .from("bills")
          .update({
            other_amount: nextOther,
            total_amount: nextTotal,
            balance_amount: nextBalance,
            bill_status: nextStatus,
            notes: nextNotes,
            updated_at: nowIso,
          })
          .eq("id", existing.id)
          .select("id, bill_number, due_date, total_amount, balance_amount, bill_status")
          .single();

        if (updateErr || !updated) {
          outcomes.push({
            residentId,
            residentName,
            billId: text(existing.id),
            billNumber: text(existing.bill_number),
            mode: "skipped",
            emailStatus: "not_attempted",
            reason: updateErr?.message || "Existing monthly bill could not be updated.",
          });
          continue;
        }
        savedBill = updated;
      } else {
        let computedDueDate = customDueDate;
        if (!computedDueDate) {
          try {
            computedDueDate = rentDueDate(text(admission.admission_date), billingMonth);
          } catch {
            computedDueDate = monthEndDate(billingMonth);
          }
        }
        const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
        const billNo = `CHG-${billingMonth.replace("-", "")}-${String(i + 1).padStart(3, "0")}${suffix}`;

        const { data: inserted, error: insertErr } = await supabaseAdmin
          .from("bills")
          .insert({
            bill_number: billNo,
            resident_id: residentId,
            admission_id: admission.id,
            bill_type: "Other Charges",
            billing_month: billingMonth,
            rent_amount: 0,
            electricity_amount: 0,
            ac_amount: 0,
            other_amount: chargeAmount,
            discount_amount: 0,
            total_amount: chargeAmount,
            paid_amount: 0,
            balance_amount: chargeAmount,
            due_date: computedDueDate,
            bill_status: releaseImmediately ? "Pending" : "Pending Approval",
            notes: chargeNoteLine,
            created_at: nowIso,
            updated_at: nowIso,
          })
          .select("id, bill_number, due_date, total_amount, balance_amount, bill_status")
          .single();

        if (insertErr || !inserted) {
          outcomes.push({
            residentId,
            residentName,
            billId: null,
            billNumber: null,
            mode: "skipped",
            emailStatus: "not_attempted",
            reason: insertErr?.message || "Additional charge bill could not be created.",
          });
          continue;
        }
        savedBill = inserted;
      }

      const email = text(resident.email).toLowerCase();
      if (savedBill.bill_status === "Pending Approval") {
        outcomes.push({
          residentId,
          residentName,
          billId: savedBill.id,
          billNumber: savedBill.bill_number,
          mode,
          emailStatus: "skipped",
          reason: "Saved as Pending Approval (approve bill to notify resident).",
        });
        continue;
      }

      if (!email) {
        outcomes.push({
          residentId,
          residentName,
          billId: savedBill.id,
          billNumber: savedBill.bill_number,
          mode,
          emailStatus: "skipped",
          reason: "Charge applied, but resident has no email on file.",
        });
        continue;
      }

      const emailContent = buildAdditionalChargeEmail({
        residentName,
        billNumber: savedBill.bill_number,
        billingMonth,
        dueDate: savedBill.due_date,
        chargeAmount,
        chargeDescription: description,
        totalAmount: Number(savedBill.total_amount ?? 0),
        balanceAmount: Number(savedBill.balance_amount ?? 0),
      });

      const dispatch = await sendTransactionalEmail({
        to: email,
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
        idempotencyKey: `additional-charge:${savedBill.id}:${nowIso}`,
      });

      outcomes.push({
        residentId,
        residentName,
        billId: savedBill.id,
        billNumber: savedBill.bill_number,
        mode,
        emailStatus: dispatch.status,
        reason: dispatch.status === "sent" ? null : dispatch.error || null,
      });
    }

    const appliedCount = outcomes.filter((o) => o.mode !== "skipped").length;
    const emailedCount = outcomes.filter((o) => o.emailStatus === "sent").length;

    return apiJson({
      billingMonth,
      amount: chargeAmount,
      description,
      appliedCount,
      emailedCount,
      skippedCount: outcomes.filter((o) => o.mode === "skipped").length,
      emailConfigurationRequired: outcomes.some(
        (o) => o.emailStatus === "configuration_required",
      ),
      outcomes,
    });
  } catch (err) {
    console.error("[billing] Unexpected additional-charges failure:", err);
    return apiError("Failed to apply additional charges.", 500);
  }
}
