import type {
  BilingualLegalDocument,
  ImprintContent,
  LegalBlock,
  LegalSection,
  TestnetTermsNotice,
} from "./legal-types";

const BINDING_NOTE_DE = "Maßgebliche deutsche Fassung.";
const BINDING_NOTE_EN = "English translation. The German text is binding.";

function p(text: string): LegalBlock {
  return { type: "p", text };
}

function section(heading: string, blocks: LegalBlock[]): LegalSection {
  return { heading, blocks };
}

export const M3_TERMS: BilingualLegalDocument = {
  pageTitleDe: "Nutzungsbedingungen",
  pageTitleEn: "Terms",
  bindingLabelDe: "Nutzungsbedingungen",
  bindingLabelEn: "Terms of Use",
  draftNoteDe: BINDING_NOTE_DE,
  draftNoteEn: BINDING_NOTE_EN,
  introDe: "Mit der Nutzung gelten diese Bedingungen. Sie können sie vorher lesen.",
  introEn: "These terms apply when you use the service. You can read them before you use it.",
  sectionsDe: [
    section("1. Dienst", [
      p("Validator Traffic ist ein kostenloses Werkzeug von Finoa Consensus Services GmbH. Es liest öffentliche Daten des Netzwerks und bereitet eine unsignierte Transaktion zum Kauf von Validator-Verkehr (Traffic) vor, entweder im Standardverfahren über die im Netzwerkprotokoll reservierte Empfangsadresse oder, falls erforderlich, im Kompatibilitätsverfahren. Ihre eigene Wallet signiert die Transaktion und reicht sie direkt im Netzwerk ein. Der Betreiber hält keine Schlüssel, keine Signaturen, kein CC und kein Fiat."),
      p("CC ist die Einheit, die das Netzwerk für diesen Kauf verwendet. Verkehr ist die Nutzungsmenge, die das Netzwerk dem gewählten Validator gutschreibt. Verkehr kann nicht übertragen und nicht in CC zurückgetauscht werden."),
      p("Ist eine zweite Anweisung nötig (etwa bei einem Wechsel auf das Kompatibilitätsverfahren), fordert Ihre Wallet eine gesonderte Freigabe. Der Betreiber kann sie nicht für Sie erteilen."),
      p("Erhält der Dienst nach Ihrer Bestätigung keine abschließende Rückmeldung Ihrer Wallet, pausiert der Browser eine erneute Einreichung vorübergehend, bis der Status im Netzwerk abgeglichen oder das Gültigkeitsfenster der Anweisung abgelaufen ist."),
    ]),
    section("2. Wallet", [
      p("Es gibt kein Konto. Sie verbinden eine eigene Wallet, die den Anschluss dieses Netzwerks unterstützt. Je nach Wallet liegt der Schlüssel auf Ihrem Gerät oder im Signatursystem des Wallet-Anbieters. Der Betreiber hat in beiden Fällen keinen Zugriff auf Schlüssel oder Signaturen. Für Funktion, Sicherheit und Bedingungen Ihrer Wallet ist allein der jeweilige Wallet-Anbieter verantwortlich."),
    ]),
    section("3. Vergütung", [
      p("Das Werkzeug ist kostenlos. Der Betreiber verlangt für die Vorbereitung der Anweisung keinen Preis, kein Entgelt, keine Provision, keine Spanne und keine sonstige Vergütung. CC, das für Verkehr ausgegeben wird, entfernt das Netzwerkprotokoll. Der Betreiber erhält davon nichts. Verkehr wird nur dem Validator gutgeschrieben, den Sie genannt haben. Betreibt der Betreiber diesen Validator auch, ist die Gutschrift die Nutzungsmenge, die Sie für diesen Validator gekauft haben. Auch dann nimmt der Betreiber für das Werkzeug kein Entgelt."),
      p("Zeigt der Dienst künftig einen Weg, CC von einem Dritten zu erhalten, erhält der Betreiber von diesem Dritten kein Vermittlungsentgelt, keine Umsatzbeteiligung, keinen Nachlass und keinen Verkehr."),
    ]),
    section("4. Schätzungen", [
      p("Alle Preise, Wechselkurse und Verkehrsmengen sind unverbindliche Schätzungen aus öffentlichen Netzwerkdaten. Der Dienst zeigt den Gültigkeitszeitraum dieser Daten an und prüft den Preis unmittelbar vor der Freigabe erneut. Kurz vor Ende einer Preisrunde pausiert der Dienst die Einreichung; eine veraltete Schätzung muss aktualisiert werden, bevor Sie fortfahren. Prüfen Sie Validator-Kennung, Netzwerk, CC-Betrag und Empfänger in Ihrer Wallet, bevor Sie die Transaktion freigeben."),
    ]),
    section("5. Endgültigkeit", [
      p("CC, das für Verkehr ausgegeben wird, kommt nicht zurück. Der Verkehr bleibt dauerhaft bei dem Validator, den Sie angegeben haben. Eine falsche Validator-Kennung bedeutet einen dauerhaften Verlust. Diesen Kauf kann weder der Betreiber noch sonst jemand rückgängig machen. Der Betreiber kann ihn nicht erstatten und nicht einem anderen Validator zuordnen."),
    ]),
    section("6. Steuern", [
      p("Sie allein wählen den Validator, das Netzwerk und den Betrag. Sie geben die Transaktion in Ihrer Wallet frei. Sie sind für Ihre eigenen Steuern verantwortlich. Das Ausgeben von CC kann in Ihrem Land eine steuerpflichtige Veräußerung sein. Der Betreiber erteilt keine Steuerauskunft."),
    ]),
    section("7. Anbieter", [
      p("Dieser Dienst bietet derzeit keine Kartenzahlung und keinen Kauf von CC gegen Fiatgeld an. Wenn Ihr CC nicht ausreicht, kann der Dienst künftig einen Weg zeigen, CC von einem Dritten zu erhalten. Dieser Weg kann fehlen. Wenn er gezeigt wird, ist der Dritte Verkäufer und Händler. Der Vertrag kommt auf seiner Seite zustande, zu seinen Bedingungen. Er entscheidet, ob er an Sie verkaufen darf. Der Betreiber ist nicht Vertragspartei, erhält keine Vergütung und führt keine Identitätsprüfung durch."),
    ]),
    section("8. Beratung", [
      p("Der Dienst empfiehlt nichts zum Halten, Kaufen oder Verkaufen von CC und wählt keinen Validator für Sie aus. Er zeigt eine rechnerische Schätzung für einen praktischen Bedarf."),
    ]),
    section("9. Verbot", [
      p("Sie dürfen den Dienst nicht nutzen, wenn Sie einer Sanktion unterliegen, wenn Sie sich in einem umfassend sanktionierten Gebiet befinden oder wenn Ihnen der Kauf von Netzwerk-Verkehr in Ihrer Rechtsordnung nicht gestattet ist. Sie dürfen den Dienst nicht für rechtswidrige Zwecke nutzen. Der Betreiber sperrt den Zugang aus umfassend sanktionierten Gebieten im Einklang mit den EU-Sanktionsverordnungen und dem deutschen Außenwirtschaftsgesetz."),
    ]),
    section("10. Verfügbarkeit", [
      p("Der Dienst wird nach bestem Bemühen bereitgestellt. Es gibt keine Zusage zu Verfügbarkeit, Antwortzeit oder Unterstützung. Der Betreiber kann den Dienst ändern. Er kann ihn einstellen. Bei einer gewöhnlichen Einstellung gibt er 60 Tage vorher einen Hinweis auf der Seite. Er kann sofort einstellen, wenn Recht, Sicherheit oder eine Sanktionsregel das verlangen."),
    ]),
    section("11. Haftung", [
      p("Der Betreiber haftet unbeschränkt für Vorsatz und grobe Fahrlässigkeit, für die Verletzung von Leben, Körper oder Gesundheit und nach zwingendem Recht, einschließlich des Produkthaftungsgesetzes. Bei leichter Fahrlässigkeit haftet der Betreiber nur bei Verletzung wesentlicher Vertragspflichten und nur für den vorhersehbaren, vertragstypischen Schaden. Im Übrigen ist die Haftung für leichte Fahrlässigkeit ausgeschlossen."),
    ]),
    section("12. Recht", [
      p("Es gilt das Recht der Bundesrepublik Deutschland. Zwingende Verbraucherschutzvorschriften des Staates, in dem Sie Ihren gewöhnlichen Aufenthalt haben, bleiben unberührt. Der deutsche Text ist maßgeblich."),
    ]),
    section("13. Schlichtung", [
      p("Der Betreiber ist nicht verpflichtet und nicht bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen (§ 36 VSBG)."),
    ]),
  ],
  sectionsEn: [
    section("1. Service", [
      p("Validator Traffic is a free tool from Finoa Consensus Services GmbH. It reads public data from the Network and prepares an unsigned transaction to purchase validator traffic, either via the standard transfer method to the automated protocol receiver address or, where required, via the compatibility method. Your own wallet signs the transaction and submits it directly to the Network. The operator holds no keys, no signatures, no CC and no fiat."),
      p("CC is the unit the Network uses for this purchase. Traffic is the amount of use the Network credits to the validator you selected. Traffic cannot be transferred and cannot be converted back into CC."),
      p("If a second instruction is required (for example when switching to the compatibility method), your wallet asks for a separate approval. The operator cannot give that approval for you."),
      p("If the service does not receive a final confirmation callback from your wallet after you confirm, the browser temporarily pauses resubmission until status is reconciled on the Network or the instruction's validity window expires."),
    ]),
    section("2. Wallet", [
      p("There is no account. You connect your own wallet that supports this Network. Depending on the wallet, the key is on your device or in the wallet provider's signing system. In either case the operator has no access to keys or signatures. Your wallet provider alone is responsible for the operation, security and terms of your wallet."),
    ]),
    section("3. Remuneration", [
      p("The tool is free. The operator charges no price, fee, commission, spread or other remuneration for preparing the instruction. CC spent on traffic is removed by the network protocol. The operator receives none of it. Traffic is credited only to the validator you named. Where that validator is one the operator also runs, the credit is the network allowance you bought for that validator. The operator takes no fee for the tool in that case."),
      p("Where the service in future shows a way to obtain CC from a third party, the operator receives no referral fee, revenue share, rebate or traffic from that party."),
    ]),
    section("4. Estimates", [
      p("All prices, rates and traffic amounts are non-binding estimates from public network data. The service displays the validity window of that data and re-checks the price immediately before approval. Shortly before a pricing round ends, the service pauses submission; a stale estimate must be refreshed before you continue. Check the validator ID, network, CC amount and receiver in your wallet before you approve the transaction."),
    ]),
    section("5. Finality", [
      p("CC spent on traffic does not come back. The traffic stays permanently with the validator you named. A wrong validator ID means permanent loss. This purchase cannot be reversed by the operator or anyone else. The operator cannot refund it or assign it to another validator."),
    ]),
    section("6. Taxes", [
      p("You alone choose the validator, the network and the amount. You approve the transaction in your wallet. You are responsible for your own taxes. Spending CC may be a taxable disposal in your country. The operator gives no tax information."),
    ]),
    section("7. Provider", [
      p("This service does not currently offer card payments or a fiat-to-CC on-ramp. If you do not hold enough CC, the service may in future show a way to obtain CC from a third party. That way may be absent. Where it is shown, that party is the seller and the merchant. The contract is formed on that party's page, on that party's terms. That party decides whether it may sell to you. The operator is not a party to that contract, receives no remuneration and carries out no identity check."),
    ]),
    section("8. Advice", [
      p("The service recommends nothing about holding, buying or selling CC and does not select a validator for you. It shows a calculated estimate for a practical need."),
    ]),
    section("9. Prohibition", [
      p("You must not use the service if you are subject to sanctions, if you are in a comprehensively sanctioned territory, or if buying network traffic is not permitted in your jurisdiction. You must not use the service for an unlawful purpose. The operator blocks access from comprehensively sanctioned territories in line with EU sanctions regulations and the German Foreign Trade and Payments Act (Außenwirtschaftsgesetz)."),
    ]),
    section("10. Availability", [
      p("The service is provided on a best-effort basis. There is no commitment to availability, response time or support. The operator may change the service. The operator may discontinue it. For an ordinary discontinuation the operator gives 60 days' notice on the site. The operator may stop at once where the law, security or a sanctions rule requires it."),
    ]),
    section("11. Liability", [
      p("The operator is liable without limit for intent and gross negligence, for injury to life, body or health, and under mandatory law, including the Product Liability Act. For slight negligence the operator is liable only for breach of an essential contractual duty, and only for foreseeable damage typical of this contract. Otherwise liability for slight negligence is excluded."),
    ]),
    section("12. Law", [
      p("The law of the Federal Republic of Germany applies. Mandatory consumer-protection rules of the country where you habitually live remain in force. The German text is binding."),
    ]),
    section("13. Arbitration", [
      p("The operator is not obliged and not willing to take part in dispute resolution before a consumer arbitration board (section 36 VSBG)."),
    ]),
  ],
};

const COOKIE_STORAGE_DE: LegalBlock[] = [
  p("Cookies und lokaler Browserspeicher können eingesetzt werden, um die Anwendung bereitzustellen und nutzerfreundlicher zu gestalten. Technisch zwingend erforderliche Speicherungen dürfen ohne Einwilligung eingesetzt werden (§ 25 Abs. 2 Nr. 2 TDDDG). Für alle übrigen Kategorien benötigen wir vorab Ihre ausdrückliche Einwilligung (§ 25 Abs. 1 TDDDG, Art. 6 Abs. 1 lit. a DSGVO)."),
  p("Der Dienst setzt keine Analyse-, Tracking- oder Werbe-Cookies und lädt keine Schriftarten von externen Servern (alle Schriftarten werden lokal vom Server des Betreibers ausgeliefert)."),
  {
    type: "ul",
    items: [
      {
        lead: "Technisch erforderliche Speicherungen (stets aktiv)",
        text: "Sitzungsentwurf, Schutz vor Doppelkäufen, Wallet-Verbindungsstatus und Einwilligungsstatus (Erstanbieter-Cookie, bis zu einem Jahr).",
      },
      {
        lead: "Optionale Präferenzen (nur mit Einwilligung)",
        text: "Gespeicherte Validatoren (Erstanbieter-Cookie, bis zu 20 Einträge, höchstens ein Jahr) und eigene Wallet-Adressen (lokal im Browser).",
      },
    ],
  },
  p("Sie können Ihre Auswahl beim ersten Besuch im Cookie-Popup festlegen und jederzeit über Cookie settings im Seitenfuß ändern oder widerrufen. Beim Deaktivieren der Kategorie Preferences werden gespeicherte Validatoren und eigene Wallet-Adressen sofort gelöscht."),
];

const COOKIE_STORAGE_EN: LegalBlock[] = [
  p("Cookies and local browser storage may be used to operate the application and make your experience more efficient. Strictly necessary storage may be used without consent (section 25(2) No. 2 TDDDG). For all other types we need your prior permission (section 25(1) TDDDG, Art. 6(1)(a) GDPR)."),
  p("The service sets no analytics, tracking or advertising cookies and loads no fonts from external servers (all fonts are self-hosted from the operator's server)."),
  {
    type: "ul",
    items: [
      {
        lead: "Strictly necessary storage (always active)",
        text: "Session draft, duplicate-purchase protection, wallet connection state, and consent preference (first-party cookie, up to one year).",
      },
      {
        lead: "Optional Preferences (opt-in only)",
        text: "Saved validators (first-party cookie, up to 20 entries, up to one year) and custom wallet URLs (local browser storage).",
      },
    ],
  },
  p('You can set your choice in the cookie popup on your first visit and change or withdraw it at any time via "Cookie settings" in the footer. Turning off Preferences immediately deletes any saved validators and custom wallet URLs.'),
];

export const M3_PRIVACY: BilingualLegalDocument = {
  pageTitleDe: "Datenschutz",
  pageTitleEn: "Privacy",
  bindingLabelDe: "Datenschutzhinweise",
  bindingLabelEn: "Privacy Notice",
  draftNoteDe: BINDING_NOTE_DE,
  draftNoteEn: BINDING_NOTE_EN,
  introDe:
    "Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Deutschland. Diese Hinweise erläutern die Verarbeitung beim Einsatz von Validator Traffic.",
  introEn:
    "Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Germany. This notice explains how we process data when you use Validator Traffic.",
  sectionsDe: [
    section("1. Verantwortlicher", [
      p("Verantwortliche Stelle: Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Deutschland. Kontakt: contact@finoa-fcs.io. Datenschutz: dataprotection@finoa-fcs.io. Ein Datenschutzbeauftragter ist nicht bestellt. Zuständige Aufsichtsbehörde: Berliner Beauftragte für Datenschutz und Informationsfreiheit, Alt-Moabit 59-61, 10555 Berlin, mailbox@datenschutz-berlin.de."),
    ]),
    section("2. Konto", [
      p("Es gibt kein Benutzerkonto und keine Registrierung. Der Betreiber speichert auf seinen Servern keine Wallet-Sitzung, keine Schlüssel, keine Signaturen und keine Kaufhistorie."),
    ]),
    section("3. Protokolle", [
      p("Beim Aufruf verarbeiten der vorgeschaltete Edge-Proxy (Cloudflare) und der Anwendungsserver Ihre IP-Adresse sowie technische Angaben zur Anfrage (Datum, Uhrzeit, Seite, Browsertyp). Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO. Server-Zugriffsprotokolle werden höchstens 30 Tage gespeichert."),
    ]),
    section("4. Vorbereitung und Abgleich", [
      p("Der Server verarbeitet die von Ihnen eingegebene Validator- oder Wallet-Kennung, das Netzwerk, den Betrag und öffentliche Netzwerkangaben zur Vorbereitung. Öffentliche Netzwerkdienste werden serverseitig abgefragt; Ihre IP-Adresse wird dabei nicht weitergeleitet."),
      p("Fehlt nach Ihrer Freigabe eine abschließende Wallet-Rückmeldung, prüft der Server den Status ergänzend über den öffentlichen Abfragedienst Loop Data (ohne IP-Weiterleitung, ohne Speicherung der Antwort). Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO."),
    ]),
    section("5. Cookies und Speicher", COOKIE_STORAGE_DE),
    section("6. Standort", [
      p("Der Betreiber sperrt den Zugang aus umfassend sanktionierten Gebieten über Cloudflare anhand der IP-Adresse. Rechtsgrundlage: Art. 6 Abs. 1 lit. c DSGVO (EU-Sanktionsrecht, Außenwirtschaftsgesetz) sowie Art. 6 Abs. 1 lit. f DSGVO."),
    ]),
    section("7. Drittanbieter", [
      p("Zur Anzeige unterstützter Wallets ruft Ihr Browser das öffentliche Wallet-Verzeichnis von PartyLayer (registry.partylayer.xyz) ab; dessen Betreiber erhält dabei Ihre IP-Adresse und technische Anfrageangaben. Ihre Wallet verbindet sich direkt mit dem von Ihnen gewählten Wallet-Anbieter (eigenständiger Verantwortlicher). Optionaler Link zum Block-Explorer Lighthouse nur nach Ihrem Klick. Kein Fiat-Zahlungsanbieter ist derzeit eingebunden."),
    ]),
    section("8. Hosting", [
      p("Anwendungs-Hosting: Planetary Networks GmbH, Naumannstraße 64, 10829 Berlin, Deutschland (Auftragsverarbeitung, Art. 28 DSGVO, ausschließlich EWR). Edge-Proxy und Schutz: Cloudflare, Inc. (Art. 28 DSGVO; bei USA-Transfer EU-US Data Privacy Framework und EU-Standardvertragsklauseln)."),
    ]),
    section("9. Netzwerk", [
      p("Was Ihre Wallet einreicht, wird vom Netzwerk öffentlich und dauerhaft gespeichert. Der Betreiber kann diese Einträge weder ändern noch löschen."),
    ]),
    section("10. Rechte", [
      p("Sie haben Rechte nach Art. 15–21 DSGVO sowie ein Beschwerderecht bei der Berliner Aufsichtsbehörde. Einwilligungen können jederzeit widerrufen werden, auch über Cookie settings im Seitenfuß."),
    ]),
    section("11. Änderungen", [
      p("Der Betreiber aktualisiert diese Hinweise, wenn sich die Verarbeitung ändert."),
    ]),
  ],
  sectionsEn: [
    section("1. Controller", [
      p("Controller: Finoa Consensus Services GmbH, Rosenstraße 2, 10178 Berlin, Germany. Contact: contact@finoa-fcs.io. Privacy: dataprotection@finoa-fcs.io. No data protection officer is appointed. Supervisory authority: Berlin Commissioner for Data Protection and Freedom of Information, Alt-Moabit 59-61, 10555 Berlin, mailbox@datenschutz-berlin.de."),
    ]),
    section("2. Account", [
      p("There is no user account and no registration. The operator stores no wallet session, no keys, no signatures, and no purchase history on its servers."),
    ]),
    section("3. Logs", [
      p("When you access the site, the upstream edge proxy (Cloudflare) and the application server process your IP address and technical request details. Legal basis: Art. 6(1)(f) GDPR. Server access logs are kept for at most 30 days."),
    ]),
    section("4. Preparation and reconciliation", [
      p("The server processes the validator or wallet identifier you enter, the network, the amount, and public metadata needed to prepare the instruction. Public network services are queried server-side; your IP address is not forwarded."),
      p("If the browser does not receive a final wallet callback after you approve, the server may query the public Loop Data lookup service (no IP forwarding, responses not stored). Legal basis: Art. 6(1)(b) GDPR."),
    ]),
    section("5. Cookies and storage", COOKIE_STORAGE_EN),
    section("6. Location", [
      p("The operator blocks access from comprehensively sanctioned territories via Cloudflare using the IP address. Legal basis: Art. 6(1)(c) GDPR (EU sanctions law, Außenwirtschaftsgesetz) and Art. 6(1)(f) GDPR."),
    ]),
    section("7. Third parties", [
      p("To list supported wallets, your browser fetches the public PartyLayer wallet directory (registry.partylayer.xyz), which receives your IP address and technical request details. Your browser connects directly to the wallet provider you chose (independent controller). An optional Lighthouse block explorer link is used only if you click it. No fiat payment provider is currently integrated."),
    ]),
    section("8. Hosting", [
      p("Application hosting: Planetary Networks GmbH, Berlin, Germany (processor under Art. 28 GDPR, EEA only). Edge proxy and protection: Cloudflare, Inc. (Art. 28 GDPR; US transfers under EU-US Data Privacy Framework and EU Standard Contractual Clauses)."),
    ]),
    section("9. Ledger", [
      p("What your wallet submits is recorded publicly and permanently by the Network. The operator cannot alter or erase those records."),
    ]),
    section("10. Rights", [
      p("You have the rights under GDPR Arts. 15–21 and may complain to the Berlin supervisory authority. You may withdraw consent at any time, including via Cookie settings in the footer."),
    ]),
    section("11. Changes", [
      p("The operator updates this notice when processing changes."),
    ]),
  ],
};

export const M3_IMPRINT: ImprintContent = {
  pageTitleDe: "Impressum",
  pageTitleEn: "Imprint",
  draftNoteDe: BINDING_NOTE_DE,
  draftNoteEn: BINDING_NOTE_EN,
  linesDe: [
    "Angaben nach § 5 DDG.",
    "Finoa Consensus Services GmbH",
    "Rosenstraße 2, 10178 Berlin, Deutschland",
    "E-Mail: contact@finoa-fcs.io",
    "Website: https://finoa-fcs.io/",
    "Vertreten durch den Geschäftsführer: Daniel Schrader.",
    "Registereintrag: Amtsgericht Charlottenburg, HRB 241364 B.",
    "Umsatzsteuer-Identifikationsnummer: DE353460060.",
    "Verantwortlich für den Inhalt nach § 5 DDG: Daniel Schrader.",
    "Der Betreiber ist nicht verpflichtet und nicht bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen (§ 36 VSBG).",
  ],
  linesEn: [
    "Information under section 5 DDG.",
    "Finoa Consensus Services GmbH",
    "Rosenstraße 2, 10178 Berlin, Germany",
    "Email: contact@finoa-fcs.io",
    "Website: https://finoa-fcs.io/",
    "Represented by the managing director: Daniel Schrader.",
    "Register: Amtsgericht Charlottenburg, HRB 241364 B.",
    "VAT identification number: DE353460060.",
    "Responsible for content under section 5 DDG: Daniel Schrader.",
    "The operator is not obliged and not willing to take part in dispute resolution before a consumer arbitration board (section 36 VSBG).",
  ],
};

export const M3_TESTNET_TERMS_NOTICE: TestnetTermsNotice = {
  pageTitleDe: "Nutzungsbedingungen",
  pageTitleEn: "Terms",
  draftNoteDe: BINDING_NOTE_DE,
  draftNoteEn: BINDING_NOTE_EN,
  bodyDe:
    "Dies ist Testsoftware. Es gibt keine Zusagen. Nutzen Sie sie nur zum Testen. Käufe auf dem Testnetz haben keinen Wert. Die vollständigen Nutzungsbedingungen für MainNet gelten hier nicht.",
  bodyEn:
    "This is test software. There are no commitments. Use it for testing only. Purchases on the test network have no value. The full MainNet Terms of Use do not apply here.",
};