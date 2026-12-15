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
