// Made-up refunds and disputes, shaped like the Stripe API's, for "See an example" and for tests.
// No imports, so tests can load it directly.

/* eslint-disable @typescript-eslint/no-explicit-any */
export function exampleData(now = Math.floor(Date.now() / 1000)): { refunds: any[]; disputes: any[] } {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const DAY = 86400;
  const names = ["mia", "noah", "ava", "liam", "zoe", "omar", "ines", "theo", "nora", "kai", "lena", "ravi", "sofia", "jun", "eli", "maya"];
  const refunds: any[] = [];
  const disputes: any[] = [];
  let n = 0;
  const id = (p: string) => `${p}_3Qx${String(++n).padStart(6, "0")}Ex`;
  const refund = (o: { amount: number; ago: number; email: string; status?: string; failure?: string; pi?: string; source?: string; reason?: string; disputed?: boolean }) => {
    const pi = o.pi || id("pi");
    const r = {
      id: id("re"), object: "refund", amount: o.amount, currency: "usd", status: o.status || "succeeded",
      created: now - Math.round(o.ago * DAY), payment_intent: pi, failure_reason: o.failure || null, reason: o.reason || null,
      metadata: o.source ? { source: o.source } : {},
      charge: { id: pi.replace("pi_", "ch_"), object: "charge", payment_intent: pi, customer: `cus_${o.email.split("@")[0]}Ex`, billing_details: { email: o.email }, disputed: !!o.disputed },
    };
    refunds.push(r);
    return r;
  };

  // Everyday refunds: mostly small, a few larger.
  for (let i = 0; i < 212; i++) {
    const r = rand();
    const amount = r < 0.62 ? 500 + Math.round(rand() * 1900) : r < 0.9 ? 2500 + Math.round(rand() * 7400) : r < 0.98 ? 10000 + Math.round(rand() * 38000) : 52000 + Math.round(rand() * 30000);
    // Most say who made them; some say why; about one in eight says neither.
    const who = rand();
    refund({
      amount, ago: rand() * 89.5, email: `${names[i % names.length]}${i}@example.com`,
      source: who < 0.62 ? "agent" : who < 0.88 ? "person" : undefined,
      reason: rand() < 0.4 ? "requested_by_customer" : undefined,
    });
  }

  // Refunded, then disputed anyway: one still needs a response, one was lost.
  const a = refund({ amount: 6499, ago: 9.2, email: "jordan@example.com", source: "agent", disputed: true });
  disputes.push({ id: id("du"), object: "dispute", charge: a.charge.id, payment_intent: a.payment_intent, amount: 6499, currency: "usd", status: "needs_response", reason: "product_not_received", created: now - 6 * DAY, evidence_details: { due_by: now + 5 * DAY } });
  const b = refund({ amount: 18900, ago: 41, email: "casey@example.com", source: "person", disputed: true });
  disputes.push({ id: id("du"), object: "dispute", charge: b.charge.id, payment_intent: b.payment_intent, amount: 18900, currency: "usd", status: "lost", reason: "fraudulent", created: now - 36 * DAY, evidence_details: { due_by: now - 25 * DAY } });

  // The same refund twice, four minutes apart.
  const pi = id("pi");
  refund({ amount: 4800, ago: 3.1, email: "riley@example.com", pi, source: "agent" });
  refund({ amount: 4800, ago: 3.1 - 4 / 1440, email: "riley@example.com", pi, source: "agent" });

  // Refunds that didn't go through.
  refund({ amount: 4000, ago: 12, email: "sam@example.com", status: "failed", failure: "expired_or_canceled_card", source: "agent" });
  refund({ amount: 2200, ago: 27, email: "alex@example.com", status: "canceled", failure: "merchant_request", source: "person" });

  // Refunds that went out days ago and still haven't arrived.
  refund({ amount: 7500, ago: 9, email: "morgan@example.com", status: "pending", source: "agent" });
  refund({ amount: 3200, ago: 6, email: "devon@example.com", status: "requires_action", source: "person" });

  // One customer refunded four times.
  for (const [amount, ago] of [[3900, 70], [4500, 48], [2900, 22], [5100, 5]]) refund({ amount, ago, email: "quinn@example.com", source: "agent" });

  refunds.sort((x, y) => y.created - x.created);
  return { refunds, disputes };
}
