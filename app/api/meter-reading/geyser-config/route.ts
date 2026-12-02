import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  apiError,
  apiJson,
  requireStaff,
  BILLING_STAFF_ROLES,
} from "@/lib/adminApiAuth";
import {
  getGeyserBillingConfig,
  saveGeyserBillingConfig,
} from "@/lib/geyserBilling";
import { roundMoney } from "@/lib/meterReading";

export async function GET() {
  try {
    const config = await getGeyserBillingConfig(supabaseAdmin);
    return apiJson({ config });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load geyser config";
    return apiError(message, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { staff, response } = await requireStaff(request, [
      ...BILLING_STAFF_ROLES,
      "staff",
    ]);
    if (!staff) return response;

    const body = (await request.json().catch(() => ({}))) as {
      enabled?: unknown;
      standard_charge?: unknown;
      enabled_resident_ids?: unknown;
      resident_charges?: unknown;
    };

    const updatePayload: {
      enabled?: boolean;
      standard_charge?: number;
      enabled_resident_ids?: string[];
      resident_charges?: Record<string, number>;
    } = {};

    if (typeof body.enabled === "boolean") {
      updatePayload.enabled = body.enabled;
    }

    if (body.standard_charge !== undefined) {
      const charge = Number(body.standard_charge);
      if (!Number.isFinite(charge) || charge < 0) {
        return apiError("Standard geyser charge must be 0 or greater.", 400);
      }
      updatePayload.standard_charge = roundMoney(charge);
    }

    if (body.enabled_resident_ids !== undefined) {
      if (!Array.isArray(body.enabled_resident_ids)) {
        return apiError("enabled_resident_ids must be an array.", 400);
      }
      updatePayload.enabled_resident_ids = body.enabled_resident_ids
        .map((id) => String(id).trim())
        .filter(Boolean);
    }

    if (body.resident_charges !== undefined) {
      if (
        !body.resident_charges ||
        typeof body.resident_charges !== "object" ||
        Array.isArray(body.resident_charges)
      ) {
        return apiError("resident_charges must be an object.", 400);
      }
      const normalized: Record<string, number> = {};
      for (const [key, val] of Object.entries(
        body.resident_charges as Record<string, unknown>,
      )) {
        if (val === null || val === undefined || val === "") continue;
        const id = String(key).trim();
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0) {
          return apiError("All resident geyser charges must be 0 or greater.", 400);
        }
        if (id) normalized[id] = roundMoney(num);
      }
      updatePayload.resident_charges = normalized;
    }

    const result = await saveGeyserBillingConfig(supabaseAdmin, updatePayload);
    if (!result.success) {
      return apiError(result.error || "Failed to save geyser configuration", 500);
    }

    return apiJson({ success: true, config: result.config });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update geyser config";
    return apiError(message, 500);
  }
}
