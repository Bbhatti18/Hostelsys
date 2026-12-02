import { SupabaseClient } from "@supabase/supabase-js";
import { roundMoney } from "@/lib/meterReading";

export const GEYSER_BILLING_CONFIG_KEY = "geyser_billing_config";
export const DEFAULT_GEYSER_CHARGE = 0;

export type GeyserBillingConfig = {
  enabled: boolean;
  standard_charge: number;
  enabled_resident_ids: string[];
  resident_charges: Record<string, number>;
};

export const DEFAULT_GEYSER_CONFIG: GeyserBillingConfig = {
  enabled: true,
  standard_charge: DEFAULT_GEYSER_CHARGE,
  enabled_resident_ids: [],
  resident_charges: {},
};

function normalizeResidentCharges(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = String(key).trim();
    const num = Number(value);
    if (id && Number.isFinite(num) && num >= 0) {
      result[id] = roundMoney(num);
    }
  }
  return result;
}

export function isResidentGeyserEnabled(
  config: GeyserBillingConfig | null | undefined,
  residentId: string | null | undefined,
): boolean {
  if (!config || !config.enabled || !residentId) return false;
  return config.enabled_resident_ids.includes(String(residentId).trim());
}

export function isResidentInGeyserList(
  config: GeyserBillingConfig | null | undefined,
  residentId: string | null | undefined,
): boolean {
  if (!config || !residentId) return false;
  return config.enabled_resident_ids.includes(String(residentId).trim());
}

export function hasCustomGeyserCharge(
  config: GeyserBillingConfig | null | undefined,
  residentId: string | null | undefined,
): boolean {
  if (!config || !residentId) return false;
  const id = String(residentId).trim();
  return Object.prototype.hasOwnProperty.call(config.resident_charges, id);
}

export function getConfiguredGeyserCharge(
  config: GeyserBillingConfig | null | undefined,
  residentId: string | null | undefined,
): number {
  if (!config) return DEFAULT_GEYSER_CHARGE;
  const id = String(residentId ?? "").trim();
  if (id && Object.prototype.hasOwnProperty.call(config.resident_charges, id)) {
    return roundMoney(Math.max(config.resident_charges[id], 0));
  }
  return roundMoney(Math.max(config.standard_charge, 0));
}

export function getResidentGeyserCharge(
  config: GeyserBillingConfig | null | undefined,
  residentId: string | null | undefined,
): number {
  if (!isResidentGeyserEnabled(config, residentId)) return 0;
  return getConfiguredGeyserCharge(config, residentId);
}

export async function getGeyserBillingConfig(
  supabase: SupabaseClient,
): Promise<GeyserBillingConfig> {
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("notes")
      .eq("setting_key", GEYSER_BILLING_CONFIG_KEY)
      .maybeSingle();

    if (error || !data || !data.notes) {
      return {
        ...DEFAULT_GEYSER_CONFIG,
        enabled_resident_ids: [],
        resident_charges: {},
      };
    }

    try {
      const parsed = JSON.parse(data.notes) as Partial<GeyserBillingConfig>;
      return {
        enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : true,
        standard_charge:
          typeof parsed.standard_charge === "number" && parsed.standard_charge >= 0
            ? roundMoney(parsed.standard_charge)
            : DEFAULT_GEYSER_CHARGE,
        enabled_resident_ids: Array.isArray(parsed.enabled_resident_ids)
          ? [...new Set(parsed.enabled_resident_ids.map((id) => String(id).trim()).filter(Boolean))]
          : [],
        resident_charges: normalizeResidentCharges(parsed.resident_charges),
      };
    } catch {
      return {
        ...DEFAULT_GEYSER_CONFIG,
        enabled_resident_ids: [],
        resident_charges: {},
      };
    }
  } catch (err) {
    console.error("[geyserBilling] Failed to load config:", err);
    return {
      ...DEFAULT_GEYSER_CONFIG,
      enabled_resident_ids: [],
      resident_charges: {},
    };
  }
}

export async function saveGeyserBillingConfig(
  supabase: SupabaseClient,
  config: Partial<GeyserBillingConfig>,
): Promise<{ success: boolean; config: GeyserBillingConfig; error?: string }> {
  try {
    const current = await getGeyserBillingConfig(supabase);
    const updated: GeyserBillingConfig = {
      enabled:
        typeof config.enabled === "boolean" ? config.enabled : current.enabled,
      standard_charge:
        typeof config.standard_charge === "number" && config.standard_charge >= 0
          ? roundMoney(config.standard_charge)
          : current.standard_charge,
      enabled_resident_ids: Array.isArray(config.enabled_resident_ids)
        ? [...new Set(config.enabled_resident_ids.map((id) => String(id).trim()).filter(Boolean))]
        : current.enabled_resident_ids,
      resident_charges:
        config.resident_charges !== undefined
          ? normalizeResidentCharges(config.resident_charges)
          : current.resident_charges,
    };

    const { error } = await supabase.from("system_settings").upsert(
      {
        setting_key: GEYSER_BILLING_CONFIG_KEY,
        notes: JSON.stringify(updated),
      },
      { onConflict: "setting_key" },
    );

    if (error) {
      console.error("[geyserBilling] Upsert error:", error);
      return { success: false, config: current, error: error.message };
    }

    return { success: true, config: updated };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save geyser configuration";
    return {
      success: false,
      config: {
        ...DEFAULT_GEYSER_CONFIG,
        enabled_resident_ids: [],
        resident_charges: {},
      },
      error: message,
    };
  }
}
