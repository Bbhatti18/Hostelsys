import "server-only";

import { sendTransactionalEmail } from "@/lib/email/resendClient";
import { SITE_URL } from "@/lib/site";

export type PasswordResetEmailDetails = {
  recipientName?: string;
  email: string;
  resetUrl: string;
  portalLabel: string;
  hostelName?: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildPasswordResetEmail(details: PasswordResetEmailDetails) {
  const hostelName =
    details.hostelName?.trim() ||
    process.env.NEXT_PUBLIC_HOSTEL_NAME?.trim() ||
    "Al Riwaaq Girls Hostel";
  const greetingName = details.recipientName?.trim() || "there";
  const subject = `${hostelName} — Reset Your ${details.portalLabel} Password`;

  const text = [
    `Hello ${greetingName},`,
    "",
    `We received a request to reset your ${details.portalLabel} password for ${details.email}.`,
    "",
    "Click the link below to choose a new password:",
    details.resetUrl,
    "",
    "This link can only be used once and will expire shortly.",
    "If you did not request a password reset, you can safely ignore this email.",
    "",
    hostelName,
  ].join("\n");

  let logoUrl = `${SITE_URL}/logo.jpg`;
  try {
    logoUrl = `${new URL(details.resetUrl).origin}/logo.jpg`;
  } catch {
    // Keep canonical logo URL fallback
  }

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
      <tr>
        <td style="padding:24px 28px;background:#0E432C;color:#ffffff;border-bottom:3px solid #C9A057">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding-right:14px;vertical-align:middle">
                <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(hostelName)}" width="48" height="48" style="display:block;width:48px;height:48px;border-radius:999px;border:2px solid #C9A057;background:#FCF6F1" />
              </td>
              <td style="vertical-align:middle">
                <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#DFC180">${escapeHtml(hostelName)}</p>
                <h1 style="margin:5px 0 0;font-size:21px;font-weight:700;color:#FAF9F5">Password Reset Request</h1>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:28px">
          <p style="margin:0 0 14px;font-size:15px">Hello ${escapeHtml(greetingName)},</p>
          <p style="margin:0 0 22px;font-size:14px;color:#475569;line-height:1.6">
            We received a request to reset your <strong>${escapeHtml(details.portalLabel)}</strong> password for <span style="font-family:monospace;color:#0f172a">${escapeHtml(details.email)}</span>. Tap the button below to set a new password:
          </p>

          <a href="${escapeHtml(details.resetUrl)}"
             style="display:inline-block;padding:13px 24px;background:#0E432C;color:#FAF9F5;font-size:14px;font-weight:700;border-radius:12px;text-decoration:none">
            Reset My Password
          </a>

          <p style="margin:22px 0 8px;font-size:12px;color:#64748b;line-height:1.6">
            If the button does not work, copy and paste this link into your browser:
          </p>
          <p style="margin:0 0 20px;font-size:12px;word-break:break-all">
            <a href="${escapeHtml(details.resetUrl)}" style="color:#0E432C">${escapeHtml(details.resetUrl)}</a>
          </p>

          <div style="padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:12px;color:#475569;line-height:1.5">
            This link works once and expires automatically. If you did not request this reset, you can safely ignore this email — your password will remain unchanged.
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(details: PasswordResetEmailDetails) {
  const emailContent = buildPasswordResetEmail(details);
  return sendTransactionalEmail({
    to: details.email,
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html,
  });
}
