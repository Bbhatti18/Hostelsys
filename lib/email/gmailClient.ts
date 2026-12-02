import "server-only";

import nodemailer, { type Transporter } from "nodemailer";
import type Mail from "nodemailer/lib/mailer";

function text(value: unknown) {
  return String(value ?? "").trim();
}

let cachedTransporter: Transporter | null = null;
let cachedKey = "";

export function gmailSenderConfigured() {
  return Boolean(text(process.env.GMAIL_USER) && text(process.env.GMAIL_APP_PASSWORD));
}

function getPooledTransporter(user: string, password: string) {
  const key = `${user}:${password}`;
  if (!cachedTransporter || cachedKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      service: "gmail",
      pool: true,
      maxConnections: 2,
      maxMessages: 100,
      rateDelta: 1000,
      rateLimit: 3,
      auth: {
        user,
        pass: password,
      },
    });
    cachedKey = key;
  }
  return cachedTransporter;
}

export async function sendGmailEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  const user = text(process.env.GMAIL_USER);
  const password = text(process.env.GMAIL_APP_PASSWORD);

  if (!user || !password) {
    throw new Error("gmail_configuration_missing");
  }

  const transporter = getPooledTransporter(user, password);
  const fromName = text(process.env.NOTIFICATION_EMAIL_FROM_NAME) || "University Girls Hostel";

  const mailOptions: Mail.Options = {
    from: `${fromName} <${user}>`,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  };

  const result = await transporter.sendMail(mailOptions);

  return {
    messageId: result.messageId || null,
  };
}
