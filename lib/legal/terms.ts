/** Fictional operator. Not Finoa, and not a registered company. */
export const EXAMPLE_OPERATOR = "Example Operator GmbH";

export type TermsSection = {
  heading: string;
  paragraphs: readonly string[];
};

export type TermsCopy = {
  title: string;
  draft: string;
  binding: string;
  apply: string;
  example: string;
  sections: readonly TermsSection[];
};

export const TERMS_DE: TermsCopy = {
  title: "Nutzungsbedingungen",
  draft: "Entwurf vom 7. Dezember 2026. Noch nicht in Kraft.",
  binding: "Der deutsche Text ist maßgeblich. Die englische Fassung ist eine Übersetzung.",
  apply: "Mit der Nutzung gelten diese Bedingungen. Sie können sie vorher lesen.",
  example: `${EXAMPLE_OPERATOR} ist ein Beispielname. Das ist kein echtes Unternehmen.`,
  sections: [
    {
      heading: "1. Dienst",
      paragraphs: [
        `Validator Traffic ist ein kostenloses Werkzeug von ${EXAMPLE_OPERATOR}. Es liest öffentliche Daten des Netzwerks und bereitet eine unsignierte Transaktion vor. Ihre eigene Wallet signiert die Transaktion und reicht sie ein. Der Betreiber hält keine Schlüssel, kein CC und kein Fiat.`,
        "CC ist die Einheit, die das Netzwerk für diesen Kauf verwendet. Verkehr ist die Nutzungsmenge, die das Netzwerk einem Validator gutschreibt. Verkehr kann nicht übertragen und nicht in CC zurückgetauscht werden.",
        "Ist eine zweite Anweisung nötig, fordert Ihre Wallet eine gesonderte Freigabe. Der Betreiber kann sie nicht für Sie erteilen.",
      ],
    },
    {
      heading: "2. Wallet",
      paragraphs: [
        "Es gibt kein Konto. Sie verbinden eine Wallet, die den Anschluss dieses Netzwerks unterstützt. Je nach Wallet liegt der Schlüssel auf Ihrem Gerät oder im Signatursystem des Wallet-Anbieters. Der Betreiber hat in beiden Fällen keinen Zugriff auf Schlüssel oder Signaturen.",
      ],
    },
    {
      heading: "3. Vergütung",
      paragraphs: [
        "Das Werkzeug ist kostenlos. Der Betreiber verlangt für die Vorbereitung der Anweisung keinen Preis, kein Entgelt, keine Provision, keine Spanne und keine sonstige Vergütung. CC, das für Verkehr ausgegeben wird, entfernt das Netzwerkprotokoll. Der Betreiber erhält davon nichts. Verkehr wird nur dem Validator gutgeschrieben, den Sie genannt haben. Betreibt der Betreiber diesen Validator auch, ist die Gutschrift die Nutzungsmenge, die Sie für diesen Validator gekauft haben. Auch dann nimmt der Betreiber für das Werkzeug kein Entgelt.",
        "Zeigt der Dienst einen Weg, CC von einem Dritten zu erhalten, erhält der Betreiber von diesem Dritten kein Vermittlungsentgelt, keine Umsatzbeteiligung, keinen Nachlass und keinen Verkehr.",
      ],
    },
    {
      heading: "4. Schätzungen",
      paragraphs: [
        "Alle Preise und Verkehrsmengen sind Schätzungen aus öffentlichen Netzwerkdaten. Der Dienst nennt den Zeitpunkt dieser Daten. Eine veraltete Schätzung muss aktualisiert werden, bevor Sie fortfahren. Prüfen Sie die Transaktion in Ihrer Wallet, bevor Sie sie freigeben.",
      ],
    },
    {
      heading: "5. Endgültigkeit",
      paragraphs: [
        "CC, das für Verkehr ausgegeben wird, kommt nicht zurück. Der Verkehr bleibt bei dem Validator, den Sie angegeben haben. Eine falsche Validator-Kennung bedeutet einen dauerhaften Verlust. Diesen Kauf kann weder der Betreiber noch sonst jemand rückgängig machen. Der Betreiber kann ihn nicht erstatten und nicht einem anderen Validator zuordnen.",
      ],
    },
    {
      heading: "6. Steuern",
      paragraphs: [
        "Sie allein wählen den Validator, das Netzwerk und den Betrag. Sie geben die Transaktion in Ihrer Wallet frei. Sie sind für Ihre eigenen Steuern verantwortlich. Das Ausgeben von CC kann in Ihrem Land eine steuerpflichtige Veräußerung sein. Der Betreiber erteilt keine Steuerauskunft.",
      ],
    },
    {
      heading: "7. Anbieter",
      paragraphs: [
        "Wenn Ihr CC nicht ausreicht, kann der Dienst einen Weg zeigen, CC von einem Dritten zu erhalten. Dieser Weg kann fehlen. Wenn er gezeigt wird, ist der Dritte Verkäufer und Händler. Der Vertrag kommt auf seiner Seite zustande, zu seinen Bedingungen. Er entscheidet, ob er an Sie verkaufen darf. Der Betreiber ist nicht Vertragspartei, erhält keine Vergütung und führt keine Identitätsprüfung durch.",
      ],
    },
    {
      heading: "8. Beratung",
      paragraphs: [
        "Der Dienst empfiehlt nichts zum Halten, Kaufen oder Verkaufen von CC. Er zeigt eine Schätzung für einen praktischen Bedarf.",
      ],
    },
    {
      heading: "9. Verbot",
      paragraphs: [
        "Sie dürfen den Dienst nicht nutzen, wenn Sie einer Sanktion unterliegen oder sich in einem umfassend sanktionierten Gebiet befinden. Sie dürfen den Dienst nicht für rechtswidrige Zwecke nutzen. Der Betreiber kann den Zugang aus solchen Gebieten sperren.",
      ],
    },
    {
      heading: "10. Verfügbarkeit",
      paragraphs: [
        "Der Dienst wird nach bestem Bemühen bereitgestellt. Es gibt keine Zusage zu Verfügbarkeit, Antwortzeit oder Unterstützung. Der Betreiber kann den Dienst ändern. Er kann ihn einstellen. Bei einer gewöhnlichen Einstellung gibt er 60 Tage vorher einen Hinweis auf der Seite. Er kann sofort einstellen, wenn Recht, Sicherheit oder eine Sanktionsregel das verlangen.",
      ],
    },
    {
      heading: "11. Haftung",
      paragraphs: [
        "Der Betreiber haftet unbeschränkt für Vorsatz und grobe Fahrlässigkeit, für die Verletzung von Leben, Körper oder Gesundheit und nach zwingendem Recht, einschließlich des Produkthaftungsgesetzes. Bei leichter Fahrlässigkeit haftet der Betreiber nur bei Verletzung wesentlicher Vertragspflichten und nur für den vorhersehbaren, vertragstypischen Schaden. Im Übrigen ist die Haftung für leichte Fahrlässigkeit ausgeschlossen.",
      ],
    },
    {
      heading: "12. Recht",
      paragraphs: [
        "Es gilt das Recht der Bundesrepublik Deutschland. Zwingende Verbraucherschutzvorschriften des Staates, in dem Sie Ihren gewöhnlichen Aufenthalt haben, bleiben unberührt. Der deutsche Text ist maßgeblich.",
      ],
    },
    {
      heading: "13. Schlichtung",
      paragraphs: [
        "Der Betreiber ist nicht verpflichtet und nicht bereit, an einem Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.",
      ],
    },
  ],
};

export const TERMS_EN: TermsCopy = {
  title: "Terms of Use",
  draft: "Draft of 7 December 2026. Not yet in force.",
  binding: "The German text is binding. The English text is a translation.",
  apply: "These terms apply when you use the service. You can read them before you use it.",
  example: `${EXAMPLE_OPERATOR} is an example name. It is not a real company.`,
  sections: [
    {
      heading: "1. Service",
      paragraphs: [
        `Validator Traffic is a free tool from ${EXAMPLE_OPERATOR}. It reads public data from the Network and prepares an unsigned transaction. Your own wallet signs the transaction and submits it. The operator holds no keys, no CC and no fiat.`,
        "CC is the unit the Network uses for this purchase. Traffic is the amount of use the Network credits to a validator. Traffic cannot be transferred and cannot be converted back into CC.",
        "If a second instruction is required, your wallet asks for a separate approval. The operator cannot give that approval for you.",
      ],
    },
    {
      heading: "2. Wallet",
      paragraphs: [
        "There is no account. You connect a wallet that supports this Network. Depending on the wallet, the key is on your device or in the wallet provider's signing system. In either case the operator has no access to keys or signatures.",
      ],
    },
    {
      heading: "3. Remuneration",
      paragraphs: [
        "The tool is free. The operator charges no price, fee, commission, spread or other remuneration for preparing the instruction. CC spent on traffic is removed by the network protocol. The operator receives none of it. Traffic is credited only to the validator you named. Where that validator is one the operator also runs, the credit is the network allowance you bought for that validator. The operator takes no fee for the tool in that case.",
        "Where the service shows a way to obtain CC from a third party, the operator receives no referral fee, revenue share, rebate or traffic from that party.",
      ],
    },
    {
      heading: "4. Estimates",
      paragraphs: [
        "All prices and traffic amounts are estimates from public network data. The service states the time of that data. A stale estimate must be refreshed before you continue. Check the transaction in your wallet before you approve it.",
      ],
    },
    {
      heading: "5. Finality",
      paragraphs: [
        "CC spent on traffic does not come back. The traffic stays with the validator you named. A wrong validator ID means permanent loss. This purchase cannot be reversed by the operator or anyone else. The operator cannot refund it or assign it to another validator.",
      ],
    },
    {
      heading: "6. Taxes",
      paragraphs: [
        "You alone choose the validator, the network and the amount. You approve the transaction in your wallet. You are responsible for your own taxes. Spending CC may be a taxable disposal in your country. The operator gives no tax information.",
      ],
    },
    {
      heading: "7. Provider",
      paragraphs: [
        "If you do not hold enough CC, the service may show a way to obtain CC from a third party. That way may be absent. Where it is shown, that party is the seller and the merchant. The contract is formed on that party's page, on that party's terms. That party decides whether it may sell to you. The operator is not a party to that contract, receives no remuneration and carries out no identity check.",
      ],
    },
    {
      heading: "8. Advice",
      paragraphs: [
        "The service recommends nothing about holding, buying or selling CC. It shows an estimate for a practical need.",
      ],
    },
    {
      heading: "9. Prohibition",
      paragraphs: [
        "You must not use the service if you are subject to sanctions or you are in a comprehensively sanctioned territory. You must not use the service for an unlawful purpose. The operator may block access from such territories.",
      ],
    },
    {
      heading: "10. Availability",
      paragraphs: [
        "The service is provided on a best-effort basis. There is no commitment to availability, response time or support. The operator may change the service. The operator may discontinue it. For an ordinary discontinuation the operator gives 60 days' notice on the site. The operator may stop at once where the law, security or a sanctions rule requires it.",
      ],
    },
    {
      heading: "11. Liability",
      paragraphs: [
        "The operator is liable without limit for intent and gross negligence, for injury to life, body or health, and under mandatory law, including the Product Liability Act. For slight negligence the operator is liable only for breach of an essential contractual duty, and only for foreseeable damage typical of this contract. Otherwise liability for slight negligence is excluded.",
      ],
    },
    {
      heading: "12. Law",
      paragraphs: [
        "The law of the Federal Republic of Germany applies. Mandatory consumer-protection rules of the country where you habitually live remain in force. The German text is binding.",
      ],
    },
    {
      heading: "13. Arbitration",
      paragraphs: [
        "The operator is not obliged and not willing to take part in dispute resolution before a consumer arbitration board.",
      ],
    },
  ],
};

export const TERMS = [TERMS_DE, TERMS_EN] as const;
