// Writes preview/index.html: what Refund Check shows for the made-up example account, drawn
// outside Stripe from the app's own analysis. Used for the README and website images only;
// marketplace screenshots must come from the real Dashboard.
// Run: npm run preview
import { readFileSync, writeFileSync } from "node:fs";
import { age, analyze, bandLabel, day, disputeLabel, FAILURE, gap, money, refundStatus, STUCK_DAYS, type Report } from "../src/lib/analyze.ts";
import { exampleData } from "../src/lib/example.ts";

const NOW = Math.floor(Date.UTC(2026, 11, 16, 17, 0) / 1000);
const data = exampleData(NOW);
const r = analyze(data.refunds, data.disputes, { days: 90, now: NOW });
const icon = readFileSync(new URL("../src/brand_icon.svg", import.meta.url), "utf8");

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string, many = one + "s") => `${n(x)} ${x === 1 ? one : many}`;
const badge = (tone: string, text: string) => `<span class="badge ${tone}">${esc(text)}</span>`;
const row = (title: string, sub: string, value = "") =>
  `<li><div><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div></div>${value}</li>`;
const section = (title: string, note: string, body: string) =>
  `<section><h2>${esc(title)}</h2>${note ? `<p class="cap">${esc(note)}</p>` : ""}${body}</section>`;
const banner = (tone: string, title: string, text: string) =>
  `<div class="banner ${tone}"><b>${esc(title)}</b><span>${esc(text)}</span></div>`;
const table = (head: string, rows: { label: string; count: number; wrong: number }[]) =>
  `<table><thead><tr><th>${esc(head)}</th><th>Refunds</th><th>Went wrong</th></tr></thead><tbody>${rows
    .map((x) => `<tr><td>${esc(x.label)}</td><td>${n(x.count)}</td><td${x.wrong ? ' class="bad"' : ""}>${x.wrong ? badge("negative", String(x.wrong)) : "0"}</td></tr>`)
    .join("")}</tbody></table>`;

function drawer(id: string, sub: string, body: string, foot = "") {
  return `<article class="drawer" id="${id}">
  <header><span class="logo">${icon}</span><div class="name">Refund Check${sub ? `<small>${esc(sub)}</small>` : ""}</div><a>How it works ↗</a></header>
  <div class="body">${body}</div>${foot ? `<footer>${foot}</footer>` : ""}
</article>`;
}

function account(r: Report) {
  const urgent = r.paidTwice.filter((p) => p.dispute?.status === "needs_response").length;
  const parts = [
    `<div class="head"><h1>${plural(r.problems, "refund problem")}</h1><p class="cap">Out of ${plural(r.done, "refund")} worth ${money(r.currencies[0].total, r.main)}.</p></div>`,
    urgent ? banner("critical", `${urgent} open dispute${urgent === 1 ? "" : "s"} on ${urgent === 1 ? "a refunded payment" : "refunded payments"}`, `Respond by ${day(Math.min(...r.paidTwice.filter((p) => p.dispute?.status === "needs_response").map((p) => p.dispute?.dueBy || Infinity)))} with the refund as your evidence, or you could pay twice.`) : "",
    section("Refunded and disputed", "The customer got a refund and opened a dispute. Lose the dispute and you pay twice, so answer each open one with the refund as evidence.",
      `<ul>${r.paidTwice.map((p) => { const l = disputeLabel(p.dispute); return row(`${money(p.refunded, p.currency)} refunded`, p.email || "", badge(l.tone, l.text)); }).join("")}</ul>`),
    section("Refunded twice", "The same payment refunded the same amount within 24 hours. Check each was meant.",
      `<ul>${r.doubles.map((d) => row(`${money(d.amount, d.currency)} × ${d.count}`, `${d.email} · ${day(d.first)}, ${gap(d.last - d.first)}`, badge("warning", "Check"))).join("")}</ul>`),
    section("Refunds still on their way", `Sent more than ${STUCK_DAYS} days ago and still pending or waiting on the customer, so they haven't been paid back yet.`,
      `<ul>${r.stuck.map((x) => row(money(x.amount, x.currency), `${x.email} · sent ${day(x.created)}`, badge("warning", x.status === "requires_action" ? "Needs action" : `Pending ${age(x.created, NOW)}`))).join("")}</ul>`),
    section("Refunds that didn't go through", "The customer may think they were paid back.",
      `<ul>${r.failed.map((f) => row(money(f.amount, f.currency), `${f.email} · ${FAILURE[f.failureReason!]} · ${day(f.created)}`, badge(f.status === "failed" ? "negative" : "neutral", f.status === "failed" ? "Failed" : "Canceled"))).join("")}</ul>`),
    section("Refunded 3 or more times", "Worth a look for abuse, or for something that keeps going wrong for them.",
      `<ul>${r.repeat.map((c) => row(c.who, `${plural(c.count, "refund")} · ${money(c.total, c.currency)}`)).join("")}</ul>`),
    section("Refunds by size", "",
      table("Size", r.bands.map((b) => ({ label: bandLabel(b, r.main), count: b.count, wrong: b.wrong }))) +
      (r.hint ? `<p class="hint">Below ${money(r.hint.below, r.main)}, none of your ${n(r.hint.count)} refunds went wrong. That’s ${Math.round(r.hint.share * 100)}% of all your refunds.</p>` : "") +
      `<p class="cap">Went wrong means refunded twice, or disputed as well as refunded.</p>`),
    ...Object.entries(r.splits).slice(0, 1).map(([key, rows]) => section(`By ${key}`, `From the ${key} field in your refunds' metadata.`, table(key[0].toUpperCase() + key.slice(1), rows.map((x) => ({ label: x.value, count: x.count, wrong: x.wrong }))))),
    r.unrecorded.count ? section("Refunds that don't say who or why", `${plural(r.unrecorded.count, "refund")} of ${n(r.done)} have no reason and no metadata. Add a reason, and a field such as source=agent, when you refund, so you can check them later.`,
      `<ul>${r.unrecorded.biggest.map((x) => row(money(x.amount, x.currency), `${x.email} · ${day(x.created)}`)).join("")}</ul><p class="cap">The largest ${r.unrecorded.biggest.length} are shown.</p>`) : "",
  ];
  return drawer("account", `Last ${r.days} days · ${plural(r.done, "refund")}`, parts.join(""), `Read-only. Checked at 5:00 PM. <a>Check again</a>`);
}

function payment() {
  const p = r.paidTwice[0];
  const mine = data.refunds.filter((x) => x.payment_intent === p.payment);
  const label = disputeLabel(p.dispute);
  return drawer("payment", "", [
    banner("critical", `Refunded and disputed · ${label.text}`, `${money(p.refunded, p.currency)} was refunded and the customer disputed the payment too. Answer the dispute with the refund as your evidence, or you could pay twice.`),
    `<ul>${mine.map((x) => { const s = refundStatus(x.status); return row(money(x.amount, x.currency), `Refund · ${day(x.created)}`, badge(s.tone, s.text)); }).join("")}</ul>`,
  ].join(""));
}

const css = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.45 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#1a1b25;background:#F3F3F0;-webkit-font-smoothing:antialiased}
.row{display:flex;gap:32px;align-items:flex-start;padding:40px;flex-wrap:wrap}
.drawer{width:400px;background:#fff;border-radius:14px;box-shadow:0 1px 2px rgba(17,18,20,.06),0 12px 32px rgba(17,18,20,.10);display:flex;flex-direction:column;overflow:hidden}
header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #EBEEF1}
.logo{width:32px;height:32px;border-radius:8px;background:#111214;display:grid;place-items:center;flex:none}
.logo svg{width:20px;height:20px}
.name{font-weight:600;font-size:15px;line-height:1.25;flex:1}
.name small{display:block;font-weight:400;font-size:12px;color:#687385;margin-top:1px}
header a{font-size:13px;color:#2B4CD6;font-weight:500;white-space:nowrap}
.body{padding:20px;display:flex;flex-direction:column;gap:28px;overflow:hidden;flex:1}
.head{display:flex;flex-direction:column;gap:4px}
h1{font-size:20px;font-weight:600;letter-spacing:-.01em}
h2{font-size:15px;font-weight:600}
section{display:flex;flex-direction:column;gap:8px}
.cap{font-size:12.5px;color:#687385;line-height:1.45}
section>.cap{margin-top:-4px}
.hint{font-size:14px}
ul{list-style:none;border-top:1px solid #EBEEF1}
li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #EBEEF1}
.t{font-weight:500}
.s{font-size:12.5px;color:#687385}
.badge{font-size:12px;font-weight:500;padding:2px 7px;border-radius:5px;white-space:nowrap;border:1px solid transparent}
.urgent{background:#DF1B41;color:#fff}
.negative{background:#FFE7F2;color:#B3093C;border-color:#FFCCDF}
.warning{background:#FCEDB9;color:#A82C00;border-color:#FCD579}
.positive{background:#D7F7C2;color:#006908;border-color:#A6EB84}
.neutral{background:#EBEEF1;color:#545969;border-color:#D5DBE1}
.banner{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:8px;font-size:13px;line-height:1.45}
.banner b{font-weight:600}
.critical{background:#FFF5F8;border:1px solid #FFCCDF;color:#1a1b25}
.critical b{color:#B3093C}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th{font-size:12px;font-weight:500;color:#687385;text-align:right;padding:6px 0;border-bottom:1px solid #EBEEF1}
td{text-align:right;padding:8px 0;border-bottom:1px solid #EBEEF1}
th:first-child,td:first-child{text-align:left}
td .badge{font-variant-numeric:tabular-nums}
footer{padding:12px 20px;border-top:1px solid #EBEEF1;font-size:12px;color:#687385}
a{color:#2B4CD6;text-decoration:none;cursor:pointer}
#payment .body{gap:16px}
.note{padding:0 40px 40px;color:#687385;font-size:13px}
`;

writeFileSync(new URL("./index.html", import.meta.url), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Refund Check preview (made-up data)</title>
<style>${css}</style>
</head>
<body>
<main class="row">
${account(r)}
${payment()}
</main>
<p class="note">Made-up data, drawn outside Stripe from the app's own analysis. In the Dashboard, Stripe draws these views with its own components.</p>
</body>
</html>
`);
console.log("Wrote preview/index.html");
