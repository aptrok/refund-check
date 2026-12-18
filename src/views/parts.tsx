// Pieces shared by the account view and the payment view.
import { useState, type ReactNode } from "react";
import {
  Badge, Box, List, ListItem, Select, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
} from "@stripe/ui-extension-sdk/ui";
import { navigateToDashboardRoute } from "@stripe/ui-extension-sdk/navigation";
import type { DoubleRefund, PaidTwice, Refund, RepeatCustomer, Report } from "../lib/analyze";
import { FAILURE, STUCK_DAYS, age, bandLabel, day, disputeLabel, gap, money } from "../lib/analyze";

export const openPayment = (paymentId: string) => {
  navigateToDashboardRoute({ name: "paymentDetails", params: { paymentId } });
};
const openCustomer = (customerId: string) => {
  navigateToDashboardRoute({ name: "customerDetails", params: { customerId } });
};
const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const human = (key: string) => {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
};

export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Box css={{ stack: "y", gap: "small" }}>
      <Box css={{ stack: "y", gap: "xxsmall" }}>
        <Box css={{ font: "heading" }}>{title}</Box>
        {note ? <Box css={{ font: "caption", color: "secondary" }}>{note}</Box> : null}
      </Box>
      {children}
    </Box>
  );
}

export function PaidTwiceList({ items }: { items: PaidTwice[] }) {
  return (
    <Section title="Refunded and disputed" note="The customer got a refund and opened a dispute. Lose the dispute and you pay twice, so answer each open one with the refund as evidence.">
      <List onAction={(id) => openPayment(String(id))}>
        {items.map((p) => {
          const label = disputeLabel(p.dispute);
          return (
            <ListItem
              key={p.payment}
              id={p.payment}
              title={<Box>{money(p.refunded, p.currency)} refunded</Box>}
              secondaryTitle={<Box>{p.email || (p.dispute ? `Disputed ${day(p.dispute.created)}` : "")}</Box>}
              value={<Badge type={label.tone}>{label.text}</Badge>}
            />
          );
        })}
      </List>
    </Section>
  );
}

export function DoublesList({ items }: { items: DoubleRefund[] }) {
  return (
    <Section title="Refunded twice" note="The same payment refunded the same amount within 24 hours. Check each was meant.">
      <List onAction={(id) => openPayment(String(id))}>
        {items.map((d) => (
          <ListItem
            key={`${d.payment}-${d.amount}`}
            id={d.payment}
            title={<Box>{money(d.amount, d.currency)} × {d.count}</Box>}
            secondaryTitle={<Box>{[d.email, `${day(d.first)}, ${gap(d.last - d.first)}`].filter(Boolean).join(" · ")}</Box>}
            value={<Badge type="warning">Check</Badge>}
          />
        ))}
      </List>
    </Section>
  );
}

export function FailedList({ items }: { items: Refund[] }) {
  return (
    <Section title="Refunds that didn't go through" note="The customer may think they were paid back.">
      <List onAction={(id) => openPayment(String(id))}>
        {items.slice(0, 10).map((r) => (
          <ListItem
            key={r.id}
            id={r.paymentIntent || r.charge || r.id}
            title={<Box>{money(r.amount, r.currency)}</Box>}
            secondaryTitle={<Box>{[r.email, r.failureReason ? FAILURE[r.failureReason] || r.failureReason : null, day(r.created)].filter(Boolean).join(" · ")}</Box>}
            value={<Badge type={r.status === "failed" ? "negative" : "neutral"}>{r.status === "failed" ? "Failed" : "Canceled"}</Badge>}
          />
        ))}
      </List>
    </Section>
  );
}

export function StuckList({ items }: { items: Refund[] }) {
  return (
    <Section title="Refunds still on their way" note={`Sent more than ${STUCK_DAYS} days ago and still pending or waiting on the customer, so they haven't been paid back yet.`}>
      <List onAction={(id) => openPayment(String(id))}>
        {items.slice(0, 10).map((r) => (
          <ListItem
            key={r.id}
            id={r.paymentIntent || r.charge || r.id}
            title={<Box>{money(r.amount, r.currency)}</Box>}
            secondaryTitle={<Box>{[r.email, `sent ${day(r.created)}`].filter(Boolean).join(" · ")}</Box>}
            value={<Badge type="warning">{r.status === "requires_action" ? "Needs action" : `Pending ${age(r.created)}`}</Badge>}
          />
        ))}
      </List>
    </Section>
  );
}

// Not a problem on its own: without a reason or metadata, nobody can later tell who refunded or why.
export function Unrecorded({ report }: { report: Report }) {
  const u = report.unrecorded;
  if (!u.count) return null;
  return (
    <Section
      title="Refunds that don't say who or why"
      note={`${plural(u.count, "refund")} of ${report.done.toLocaleString("en-US")} ${u.count === 1 ? "has" : "have"} no reason and no metadata. Add a reason, and a field such as source=agent, when you refund, so you can check them later.`}
    >
      {u.biggest.length ? (
        <List onAction={(id) => openPayment(String(id))}>
          {u.biggest.map((r) => (
            <ListItem
              key={r.id}
              id={r.paymentIntent || r.charge || r.id}
              title={<Box>{money(r.amount, r.currency)}</Box>}
              secondaryTitle={<Box>{[r.email, day(r.created)].filter(Boolean).join(" · ")}</Box>}
            />
          ))}
        </List>
      ) : null}
      {u.count > u.biggest.length ? <Box css={{ font: "caption", color: "secondary" }}>The largest {u.biggest.length} are shown.</Box> : null}
    </Section>
  );
}

export function RepeatList({ items }: { items: RepeatCustomer[] }) {
  return (
    <Section title="Refunded 3 or more times" note="Worth a look for abuse, or for something that keeps going wrong for them.">
      <List onAction={(id) => openCustomer(String(id))}>
        {items.map((c) => (
          <ListItem
            key={c.who}
            id={c.customer || undefined}
            title={<Box>{c.who}</Box>}
            secondaryTitle={<Box>{plural(c.count, "refund")} · {money(c.total, c.currency)}</Box>}
          />
        ))}
      </List>
    </Section>
  );
}

export function Sizes({ report }: { report: Report }) {
  const { bands, main, hint } = report;
  return (
    <Section title="Refunds by size" note={report.currencies.length > 1 ? `Refunds in ${main.toUpperCase()}, where most of yours are.` : undefined}>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Size</TableHeaderCell>
            <TableHeaderCell align="right">Refunds</TableHeaderCell>
            <TableHeaderCell align="right">Went wrong</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {bands.map((b) => (
            <TableRow key={b.from}>
              <TableCell>{bandLabel(b, main)}</TableCell>
              <TableCell align="right">{b.count.toLocaleString("en-US")}</TableCell>
              <TableCell align="right">{b.wrong ? <Badge type="negative">{String(b.wrong)}</Badge> : "0"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {hint ? (
        <Box css={{ font: "body" }}>
          Below {money(hint.below, main)}, none of your {hint.count.toLocaleString("en-US")} refunds went wrong. That’s {Math.round(hint.share * 100)}% of all your refunds.
        </Box>
      ) : null}
      <Box css={{ font: "caption", color: "secondary" }}>Went wrong means refunded twice, or disputed as well as refunded.</Box>
    </Section>
  );
}

export function Splits({ report }: { report: Report }) {
  const keys = Object.keys(report.splits);
  const [key, setKey] = useState(keys[0]);
  if (!keys.length || !key) return null;
  const rows = report.splits[key] || [];
  return (
    <Section title={`By ${human(key).toLowerCase()}`} note={`From the ${key} field in your refunds' metadata.`}>
      {keys.length > 1 ? (
        <Select label="Metadata field" value={key} onChange={(e) => setKey(e.target.value)} hiddenElements={["label"]}>
          {keys.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </Select>
      ) : null}
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>{human(key)}</TableHeaderCell>
            <TableHeaderCell align="right">Refunds</TableHeaderCell>
            <TableHeaderCell align="right">Went wrong</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.value}>
              <TableCell>{r.value}</TableCell>
              <TableCell align="right">{r.count.toLocaleString("en-US")}</TableCell>
              <TableCell align="right">{r.wrong ? <Badge type="negative">{String(r.wrong)}</Badge> : "0"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}
