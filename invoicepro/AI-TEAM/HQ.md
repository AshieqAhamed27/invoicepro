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

Choose a role, enter a short task and select Add task. Use the role and state menus to update it. Select a status count to filter. Tasks are saved per approved account in MongoDB. Use Refresh on Daily checks to fetch reports. An unavailable integration does not prevent task management.

Role assignments do not launch AI. Copy a task into your editor to run that role. The repository task board and private database board are separate so founder notes stay out of Git. Never put personal data in either board. There is no scheduled publishing, deployment, outreach, billing or production data access in this workflow.
