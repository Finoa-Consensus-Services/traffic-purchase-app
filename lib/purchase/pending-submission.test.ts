import assert from "node:assert/strict";
import test from "node:test";
import {
  PENDING_EXECUTE_GRACE_MS,
  PENDING_LEGACY_TTL_MS,
  PENDING_SUBMISSION_KEY,
  executeBeforeFromPrepare,
  pendingSubmissionExpired,
  readPendingSubmission,
  writePendingSubmission,
  type PendingSubmission,
} from "./pending-submission";

function memoryStorage(options?: { fail?: boolean }) {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => {
      if (options?.fail) throw new Error("blocked");
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (options?.fail) throw new Error("blocked");
      values.set(key, value);
    },
    removeItem: (key: string) => {
      if (options?.fail) throw new Error("blocked");
      values.delete(key);
    },
  };
}

const record: PendingSubmission = {
  commandId: "cmd-1",
  partyId: "alice::1220",
  userId: "alice",
  beginExclusive: 10,
  path: "token-standard",
  pathLabel: " (Token Standard)",
  memberId: "PAR::validator",
  requestedBytes: 200_000,
  ccAmount: 12,
  confirmation: {
    senderPartyId: "alice::1220",
    receiverPartyId: "splice_traffic-manager::1220",
    amount: "12.0",
    memo: "splice/memo:member-id=PAR::validator",
    inputHoldingCids: ["00aa"],
    submittedAfter: "2026-12-01T08:00:00.000Z",
  },
  executeBefore: "2026-12-02T08:00:00.000Z",
  createdAt: "2026-12-01T08:00:00.000Z",
};

test("a pending submission round-trips through storage", () => {
  const storage = memoryStorage();
  assert.equal(writePendingSubmission(record, storage), true);
  assert.deepEqual(readPendingSubmission(storage), record);
  assert.equal(storage.values.has(PENDING_SUBMISSION_KEY), true);
});

test("a broken or blocked pending submission is ignored", () => {
  const storage = memoryStorage();
  storage.values.set(PENDING_SUBMISSION_KEY, "{");
  assert.equal(readPendingSubmission(storage), null);
  storage.values.set(PENDING_SUBMISSION_KEY, JSON.stringify({ commandId: "cmd-1" }));
  assert.equal(readPendingSubmission(storage), null);
  assert.equal(readPendingSubmission(null), null);
  assert.equal(writePendingSubmission(record, null), false);

  const blocked = memoryStorage({ fail: true });
  assert.equal(writePendingSubmission(record, blocked), false);
  assert.equal(readPendingSubmission(blocked), null);
});

test("pending expiry follows executeBefore, or 24 hours when the command has none", () => {
  const deadline = Date.parse(record.executeBefore ?? "");
  assert.equal(pendingSubmissionExpired(record, deadline + PENDING_EXECUTE_GRACE_MS), false);
  assert.equal(pendingSubmissionExpired(record, deadline + PENDING_EXECUTE_GRACE_MS + 1), true);

  const legacy = { ...record, executeBefore: null };
  const createdAt = Date.parse(legacy.createdAt);
  assert.equal(pendingSubmissionExpired(legacy, createdAt + PENDING_LEGACY_TTL_MS), false);
  assert.equal(pendingSubmissionExpired(legacy, createdAt + PENDING_LEGACY_TTL_MS + 1), true);
});

test("executeBefore is read from the prepared transfer", () => {
  assert.equal(
    executeBeforeFromPrepare({
      commands: [
        {
          ExerciseCommand: {
            choiceArgument: {
              transfer: { executeBefore: "2026-12-02T08:00:00.000Z" },
            },
          },
        },
      ],
    }),
    "2026-12-02T08:00:00.000Z",
  );
  assert.equal(executeBeforeFromPrepare({ commands: [] }), null);
});
