import type { DisclosedContractRef } from "@/lib/scan-contract";
import type { TransferFactoryContext } from "@/lib/purchase/fetch-transfer-factory";
import type { FactoryChoiceArguments } from "@/lib/purchase/factory-registry";

export type PurchaseContext = {
  scanBaseUrl: string;
  synchronizerId: string;
  migrationId: number;
  dsoPartyId: string;
  amuletRules: DisclosedContractRef;
  openMiningRound: DisclosedContractRef;
  amuletRulesTemplateId: string;
};

export type TokenStandardPurchaseContext = {
  receiverPartyId: string;
  transferFactory: TransferFactoryContext;
  choiceArguments: FactoryChoiceArguments;
};

/** CIP-0103 prepareExecute / prepareExecuteAndWait command payload. */
export type PrepareExecuteParams = {
  commands: Record<string, unknown>[];
  commandId?: string;
  actAs?: string[];
  readAs?: string[];
  disclosedContracts?: {
    templateId: string;
    contractId: string;
    createdEventBlob: string;
    synchronizerId?: string;
  }[];
  synchronizerId?: string;
  packageIdSelectionPreference?: string[];
};
