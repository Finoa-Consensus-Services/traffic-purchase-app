"use client";

export default function OnrampFixturePage() {
  return (
    <main className="grid min-h-screen content-center justify-items-center gap-4 p-6 text-center">
      <p className="max-w-sm font-bold text-primary">
        Transak fixture. No Canton Coin is sent. Staging does not deliver CC on DevNet.
      </p>
      <button
        type="button"
        className="inline-flex h-12 items-center justify-center rounded-full bg-accent px-5 text-sm font-bold text-white"
        onClick={() => {
          window.parent.postMessage(
            { event_id: "TRANSAK_ORDER_SUCCESSFUL", data: { fixture: true } },
            window.location.origin,
          );
        }}
      >
        Simulate payment
      </button>
    </main>
  );
}
