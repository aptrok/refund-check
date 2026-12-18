// Reads refunds and disputes through the Dashboard session. Read-only: every call here is a GET.
import stripeApiFetch from "@stripe/ui-extension-sdk/api_fetch";
// Stripe's placeholder, not a real key: the Dashboard session does the signing, but it now
// refuses calls that don't carry this exact header.
import { AUTHORIZATION_HEADER, AUTHORIZATION_VALUE } from "@stripe/ui-extension-sdk/http_client";
import type { Raw } from "./analyze";

type Page = { data: Raw[]; has_more: boolean };

async function page(path: string, params: Record<string, string>): Promise<Page> {
  const res = await stripeApiFetch(`${path}?${new URLSearchParams(params).toString()}`, {
    headers: { [AUTHORIZATION_HEADER]: AUTHORIZATION_VALUE },
  });
  const body = (res.json || {}) as Raw;
  if (!res.ok) throw new Error(body?.error?.message || `Stripe answered with an error (${res.status}).`);
  return { data: Array.isArray(body.data) ? body.data : [], has_more: !!body.has_more };
}

export async function listAll(path: string, params: Record<string, string>, max: number, onPage?: (n: number) => void) {
  const items: Raw[] = [];
  let after = "";
  for (;;) {
    const body = await page(path, { ...params, limit: "100", ...(after ? { starting_after: after } : {}) });
    items.push(...body.data);
    onPage?.(items.length);
    if (!body.has_more || !body.data.length) return { items, capped: false };
    if (items.length >= max) return { items, capped: true };
    after = String(body.data[body.data.length - 1].id);
  }
}

// The last `days` of refunds and disputes, each with its payment: for the customer's email, and
// to catch disputes on payments refunded before the window.
export async function loadAccount(days: number, onProgress?: (n: number) => void, max = 3000) {
  const since = String(Math.floor(Date.now() / 1000) - days * 86400);
  const [refunds, disputes] = await Promise.all([
    listAll("/v1/refunds", { "created[gte]": since, "expand[]": "data.charge" }, max, onProgress),
    listAll("/v1/disputes", { "created[gte]": since, "expand[]": "data.charge" }, 2000),
  ]);
  return { refunds: refunds.items, disputes: disputes.items, capped: refunds.capped };
}

// Refunds and disputes for one payment, by payment intent (pi_) or charge (ch_, py_).
export async function loadPayment(id: string) {
  const key = id.startsWith("pi_") ? "payment_intent" : "charge";
  const [refunds, disputes] = await Promise.all([
    listAll("/v1/refunds", { [key]: id, "expand[]": "data.charge" }, 200),
    listAll("/v1/disputes", { [key]: id }, 20),
  ]);
  return { refunds: refunds.items, disputes: disputes.items };
}
