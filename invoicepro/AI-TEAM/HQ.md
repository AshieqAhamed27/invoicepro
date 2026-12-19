# Team HQ launch guide

## What runs

The GitHub workflow checks the backend tests and frontend build at 09:00 India time (03:30 UTC). The runner can start later. It uses no AI provider or production credentials. Each run publishes an English summary in GitHub Actions. GitHub runner usage is subject to your account allowance. Logs and summaries follow repository visibility, so keep fixtures synthetic.

## Activate after approval

1. Publish the workflow and tested project changes to the default branch. Review any existing automatic deployment hooks before pushing.
2. In GitHub Actions, select ClientFlow daily checks and use Run workflow on main. Open the run summary and check both results. To pause, disable the workflow from its menu. Enable it again to resume.
3. Deploy the backend and frontend together using your normal release procedure. Sign in with an approved administrator email, open Admin and select Open Team HQ, or visit /admin/team.
4. Reports use the seven most recent main branch runs. For a private repository, configure HQ_GITHUB_TOKEN only in backend secrets with Actions read access only to AshieqAhamed27/invoicepro. Restart the backend. Never paste credentials in task titles, client code or Git. No token is needed for publicly readable reports.
5. Check that the founder can save and reload a task and ordinary accounts cannot access the workspace. Check the first scheduled report before relying on daily monitoring.

## Using the board

Under Assign tasks, enter a short task for each role you need. Leave other roles blank and select Assign. If a save fails, refresh the board and check the unconfirmed entries before retrying. Use the role and state menus to update it. Select a status count to filter. Tasks are saved per approved account in MongoDB. Use Refresh on Daily checks to fetch reports. An unavailable integration does not prevent task management.

Role assignments do not launch AI. Copy a task into your editor to run that role. The repository task board and private database board are separate so founder notes stay out of Git. Never put personal data in either board. There is no scheduled publishing, deployment, outreach, billing or production data access in this workflow.

## Automatic assignments

After deployment the Render or production backend checks every 15 minutes and at startup. A new review becomes due at 09:30 India time. A sleeping server catches up on the latest due review when it wakes. Local development requires HQ_ENABLE_SCHEDULER=true to run the timer. Review now runs on request. Pause stops new reviews for the signed-in founder, leaving current tasks and GitHub checks intact. Resume requests a fresh review.

Only approved administrator accounts get assignments. The review reads aggregate counts, writes an owner-specific summary and inserts tasks. Test and staff accounts without admin, banned or demo flags may affect totals. Invoice counts reflect current documents. Checkout interest counts distinct signed-in accounts in seven days. Expired free access requires a recorded expiry. These signals cannot establish paid revenue or customer intent.

A failed run assigns investigation and retesting. Missing reports go to QA. Missing data, first-invoice gaps, repeat use, feedback and checkout review route to their respective roles. An open automated task suppresses another for that rule. A completed rule can recur in a later daily cycle. Manual work is never edited. There is no automatic code generation, outreach or approval of changes.

## Daily briefs and business reporting

Review now refreshes counts and tasks. The daily brief is a planning snapshot. Approve or reject records an owner decision for that brief only. The next cycle replaces it. No publishing, deployment, customer contact or code execution is authorized by this button.

Rules work without a provider. Optional AI drafting is disabled by default. Only after approving provider cost, set HQ_AI_ENABLED=true, HQ_AI_MODEL to a compatible Chat Completions model and HQ_OPENAI_KEY in backend secrets. Never put a key in frontend code or chat. One request per founder per daily cycle at most, with a 600 completion token ceiling. This limits calls, not monetary spend. Only matching predefined role instructions are sent. A provider failure uses the local draft. Disable by clearing HQ_AI_ENABLED.

Amounts cover new recorded captures only. One-time payment verification and signed billing webhooks feed a separate receipt collection keyed by provider payment ID. Requires live Razorpay mode. Failed writes, missing webhooks, historic payments, manual approvals and other currencies are outside coverage. Do not use this for bookkeeping. Gross INR and USD totals include renewals and do not deduct refunds. The signup group covers accounts 7–30 days old at review time. The numerator is group members with a recorded capture in the last 30 days. No historical backfill is performed.

Release checks — confirm MongoDB created the sparse unique dedupeKey index on ProductAnalyticsEvent, test the aggregate pipeline in staging, confirm signed billing notifications arrive and reconcile counts against approved provider records. Confirm founder read access and verify the daily schedule after publishing. Do not test with production payments. Roll back the app release if necessary, preserving all stored records.

## Failed daily checks

For the latest failed main run, Reports shows local reproduction guidance for recognized steps. Daily review names those steps in the developer task and assigns QA a retest. If step details are unavailable, open the run directly. Instructions are fixed locally. No logs are imported and no code is executed by Team HQ.

## Owner-approved lockfile repair

After publication, open the failed daily report in GitHub. Only for a confirmed npm ci lockfile mismatch, copy the numeric run ID from the URL. In Actions > Prepare a tested lockfile repair > Run workflow, choose main, enter that ID and select backend or frontend. Running it approves one attempt and uses GitHub runner time. Team HQ brief approval remains separate.

Only the personal repository owner can start this on the latest failed daily revision. Other errors, an unchanged root entry or a failed retest stop artifact publication. Download the patch within seven days. Review dependency changes and compare the revision with main before considering a separate release. No automatic commit, merge or deployment. Disable the workflow in Actions to stop future runs.

QA handoff after publication: verify owner dispatch and artifact contents on a disposable repository with a deliberately stale lockfile. Never break main to test it.

## Dependency mismatch detection

New daily checks mark npm sync errors separately. Team HQ shows the affected component and run ID for the latest live failed report with a matching marker. Cached reports and older unmarked failures cannot offer repair. The owner must still approve on GitHub, which checks the revision and reproduces the failure. If main changed, run fresh daily checks first.

QA after publication: verify an isolated mismatch in a disposable repository and inspect the link on mobile and desktop. Roll back the HQ-06 workflow, helper, dashboard and report changes together if necessary.

## Repair history

In Team HQ choose Check status under Repair history. Refresh requests the latest five manual main repair runs. Open a run to inspect its steps and available files. Older runs may omit the component. Passed describes the workflow only. Files may expire or be deleted. This view cannot approve, apply or deploy a change.

After publication compare a report with GitHub Actions under the founder account. Roll back HQ-07 together if needed. No database changes.

## First week after signup

The next successful founder review populates this panel. Accounts created 7 to 30 days before review have a complete first week. Each milestone is independent. Times start at signup and exclude the exact 24-hour or seven-day endpoint. Invoice counts use surviving saved documents. Checkout counts signed-in events. Payments use the recorded payment creation time on captured receipts. Missing tracking can undercount results. Recommendations are rules, not evidence of customer intent.

Before release verify in a test database with fictional accounts at 7 and 30 days, duplicate checkout events, a payment without checkout, and invoices on both sides of each cutoff. Confirm existing seven-day metrics and 30-day gross totals remain unchanged. Roll back the Team HQ page and automation module together if needed. No migration required.

## Database regression check

The daily backend step uses a temporary MongoDB 8 service. The integration test connects only to 127.0.0.1 on HQ_TEST_MONGO_PORT and uses its own randomly named database. It never reads the application database URL. Without the port the local suite skips this test. For local QA provide the port of a disposable MongoDB 8 server and run node --test tests/teamMetrics.test.js from invoicepro/backend.

Coverage includes an empty database, signup boundaries, first and repeat invoices, checkout duplicates, payment timing and currency totals. The records are fictional. This cannot verify real payment delivery or historic coverage. To roll back remove the daily service and test environment variable, test file and metricsAt export together.

## Saved figures

New reviews mark the corrected totals with calculationVersion 1. Older unmarked summaries are hidden, including those created after HQ-09 but before this marker. After both services update, select Review now or wait for the next daily review. Paused accounts must resume to refresh. The panel checks the daily boundary every minute using the device clock. Reload to retrieve reviews completed elsewhere. A current version does not guarantee payment coverage. Roll back both the page and version marker together if needed.

## Backend release checks

The health response includes the first 12 characters of a valid RENDER_GIT_COMMIT or null. Daily checks compares the complete serving revision with the latest GitHub run on main. Refresh to request a new comparison. Saved reports never display a live match. A match covers the tested revision only. It cannot verify frontend deployment, payment delivery or database health.

After publication compare the health commit with GitHub and refresh Team HQ after a daily run. Roll back the release helper, health route, report mapping and dashboard together if needed.

## Daily backend investigation

After installation succeeds, a failed backend test step triggers one serial retry with a three-minute timeout inside the existing job. The original failure remains. Compare both logs because different tests can fail. The GitHub summary suggests possible fixes based on recognized retry filenames only. It does not infer a proven cause or edit code. Team HQ shows the retry outcome after refresh. Existing open tasks retain their titles.

QA after publication should use a disposable repository to verify failure and retry outcomes. To disable retries remove the serial retry step and installed output from daily-health.yml. Existing reports still work.

## Freelancer feedback

Signed-in customers can open Share feedback and tap a choice without writing a review. The latest answer replaces any previous one for the account. The new collection stores account ID, choice and answer time. The summary excludes answers older than 30 days. Verify the 30-day expiry index after deployment as background deletion can lag.

Under Team HQ choose Freelancer feedback and View answers. A suggested investigation appears for a unique leading obstacle with at least three answers, excluding Nothing right now. This is a heuristic for volunteers only. Existing written reviews remain separate. Roll back the customer form, summary and API together, preserving stored answers.

## Second-week invoicing and checkout

The next founder review measures accounts created 14 to 30 days ago with a saved invoice in their first seven days. A return requires a separate saved invoice from day seven inclusive to day fourteen exclusive. Missing retention data is shown separately from a zero count. Infrequent invoicing alone cannot establish churn.

The first-week checkout figure covers accounts created 7 to 30 days ago. It counts checkout visitors with a recorded plan payment in the same week, regardless of order. This is not a checkout completion rate. Review payment records before drawing conclusions. Interview questions remain unsent. Roll back the automation, brief and dashboard changes together if needed.

## Founder alerts and weekly business report

The first successful review each week saves the last two completed Monday to Sunday periods in India time. Review now refreshes alerts but reuses the weekly snapshot until the next Monday. Late receipts or deleted documents can change the comparison when recalculated. Counts use eligible accounts and saved invoices. Recorded gross amounts include renewals and exclude refund adjustments. Confirm billing figures with the provider.

Alerts are private dashboard notices, with no email, messaging or AI request. Check the saved review date and refresh after fixing an issue. If weekly data is unavailable the next review retries. After deployment verify dates and totals after a fresh review. Roll back the weekly utility, automation and Team HQ page together if needed.

## Brief request controls

AI drafting remains disabled by default. When the founder has separately enabled and configured the provider, HQ_AI_MONTHLY_LIMIT accepts a whole number from 0 to 31 per founder. Unset defaults to 31, preserving one request per daily review cycle. Zero or an invalid setting blocks requests. The counter follows the review cycle month, changing at 09:30 IST on the first day of each month. A failed attempt consumes its reservation. Prior releases recorded only the last attempted cycle, so the first month may omit earlier attempts. This limit covers founder briefs only. It cannot cap currency charges or other services.

The founder brief displays the last saved review's budget. Local rules remain available after exhaustion. To stop provider use set HQ_AI_ENABLED=false. Keep this off before rolling back the budget controls. Both daily and repair workflows use temporary MongoDB services. After publication check the backend revision and next daily workflow. Never trigger a live payment to test automation.

## Daily founder email

On Render the scheduler checks the primary founder after review at startup and every 15 minutes. A new cycle starts at 09:30 IST. Only the latest successful review is eligible. Existing current-cycle reports may be delivered at deployment. Manual reviews do not resend. Pause automatic assignments to stop both reviews and delivery, or set HQ_DAILY_EMAIL=false to stop only email. A claimed cycle is never retried automatically after uncertain delivery. Check provider logs before a manual resend. Roll back the scheduler integration and report helper together.
