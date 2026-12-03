// The 2027 market report (/2027-marketing-report/). POST: checks the download form and the Turnstile challenge, emails
// the lead to the team through Resend, then answers with links to both PDFs. GET: one of those links; it is signed and
// works for a day. The plain PDF addresses redirect to the form (functions/AMP_2027_Market_Report*.pdf.js).
// Same variables as the contact form (see contact.js); the links are signed with a key made from TURNSTILE_SECRET_KEY.
import { DEFAULT_TO, DEFAULT_FROM, LIMITS, clean, escapeHtml, json, validateEmail } from "./contact.js";

const PAGE = "/2027-marketing-report/";
const DOCS = {
  full: { file: "AMP_2027_Market_Report.pdf", name: "Full report" },
  tldr: { file: "AMP_2027_Market_Report_TLDR.pdf", name: "TLDR" },
};
const LINK_LIFE = 24 * 60 * 60; // seconds

export async function onRequestPost({ request, env }) {
  const missing = ["TURNSTILE_SECRET_KEY", "RESEND_API_KEY"].filter(key => !env[key]);
  if (missing.length) {
    console.error(`Report form is missing: ${missing.join(", ")}`);
    return json(500, { ok: false, error: "The download isn't available right now." });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json(400, { ok: false, error: "We couldn't read that submission. Please try again." });
  }

  const name = clean(form.get("name"));
  const email = clean(form.get("email"));
  const company = clean(form.get("company"));
  const doc = form.get("doc") === "tldr" ? "tldr" : "full";
  const token = String(form.get("cf-turnstile-response") || "");

  const fields = {};
  if (!name) fields.name = "Please enter your name.";
  else if (name.length > LIMITS.name) fields.name = "That name is too long.";
  const emailError = validateEmail(email);
  if (emailError) fields.email = emailError;
  if (!company) fields.company = "Please enter your company name.";
  else if (company.length > LIMITS.name) fields.company = "That company name is too long.";
  if (Object.keys(fields).length) {
    return json(422, { ok: false, error: "Please fix the highlighted fields.", fields });
  }

  if (!token) {
    return json(400, { ok: false, error: "Please complete the verification check.", turnstile: true });
  }
  const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: request.headers.get("CF-Connecting-IP") || "",
    }),
  }).then(r => r.json()).catch(() => ({ success: false }));
  if (!verify.success) {
    console.warn("Turnstile rejected a report download", verify["error-codes"]);
    return json(403, { ok: false, error: "Verification failed. Please try again.", turnstile: true });
  }

  const rows = [["Name", name], ["Email", email], ["Company", company], ["Asked for", DOCS[doc].name]];
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.CONTACT_FROM_EMAIL || DEFAULT_FROM,
      to: (env.CONTACT_TO_EMAIL || DEFAULT_TO).split(",").map(address => address.trim()).filter(Boolean),
      reply_to: email,
      subject: `2027 report download: ${name}, ${company}`,
      text: rows.map(row => row.join(": ")).join("\n"),
      html: `<p>${rows.map(([label, value]) => `<strong>${label}:</strong> ${escapeHtml(value)}`).join("<br>")}</p>`,
    }),
  }).catch(() => null);
  if (!sent || !sent.ok) {
    console.error("Resend failed", sent && sent.status, sent && await sent.text().catch(() => ""));
    return json(502, { ok: false, error: "That didn't go through. Please try again in a moment." });
  }

  const expires = Math.floor(Date.now() / 1000) + LINK_LIFE;
  const links = {};
  for (const id of Object.keys(DOCS)) {
    links[id] = `/api/report?doc=${id}&expires=${expires}&sig=${await sign(env, id, expires)}`;
  }
  return json(200, { ok: true, links });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get("doc");
  const expires = Number(url.searchParams.get("expires"));
  const doc = Object.hasOwn(DOCS, id) ? DOCS[id] : null;
  const valid = doc && env.TURNSTILE_SECRET_KEY && expires > Date.now() / 1000 &&
    url.searchParams.get("sig") === await sign(env, id, expires);
  if (!valid) return Response.redirect(`${url.origin}${PAGE}#download`, 302);

  const file = await env.ASSETS.fetch(new URL(`/${doc.file}`, url.origin));
  if (!file.ok) return new Response("The report isn't available right now.", { status: 502 });
  return new Response(file.body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${doc.file}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

async function sign(env, id, expires) {
  const bytes = text => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", bytes(`report-links:${env.TURNSTILE_SECRET_KEY}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, bytes(`${id}:${expires}`));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
