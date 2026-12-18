# Marketplace listing

Copy for the Stripe App Marketplace form. Limits are noted in brackets.

## Name [35 characters, no "Stripe", "app", "free" or "paid"]

Refund Check

## Subtitle [80 characters]

Find refunds that went wrong, and the size below which none of yours did.

## About [1,000 characters]

Refund Check reads your last 90 days of refunds and disputes and shows what went wrong. There is nothing to set up.

It finds:
• Refunded and disputed: customers who got a refund and opened a dispute too. Lose the dispute and you pay twice. Each shows its deadline.
• Refunded twice: the same payment refunded the same amount within a day.
• Refunds still on their way: pending, or waiting on the customer, for more than 5 days.
• Refunds that didn't go through: failed or canceled, so the customer may think they were paid back.
• Customers refunded three times or more.

It counts your refunds by size and how many went wrong at each, so you can see below which size none did. It splits by a metadata field, such as who made the refund, and lists refunds that record neither who nor why.

On a payment's page, it shows that payment's refunds and anything wrong with them.

Refund Check is read-only. It never changes your account and stores nothing outside Stripe.

## Key features [up to 3, each with an image at least 1600 px wide]

1. **Catch refunds you could pay for twice.** Refunded payments that customers also disputed, with each response deadline.
2. **Spot refunds made twice or stuck.** The same payment refunded twice in a day, refunds still pending after 5 days, and refunds that failed or were canceled.
3. **See which refunds never go wrong.** Refunds by size and how many went wrong at each, split by your own metadata, such as agent or person.

## Screenshots

Stripe wants screenshots of the app inside the Dashboard, at least 1600 px wide, with no real customer data, and not taken while testing. The images in `docs/` are drawn outside Stripe, so use them on the website and README only.

To take real ones:

1. Upload the app (`stripe apps upload`) and install it in a sandbox from the app's page in the Dashboard.
2. Open Refund Check from the drawer. A new sandbox has no refunds, so you get "See an example". Click it to load made-up refunds that show every finding.
3. Take a screenshot of the whole browser window at least 1600 px wide (a Retina screen at full width is enough). One for each key feature: the findings, the size table, and a payment page with the app open.

## Pricing

Free.

## Permissions

Both read-only. The purposes are in `stripe-app.json`:

- `charge_read`: reads your refunds and the payments they belong to, to find refunds that were made twice or never went through.
- `dispute_read`: reads your disputes, to find refunded payments that customers also disputed.

## Links

- Website: https://aptrok.com/refund-check
- Privacy policy: https://aptrok.com/refund-check/privacy
- Support: hello@aptrok.com, or issues on the GitHub repository

## Testing instructions for reviewers

Install in a sandbox and open Refund Check from the drawer. With no refunds in the last 90 days, it shows "See an example", which loads made-up refunds that show every finding.

To test with real API data in the sandbox:

- Refund the same payment twice for the same amount within a day: shows under "Refunded twice".
- Pay with test card 4000 0000 0000 5126 and refund it: the refund fails a little later and shows under "Refunds that didn't go through".
- Open any refunded payment: the payment view lists its refunds.

"Refunded and disputed" needs a dispute that arrives after a refund, which test cards can't make, so the example covers it.
