// Finds refunds that went wrong, from a list of refunds and disputes as the Stripe API returns them.
// Pure: no Stripe calls and no imports, so it can be tested on its own.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Raw = Record<string, any>;

export type Refund = {
  id: string;
  amount: number; // minor units, as Stripe counts
  currency: string;
  status: string;
  created: number; // unix seconds
  charge: string | null;
  paymentIntent: string | null;
  failureReason: string | null;
  reason: string | null; // why the refund was made, if whoever made it said
  metadata: Record<string, string>;
  customer: string | null;
  email: string | null;
  disputedFlag: boolean; // the charge says it was disputed, even if we didn't see the dispute
};

export type Dispute = {
  id: string;
  charge: string | null;
  paymentIntent: string | null;
  amount: number;
  currency: string;
  status: string;
  reason: string;
  created: number;
  dueBy: number | null;
  refunded: number; // from the disputed payment, when Stripe sends it along
  email: string | null;
};

export type PaidTwice = {
  payment: string; // the id to open in the Dashboard
  refunded: number;
  currency: string;
  refundedAt: number | null; // null when the refund is older than the refunds we read
  dispute: Dispute | null;
  email: string | null;
};

export type DoubleRefund = {
  payment: string;
  amount: number;
  currency: string;
  count: number;
  first: number;
  last: number;
  email: string | null;
};

export type RepeatCustomer = { who: string; customer: string | null; count: number; total: number; currency: string };
export type Unrecorded = {
  count: number; // refunds with no reason and no metadata: nothing says who made them or why
  noReason: number; // refunds with no reason, whatever their metadata
  biggest: Refund[]; // the largest unrecorded refunds in the main currency
};
export type Band = { from: number; to: number | null; count: number; wrong: number };
export type SplitRow = { value: string; count: number; wrong: number; total: number };

export type Report = {
  days: number;
  since: number;
  capped: boolean;
  checked: number; // refunds read
  done: number; // refunds that went through or are on their way
  currencies: { currency: string; count: number; total: number }[];
  main: string; // the currency most refunds are in
  paidTwice: PaidTwice[];
  doubles: DoubleRefund[];
  failed: Refund[];
  stuck: Refund[]; // went out more than STUCK_DAYS ago and still haven't arrived
  unrecorded: Unrecorded;
  repeat: RepeatCustomer[];
  bands: Band[];
  hint: { below: number; count: number; share: number } | null;
  splits: Record<string, SplitRow[]>;
  problems: number;
};

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const idOf = (v: unknown): string | null => (v && typeof v === "object" ? str((v as Raw).id) : str(v));

export function toRefund(r: Raw): Refund {
  const ch: Raw | null = r.charge && typeof r.charge === "object" ? r.charge : null;
  return {
    id: String(r.id),
    amount: Number(r.amount) || 0,
    currency: String(r.currency || "").toLowerCase(),
    status: String(r.status || "succeeded"),
    created: Number(r.created) || 0,
    charge: idOf(r.charge),
    paymentIntent: idOf(r.payment_intent) ?? (ch ? idOf(ch.payment_intent) : null),
    failureReason: str(r.failure_reason),
    reason: str(r.reason),
    metadata: r.metadata && typeof r.metadata === "object" ? r.metadata : {},
    customer: ch ? idOf(ch.customer) : null,
    email: ch ? str(ch.billing_details?.email) ?? str(ch.receipt_email) : null,
    disputedFlag: !!ch?.disputed,
  };
}

export function toDispute(d: Raw): Dispute {
  const ch: Raw | null = d.charge && typeof d.charge === "object" ? d.charge : null;
  return {
    id: String(d.id),
    charge: idOf(d.charge),
    paymentIntent: idOf(d.payment_intent),
    amount: Number(d.amount) || 0,
    currency: String(d.currency || "").toLowerCase(),
    status: String(d.status || ""),
    reason: String(d.reason || ""),
    created: Number(d.created) || 0,
    dueBy: Number(d.evidence_details?.due_by) || null,
    refunded: ch ? Number(ch.amount_refunded) || 0 : 0,
    email: ch ? str(ch.billing_details?.email) ?? str(ch.receipt_email) : null,
  };
}

export const NEEDS_RESPONSE = new Set(["needs_response", "warning_needs_response"]);
export const UNDER_REVIEW = new Set(["under_review", "warning_under_review"]);
const WENT_THROUGH = new Set(["succeeded", "pending", "requires_action"]);
const DAY = 86400;
// Days a refund can stay pending, or wait for the customer, before Refund Check calls it stuck.
export const STUCK_DAYS = 5;
const NOT_THERE_YET = new Set(["pending", "requires_action"]);

// Steps for the size table: 25, 100 and 500 in major units, written in minor units (cents).
// For zero-decimal currencies such as yen the same numbers read as ¥2,500, ¥10,000 and ¥50,000.
export const ZERO_DECIMAL = new Set("bif clp djf gnf jpy kmf krw mga pyg rwf ugx vnd vuv xaf xof xpf".split(" "));
export const bandEdges = (_currency: string) => [2500, 10000, 50000];

const disputeRank = (d: Dispute) =>
  NEEDS_RESPONSE.has(d.status) ? 0 : UNDER_REVIEW.has(d.status) ? 1 : d.status === "lost" ? 2 : 3;

export function analyze(rawRefunds: Raw[], rawDisputes: Raw[], opts: { days?: number; now?: number; capped?: boolean } = {}): Report {
  const days = opts.days ?? 90;
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const refunds = rawRefunds.map(toRefund);
  const disputes = rawDisputes.map(toDispute);
  const done = refunds.filter((r) => WENT_THROUGH.has(r.status));
  const payment = (x: { charge: string | null; paymentIntent: string | null; id: string }) => x.paymentIntent || x.charge || x.id;

  // The most pressing dispute for each payment, found by charge or by payment intent.
  const disputeOf = new Map<string, Dispute>();
  for (const d of disputes)
    for (const k of [d.charge, d.paymentIntent]) {
      if (!k) continue;
      const had = disputeOf.get(k);
      if (!had || disputeRank(d) < disputeRank(had) || (disputeRank(d) === disputeRank(had) && d.created > had.created)) disputeOf.set(k, d);
    }

  const byPayment = new Map<string, Refund[]>();
  for (const r of done) {
    const k = payment(r);
    if (!byPayment.has(k)) byPayment.set(k, []);
    byPayment.get(k)!.push(r);
  }

  const wrong = new Set<string>(); // refund ids that went wrong afterwards

  // Refunded and disputed: if the dispute goes against you, you pay twice.
  const paidTwice: PaidTwice[] = [];
  for (const [k, list] of byPayment) {
    const first = list[0];
    const dispute = (first.charge && disputeOf.get(first.charge)) || (first.paymentIntent && disputeOf.get(first.paymentIntent)) || null;
    if (!dispute && !list.some((r) => r.disputedFlag)) continue;
    for (const r of list) wrong.add(r.id);
    paidTwice.push({
      payment: k,
      refunded: list.reduce((a, r) => a + r.amount, 0),
      currency: first.currency,
      refundedAt: Math.min(...list.map((r) => r.created)),
      dispute,
      email: list.find((r) => r.email)?.email ?? null,
    });
  }
  // Disputed payments refunded before the refunds we read: the dispute says so.
  const seen = new Set(paidTwice.map((p) => p.payment));
  for (const d of disputes) {
    const k = d.paymentIntent || d.charge;
    if (!k || !d.refunded || seen.has(k) || byPayment.has(k) || (d.charge && byPayment.has(d.charge))) continue;
    const best = disputeOf.get(k) || d;
    if (best !== d) continue;
    seen.add(k);
    paidTwice.push({ payment: k, refunded: d.refunded, currency: d.currency, refundedAt: null, dispute: d, email: d.email });
  }
  paidTwice.sort((a, b) => {
    const ra = a.dispute ? disputeRank(a.dispute) : 1.5, rb = b.dispute ? disputeRank(b.dispute) : 1.5;
    if (ra !== rb) return ra - rb;
    if (ra === 0) return (a.dispute?.dueBy ?? Infinity) - (b.dispute?.dueBy ?? Infinity);
    return b.refunded - a.refunded;
  });

  // Refunded twice: the same payment, the same amount, within a day.
  const doubles: DoubleRefund[] = [];
  for (const [k, list] of byPayment) {
    const byAmount = new Map<number, Refund[]>();
    for (const r of list) {
      if (!byAmount.has(r.amount)) byAmount.set(r.amount, []);
      byAmount.get(r.amount)!.push(r);
    }
    for (const [amount, same] of byAmount) {
      if (same.length < 2) continue;
      same.sort((a, b) => a.created - b.created);
      const run = [same[0]];
      for (let i = 1; i < same.length; i++) if (same[i].created - run[run.length - 1].created <= DAY) run.push(same[i]);
      if (run.length < 2) continue;
      for (const r of run.slice(1)) wrong.add(r.id);
      doubles.push({
        payment: k, amount, currency: run[0].currency, count: run.length, first: run[0].created, last: run[run.length - 1].created,
        email: run.find((r) => r.email)?.email ?? null,
      });
    }
  }
  doubles.sort((a, b) => b.last - a.last);

  // Refunds that didn't go through: the customer may think they were paid back.
  const failed = refunds.filter((r) => r.status === "failed" || r.status === "canceled").sort((a, b) => b.created - a.created);

  // Refunds still on their way after STUCK_DAYS: the customer hasn't got their money.
  const stuck = refunds
    .filter((r) => NOT_THERE_YET.has(r.status) && now - r.created > STUCK_DAYS * DAY)
    .sort((a, b) => a.created - b.created);

  // Customers refunded three or more times.
  const byWho = new Map<string, Refund[]>();
  for (const r of done) {
    const who = r.email || r.customer;
    if (!who) continue;
    if (!byWho.has(who)) byWho.set(who, []);
    byWho.get(who)!.push(r);
  }
  const repeat: RepeatCustomer[] = [...byWho]
    .filter(([, list]) => list.length >= 3)
    .map(([who, list]) => ({
      who, customer: list.find((r) => r.customer)?.customer ?? null, count: list.length,
      total: list.filter((r) => r.currency === list[0].currency).reduce((a, r) => a + r.amount, 0), currency: list[0].currency,
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 10);

  // Totals per currency; the size table uses the one most refunds are in.
  const cur = new Map<string, { currency: string; count: number; total: number }>();
  for (const r of done) {
    const c = cur.get(r.currency) || { currency: r.currency, count: 0, total: 0 };
    c.count++;
    c.total += r.amount;
    cur.set(r.currency, c);
  }
  const currencies = [...cur.values()].sort((a, b) => b.count - a.count);
  const main = currencies[0]?.currency ?? "usd";

  const edges = bandEdges(main);
  const bands: Band[] = [0, ...edges].map((from, i) => ({ from, to: edges[i] ?? null, count: 0, wrong: 0 }));
  const inMain = done.filter((r) => r.currency === main);
  for (const r of inMain) {
    const b = bands.find((x) => r.amount >= x.from && (x.to === null || r.amount < x.to))!;
    b.count++;
    if (wrong.has(r.id)) b.wrong++;
  }

  // The highest step below which nothing went wrong, if enough refunds back it up.
  let hint: Report["hint"] = null;
  let count = 0;
  for (const b of bands) {
    if (b.wrong > 0 || b.to === null) break;
    count += b.count;
    if (count >= 20) hint = { below: b.to, count, share: inMain.length ? count / inMain.length : 0 };
  }

  // Metadata keys worth splitting by: on at least one refund in twenty, with two to eight values.
  const splits: Record<string, SplitRow[]> = {};
  const keyCount = new Map<string, Map<string, Refund[]>>();
  for (const r of done)
    for (const [k, v] of Object.entries(r.metadata)) {
      if (typeof v !== "string" || !v || v.length > 40) continue;
      if (!keyCount.has(k)) keyCount.set(k, new Map());
      const vals = keyCount.get(k)!;
      if (!vals.has(v)) vals.set(v, []);
      vals.get(v)!.push(r);
    }
  for (const [k, vals] of keyCount) {
    const n = [...vals.values()].reduce((a, l) => a + l.length, 0);
    if (n < Math.max(5, done.length / 20) || vals.size < 2 || vals.size > 8) continue;
    const rows = [...vals].map(([value, list]) => ({
      value, count: list.length, wrong: list.filter((r) => wrong.has(r.id)).length,
      total: list.filter((r) => r.currency === main).reduce((a, r) => a + r.amount, 0),
    }));
    const tagged = new Set([...vals.values()].flat().map((r) => r.id));
    const rest = done.filter((r) => !tagged.has(r.id));
    if (rest.length)
      rows.push({ value: "(not set)", count: rest.length, wrong: rest.filter((r) => wrong.has(r.id)).length, total: rest.filter((r) => r.currency === main).reduce((a, r) => a + r.amount, 0) });
    splits[k] = rows.sort((a, b) => b.count - a.count);
    if (Object.keys(splits).length >= 5) break;
  }

  // Refunds that say neither who made them (metadata) nor why (reason).
  const hasMeta = (r: Refund) => Object.values(r.metadata).some((v) => typeof v === "string" && v !== "");
  const bare = done.filter((r) => !r.reason && !hasMeta(r));
  const unrecorded: Unrecorded = {
    count: bare.length,
    noReason: done.filter((r) => !r.reason).length,
    biggest: bare.filter((r) => r.currency === main).sort((a, b) => b.amount - a.amount || b.created - a.created).slice(0, 5),
  };

  const since = refunds.length ? Math.min(...refunds.map((r) => r.created), now) : now - days * DAY;
  return {
    days, since: opts.capped ? since : now - days * DAY, capped: !!opts.capped, checked: refunds.length, done: done.length,
    currencies, main, paidTwice, doubles, failed, stuck, unrecorded, repeat, bands, hint, splits,
    problems: paidTwice.length + doubles.length + failed.length + stuck.length,
  };
}

// ---------- words and numbers for people ----------

export function money(amount: number, currency: string, locale = "en-US"): string {
  const cur = (currency || "usd").toUpperCase();
  const value = ZERO_DECIMAL.has(currency) ? amount : amount / 100;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: cur, maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
  } catch {
    return `${value.toFixed(2)} ${cur}`;
  }
}

export const age = (created: number, now = Math.floor(Date.now() / 1000)) => {
  const d = Math.floor((now - created) / DAY);
  return d === 1 ? "1 day" : `${d} days`;
};

export const REASON: Record<string, string> = {
  duplicate: "duplicate",
  fraudulent: "fraudulent",
  requested_by_customer: "requested by customer",
  expired_uncaptured_charge: "uncaptured payment expired",
};

export const day = (ts: number, locale = "en-US") => new Date(ts * 1000).toLocaleDateString(locale, { month: "short", day: "numeric" });

export function gap(seconds: number): string {
  if (seconds < 60) return "seconds apart";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min apart`;
  return `${Math.round(seconds / 3600)} h apart`;
}

export const FAILURE: Record<string, string> = {
  charge_for_pending_refund_disputed: "disputed while the refund was pending",
  declined: "declined by the bank",
  expired_or_canceled_card: "card expired or canceled",
  insufficient_funds: "not enough funds",
  lost_or_stolen_card: "card lost or stolen",
  merchant_request: "canceled on request",
  unknown: "reason unknown",
};

export function disputeLabel(d: Dispute | null, locale = "en-US"): { text: string; tone: "urgent" | "warning" | "negative" | "positive" | "neutral" } {
  if (!d) return { text: "Disputed", tone: "warning" };
  if (NEEDS_RESPONSE.has(d.status)) return { text: d.dueBy ? `Respond by ${day(d.dueBy, locale)}` : "Needs response", tone: "urgent" };
  if (UNDER_REVIEW.has(d.status)) return { text: "Under review", tone: "warning" };
  if (d.status === "lost") return { text: "Lost", tone: "negative" };
  if (d.status === "won") return { text: "Won", tone: "positive" };
  return { text: "Closed", tone: "neutral" };
}

const STATUS: Record<string, { text: string; tone: "positive" | "negative" | "warning" | "neutral" }> = {
  succeeded: { text: "Succeeded", tone: "positive" },
  pending: { text: "Pending", tone: "neutral" },
  requires_action: { text: "Needs action", tone: "warning" },
  failed: { text: "Failed", tone: "negative" },
  canceled: { text: "Canceled", tone: "neutral" },
};

export function refundStatus(status: string): { text: string; tone: "positive" | "negative" | "warning" | "neutral" } {
  return STATUS[status] || { text: status ? status[0].toUpperCase() + status.slice(1).replace(/_/g, " ") : "Unknown", tone: "neutral" };
}

export function bandLabel(b: Band, currency: string, locale = "en-US"): string {
  if (b.from === 0 && b.to !== null) return `Under ${money(b.to, currency, locale)}`;
  if (b.to === null) return `${money(b.from, currency, locale)} and up`;
  return `${money(b.from, currency, locale)} to ${money(b.to, currency, locale)}`;
}
