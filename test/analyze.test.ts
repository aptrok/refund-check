import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, bandLabel, disputeLabel, money, refundStatus, toRefund } from "../src/lib/analyze.ts";
import { exampleData } from "../src/lib/example.ts";

const NOW = 1_797_000_000;
const DAY = 86400;
let n = 0;
const refund = (o: Record<string, unknown> = {}) => ({
  id: `re_${++n}`, amount: 1000, currency: "usd", status: "succeeded", created: NOW - DAY, payment_intent: `pi_${n}`,
  charge: { id: `ch_${n}`, billing_details: { email: `p${n}@example.com` }, customer: `cus_${n}` }, metadata: {}, ...o,
});

test("finds everything wrong in the example account", () => {
  const { refunds, disputes } = exampleData(NOW);
  const r = analyze(refunds, disputes, { now: NOW });
  assert.equal(r.paidTwice.length, 2);
  assert.equal(r.paidTwice[0].dispute?.status, "needs_response", "the one that still needs an answer comes first");
  assert.equal(r.paidTwice[1].dispute?.status, "lost");
  assert.equal(r.doubles.length, 1);
  assert.deepEqual([r.doubles[0].amount, r.doubles[0].count, r.doubles[0].email], [4800, 2, "riley@example.com"]);
  assert.deepEqual(r.failed.map((f) => f.status).sort(), ["canceled", "failed"]);
  assert.deepEqual(r.repeat.map((c) => [c.who, c.count]), [["quinn@example.com", 4]]);
  assert.deepEqual(r.stuck.map((x) => x.email), ["morgan@example.com", "devon@example.com"], "oldest first");
  assert.ok(r.unrecorded.count > 0 && r.unrecorded.count < r.done / 4);
  assert.equal(r.problems, 7);
  assert.equal(r.done, refunds.length - 2);
  assert.equal(r.bands.reduce((a, b) => a + b.count, 0), r.done);
  assert.deepEqual(r.bands.map((b) => b.wrong), [0, 2, 1, 0]);
  assert.ok(r.hint && r.hint.below === 2500 && r.hint.count > 100);
  assert.deepEqual(Object.keys(r.splits), ["source"]);
  assert.equal(r.splits.source.reduce((a, s) => a + s.count, 0), r.done);
});

test("same amount on the same payment counts as twice only within a day", () => {
  const close = [refund({ payment_intent: "pi_x", created: NOW - 100 }), refund({ payment_intent: "pi_x", created: NOW - 50 })];
  const apart = [refund({ payment_intent: "pi_y", created: NOW - 3 * DAY }), refund({ payment_intent: "pi_y", created: NOW - DAY })];
  const partial = [refund({ payment_intent: "pi_z", amount: 500 }), refund({ payment_intent: "pi_z", amount: 700 })];
  const r = analyze([...close, ...apart, ...partial], [], { now: NOW });
  assert.deepEqual(r.doubles.map((d) => d.payment), ["pi_x"]);
});

test("a dispute is matched by charge or payment intent, and a disputed flag alone still counts", () => {
  const a = refund({ payment_intent: null, charge: { id: "ch_a" } });
  const b = refund({ payment_intent: "pi_b" });
  const c = refund({ charge: { id: "ch_c", disputed: true } });
  const disputes = [
    { id: "du_1", charge: "ch_a", amount: 1000, currency: "usd", status: "under_review", created: NOW },
    { id: "du_2", charge: "ch_other", payment_intent: "pi_b", amount: 1000, currency: "usd", status: "won", created: NOW },
  ];
  const r = analyze([a, b, c], disputes, { now: NOW });
  assert.equal(r.paidTwice.length, 3);
  assert.deepEqual(r.paidTwice.map((p) => disputeLabel(p.dispute).text), ["Under review", "Disputed", "Won"]);
});

test("failed and canceled refunds are listed, and not counted as money paid back", () => {
  const r = analyze([refund({ status: "failed", failure_reason: "expired_or_canceled_card" }), refund({ status: "canceled" }), refund()], [], { now: NOW });
  assert.equal(r.failed.length, 2);
  assert.equal(r.done, 1);
  assert.equal(r.currencies[0].total, 1000);
});

test("no hint without enough refunds behind it", () => {
  const r = analyze([refund(), refund(), refund()], [], { now: NOW });
  assert.equal(r.hint, null);
  assert.equal(r.problems, 0);
});

test("reads refunds whether or not the charge was expanded", () => {
  const plain = toRefund({ id: "re_1", amount: 5, currency: "EUR", charge: "ch_1", payment_intent: "pi_1", status: "pending" });
  assert.deepEqual([plain.charge, plain.paymentIntent, plain.currency, plain.email], ["ch_1", "pi_1", "eur", null]);
  const expanded = toRefund({ id: "re_2", charge: { id: "ch_2", payment_intent: "pi_2", receipt_email: "x@example.com", customer: { id: "cus_2" } } });
  assert.deepEqual([expanded.charge, expanded.paymentIntent, expanded.email, expanded.customer], ["ch_2", "pi_2", "x@example.com", "cus_2"]);
});

test("money and sizes read naturally", () => {
  assert.equal(money(6499, "usd"), "$64.99");
  assert.equal(money(2500, "usd"), "$25");
  assert.equal(money(2500, "jpy"), "¥2,500");
  assert.equal(bandLabel({ from: 0, to: 2500, count: 0, wrong: 0 }, "usd"), "Under $25");
  assert.equal(bandLabel({ from: 2500, to: 10000, count: 0, wrong: 0 }, "usd"), "$25 to $100");
  assert.equal(bandLabel({ from: 50000, to: null, count: 0, wrong: 0 }, "usd"), "$500 and up");
  assert.equal(disputeLabel({ id: "du", charge: null, paymentIntent: null, amount: 1, currency: "usd", status: "needs_response", reason: "", created: 0, dueBy: Date.UTC(2026, 11, 22, 12) / 1000 }).text, "Respond by Dec 22");
});

test("refund statuses read as words", () => {
  assert.deepEqual(refundStatus("succeeded"), { text: "Succeeded", tone: "positive" });
  assert.deepEqual(refundStatus("requires_action"), { text: "Needs action", tone: "warning" });
  assert.equal(refundStatus("something_new").text, "Something new");
  assert.equal(refundStatus("").text, "Unknown");
});

test("catches a dispute on a payment refunded before the refunds it read", () => {
  const dispute = {
    id: "du_old", charge: { id: "ch_old", payment_intent: "pi_old", amount_refunded: 5000, billing_details: { email: "old@example.com" } },
    payment_intent: "pi_old", amount: 5000, currency: "usd", status: "needs_response", created: NOW - DAY, evidence_details: { due_by: NOW + 3 * DAY },
  };
  const r = analyze([refund()], [dispute], { now: NOW });
  assert.equal(r.paidTwice.length, 1);
  assert.equal(r.paidTwice[0].payment, "pi_old");
  assert.equal(r.paidTwice[0].refunded, 5000);
  assert.equal(r.paidTwice[0].email, "old@example.com");
  assert.equal(r.paidTwice[0].refundedAt, null);
  assert.equal(r.problems, 1);

  const notRefunded = { ...dispute, id: "du_plain", charge: { ...dispute.charge, amount_refunded: 0 } };
  assert.equal(analyze([refund()], [notRefunded], { now: NOW }).paidTwice.length, 0, "a plain dispute is not a refund problem");
});

test("does not count a refunded and disputed payment twice", () => {
  const { refunds, disputes } = exampleData(NOW);
  const expanded = disputes.map((d) => ({ ...d, charge: { id: d.charge, payment_intent: d.payment_intent, amount_refunded: d.amount } }));
  assert.equal(analyze(refunds, expanded, { now: NOW }).paidTwice.length, 2);
});

test("a refund is stuck only once it has been pending or waiting on the customer for more than 5 days", () => {
  const r = analyze([
    refund({ status: "pending", created: NOW - 6 * DAY }),
    refund({ status: "requires_action", created: NOW - 8 * DAY }),
    refund({ status: "pending", created: NOW - 2 * DAY }),
    refund({ status: "succeeded", created: NOW - 30 * DAY }),
  ], [], { now: NOW });
  assert.deepEqual(r.stuck.map((x) => x.status), ["requires_action", "pending"]);
  assert.equal(r.problems, 2);
  assert.equal(r.done, 4, "stuck refunds still count as sent");
});

test("unrecorded refunds say neither who made them nor why", () => {
  const r = analyze([
    refund({ amount: 900 }),
    refund({ amount: 5000 }),
    refund({ reason: "requested_by_customer" }),
    refund({ metadata: { source: "agent" } }),
    refund({ metadata: { source: "" } }),
  ], [], { now: NOW });
  assert.equal(r.unrecorded.count, 3, "an empty metadata value says nothing");
  assert.equal(r.unrecorded.noReason, 4);
  assert.deepEqual(r.unrecorded.biggest.map((x) => x.amount), [5000, 1000, 900]);
  assert.equal(r.problems, 0, "a missing record is not a problem on its own");
});
