# Refund Check

A Stripe app that finds the refunds that went wrong, and shows the size below which none of yours did. Use it to decide what your team or AI agent can refund without a second look. It's read-only, and there is nothing to set up.

<p align="center"><img src="docs/account.png" width="400" alt="Refund Check showing 5 refund problems out of 220 refunds"></p>
<p align="center"><sub>Made-up data, drawn outside Stripe. In the Dashboard, Stripe draws it with its own components.</sub></p>

## What it finds

It reads your last 90 days of refunds and disputes.

- **Refunded and disputed.** The customer got a refund and opened a dispute too. If the dispute goes against you, you pay twice. Open ones show their deadline: answer with the refund as your evidence.
- **Refunded twice.** The same payment refunded the same amount within a day.
- **Refunds still on their way.** Pending, or waiting on the customer, for more than 5 days. The customer hasn't been paid back yet.
- **Refunds that didn't go through.** Failed or canceled, so the customer may think they were paid back.
- **Refunded three times or more.** Worth a look for abuse, or for something that keeps going wrong for them.

Then it counts your refunds by size and how many went wrong at each size. If enough small refunds never go wrong, it says so: "Below $25, none of your 108 refunds went wrong." That's evidence for a limit under which refunds could go out without a second look. It describes your last 90 days, not a promise about the next refund.

<p align="center"><img src="docs/account-sizes.png" width="400" alt="Refunds by size, and split by a metadata field"></p>

If your refunds carry a metadata field with a few values, it splits by that too. Tag the refunds your support agent or AI agent makes, for example `metadata[source]=agent`, and you can see how they compare with the ones people make.

It also lists the refunds that record neither who made them (no metadata) nor why (no reason). These aren't counted as problems, but without them nobody can check a refund later.

Open a payment and Refund Check shows that payment's refunds and anything wrong with them.

<p align="center"><img src="docs/payment.png" width="400" alt="A payment that was refunded and disputed"></p>

## Install

From the Stripe App Marketplace: see [aptrok.com/refund-check](https://aptrok.com/refund-check).

## Privacy

Read-only. It asks for two read permissions (`charge_read` and `dispute_read`), never changes anything, and has no server: your data goes from Stripe's API to the drawer and nowhere else. Nothing is stored.

## Limits

- It reads the last 90 days, or your latest 3,000 refunds if you have more.
- The size table uses the currency most of your refunds are in.
- "Refunded and disputed" means both happened to one payment. It doesn't say which came first.

## Run it yourself

You need Node 22.6 or later and the [Stripe CLI](https://docs.stripe.com/stripe-cli) with the apps plugin (`stripe plugin install apps`).

```bash
npm install
stripe apps start
```

Then open the Dashboard in a sandbox. A sandbox with no refunds shows "See an example", which loads made-up refunds that show every finding.

```bash
npm test            # the analysis, on made-up data
npm run typecheck
npm run preview     # rebuilds preview/index.html, the source of the images above
```

The analysis is in `src/lib/analyze.ts`. It is plain TypeScript with no imports, so it is easy to read and test.

## License

MIT
