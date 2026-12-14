# Wallet Compatibility Matrix

This matrix records CIP-0103 and PartyLayer wallet compatibility for the Canton Traffic Purchase App (`Finoa-Consensus-Services/traffic-purchase-app`).

- **Milestone 2 validation network**: **Canton DevNet** (`global-domain::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a`, `migration_id = 1`), operated at [https://devnet.trafficpurchase.cc/](https://devnet.trafficpurchase.cc/) ([https://app-devnet.trafficpurchase.cc/buy](https://app-devnet.trafficpurchase.cc/buy)). DevNet is the live non-MainNet validation network used for both M1 and M2; TestNet hostnames (`testnet.trafficpurchase.cc`, `app-testnet.trafficpurchase.cc`) are staging aliases running the same build.
- **Purchase path exercised**: Token Standard `TransferFactory_Transfer` to the reserved Splice traffic receiver (`splice_traffic-manager::1220000000000000000000000000000000000000000000000000000000000000abcd`), crediting `MemberTraffic` and re-reading the updated validator traffic balance on the receipt. Legacy `AmuletRules_BuyMemberTraffic` remains available as an automatic fallback when the Token Standard receiver/registry path is unavailable.
- **Other listed wallets**: All other wallets exposed by the PartyLayer Connect Wallet picker (plus arbitrary CIP-0103 remote gateways added under **Other connection methods**) are supported through standard PartyLayer / CIP-0103 adapters, and are marked **Supported (Not tested)** until an end-to-end purchase is executed and recorded.

---

## Verified Wallets (M2 three-wallet test on Canton DevNet)

All three verified purchases transferred **170.0294717752 CC** via `TransferFactory_Transfer` to `splice_traffic-manager::1220…abcd` and credited validator traffic on Canton DevNet.

| Wallet | Provider | Connection Type | Environment | Target Validator | Purchase Path Used | Status | Evidence (Lighthouse / UTC) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **5N Loop** | Five North | Native CIP-0103 (`@fivenorth/loop-sdk` via PartyLayer) | Canton DevNet | `PAR::FCS-3::12200fd97276bb4961282ac1452fba42dc15d2a9a42d0141572163b4cb75801f3d63` | Token Standard (`TransferFactory_Transfer`) | **Pass** | [`122019078737…0773ede`](https://lighthouse.devnet.cantonloop.com/transactions/122019078737da80a514682ac611b93919bc428f31c21d0052a99dfecc9020773ede) (2026-12-08 10:19:20 UTC, payer `32ba6058f679…ae8301`) |
| **Vala Wallet** | Vala (Beta) | CIP-0103 Native popup (`@vala-wallet/dapp-sdk` via PartyLayer) | Canton DevNet | `PAR::FCS-3::12200fd97276bb4961282ac1452fba42dc15d2a9a42d0141572163b4cb75801f3d63` | Token Standard (`TransferFactory_Transfer`) | **Pass** | [`1220e51cf660…9d9adec7`](https://lighthouse.devnet.cantonloop.com/transactions/1220e51cf660776305cc962ea66e1248324889af884e1ab278bab4aafd838d9adec7) (2026-12-08 10:20:49 UTC, payer `lunar::1220ded3…5f422b`) |
| **Console Wallet** | Pixelplex | CIP-0103 Native extension + mobile (`@console-wallet/dapp-sdk` protocol via PartyLayer) | Canton DevNet | `PAR::FCS-1::12202f4b53416c70567d66e8d6d100b1d94aef2e77994b1aaa22dd1830b43b4ce395` | Token Standard (`TransferFactory_Transfer`) | **Pass** | [`12209935702d…a683b9d54`](https://lighthouse.devnet.cantonloop.com/transactions/12209935702d1fcb0b38922be34068a1b176fd8b508bfb9268abea7660ea683b9d54) (2026-12-09 15:52:08 UTC, payer `consolewallet-testtrafficapp::1220a6ca…fd91a`) |

---

## Other Supported Wallets (PartyLayer and CIP-0103, not tested)

The wallets below appear in the app's **Connect Wallet** picker (PartyLayer) or via manual CIP-0103 remote gateway entry. They use the shared CIP-0103 / PartyLayer integration and are expected to work, but have not yet been individually executed in an end-to-end purchase test.

| Wallet | Provider / Category | Connection Type | Environment | Target Validator | Purchase Path | Status | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Cauri Wallet** | CIP-0103 Native (PartyLayer) | Popup, nothing to install | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker; end-to-end purchase not yet run. |
| **OneSwap V2 Wallet** | CIP-0103 Native (PartyLayer) | Popup, nothing to install | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker; end-to-end purchase not yet run. |
| **Send** | CIP-0103 Native (PartyLayer) | Browser Extension | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker; end-to-end purchase not yet run. |
| **Walley** | CIP-0103 Native (PartyLayer) | Popup, nothing to install | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker and built-in DevNet remote presets; end-to-end purchase not yet run. |
| **Cantor8** | Available (PartyLayer) | Canton wallet | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker; end-to-end purchase not yet run. |
| **Nightly** | Available (PartyLayer) | Browser Extension | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Listed in PartyLayer Connect Wallet picker; end-to-end purchase not yet run. |
| **Custom CIP-0103 Remote Wallet** | Any CIP-0103 provider | HTTPS dApp API URL (**Other connection methods**) | Canton DevNet | n/a | Token Standard / Legacy fallback | **Supported (Not tested)** | Connects via `@canton-network/dapp-sdk` `RemoteAdapter` (HTTPS enforced in production). |

---

## MainNet (Milestone 3)

MainNet three-wallet validation with the same three verified providers (**5N Loop**, **Vala Wallet**, **Console Wallet**) will be appended here in Milestone 3 (`v1.0`).
