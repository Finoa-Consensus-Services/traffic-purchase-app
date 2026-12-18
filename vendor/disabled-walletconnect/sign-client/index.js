class SignClient {
  static async init() {
    throw new Error("WalletConnect is disabled in this release.");
  }
}

module.exports = { SignClient, default: SignClient };
