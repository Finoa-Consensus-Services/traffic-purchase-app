export type WalletConnectAdapterConfig = {
  projectId: string;
  metadata?: {
    name: string;
    description: string;
    url: string;
    icons: string[];
  };
  relayUrl?: string;
  onUri?: (uri: string) => void;
};

export declare class WalletConnectAdapter {
  constructor(config?: WalletConnectAdapterConfig);
}
