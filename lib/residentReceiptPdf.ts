import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type ResidentReceiptPdfData = {
  hostelName: string;
  hostelAddress?: string;
  hostelContact?: string;
  hostelEmail?: string;
  logoUrl?: string;
  residentName: string;
  residentId: string;
  room: string;
  bed: string;
  paymentDate: string;
  receiptNumber: string;
  billReference: string;
  paymentType: string;
  amount: number;
  lateFeeAmount?: number;
  paymentMethod: string;
  paymentStatus: string;
  verifiedBy: string;
  verifiedAt?: string;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;

const EMERALD = rgb(0.055, 0.263, 0.173); // #0E432C
const GOLD = rgb(0.788, 0.627, 0.341); // #C9A057
const IVORY = rgb(0.98, 0.976, 0.961); // #FAF9F5
const SLATE = rgb(0.39, 0.45, 0.55);

function formatAmount(value: number) {
  return `PKR ${new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(value || 0)}`;
}

function formatDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value || "Not recorded"
    : parsed.toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });
}

function fitText(value: string, font: PDFFont, size: number, maxWidth: number) {
  if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
  let shortened = value;
  while (shortened.length > 1 && font.widthOfTextAtSize(`${shortened}...`, size) > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened}...`;
}

function drawDetail(page: PDFPage, font: PDFFont, bold: PDFFont, label: string, value: string, x: number, y: number, width: number) {
  page.drawText(label.toUpperCase(), { x, y, size: 8, font: bold, color: SLATE });
  page.drawText(fitText(value || "—", font, 11, width), { x, y: y - 17, size: 11, font, color: rgb(0.08, 0.12, 0.2) });
}

async function embedLocalLogo(pdf: PDFDocument) {
  try {
    const localPath = path.join(process.cwd(), "public", "logo.jpg");
    const bytes = await readFile(localPath);
    return await pdf.embedJpg(bytes);
  } catch {
    return null;
  }
}

async function embedLogo(pdf: PDFDocument, logoUrl?: string) {
  if (logoUrl) {
    try {
      const url = new URL(logoUrl);
      if (["http:", "https:"].includes(url.protocol)) {
        const response = await fetch(url, { cache: "no-store" });
        if (response.ok) {
          const contentLength = Number(response.headers.get("content-length") || 0);
          if (contentLength <= 2_000_000) {
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes.byteLength <= 2_000_000) {
              const type = response.headers.get("content-type")?.toLowerCase() ?? "";
              return type.includes("png") || url.pathname.toLowerCase().endsWith(".png")
                ? await pdf.embedPng(bytes)
                : await pdf.embedJpg(bytes);
            }
          }
        }
      }
    } catch {
      // Fall through to bundled logo.
    }
  }
  return embedLocalLogo(pdf);
}

export async function createResidentReceiptPdf(data: ResidentReceiptPdfData) {
  const hostelName = data.hostelName || "Al Riwaaq Girls Hostel";
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${hostelName} receipt ${data.receiptNumber}`);
  pdf.setAuthor(hostelName);
  pdf.setSubject("Resident payment receipt");
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedLogo(pdf, data.logoUrl);

  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 168, width: PAGE_WIDTH, height: 168, color: EMERALD });
  page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 172, width: PAGE_WIDTH, height: 4, color: GOLD });
  if (logo) {
    const scale = Math.min(68 / logo.width, 68 / logo.height);
    const drawW = logo.width * scale;
    const drawH = logo.height * scale;
    page.drawRectangle({ x: 40, y: PAGE_HEIGHT - 108, width: drawW + 6, height: drawH + 6, color: IVORY });
    page.drawImage(logo, { x: 43, y: PAGE_HEIGHT - 105, width: drawW, height: drawH });
  }
  const headingX = logo ? 132 : 42;
  page.drawText(fitText(hostelName, bold, 22, 370), { x: headingX, y: PAGE_HEIGHT - 64, size: 22, font: bold, color: rgb(1, 1, 1) });
  page.drawText("PAYMENT RECEIPT", { x: headingX, y: PAGE_HEIGHT - 89, size: 10, font: bold, color: rgb(0.9, 0.8, 0.56) });
  page.drawText(`Receipt # ${data.receiptNumber}`, { x: 42, y: PAGE_HEIGHT - 137, size: 11, font, color: rgb(1, 1, 1) });
  page.drawText(`Generated ${formatDate(new Date().toISOString())}`, { x: 350, y: PAGE_HEIGHT - 137, size: 9, font, color: rgb(0.86, 0.91, 0.88) });

  let y = PAGE_HEIGHT - 218;
  page.drawText("RESIDENT & ALLOCATION", { x: 42, y, size: 10, font: bold, color: EMERALD });
  y -= 30;
  drawDetail(page, font, bold, "Resident", data.residentName, 42, y, 235);
  drawDetail(page, font, bold, "Resident ID", data.residentId, 312, y, 240);
  y -= 62;
  drawDetail(page, font, bold, "Room", data.room, 42, y, 235);
  drawDetail(page, font, bold, "Bed", data.bed, 312, y, 240);

  y -= 82;
  page.drawLine({ start: { x: 42, y: y + 25 }, end: { x: 553, y: y + 25 }, thickness: 1, color: rgb(0.88, 0.9, 0.9) });
  page.drawText("PAYMENT DETAILS", { x: 42, y, size: 10, font: bold, color: EMERALD });
  y -= 30;
  drawDetail(page, font, bold, "Payment date", formatDate(data.paymentDate), 42, y, 235);
  drawDetail(page, font, bold, "Invoice / bill", data.billReference, 312, y, 240);
  y -= 62;
  drawDetail(page, font, bold, "Payment type", data.paymentType, 42, y, 235);
  drawDetail(page, font, bold, "Payment method", data.paymentMethod, 312, y, 240);
  y -= 72;
  if (data.lateFeeAmount && data.lateFeeAmount > 0) {
    page.drawText(`Late Fee / Fine: ${formatAmount(data.lateFeeAmount)}`, { x: 42, y: y + 30, size: 10, font: bold });
    page.drawText(`Other allocated obligations: ${formatAmount(data.amount - data.lateFeeAmount)}`, { x: 42, y: y + 14, size: 10, font });
    y -= 35;
  }
  page.drawRectangle({ x: 42, y: y - 25, width: 511, height: 64, color: IVORY, borderColor: GOLD, borderWidth: 1 });
  page.drawText("AMOUNT PAID", { x: 60, y: y + 12, size: 9, font: bold, color: SLATE });
  page.drawText(formatAmount(data.amount), { x: 60, y: y - 12, size: 20, font: bold, color: EMERALD });
  page.drawText(data.paymentStatus.toUpperCase(), { x: 455, y: y - 6, size: 10, font: bold, color: rgb(0.05, 0.55, 0.35) });

  y -= 90;
  page.drawText("VERIFICATION", { x: 42, y, size: 10, font: bold, color: EMERALD });
  y -= 30;
  drawDetail(page, font, bold, "Verified by", data.verifiedBy, 42, y, 235);
  drawDetail(page, font, bold, "Verified at", data.verifiedAt ? formatDate(data.verifiedAt) : "Recorded as paid", 312, y, 240);

  const contact = [data.hostelAddress, data.hostelContact, data.hostelEmail].filter(Boolean).join(" | ");
  page.drawLine({ start: { x: 42, y: 66 }, end: { x: 553, y: 66 }, thickness: 1, color: rgb(0.88, 0.9, 0.9) });
  page.drawText(`This computer-generated receipt confirms the payment recorded by ${hostelName}.`, { x: 42, y: 46, size: 8, font, color: SLATE });
  if (contact) page.drawText(fitText(contact, font, 8, 511), { x: 42, y: 31, size: 8, font, color: SLATE });

  return pdf.save();
}
