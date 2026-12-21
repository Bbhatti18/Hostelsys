import { NextRequest, NextResponse } from "next/server";
import { normalizeIdentityEmail } from "@/lib/identity";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { emailSenderConfigured } from "@/lib/email/resendClient";
import { sendPasswordResetEmail } from "@/lib/email/passwordResetEmail";
import { SITE_URL } from "@/lib/site";

const COOLDOWN_MS = 30_000;
const recentRequests = new Map<string, number>();

const GENERIC_SUCCESS_MESSAGE =
  "If an account exists for that email, a password reset link has been sent. Please check your inbox and spam folder.";

function resolveSiteOrigin(request: NextRequest) {
  const configured = String(
    process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.SITE_URL ||
      "",
  )
    .trim()
    .replace(/\/$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }

  const vercelProd = String(process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//i, "").replace(/\/$/, "")}`;
  }

  try {
    const url = new URL(request.url);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      return url.origin;
    }
  } catch {
    // Fall through to canonical production origin
  }

  return SITE_URL;
}

function isCoolingDown(key: string) {
  const now = Date.now();
  if (recentRequests.size > 500) {
    for (const [entryKey, timestamp] of recentRequests.entries()) {
      if (now - timestamp > COOLDOWN_MS) {
        recentRequests.delete(entryKey);
      }
    }
  }

  const lastSent = recentRequests.get(key);
  if (lastSent && now - lastSent < COOLDOWN_MS) {
    return true;
  }
  recentRequests.set(key, now);
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      portal?: unknown;
    } | null;

    const rawEmail = typeof body?.email === "string" ? body.email.trim() : "";
    const email = normalizeIdentityEmail(rawEmail);
    const portal = body?.portal === "admin" ? "admin" : "resident";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid registered email address." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (!emailSenderConfigured()) {
      return NextResponse.json(
        {
          error:
            "Password reset email service is not configured yet. Please contact hostel administration.",
        },
        { status: 503, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (isCoolingDown(`${portal}:${email}`)) {
      return NextResponse.json(
        { message: GENERIC_SUCCESS_MESSAGE },
        { status: 200, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    let recipientName = "";

    if (portal === "admin") {
      const { data: staff } = await supabaseAdmin
        .from("staff_users")
        .select("full_name, status")
        .eq("email", email)
        .maybeSingle();

      if (!staff || String(staff.status ?? "").trim().toLowerCase() !== "active") {
        return NextResponse.json(
          { message: GENERIC_SUCCESS_MESSAGE },
          { status: 200, headers: { "Cache-Control": "private, no-store" } },
        );
      }
      recipientName = String(staff.full_name ?? "").trim();
    } else {
      const { data: resident } = await supabaseAdmin
        .from("residents")
        .select("full_name, status")
        .eq("email", email)
        .maybeSingle();

      if (resident && String(resident.status ?? "").trim().toLowerCase() === "archived") {
        return NextResponse.json(
          { message: GENERIC_SUCCESS_MESSAGE },
          { status: 200, headers: { "Cache-Control": "private, no-store" } },
        );
      }
      recipientName = String(resident?.full_name ?? "").trim();
    }

    const { data: linkData, error: linkError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email,
      });

    const hashedToken = linkData?.properties?.hashed_token ?? "";
    if (linkError || !hashedToken) {
      // Do not reveal whether the email exists in Supabase Auth
      return NextResponse.json(
        { message: GENERIC_SUCCESS_MESSAGE },
        { status: 200, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const origin = resolveSiteOrigin(request);
    const targetPath =
      portal === "admin"
        ? "/admin123/change-password"
        : "/resident-portal/change-password";
    const resetUrl = `${origin}${targetPath}?token_hash=${encodeURIComponent(
      hashedToken,
    )}&type=recovery`;

    const dispatchResult = await sendPasswordResetEmail({
      recipientName,
      email,
      resetUrl,
      portalLabel: portal === "admin" ? "Staff Portal" : "Resident Portal",
    });

    if (dispatchResult.status !== "sent") {
      console.error("[forgot-password] Email delivery failed.", {
        portal,
        status: dispatchResult.status,
        error: dispatchResult.error,
      });
      return NextResponse.json(
        {
          error:
            "Unable to send the password reset email right now. Please try again later or contact hostel administration.",
        },
        { status: 502, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    return NextResponse.json(
      { message: GENERIC_SUCCESS_MESSAGE },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (caught) {
    console.error("[forgot-password] Unexpected error.", caught);
    return NextResponse.json(
      {
        error:
          "An unexpected error occurred. Please try again or contact hostel administration.",
      },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
