import assert from "node:assert/strict";
import test from "node:test";
import { HSTS_VALUE, transportDecision, type TransportRequest } from "./https-transport";

const HOSTS = [
  "trafficpurchase.cc",
  "app.trafficpurchase.cc",
  "devnet.trafficpurchase.cc",
  "app-devnet.trafficpurchase.cc",
  "testnet.trafficpurchase.cc",
  "app-testnet.trafficpurchase.cc",
] as const;

function request(proto: string | null, host: string, path = "/buy?amount=1"): TransportRequest {
  return {
    headers: {
      get(name: string) {
        if (name === "x-forwarded-proto") return proto;
        if (name === "host") return host;
        return null;
      },
    },
    nextUrl: {
      pathname: path.split("?")[0] ?? "/",
      search: path.includes("?") ? `?${path.split("?").slice(1).join("?")}` : "",
    },
  };
}

test("cleartext requests on both DevNet hosts redirect to the same HTTPS path", () => {
  for (const host of HOSTS) {
    const decision = transportDecision(request("http", host));
    assert.deepEqual(decision, {
      kind: "redirect",
      url: `https://${host}/buy?amount=1`,
      status: 308,
    });
  }

  assert.equal(transportDecision(request("http", "evil.example")).kind, "pass");
  assert.equal(transportDecision(request(null, HOSTS[0])).kind, "pass");
  assert.equal(
    transportDecision(request("http, https", `${HOSTS[1]}:443`, "/api/quote")).kind,
    "redirect",
  );
});

test("HTTPS requests on both DevNet hosts receive a short HSTS policy", () => {
  for (const host of HOSTS) {
    const decision = transportDecision(request("https", host, "/api/health"));
    assert.deepEqual(decision, { kind: "https", hsts: HSTS_VALUE });
    assert.equal(HSTS_VALUE.includes("includeSubDomains"), false);
  }

  assert.equal(transportDecision(request("https", "localhost:3000")).kind, "pass");
  assert.equal(transportDecision(request("http", HOSTS[0])).kind, "redirect");
});
