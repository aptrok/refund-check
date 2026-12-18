// One payment: shown next to a payment in the Dashboard.
import { useEffect, useState } from "react";
import { Badge, Banner, Box, ContextView, List, ListItem, Spinner } from "@stripe/ui-extension-sdk/ui";
import type { ExtensionContextValue } from "@stripe/ui-extension-sdk/context";
import BrandIcon from "../brand_icon.svg";
import { FAILURE, analyze, day, disputeLabel, gap, money, refundStatus, type Report, type Raw } from "../lib/analyze";
import { loadPayment } from "../lib/stripe";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; report: Report; refunds: Raw[] };

const PaymentCheck = ({ environment }: ExtensionContextValue) => {
  const id = environment.objectContext?.id || "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    setState({ kind: "loading" });
    loadPayment(id)
      .then((d) => alive && setState({ kind: "done", report: analyze(d.refunds, d.disputes, { days: 3650 }), refunds: d.refunds }))
      .catch((e) => alive && setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <ContextView title="Refund Check" brandColor="#111214" brandIcon={BrandIcon} externalLink={{ label: "How it works", href: "https://aptrok.com/refund-check" }}>
      {state.kind === "loading" ? (
        <Box css={{ alignX: "center", paddingY: "xlarge" }}>
          <Spinner />
        </Box>
      ) : state.kind === "error" ? (
        <Banner type="critical" title="Couldn't read this payment's refunds" description={state.message} />
      ) : (
        <PaymentFindings report={state.report} refunds={state.refunds} />
      )}
    </ContextView>
  );
};

function PaymentFindings({ report: r, refunds }: { report: Report; refunds: Raw[] }) {
  if (!refunds.length) return <Box css={{ font: "body", color: "secondary" }}>No refunds on this payment.</Box>;
  const paid = r.paidTwice[0];
  const double = r.doubles[0];
  return (
    <Box css={{ stack: "y", gap: "large" }}>
      {paid ? (
        <Banner
          type="critical"
          title={`Refunded and disputed · ${disputeLabel(paid.dispute).text}`}
          description={`${money(paid.refunded, paid.currency)} was refunded and the customer disputed the payment too. Answer the dispute with the refund as your evidence, or you could pay twice.`}
        />
      ) : null}
      {double ? (
        <Banner
          type="caution"
          title="Refunded twice"
          description={`${double.count} refunds of ${money(double.amount, double.currency)}, ${gap(double.last - double.first)}. Check each one was meant.`}
        />
      ) : null}
      {r.failed.map((f) => (
        <Banner
          key={f.id}
          type="caution"
          title="A refund didn't go through"
          description={`${money(f.amount, f.currency)} ${f.status === "failed" ? "failed" : "was canceled"}${f.failureReason ? `: ${FAILURE[f.failureReason] || f.failureReason}` : ""}. The customer may think they were paid back.`}
        />
      ))}
      {r.stuck.map((f) => (
        <Banner
          key={f.id}
          type="caution"
          title="A refund is still on its way"
          description={`${money(f.amount, f.currency)} was sent ${day(f.created)} and is still ${f.status === "requires_action" ? "waiting on the customer" : "pending"}, so they haven't been paid back yet.`}
        />
      ))}
      {!r.problems ? <Box css={{ font: "body" }}>No refund problems on this payment.</Box> : null}
      <List>
        {refunds.map((x) => {
          const status = refundStatus(String(x.status || ""));
          return (
            <ListItem
              key={String(x.id)}
              title={<Box>{money(Number(x.amount) || 0, String(x.currency || "usd"))}</Box>}
              secondaryTitle={<Box>Refund · {day(Number(x.created) || 0)}</Box>}
              value={<Badge type={status.tone}>{status.text}</Badge>}
            />
          );
        })}
      </List>
    </Box>
  );
}

export default PaymentCheck;
