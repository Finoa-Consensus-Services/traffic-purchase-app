#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outDir = path.join(rootDir, "public", "documents");
mkdirSync(outDir, { recursive: true });

function readDocxParagraphs(docxPath) {
  const py = `
import json, sys, zipfile, xml.etree.ElementTree as ET
ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
with zipfile.ZipFile(sys.argv[1]) as z:
    root = ET.fromstring(z.read("word/document.xml"))
out = []
for p in root.findall(".//w:p", ns):
    t = "".join(x.text for x in p.findall(".//w:t", ns) if x.text).strip()
    if t:
        out.append(t)
print(json.dumps(out))
`;
  const raw = execFileSync("python3", ["-c", py, docxPath], { encoding: "utf8" });
  return JSON.parse(raw);
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isSectionHeading(text) {
  return /^\d+\.\s+/.test(text) && text.length < 110;
}

const LEAD_PREFIXES = [
  "Technische Zugriffsdaten:",
  "Angaben zur Abfrage und Transaktionsvorbereitung:",
  "Auf Grundlage Ihrer Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG):",
  "Zur Durchführung des von Ihnen gewünschten Dienstes (Art. 6 Abs. 1 lit. b DSGVO):",
  "Aufgrund gesetzlicher Vorgaben (Art. 6 Abs. 1 lit. c DSGVO; ergänzend Art. 6 Abs. 1 lit. f DSGVO):",
  "Im Rahmen der Interessenabwägung (Art. 6 Abs. 1 lit. f DSGVO):",
  "Anwendungs-Hosting (Deutschland / EWR):",
  "Edge-Proxy, Inhaltsauslieferung und Schutz vor Missbrauch:",
  "Ihr gewählter Wallet-Anbieter:",
  "Öffentliches Wallet-Verzeichnis (PartyLayer):",
  "Block-Explorer Lighthouse (optional):",
  "Kein Fiat-Zahlungsanbieter aktiv:",
  "Technisch erforderliche Speicherungen (stets aktiv, § 25 Abs. 2 Nr. 2 TDDDG):",
  "Optionale Präferenzen (nur mit Ihrer Einwilligung, § 25 Abs. 1 TDDDG, Art. 6 Abs. 1 lit. a DSGVO):",
  "Technical access data:",
  "Lookup and transaction preparation inputs:",
  "Based on your consent (Art. 6(1)(a) GDPR, section 25(1) TDDDG):",
  "To perform the service you requested (Art. 6(1)(b) GDPR):",
  "Compliance with legal obligations (Art. 6(1)(c) GDPR; supplementarily Art. 6(1)(f) GDPR):",
  "Balancing of interests (Art. 6(1)(f) GDPR):",
  "Application hosting (Germany / EEA):",
  "Edge proxy, content delivery, and abuse protection:",
  "Your chosen wallet provider:",
  "Public wallet directory (PartyLayer):",
  "Lighthouse block explorer (optional):",
  "No fiat payment provider active:",
  "Strictly necessary storage (always active, section 25(2) No. 2 TDDDG):",
  "Optional Preferences storage (opt-in only, section 25(1) TDDDG, Art. 6(1)(a) GDPR):",
];

function renderBlocks(paragraphs) {
  const html = [];
  for (const text of paragraphs) {
    if (isSectionHeading(text)) {
      html.push(`<h3>${escapeHtml(text)}</h3>`);
      continue;
    }
    const lead = LEAD_PREFIXES.find((prefix) => text.startsWith(prefix));
    if (lead) {
      const rest = text.slice(lead.length).trim();
      html.push(
        `<p class="item"><span class="lead">${escapeHtml(lead)}</span> ${escapeHtml(rest)}</p>`,
      );
      continue;
    }
    html.push(`<p>${escapeHtml(text)}</p>`);
  }
  return html.join("\n");
}

function buildDocumentHtml({
  docTitleDe,
  docTitleEn,
  versionLabel,
  effectiveDe,
  effectiveEn,
  deNotice,
  enNotice,
  deParagraphs,
  enParagraphs,
}) {
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitleDe)} / ${escapeHtml(docTitleEn)} (${escapeHtml(versionLabel)})</title>
  <style>
    @page {
      size: A4;
      margin: 20mm 18mm 22mm 18mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 9.8pt;
      line-height: 1.5;
      color: #0f172a;
      background: #ffffff;
    }
    .banner {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .eyebrow {
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #2563eb;
      margin: 0 0 6px 0;
    }
    h1 {
      font-size: 18pt;
      line-height: 1.2;
      margin: 0 0 6px 0;
      color: #0f172a;
      letter-spacing: -0.02em;
    }
    .meta {
      font-size: 8.8pt;
      color: #475569;
      margin: 0;
    }
    .lang-section {
      margin-top: 6px;
    }
    .lang-section.page-break {
      break-before: page;
      page-break-before: always;
    }
    h2 {
      font-size: 13pt;
      line-height: 1.25;
      margin: 0 0 6px 0;
      padding-bottom: 5px;
      border-bottom: 1px solid #cbd5e1;
      color: #0f172a;
    }
    .notice {
      font-size: 8.8pt;
      color: #334155;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 8px 10px;
      margin: 0 0 14px 0;
    }
    h3 {
      font-size: 10.3pt;
      line-height: 1.3;
      margin: 13px 0 4px 0;
      color: #0f172a;
      break-after: avoid;
      page-break-after: avoid;
    }
    p {
      margin: 0 0 7px 0;
      text-align: left;
      orphans: 3;
      widows: 3;
    }
    p.item {
      padding-left: 10px;
      border-left: 2px solid #cbd5e1;
    }
    .lead {
      font-weight: 600;
      color: #0f172a;
    }
    .operator-box {
      margin-top: 18px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      font-size: 8.6pt;
      color: #475569;
      line-height: 1.45;
      break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="banner">
    <p class="eyebrow">Finoa Consensus Services GmbH · Validator Traffic</p>
    <h1>${escapeHtml(docTitleDe)} / ${escapeHtml(docTitleEn)}</h1>
    <p class="meta">Version ${escapeHtml(versionLabel)} · Stand: ${escapeHtml(effectiveDe)} / Effective: ${escapeHtml(effectiveEn)}</p>
  </div>

  <section class="lang-section">
    <h2>${escapeHtml(docTitleDe)} (Deutsch — maßgebliche Fassung)</h2>
    <p class="notice">${escapeHtml(deNotice)}</p>
    ${renderBlocks(deParagraphs)}
  </section>

  <section class="lang-section page-break">
    <h2>${escapeHtml(docTitleEn)} (English Translation)</h2>
    <p class="notice">${escapeHtml(enNotice)}</p>
    ${renderBlocks(enParagraphs)}
    <div class="operator-box">
      <strong>Finoa Consensus Services GmbH</strong> · Rosenstraße 2, 10178 Berlin, Germany ·
      Amtsgericht Charlottenburg, HRB 241364 B · VAT ID: DE353460060 · Managing Director: Daniel Schrader ·
      Contact: contact@finoa-fcs.io · Data protection: dataprotection@finoa-fcs.io
    </div>
  </section>
</body>
</html>`;
}

async function renderPdf(browser, html, outputPath, footerLabel) {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({
    path: outputPath,
    format: "A4",
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `
      <div style="width:100%;padding:0 18mm;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:7.5pt;color:#64748b;display:flex;justify-content:space-between;align-items:center;">
        <span>${escapeHtml(footerLabel)}</span>
        <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
      </div>
    `,
    margin: { top: "18mm", right: "18mm", bottom: "20mm", left: "18mm" },
  });
  await page.close();
}

async function main() {
  const versionLabel = "1.0";
  const effectiveDe = "17. Dezember 2026";
  const effectiveEn = "17 December 2026";

  // 1. Terms of Use (from approved 14 Dec 2026 docs/traffic-purchase-app-m3-proposed-terms.docx)
  const termsAll = readDocxParagraphs(
    path.join(rootDir, "docs", "traffic-purchase-app-m3-proposed-terms.docx"),
  );
  const deTermsStart = termsAll.findIndex((p) => p === "Mit der Nutzung gelten diese Bedingungen. Sie können sie vorher lesen.");
  const enTermsHeading = termsAll.findIndex((p) => p === "2. Terms");
  const enTermsStart = termsAll.findIndex((p) => p === "These terms apply when you use the service. You can read them before you use it.");
  const imprintHeading = termsAll.findIndex((p) => p === "3. Impressum");

  if (deTermsStart < 0 || enTermsHeading < 0 || enTermsStart < 0 || imprintHeading < 0) {
    throw new Error("Unexpected structure in docs/traffic-purchase-app-m3-proposed-terms.docx");
  }

  const termsDe = termsAll.slice(deTermsStart, enTermsHeading);
  const termsEn = termsAll.slice(enTermsStart, imprintHeading);

  const termsHtml = buildDocumentHtml({
    docTitleDe: "Nutzungsbedingungen",
    docTitleEn: "Terms of Use",
    versionLabel,
    effectiveDe,
    effectiveEn,
    deNotice: `Stand: ${effectiveDe} (Version ${versionLabel}). Der deutsche Text ist maßgeblich. Die englische Fassung ist eine Übersetzung.`,
    enNotice: `Effective: ${effectiveEn} (Version ${versionLabel}). The German text is binding. The English text is a translation.`,
    deParagraphs: termsDe,
    enParagraphs: termsEn,
  });

  // 2. Privacy Notice (from approved 14 Dec 2026 docs/traffic-purchase-app-m3-proposed-privacy.docx
  //    + PartyLayer public wallet directory disclosure per Legal Memo § 5)
  const privacyAll = readDocxParagraphs(
    path.join(rootDir, "docs", "traffic-purchase-app-m3-proposed-privacy.docx"),
  );
  const dePrivStart = privacyAll.findIndex((p) =>
    p.startsWith("Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Deutschland."),
  );
  const enPrivHeading = privacyAll.findIndex((p) => p === "2. Privacy");
  const enPrivStart = privacyAll.findIndex((p) =>
    p.startsWith("Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Germany."),
  );

  if (dePrivStart < 0 || enPrivHeading < 0 || enPrivStart < 0) {
    throw new Error("Unexpected structure in docs/traffic-purchase-app-m3-proposed-privacy.docx");
  }

  const privacyDe = [...privacyAll.slice(dePrivStart, enPrivHeading)];
  const privacyEn = [...privacyAll.slice(enPrivStart)];

  const deWalletIdx = privacyDe.findIndex((p) => p.startsWith("Ihr gewählter Wallet-Anbieter:"));
  if (deWalletIdx >= 0) {
    privacyDe.splice(
      deWalletIdx + 1,
      0,
      "Öffentliches Wallet-Verzeichnis (PartyLayer): Zur Erkennung kompatibler Canton-Wallets ruft Ihr Browser beim Öffnen der Anwendung das öffentliche Wallet-Verzeichnis unter registry.partylayer.xyz ab. Dabei verarbeitet der Betreiber dieses Verzeichnisses als eigener Verantwortlicher Ihre IP-Adresse und technische Zugriffsdaten.",
    );
  }

  const enWalletIdx = privacyEn.findIndex((p) => p.startsWith("Your chosen wallet provider:"));
  if (enWalletIdx >= 0) {
    privacyEn.splice(
      enWalletIdx + 1,
      0,
      "Public wallet directory (PartyLayer): To discover compatible Canton wallets, your browser queries the public wallet directory at registry.partylayer.xyz when the application loads. The operator of that directory processes your IP address and technical access data as an independent controller.",
    );
  }

  const privacyHtml = buildDocumentHtml({
    docTitleDe: "Datenschutzhinweise",
    docTitleEn: "Privacy Notice",
    versionLabel,
    effectiveDe,
    effectiveEn,
    deNotice: `Datenschutzhinweise gemäß der EU-Datenschutz-Grundverordnung (DSGVO), dem Bundesdatenschutzgesetz (BDSG) und dem Telekommunikation-Digitale-Dienste-Datenschutz-Gesetz (TDDDG). Stand: ${effectiveDe} (Version ${versionLabel}). Der deutsche Text ist maßgeblich. Die englische Fassung ist eine Übersetzung.`,
    enNotice: `Data Protection Notice in accordance with the EU General Data Protection Regulation (GDPR), the German Federal Data Protection Act (BDSG), and the German Telecommunications Digital Services Data Protection Act (TDDDG). Effective: ${effectiveEn} (Version ${versionLabel}). The German text is binding. The English text is a translation.`,
    deParagraphs: privacyDe,
    enParagraphs: privacyEn,
  });

  const browser = await chromium.launch();
  try {
    await renderPdf(
      browser,
      termsHtml,
      path.join(outDir, "Validator-Traffic_Terms-of-Use_v1.0.pdf"),
      "Validator Traffic — Terms of Use v1.0 · Finoa Consensus Services GmbH",
    );
    await renderPdf(
      browser,
      privacyHtml,
      path.join(outDir, "Validator-Traffic_Privacy-Notice_v1.0.pdf"),
      "Validator Traffic — Privacy Notice v1.0 · Finoa Consensus Services GmbH",
    );
  } finally {
    await browser.close();
  }

  console.log("Generated:");
  console.log(" - public/documents/Validator-Traffic_Terms-of-Use_v1.0.pdf");
  console.log(" - public/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
