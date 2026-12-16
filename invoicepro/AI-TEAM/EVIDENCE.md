# Evidence log

Keep this file anonymous. Never store invoice numbers, links, message screenshots or identifying details.

## Bugs

| ID | Task | Expected | Observed | Local reproduction | Severity | State and retest |
|---|---|---|---|---|---|---|

| A1 | CF-01 | Capture checkout choice and distinguish retries | Selected plan and market lost, identical events counted twice | Call event handler twice with synthetic visitor, founder90 and india, intercept model create | High for reporting | Local fix tested for repeated IDs. Verify MongoDB index and distinct visits during rollout. |

## Customer feedback

| Date | Segment | Task attempted | Observed difficulty or paraphrase | Count | Hypothesis to test |
|---|---|---|---|---|---|

Separate direct observations from interpretations. No feedback has been recorded here yet.

## CF-01 · 2026-12-15

Source review plus local route test with storage stub. No actual customer records queried.

- Signup.jsx sends sign_up and signup_completed on email signup. Provider flows use sign_up. The daily admin summary counts sign_up, signup and register rows. Never add both email events. Use User.createdAt for unique new accounts, excluding demo, staff and test users.
- routes/invoices.js counts up to three existing invoice documents. CreateInvoice.jsx emits first_invoice_created and second_invoice_created from invoiceMilestone. Deletion can repeat milestones and query failure can skip them. Group retained invoices by owner and creation date, excluding proposals. This is a lower bound on historical activity.
- InvoiceView.jsx emits invoice_shared for native share. A clipboard copy or WhatsApp draft cannot confirm delivery.
- PlanCheckout.jsx fires checkout_opened on mount or plan/market changes and payment_attempted before the provider request. Count unique authenticated accounts separately from anonymous visitors. Attempts do not prove charges.
- purchase_success and subscription_activated can describe the same checkout callback. Browser closure can lose both. Reconcile captured, non-refunded provider transactions with billing records and unique accounts. Access alone is insufficient.
- utils/analytics.js schedules a deferred POST to /api/product-analytics/event and ignores failures. utils/api.js reads the current token at dispatch. routes/productAnalytics.js writes ProductAnalyticsEvent with optional user and account plan. In a stubbed anonymous test two identical submissions produced two inserts with empty plan and no market. No live impact was measured.
- Admin access classification includes expired paid and expired free access. Do not use expired accounts as a count of people who never paid.

For the next report use one signup cohort with a complete observation window. Request aggregate unique accounts registered, first invoice within 24 hours, second within seven days, checkout opened, attempted and verified paid by day 37. Compare paid users against all eligible signups. Report each milestone separately because steps may happen out of order. No counts supplied.

## HQ-09 - Team HQ undercounted first-week activity and gross captures

On publication abf02e6, run teamMetrics.test.js against disposable MongoDB 8.0.12. The day-one invoice count was zero instead of one. After fixing document and signup scope, INR was zero instead of 600 minor units. Correcting receipt scope also restored gross totals. All fixture checks passed locally, including USD. No live data examined.

HQ-13 - A zero rating from the old form became five stars on submission. Empty admin lists also displayed five stars. New written reviews require an explicit selection. Historical automatic ratings cannot be distinguished from genuine five-star choices.
