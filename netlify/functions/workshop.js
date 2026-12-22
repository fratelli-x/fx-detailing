// Password-protected job sheets and invoices for the enquiries CRM.
// Requires ADMIN_PASSWORD, SUPABASE_URL, SUPABASE_SERVICE_KEY, and RESEND_API_KEY.
// Invoices are emailed only when staff press Email invoice. Issuing an invoice does not send it.
// Same-origin only: do not add Access-Control-Allow-Origin.
// FX Detailing LTD is not VAT registered. Invoice totals never include VAT.

const { createClient } = require("@supabase/supabase-js");

const JOB_STATUSES = { Draft: true, "In Progress": true, Completed: true, Locked: true };
const INVOICE_STATUSES = { Draft: true, Issued: true, Paid: true, Void: true };
const NO_VAT_NOTE = "FX Detailing LTD is not VAT registered. No VAT is charged on this invoice.";
// Server-side only. Override any value with the matching PAYMENT_* environment variable.
const DEFAULT_PAYMENT = {
  bank_name: "Tide Current Account",
  bank_account_name: "FX Detailing Limited",
  bank_sort_code: "04-06-05",
  bank_account_number: "31520587",
  bank_address: "4th Floor, The Featherstone Building, 66 City Road, London, EC1Y 2AL",
  iban: "GB47TCCL04143443911717",
  swift: "TCCLGB3L",
  payment_terms: "Payment is due by the due date shown on this invoice. Please quote the invoice reference number."
};

function paymentValue(envName, fallback) {
  const value = process.env[envName];
  if (typeof value === "string" && value.trim()) return value.trim();
  return fallback;
}

function paymentDefaults() {
  return {
    bank_name: paymentValue("PAYMENT_BANK_NAME", DEFAULT_PAYMENT.bank_name),
    bank_account_name: paymentValue("PAYMENT_ACCOUNT_NAME", DEFAULT_PAYMENT.bank_account_name),
    bank_sort_code: paymentValue("PAYMENT_SORT_CODE", DEFAULT_PAYMENT.bank_sort_code),
    bank_account_number: paymentValue("PAYMENT_ACCOUNT_NUMBER", DEFAULT_PAYMENT.bank_account_number),
    bank_address: paymentValue("PAYMENT_BANK_ADDRESS", DEFAULT_PAYMENT.bank_address),
    iban: paymentValue("PAYMENT_IBAN", DEFAULT_PAYMENT.iban),
    swift: paymentValue("PAYMENT_SWIFT", DEFAULT_PAYMENT.swift),
    payment_terms: paymentValue("PAYMENT_TERMS", DEFAULT_PAYMENT.payment_terms)
  };
}

const DEFAULT_CHECKLIST = [
  "Exterior inspected",
  "Interior inspected",
  "Wheels and tyres checked",
  "Fuel or charge level recorded",
  "Personal items checked"
];

function cleanText(value, max) {
  return String(value == null ? "" : value)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function cleanLine(value, max) {
  return cleanText(value, max).replace(/[\s\u0009\u000A\u000D]+/g, " ").trim();
}

function headerValue(event, name) {
  const headers = event && event.headers;
  if (!headers) return "";
  const wanted = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === wanted) {
      const value = headers[keys[i]];
      return typeof value === "string" ? value : "";
    }
  }
  return "";
}

function authorized(event) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof expected !== "string") return false;
  return headerValue(event, "x-admin-password") === expected;
}

function respond(statusCode, body) {
  return {
    statusCode: statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow"
    },
    body: JSON.stringify(body)
  };
}

function readJson(event) {
  const raw = event && event.body ? event.body : "";
  const text = event && event.isBase64Encoded ? Buffer.from(raw, "base64").toString("utf8") : raw;
  if (!text) return {};
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return parsed;
}

function supabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function cleanId(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const id = cleanLine(value, 80);
  if (!id || !/^[A-Za-z0-9-]+$/.test(id)) return "";
  return id;
}

function cleanDate(value) {
  if (value == null || value === "") return null;
  const text = cleanLine(value, 40);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return false;
  return text;
}

function cleanDateTime(value) {
  if (value == null || value === "") return null;
  const text = cleanLine(value, 40);
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?/);
  if (!match) return false;
  const date = cleanDate(match[1]);
  if (!date) return false;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (hour > 23 || minute > 59) return false;
  return date + "T" + match[2] + ":" + match[3] + ":00.000Z";
}

function cleanMileage(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 2000000) return false;
  return number;
}

function money(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100) / 100;
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanEmail(value) {
  const email = cleanLine(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "";
  return email;
}

function invoiceEmailDate(value) {
  const raw = cleanLine(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parts = raw.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function gbp(value) {
  return "£" + money(value).toFixed(2);
}

function invoiceEmailSource(invoice) {
  const snapshot = invoice && invoice.billing_snapshot && typeof invoice.billing_snapshot === "object" ? invoice.billing_snapshot : null;
  if (snapshot && invoice.status !== "Draft") return snapshot;
  return invoice || {};
}

function buildInvoiceEmail(invoice, settings) {
  const payload = invoicePayload(invoice, settings);
  const source = invoiceEmailSource(payload);
  const payment = payload.payment || publicSettings(settings);
  const companyName = payment.company_name || "FX Detailing Ltd";
  const tradingAddress = payment.trading_address || "The Barn, Westcoats Farm, Stan Hill, Charlwood, Surrey, RH6 0ES";
  const companyNumber = payment.company_number || "";
  const issueDate = payload.issue_date || "";
  const dueDate = payload.due_date || issueDate;
  const totalAmount = money(source.total != null ? source.total : payload.total);
  const depositPaid = money(source.deposit_paid != null ? source.deposit_paid : payload.deposit_paid);
  const balanceDue = money(totalAmount - depositPaid);
  const lines = Array.isArray(source.line_items) ? source.line_items : (payload.line_items || []);
  const customerName = source.customer_name || payload.customer_name || "";
  const customerAddress = source.customer_address || payload.customer_address || "";
  const customerPhone = source.customer_phone || payload.customer_phone || "";
  const customerEmail = source.customer_email || payload.customer_email || "";
  const vehicle = source.vehicle || payload.vehicle || "";
  const registration = source.registration || payload.registration || "";

  const textLines = [
    companyName,
    tradingAddress,
    companyNumber ? "Company number " + companyNumber : "",
    "07548 703902",
    "enquiries@fxdetailing.co.uk",
    "",
    "Invoice " + payload.reference,
    "Issue date: " + invoiceEmailDate(issueDate),
    "Due date: " + invoiceEmailDate(dueDate),
    "",
    "Bill to: " + customerName,
    customerAddress,
    customerPhone,
    customerEmail,
    vehicle ? "Vehicle: " + vehicle : "",
    registration ? "Registration: " + registration : "",
    ""
  ];
  lines.forEach(function (item) {
    textLines.push((item.description || "") + " | Qty " + item.qty + " | " + gbp(item.unit_price) + " | " + gbp(item.line_total));
  });
  textLines.push(
    "",
    "Total: " + gbp(totalAmount),
    "Deposit paid: " + gbp(depositPaid),
    "Balance to pay: " + gbp(balanceDue),
    "No VAT is charged on this invoice.",
    "",
    "Payment details",
    "Please quote " + payload.reference + " when making payment.",
    "Bank: " + (payment.bank_name || ""),
    "Account name: " + (payment.bank_account_name || ""),
    "Sort code: " + (payment.bank_sort_code || ""),
    "Account number: " + (payment.bank_account_number || "")
  );
  if (payload.payment_method || payload.payment_reference) {
    textLines.push("Payment: " + cleanLine(payload.payment_method, 80) + " " + cleanLine(payload.payment_reference, 80));
  }

  const addressHtml = String(customerAddress).split(",").map(function (part) {
    return part.trim();
  }).filter(Boolean).map(function (part) {
    return escapeHtml(part) + "<br>";
  }).join("");
  const companyAddressHtml = String(tradingAddress).split(",").map(function (part) {
    return part.trim();
  }).filter(Boolean).map(function (part) {
    return escapeHtml(part) + "<br>";
  }).join("");
  const lineRows = lines.map(function (item) {
    const description = escapeHtml(item.description || "").replace(/\n/g, "<br>");
    return "<tr>"
      + "<td style=\"padding:8px 6px;border-bottom:1px solid #e2e2e2;vertical-align:top;\">" + description + "</td>"
      + "<td style=\"padding:8px 6px;border-bottom:1px solid #e2e2e2;text-align:right;vertical-align:top;\">" + escapeHtml(item.qty) + "</td>"
      + "<td style=\"padding:8px 6px;border-bottom:1px solid #e2e2e2;text-align:right;vertical-align:top;\">" + gbp(item.unit_price) + "</td>"
      + "<td style=\"padding:8px 6px;border-bottom:1px solid #e2e2e2;text-align:right;vertical-align:top;\">" + gbp(item.line_total) + "</td>"
      + "</tr>";
  }).join("");
  const paymentRow = (payload.payment_method || payload.payment_reference)
    ? "<tr><td style=\"padding:2px 12px 2px 0;color:#666;\">Payment</td><td>" + escapeHtml(cleanLine(payload.payment_method, 80) + " " + cleanLine(payload.payment_reference, 80)) + "</td></tr>"
    : "";

  const html = [
    "<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.45;color:#1a1a1a;max-width:640px;\">",
    "<p style=\"margin:0 0 16px;\">Please find invoice " + escapeHtml(payload.reference) + " from FX Detailing below.</p>",
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-bottom:2px solid #141414;margin-bottom:16px;\"><tr>",
    "<td style=\"vertical-align:top;\"><img src=\"https://www.fxdetailing.co.uk/images/logo-email.png\" alt=\"FX Detailing\" width=\"200\" style=\"display:block;width:200px;max-width:100%;height:auto;border:0;\"></td>",
    "<td style=\"vertical-align:top;text-align:right;\">",
    "<strong>" + escapeHtml(companyName) + "</strong><br>",
    companyAddressHtml,
    companyNumber ? "Company number " + escapeHtml(companyNumber) + "<br>" : "",
    "07548 703902<br>enquiries@fxdetailing.co.uk",
    "</td></tr></table>",
    "<p style=\"margin:0;color:#ed1c25;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;\">Invoice</p>",
    "<h1 style=\"margin:0 0 12px;font-size:28px;\">Invoice</h1>",
    "<p style=\"margin:0 0 16px;\"><strong>Invoice number</strong> " + escapeHtml(payload.reference) + "<br>",
    "<strong>Issue date</strong> " + escapeHtml(invoiceEmailDate(issueDate)) + "<br>",
    "<strong>Due date</strong> " + escapeHtml(invoiceEmailDate(dueDate)) + "</p>",
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin-bottom:16px;\"><tr>",
    "<td style=\"vertical-align:top;width:60%;\"><strong>Bill to</strong><br><strong>" + escapeHtml(customerName) + "</strong><br>",
    addressHtml,
    customerPhone ? escapeHtml(customerPhone) + "<br>" : "",
    customerEmail ? escapeHtml(customerEmail) : "",
    "</td><td style=\"vertical-align:top;\"><strong>Vehicle</strong><br><strong>" + escapeHtml(vehicle || "—") + "</strong><br>",
    registration ? escapeHtml(registration) : "",
    "</td></tr></table>",
    "<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"border-collapse:collapse;margin-bottom:12px;\">",
    "<tr><th align=\"left\" style=\"padding:8px 6px;border-bottom:1px solid #141414;\">Description</th>",
    "<th align=\"right\" style=\"padding:8px 6px;border-bottom:1px solid #141414;\">Qty</th>",
    "<th align=\"right\" style=\"padding:8px 6px;border-bottom:1px solid #141414;\">Unit price</th>",
    "<th align=\"right\" style=\"padding:8px 6px;border-bottom:1px solid #141414;\">Amount</th></tr>",
    lineRows,
    "</table>",
    "<p style=\"margin:4px 0;text-align:right;\"><strong>Total</strong> " + gbp(totalAmount) + "</p>",
    "<p style=\"margin:4px 0;text-align:right;\"><strong>Deposit paid</strong> " + gbp(depositPaid) + "</p>",
    "<p style=\"margin:4px 0 12px;text-align:right;border-top:1px solid #141414;padding-top:8px;\"><strong>Balance to pay</strong> " + gbp(balanceDue) + "</p>",
    "<p style=\"margin:0 0 16px;text-align:right;color:#555;\">No VAT is charged on this invoice.</p>",
    "<h2 style=\"margin:0 0 6px;font-size:16px;\">Payment details</h2>",
    "<p style=\"margin:0 0 8px;\">Please quote " + escapeHtml(payload.reference) + " when making payment.</p>",
    "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\">",
    "<tr><td style=\"padding:2px 12px 2px 0;color:#666;\">Bank</td><td>" + escapeHtml(payment.bank_name || "") + "</td></tr>",
    "<tr><td style=\"padding:2px 12px 2px 0;color:#666;\">Account name</td><td>" + escapeHtml(payment.bank_account_name || "") + "</td></tr>",
    "<tr><td style=\"padding:2px 12px 2px 0;color:#666;\">Sort code</td><td>" + escapeHtml(payment.bank_sort_code || "") + "</td></tr>",
    "<tr><td style=\"padding:2px 12px 2px 0;color:#666;\">Account number</td><td>" + escapeHtml(payment.bank_account_number || "") + "</td></tr>",
    paymentRow,
    "</table>",
    "</div>"
  ].join("");

  return {
    to: cleanEmail(customerEmail),
    subject: "Invoice " + payload.reference + " from FX Detailing",
    text: textLines.filter(function (line, index, all) {
      return line !== "" || (index > 0 && all[index - 1] !== "");
    }).join("\n"),
    html: html
  };
}

async function sendInvoiceEmail(message) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "Invoice email is not configured" };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: "FX Detailing <enquiries@fxdetailing.co.uk>",
      to: [message.to],
      reply_to: "enquiries@fxdetailing.co.uk",
      subject: message.subject,
      text: message.text,
      html: message.html
    })
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Resend rejected the invoice email", response.status, detail.slice(0, 300));
    return { ok: false, error: "The invoice email could not be sent" };
  }
  return { ok: true };
}

function londonYear() {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric" }).format(new Date()));
}

function missingTable(error) {
  const message = String(error && (error.message || error.code || ""));
  if (/column/i.test(message)) return false;
  return /Could not find the table|relation ["']?(?:public\.)?(?:job_sheets|invoices|workshop_settings|document_counters)["']? does not exist/i.test(message);
}

function workshopError(error) {
  if (missingTable(error)) return respond(503, { error: "Workshop tables are not set up" });
  const message = cleanLine(error && error.message, 180);
  return respond(500, { error: message || "Workshop unavailable" });
}

async function loadEnquiry(supabase, id) {
  const { data, error } = await supabase.from("enquiries").select("*").eq("id", id).limit(1);
  if (error) throw error;
  const row = data && data[0];
  if (!row || String(row.status || "") === "Deleted") return null;
  return row;
}

async function nextReference(supabase, kind, prefix) {
  const year = londonYear();
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await supabase.from("document_counters").select("last_number").eq("kind", kind).eq("year", year).limit(1);
    if (current.error) throw current.error;
    const last = current.data && current.data[0] ? Number(current.data[0].last_number) || 0 : 0;
    const next = last + 1;
    if (!current.data || !current.data.length) {
      const inserted = await supabase.from("document_counters").insert({ kind: kind, year: year, last_number: next });
      if (!inserted.error) return prefix + "-" + year + "-" + String(next).padStart(4, "0");
    } else {
      const updated = await supabase
        .from("document_counters")
        .update({ last_number: next })
        .eq("kind", kind)
        .eq("year", year)
        .eq("last_number", last)
        .select("last_number");
      if (!updated.error && updated.data && updated.data.length === 1) {
        return prefix + "-" + year + "-" + String(next).padStart(4, "0");
      }
    }
  }
  throw new Error("reference");
}

function defaultChecklist() {
  return DEFAULT_CHECKLIST.map(function (label) {
    return { label: label, done: false };
  });
}

function cleanChecklist(value) {
  if (!Array.isArray(value)) return null;
  const items = [];
  for (let i = 0; i < value.length && items.length < 30; i++) {
    const item = value[i] || {};
    const label = cleanLine(item.label, 120);
    if (!label) continue;
    items.push({ label: label, done: item.done === true });
  }
  return items;
}

function cleanExtras(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) return null;
  const items = [];
  for (let i = 0; i < value.length && items.length < 40; i++) {
    const item = value[i] || {};
    const description = cleanLine(item.description, 200);
    if (!description) continue;
    const qty = money(item.qty == null || item.qty === "" ? 1 : item.qty);
    const unit = money(item.unit_price);
    if (qty <= 0 || qty > 999 || unit < 0 || unit > 1000000) return null;
    items.push({
      description: description,
      qty: qty,
      unit_price: unit,
      line_total: money(qty * unit)
    });
  }
  return items;
}

function cleanLines(value) {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  const items = [];
  for (let i = 0; i < value.length && items.length < 40; i++) {
    const item = value[i] || {};
    const description = cleanText(item.description, 500);
    if (!description) continue;
    const qty = money(item.qty == null || item.qty === "" ? 1 : item.qty);
    const unit = money(item.unit_price);
    if (qty <= 0 || qty > 999 || unit < 0 || unit > 1000000) return null;
    items.push({
      description: description,
      qty: qty,
      unit_price: unit,
      line_total: money(qty * unit)
    });
  }
  return items.length ? items : null;
}

function cleanDescriptions(value) {
  const source = Array.isArray(value) ? value : [];
  const items = [];
  source.forEach(function (entry) {
    const description = cleanText(entry, 500);
    if (!description || items.indexOf(description) !== -1 || items.length >= 80) return;
    items.push(description);
  });
  return items;
}

function totalsFor(lines) {
  const subtotal = money(lines.reduce(function (sum, line) { return sum + money(line.line_total); }, 0));
  return { subtotal: subtotal, total: subtotal };
}

function bookingStamp(value) {
  const text = cleanLine(value, 40);
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] + "T09:00:00.000Z" : null;
}

function enquirySnapshot(enquiry) {
  return {
    customer_name: cleanLine(enquiry.name, 160),
    customer_phone: cleanLine(enquiry.phone, 40),
    customer_email: cleanLine(enquiry.email, 254),
    customer_address: cleanText(enquiry.address, 2000),
    vehicle: cleanLine(enquiry.vehicle, 160),
    registration: cleanLine(enquiry.registration, 40),
    service: cleanLine(enquiry.service, 80),
    courtesy_car: String(enquiry.courtesy_car || "") === "Yes",
    booking_at: bookingStamp(enquiry.booking_date),
    enquiry_date: String(enquiry.created_at || "").slice(0, 10) || null
  };
}

async function latestJobSheet(supabase, enquiryId) {
  const { data, error } = await supabase
    .from("job_sheets")
    .select("*")
    .eq("enquiry_id", enquiryId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
}

async function latestInvoice(supabase, enquiryId) {
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("enquiry_id", enquiryId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  const rows = data || [];
  const open = rows.find(function (row) { return row.status !== "Void"; });
  return open || rows[0] || null;
}

async function loadSettings(supabase) {
  const { data, error } = await supabase.from("workshop_settings").select("*").eq("id", 1).limit(1);
  if (error) throw error;
  return (data && data[0]) || paymentDefaults();
}

function publicSettings(settings) {
  const source = settings || {};
  const defaults = paymentDefaults();
  return {
    company_number: source.company_number || "",
    bank_name: source.bank_name || defaults.bank_name,
    bank_account_name: source.bank_account_name || defaults.bank_account_name,
    bank_sort_code: source.bank_sort_code || defaults.bank_sort_code,
    bank_account_number: source.bank_account_number || defaults.bank_account_number,
    bank_address: source.bank_address || defaults.bank_address,
    iban: source.iban || defaults.iban,
    swift: source.swift || defaults.swift,
    payment_terms: source.payment_terms || defaults.payment_terms,
    company_name: "FX Detailing Ltd",
    trading_address: source.trading_address || "The Barn, Westcoats Farm, Stan Hill, Charlwood, Surrey, RH6 0ES",
    invoice_descriptions: cleanDescriptions(source.invoice_descriptions),
    vat_registered: false,
    vat_note: NO_VAT_NOTE
  };
}

function invoicePayload(invoice, settings) {
  if (!invoice) return null;
  const snapshot = invoice.billing_snapshot && typeof invoice.billing_snapshot === "object" ? invoice.billing_snapshot : null;
  const current = publicSettings(settings);
  const stored = snapshot && snapshot.payment ? snapshot.payment : null;
  const payment = stored
    ? Object.assign({}, current, stored, {
      company_name: current.company_name,
      company_number: stored.company_number || current.company_number,
      trading_address: stored.trading_address || current.trading_address,
      vat_registered: false,
      vat_note: NO_VAT_NOTE
    })
    : current;
  return Object.assign({}, invoice, {
    vat_registered: false,
    vat_note: NO_VAT_NOTE,
    payment: payment
  });
}

async function bundle(supabase, enquiryId) {
  const enquiry = await loadEnquiry(supabase, enquiryId);
  if (!enquiry) return null;
  const settings = await loadSettings(supabase);
  const jobSheet = await latestJobSheet(supabase, enquiryId);
  const invoice = await latestInvoice(supabase, enquiryId);
  return {
    enquiry: enquiry,
    job_sheet: jobSheet,
    invoice: invoicePayload(invoice, settings),
    settings: publicSettings(settings)
  };
}

function jobPatch(body) {
  const patch = { updated_at: new Date().toISOString() };
  if (Object.prototype.hasOwnProperty.call(body, "status")) {
    const status = cleanLine(body.status, 40);
    if (!JOB_STATUSES[status] || status === "Locked") return { error: "Invalid status" };
    patch.status = status;
  }
  const times = ["booking_at", "drop_off_at", "collection_at"];
  for (let i = 0; i < times.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(body, times[i])) continue;
    const value = cleanDateTime(body[times[i]]);
    if (value === false) return { error: "Invalid date or time" };
    patch[times[i]] = value;
  }
  if (Object.prototype.hasOwnProperty.call(body, "technician")) patch.technician = cleanLine(body.technician, 80) || null;
  if (Object.prototype.hasOwnProperty.call(body, "mileage_in")) {
    const value = cleanMileage(body.mileage_in);
    if (value === false) return { error: "Invalid mileage" };
    patch.mileage_in = value;
  }
  if (Object.prototype.hasOwnProperty.call(body, "mileage_out")) {
    const value = cleanMileage(body.mileage_out);
    if (value === false) return { error: "Invalid mileage" };
    patch.mileage_out = value;
  }
  if (Object.prototype.hasOwnProperty.call(body, "courtesy_car")) patch.courtesy_car = body.courtesy_car === true;
  if (Object.prototype.hasOwnProperty.call(body, "inspection_notes")) patch.inspection_notes = cleanText(body.inspection_notes, 4000) || null;
  if (Object.prototype.hasOwnProperty.call(body, "work_notes")) patch.work_notes = cleanText(body.work_notes, 4000) || null;
  if (Object.prototype.hasOwnProperty.call(body, "checklist")) {
    const checklist = cleanChecklist(body.checklist);
    if (!checklist) return { error: "Invalid checklist" };
    patch.checklist = checklist;
  }
  if (Object.prototype.hasOwnProperty.call(body, "extras")) {
    const extras = cleanExtras(body.extras);
    if (!extras) return { error: "Invalid extras" };
    patch.extras = extras;
  }
  const lines = [
    ["customer_name", 160],
    ["customer_phone", 40],
    ["customer_email", 254],
    ["vehicle", 160],
    ["registration", 40],
    ["service", 80],
    ["technician_signoff", 80],
    ["customer_signoff", 80]
  ];
  for (let i = 0; i < lines.length; i++) {
    if (Object.prototype.hasOwnProperty.call(body, lines[i][0])) patch[lines[i][0]] = cleanLine(body[lines[i][0]], lines[i][1]) || null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "customer_address")) patch.customer_address = cleanText(body.customer_address, 2000) || null;
  if (Object.prototype.hasOwnProperty.call(body, "signed_at")) {
    const signed = cleanDateTime(body.signed_at);
    if (signed === false) return { error: "Invalid date or time" };
    patch.signed_at = signed;
  }
  return { patch: patch };
}

function invoiceDraftPatch(body, current) {
  const patch = { updated_at: new Date().toISOString() };
  if (Object.prototype.hasOwnProperty.call(body, "issue_date")) {
    const value = cleanDate(body.issue_date);
    if (value === false) return { error: "Invalid issue date" };
    patch.issue_date = value;
  }
  if (Object.prototype.hasOwnProperty.call(body, "due_date")) {
    const value = cleanDate(body.due_date);
    if (value === false) return { error: "Invalid due date" };
    patch.due_date = value;
  }
  if (Object.prototype.hasOwnProperty.call(body, "deposit_paid")) {
    const deposit = money(body.deposit_paid);
    if (deposit < 0) return { error: "Deposit paid cannot be negative" };
    patch.deposit_paid = deposit;
  }
  if (Object.prototype.hasOwnProperty.call(body, "payment_method")) patch.payment_method = cleanLine(body.payment_method, 80) || null;
  if (Object.prototype.hasOwnProperty.call(body, "payment_reference")) patch.payment_reference = cleanLine(body.payment_reference, 80) || null;
  const lines = [
    ["customer_name", 160],
    ["customer_phone", 40],
    ["customer_email", 254],
    ["vehicle", 160],
    ["registration", 40],
    ["service", 80]
  ];
  for (let i = 0; i < lines.length; i++) {
    if (Object.prototype.hasOwnProperty.call(body, lines[i][0])) patch[lines[i][0]] = cleanLine(body[lines[i][0]], lines[i][1]) || null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "customer_address")) patch.customer_address = cleanText(body.customer_address, 2000) || null;
  if (Object.prototype.hasOwnProperty.call(body, "line_items")) {
    const items = cleanLines(body.line_items);
    if (!items) return { error: "Add at least one invoice line" };
    const totals = totalsFor(items);
    patch.line_items = items;
    patch.subtotal = totals.subtotal;
    patch.total = totals.total;
  } else if (current) {
    patch.subtotal = money(current.subtotal);
    patch.total = money(current.total);
  }
  return { patch: patch };
}

function linesFromJobSheet(sheet, enquiry) {
  const lines = [];
  const service = cleanLine((sheet && sheet.service) || (enquiry && enquiry.service), 160) || "Workshop work";
  lines.push({ description: service, qty: 1, unit_price: 0, line_total: 0 });
  const extras = sheet && Array.isArray(sheet.extras) ? sheet.extras : [];
  extras.forEach(function (extra) {
    if (!extra || !extra.description) return;
    lines.push({
      description: cleanLine(extra.description, 200),
      qty: money(extra.qty || 1),
      unit_price: money(extra.unit_price),
      line_total: money((extra.qty || 1) * (extra.unit_price || 0))
    });
  });
  if (sheet && sheet.work_notes) {
    lines.push({ description: cleanLine(sheet.work_notes, 200), qty: 1, unit_price: 0, line_total: 0 });
  }
  return lines;
}

exports.handler = async function (event) {
  if (!authorized(event)) return respond(401, { error: "Unauthorized" });

  const method = event && event.httpMethod ? event.httpMethod.toUpperCase() : "";
  const supabase = supabaseClient();
  if (!supabase) return respond(500, { error: "Workshop unavailable" });

  try {
    if (method === "GET") {
      const query = event.queryStringParameters || {};
      const enquiryId = cleanId(query.enquiry_id);
      if (!enquiryId) return respond(400, { error: "Missing enquiry" });
      const data = await bundle(supabase, enquiryId);
      if (!data) return respond(404, { error: "Enquiry not found" });
      return respond(200, data);
    }

    if (method !== "POST") return respond(405, { error: "Method not allowed" });

    let body;
    try {
      body = readJson(event);
    } catch (error) {
      return respond(400, { error: "Invalid JSON" });
    }

    const action = cleanLine(body.action, 40);
    const enquiryId = cleanId(body.enquiry_id);
    if (!action) return respond(400, { error: "Missing action" });

    if (action === "save_settings") {
      const patch = { updated_at: new Date().toISOString() };
      if (Object.prototype.hasOwnProperty.call(body, "company_number")) patch.company_number = cleanLine(body.company_number, 40) || null;
      if (Object.prototype.hasOwnProperty.call(body, "bank_name")) patch.bank_name = cleanLine(body.bank_name, 80) || null;
      if (Object.prototype.hasOwnProperty.call(body, "bank_account_name")) patch.bank_account_name = cleanLine(body.bank_account_name, 80) || null;
      if (Object.prototype.hasOwnProperty.call(body, "bank_sort_code")) patch.bank_sort_code = cleanLine(body.bank_sort_code, 20) || null;
      if (Object.prototype.hasOwnProperty.call(body, "bank_account_number")) patch.bank_account_number = cleanLine(body.bank_account_number, 20) || null;
      if (Object.prototype.hasOwnProperty.call(body, "bank_address")) patch.bank_address = cleanText(body.bank_address, 300) || null;
      if (Object.prototype.hasOwnProperty.call(body, "iban")) patch.iban = cleanLine(body.iban, 40) || null;
      if (Object.prototype.hasOwnProperty.call(body, "swift")) patch.swift = cleanLine(body.swift, 20) || null;
      if (Object.prototype.hasOwnProperty.call(body, "payment_terms")) {
        patch.payment_terms = cleanText(body.payment_terms, 500) || "Payment is due by the due date shown on this invoice.";
      }
      if (Object.prototype.hasOwnProperty.call(body, "invoice_descriptions")) {
        patch.invoice_descriptions = cleanDescriptions(body.invoice_descriptions);
      }
      let saved = await supabase.from("workshop_settings").upsert(Object.assign({ id: 1 }, patch)).select().single();
      if (saved.error && patch.invoice_descriptions && /invoice_descriptions/i.test(String(saved.error.message || ""))) {
        delete patch.invoice_descriptions;
        saved = await supabase.from("workshop_settings").upsert(Object.assign({ id: 1 }, patch)).select().single();
      }
      if (saved.error) return workshopError(saved.error);
      return respond(200, publicSettings(saved.data));
    }

    if (!enquiryId) return respond(400, { error: "Missing enquiry" });
    const enquiry = await loadEnquiry(supabase, enquiryId);
    if (!enquiry) return respond(404, { error: "Enquiry not found" });

    if (action === "create_job_sheet") {
      const existing = await latestJobSheet(supabase, enquiryId);
      if (existing) return respond(200, existing);
      const snapshot = enquirySnapshot(enquiry);
      const reference = await nextReference(supabase, "job_sheet", "JS");
      const inserted = await supabase.from("job_sheets").insert({
        enquiry_id: enquiryId,
        reference: reference,
        status: "Draft",
        enquiry_date: snapshot.enquiry_date,
        booking_at: snapshot.booking_at,
        courtesy_car: snapshot.courtesy_car,
        checklist: defaultChecklist(),
        extras: [],
        customer_name: snapshot.customer_name,
        customer_phone: snapshot.customer_phone,
        customer_email: snapshot.customer_email,
        customer_address: snapshot.customer_address,
        vehicle: snapshot.vehicle,
        registration: snapshot.registration,
        service: snapshot.service
      }).select().single();
      if (inserted.error) return workshopError(inserted.error);
      return respond(201, inserted.data);
    }

    if (action === "save_job_sheet") {
      const sheet = await latestJobSheet(supabase, enquiryId);
      if (!sheet) return respond(404, { error: "Job sheet not found" });
      if (sheet.status === "Locked") return respond(409, { error: "This job sheet is locked" });
      const parsed = jobPatch(body);
      if (parsed.error) return respond(400, { error: parsed.error });
      const saved = await supabase.from("job_sheets").update(parsed.patch).eq("id", sheet.id).select().single();
      if (saved.error) return workshopError(saved.error);
      return respond(200, saved.data);
    }

    if (action === "create_invoice") {
      const existing = await latestInvoice(supabase, enquiryId);
      if (existing && existing.status !== "Void") return respond(200, invoicePayload(existing, await loadSettings(supabase)));
      const sheet = await latestJobSheet(supabase, enquiryId);
      if (body.from_job_sheet && (!sheet || (sheet.status !== "Completed" && sheet.status !== "Locked"))) {
        return respond(400, { error: "Complete the job sheet before creating the invoice" });
      }
      const source = sheet || enquirySnapshot(enquiry);
      const lines = sheet ? linesFromJobSheet(sheet, enquiry) : [{
        description: cleanLine(enquiry.service, 160) || "Workshop work",
        qty: 1,
        unit_price: 0,
        line_total: 0
      }];
      const totals = totalsFor(lines);
      const reference = await nextReference(supabase, "invoice", "INV");
      const today = new Date().toISOString().slice(0, 10);
      const inserted = await supabase.from("invoices").insert({
        enquiry_id: enquiryId,
        job_sheet_id: sheet ? sheet.id : null,
        reference: reference,
        status: "Draft",
        issue_date: today,
        due_date: today,
        deposit_paid: 0,
        line_items: lines,
        subtotal: totals.subtotal,
        total: totals.total,
        customer_name: source.customer_name || enquiry.name,
        customer_phone: source.customer_phone || enquiry.phone,
        customer_email: source.customer_email || enquiry.email,
        customer_address: source.customer_address || enquiry.address,
        vehicle: source.vehicle || enquiry.vehicle,
        registration: source.registration || enquiry.registration,
        service: source.service || enquiry.service
      }).select().single();
      if (inserted.error) return workshopError(inserted.error);
      return respond(201, invoicePayload(inserted.data, await loadSettings(supabase)));
    }

    if (action === "save_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status !== "Draft") return respond(409, { error: "Issued invoices cannot be edited. Void it or clone a draft." });
      const parsed = invoiceDraftPatch(body, invoice);
      if (parsed.error) return respond(400, { error: parsed.error });
      const saved = await supabase.from("invoices").update(parsed.patch).eq("id", invoice.id).eq("status", "Draft").select().single();
      if (saved.error) return workshopError(saved.error);
      return respond(200, invoicePayload(saved.data, await loadSettings(supabase)));
    }

    if (action === "issue_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status !== "Draft") return respond(409, { error: "Only a draft invoice can be issued" });
      const lines = cleanLines(invoice.line_items);
      if (!lines) return respond(400, { error: "Add at least one invoice line" });
      if (!cleanLine(invoice.customer_name, 160)) return respond(400, { error: "Customer name is required" });
      const settings = await loadSettings(supabase);
      const totals = totalsFor(lines);
      const issueDate = invoice.issue_date || new Date().toISOString().slice(0, 10);
      const snapshot = {
        customer_name: invoice.customer_name,
        customer_phone: invoice.customer_phone,
        customer_email: invoice.customer_email,
        customer_address: invoice.customer_address,
        vehicle: invoice.vehicle,
        registration: invoice.registration,
        service: invoice.service,
        line_items: lines,
        subtotal: totals.subtotal,
        total: totals.total,
        deposit_paid: money(invoice.deposit_paid),
        vat_registered: false,
        vat_note: NO_VAT_NOTE,
        payment: publicSettings(settings),
        issued_at: new Date().toISOString()
      };
      const saved = await supabase.from("invoices").update({
        status: "Issued",
        issue_date: issueDate,
        due_date: invoice.due_date || issueDate,
        line_items: lines,
        subtotal: totals.subtotal,
        total: totals.total,
        billing_snapshot: snapshot,
        issued_at: snapshot.issued_at,
        updated_at: snapshot.issued_at
      }).eq("id", invoice.id).eq("status", "Draft").select().single();
      if (saved.error) return workshopError(saved.error);
      if (invoice.job_sheet_id) {
        await supabase.from("job_sheets").update({ status: "Locked", updated_at: snapshot.issued_at }).eq("id", invoice.job_sheet_id);
      }
      return respond(200, invoicePayload(saved.data, settings));
    }

    if (action === "email_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status !== "Issued" && invoice.status !== "Paid") {
        return respond(409, { error: "Issue the invoice before emailing it" });
      }
      const settings = await loadSettings(supabase);
      const message = buildInvoiceEmail(invoice, settings);
      if (!message.to) return respond(400, { error: "This invoice needs a customer email address" });
      const confirmed = cleanEmail(body.confirm_email);
      if (!confirmed || confirmed !== message.to) {
        return respond(400, { error: "Confirm the customer email address before sending" });
      }
      const sent = await sendInvoiceEmail(message);
      if (!sent.ok) return respond(502, { error: sent.error });
      return respond(200, { ok: true, emailed_to: message.to, reference: invoice.reference });
    }

    if (action === "pay_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status !== "Issued") return respond(409, { error: "Only an issued invoice can be marked paid" });
      const saved = await supabase.from("invoices").update({
        status: "Paid",
        payment_method: cleanLine(body.payment_method, 80) || invoice.payment_method,
        payment_reference: cleanLine(body.payment_reference, 80) || invoice.payment_reference,
        updated_at: new Date().toISOString()
      }).eq("id", invoice.id).eq("status", "Issued").select().single();
      if (saved.error) return workshopError(saved.error);
      return respond(200, invoicePayload(saved.data, await loadSettings(supabase)));
    }

    if (action === "void_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status === "Draft" || invoice.status === "Void") return respond(409, { error: "Only an issued or paid invoice can be voided" });
      const saved = await supabase.from("invoices").update({
        status: "Void",
        updated_at: new Date().toISOString()
      }).eq("id", invoice.id).select().single();
      if (saved.error) return workshopError(saved.error);
      return respond(200, invoicePayload(saved.data, await loadSettings(supabase)));
    }

    if (action === "clone_invoice") {
      const invoice = await latestInvoice(supabase, enquiryId);
      if (!invoice) return respond(404, { error: "Invoice not found" });
      if (invoice.status === "Draft") return respond(409, { error: "This invoice is already a draft" });
      const lines = cleanLines(invoice.line_items) || [{ description: "Workshop work", qty: 1, unit_price: 0, line_total: 0 }];
      const totals = totalsFor(lines);
      const reference = await nextReference(supabase, "invoice", "INV");
      const inserted = await supabase.from("invoices").insert({
        enquiry_id: enquiryId,
        job_sheet_id: invoice.job_sheet_id,
        reference: reference,
        status: "Draft",
        issue_date: new Date().toISOString().slice(0, 10),
        due_date: invoice.due_date || new Date().toISOString().slice(0, 10),
        deposit_paid: money(invoice.deposit_paid),
        line_items: lines,
        subtotal: totals.subtotal,
        total: totals.total,
        customer_name: invoice.customer_name,
        customer_phone: invoice.customer_phone,
        customer_email: invoice.customer_email,
        customer_address: invoice.customer_address,
        vehicle: invoice.vehicle,
        registration: invoice.registration,
        service: invoice.service
      }).select().single();
      if (inserted.error) return workshopError(inserted.error);
      return respond(201, invoicePayload(inserted.data, await loadSettings(supabase)));
    }

    return respond(400, { error: "Unknown action" });
  } catch (error) {
    console.error("Workshop request failed");
    return workshopError(error);
  }
};

exports.buildInvoiceEmail = buildInvoiceEmail;
exports.cleanEmail = cleanEmail;
exports.missingTable = missingTable;
