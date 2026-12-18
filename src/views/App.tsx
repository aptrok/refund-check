// The whole account: open Refund Check from anywhere in the Dashboard.
import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, Box, Button, ContextView, Link, Spinner } from "@stripe/ui-extension-sdk/ui";
import type { ExtensionContextValue } from "@stripe/ui-extension-sdk/context";
import BrandIcon from "../brand_icon.svg";
import { analyze, day, money, type Report } from "../lib/analyze";
import { loadAccount } from "../lib/stripe";
import { exampleData } from "../lib/example";
import { DoublesList, FailedList, PaidTwiceList, RepeatList, Sizes, Splits, StuckList, Unrecorded } from "./parts";

const DAYS = 90;
type State =
  | { kind: "loading"; seen: number }
  | { kind: "error"; message: string }
  | { kind: "done"; report: Report; example: boolean; at: Date };

const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const App = (_context: ExtensionContextValue) => {
  const [state, setState] = useState<State>({ kind: "loading", seen: 0 });
  const run = useRef(0);

  const check = useCallback(async () => {
    const mine = ++run.current;
    setState({ kind: "loading", seen: 0 });
    try {
      const data = await loadAccount(DAYS, (seen) => mine === run.current && setState({ kind: "loading", seen }));
      if (mine !== run.current) return;
      setState({ kind: "done", report: analyze(data.refunds, data.disputes, { days: DAYS, capped: data.capped }), example: false, at: new Date() });
    } catch (e) {
      if (mine === run.current) setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  const example = () => {
    run.current++;
    const data = exampleData();
    setState({ kind: "done", report: analyze(data.refunds, data.disputes, { days: DAYS }), example: true, at: new Date() });
  };

  useEffect(() => {
    check();
  }, [check]);

  const report = state.kind === "done" ? state.report : null;
  const period = report?.capped ? `Your latest ${plural(report.checked, "refund")}` : `Last ${DAYS} days`;

  return (
    <ContextView
      title="Refund Check"
      description={report ? `${period} · ${plural(report.done, "refund")}` : undefined}
      brandColor="#111214"
      brandIcon={BrandIcon}
      externalLink={{ label: "How it works", href: "https://aptrok.com/refund-check" }}
      banner={
        state.kind === "done" && state.example ? (
          <Banner title="Example data" description="Made-up refunds, to show what Refund Check finds." actions={<Button onPress={check}>Check my refunds</Button>} />
        ) : undefined
      }
      footerContent={
        state.kind === "done" && !state.example ? (
          <Box css={{ font: "caption", color: "secondary" }}>
            Read-only. Checked at {state.at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. <Link onPress={check}>Check again</Link>
          </Box>
        ) : undefined
      }
    >
      {state.kind === "loading" ? (
        <Box css={{ stack: "y", gap: "medium", alignX: "center", paddingY: "xxlarge" }}>
          <Spinner size="large" />
          <Box css={{ font: "caption", color: "secondary" }}>
            {state.seen ? `Read ${plural(state.seen, "refund")} so far` : `Reading the last ${DAYS} days of refunds`}
          </Box>
        </Box>
      ) : state.kind === "error" ? (
        <Banner type="critical" title="Couldn't read your refunds" description={state.message} actions={
            <Box css={{ stack: "x", gap: "small" }}>
              <Button onPress={check}>Try again</Button>
              <Button onPress={example}>See an example</Button>
            </Box>
          }
        />
      ) : state.report.checked === 0 ? (
        <Box css={{ stack: "y", gap: "medium", alignX: "center", paddingY: "xlarge" }}>
          <Box css={{ font: "heading" }}>No refunds in the last {DAYS} days</Box>
          <Box css={{ font: "caption", color: "secondary", textAlign: "center" }}>
            When you refund payments, Refund Check looks for ones that were disputed too, made twice, stuck, or never went through.
          </Box>
          <Button onPress={example}>See an example</Button>
        </Box>
      ) : (
        <Findings report={state.report} />
      )}
    </ContextView>
  );
};

// "Respond by Dec 21 " for the earliest deadline, or "Respond " when Stripe sent none.
const firstDue = (items: Report["paidTwice"]) => {
  const due = items.map((p) => p.dispute?.dueBy).filter((d): d is number => !!d).sort((a, b) => a - b)[0];
  return due ? `Respond by ${day(due)} ` : "Respond ";
};

function Findings({ report: r }: { report: Report }) {
  const urgent = r.paidTwice.filter((p) => p.dispute && (p.dispute.status === "needs_response" || p.dispute.status === "warning_needs_response"));
  return (
    <Box css={{ stack: "y", gap: "xlarge" }}>
      <Box css={{ stack: "y", gap: "xsmall" }}>
        <Box css={{ font: "title" }}>{r.problems ? plural(r.problems, "refund problem") : "No refund problems"}</Box>
        <Box css={{ font: "caption", color: "secondary" }}>
          {r.problems
            ? `Out of ${plural(r.done, "refund")} worth ${money(r.currencies[0]?.total ?? 0, r.main)}${r.currencies.length > 1 ? " and more" : ""}.`
            : `Checked ${plural(r.done, "refund")}: none disputed too, made twice, stuck or failed.`}
        </Box>
      </Box>
      {urgent.length ? (
        <Banner
          type="critical"
          title={urgent.length === 1 ? "1 open dispute on a refunded payment" : `${urgent.length} open disputes on refunded payments`}
          description={`${firstDue(urgent)}with the refund as your evidence, or you could pay twice.`}
        />
      ) : null}
      {r.paidTwice.length ? <PaidTwiceList items={r.paidTwice} /> : null}
      {r.doubles.length ? <DoublesList items={r.doubles} /> : null}
      {r.stuck.length ? <StuckList items={r.stuck} /> : null}
      {r.failed.length ? <FailedList items={r.failed} /> : null}
      {r.repeat.length ? <RepeatList items={r.repeat} /> : null}
      <Sizes report={r} />
      <Splits report={r} />
      <Unrecorded report={r} />
    </Box>
  );
}

export default App;
