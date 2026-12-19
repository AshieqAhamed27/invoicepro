# Team tasks

| ID | State | Role | Task and completion check |
|---|---|---|---|
| CF-01 | Done | data | Trace signup, first invoice, repeat invoice, checkout and verified purchase from frontend event to backend storage. Report event names, gaps and which counts can be trusted. No customer data required. |
| CF-02 | Done | qa | Check local checkout, signup and invoice regression coverage. Run existing tests and identify live checks still needed. |
| CF-03 | Done | product | Prepare a five-freelancer usability test covering first invoice, sharing and payment follow-up. Include a blank observation sheet and success criteria. |
| CF-04 | Done | growth | Draft one short invitation for expired users and one for active users. Ask one neutral question each. Leave unsent. |
| CF-05 | Done | developer | Fix A1 in EVIDENCE.md. Preserve account plan separately, validate selected plan and market, deduplicate retries using event IDs and report distinct accounts. Require a regression check and QA handoff. |
| CF-06 | Done | chief | After CF-01 and approved aggregate counts, select one conversion experiment with a measurable outcome. |
| HQ-01 | Done | developer | Build private dashboard, task management and daily checks. |
| HQ-02 | Done | developer | Automate daily assignments from aggregate signals and QA results, preserve manual tasks and test pause and retries. |
| HQ-03 | Done | developer | Measure checkout and captured subscription payments, create daily role briefs and controlled draft reviews. |
| HQ-04 | Done | developer | Identify failed daily checks and prepare local repair instructions. |
| HQ-05 | Done | developer | Require owner approval and matching failed checks before preparing a tested dependency lockfile patch. |
| HQ-06 | Done | developer | Identify lockfile failures and link eligible reports to owner review. |
| HQ-07 | Done | developer | Show owner-requested repair outcomes separately from daily checks. |
| HQ-08 | Done | developer | Compare first-week milestones for the same signup group and recommend one investigation. |
| HQ-09 | Done | qa | Verify signup milestones and rolling totals against disposable MongoDB fixtures. |
| HQ-10 | Done | developer | Hide unversioned founder totals and warn when a new review is due. |
| HQ-11 | Done | developer | Identify the serving backend revision and compare it to the latest live daily run. |
| HQ-12 | Done | developer | Retry backend failures once and suggest fixes from known test files. |
| HQ-13 | Done | developer | Collect optional one-tap feedback and show founder-only totals without default ratings. |
| HQ-14 | Done | developer | Measure second-week invoicing and first-week checkout overlap, with targeted follow-up tasks. |
| HQ-15 | Done | developer | Add private alerts and compare two completed business weeks in India time. |
| HQ-16 | Done | developer | Bound AI brief attempts and verify owner access, review retries, database integration and release checks. |
| HQ-17 | Done | developer | Email the founder one private summary per daily review cycle. |

## Progress

2026-12-16 HQ-05 · Selected a read-only GitHub workflow with downloadable patches and no release access.

2026-12-15 CF-01 · Completed event audit. See EVIDENCE.md. CF-05 unblocked. CF-06 requires approved aggregate counts.

2026-12-15 HQ-01 · Local build and self-review complete. Pending founder approval for GitHub publication and deployment.

2026-12-15 HQ-02 · Implemented automatic assignment and aggregate dashboard locally. Deployment pending.

2026-12-15 CF-02 to CF-06 and HQ-03 · Local checks, instrumentation, study plan, unsent drafts and first-invoice experiment prepared. HQ-02 automatic tasks seen in founder dashboard. No live changes made.

2026-12-16 HQ-05 - Local implementation complete. 26 tests passed and offline mismatch repaired. GitHub execution pending publication.

2026-12-16 HQ-06 - Added mismatch detection and review links. Local tests passed. Hosted verification pending.

2026-12-16 HQ-07 - Added founder-only repair history. Local API, build and isolated Chrome checks passed. Hosted verification pending.

2026-12-16 HQ-08 - First-week view and recommendations implemented locally. Database validation pending in staging.

2026-12-16 HQ-09 - Added isolated database test and daily check configuration. Local execution pending archive verification.

2026-12-16 HQ-09 - Corrected scoped date and receipt references. All 30 tests passed against isolated MongoDB 8.0.12. Publish and refresh the review next.

2026-12-16 HQ-10 - Added review version and freshness warnings. Browser and build passed. Backend reruns passed with the database fixture skipped.

2026-12-16 HQ-11 - Backend revision comparison and five display states tested locally. Hosted verification pending.

2026-12-16 HQ-12 - Verified retry messages and a controlled failing test report locally. Hosted verification pending.

2026-12-16 HQ-13 - Tested optional feedback, account-specific updates, grouped counts and explicit ratings locally.

2026-12-16 HQ-14 - Local database, task, frontend build and isolated Chrome checks passed. Publication pending.

2026-12-16 HQ-14 published at a94b0de. HQ-15 weekly totals and alerts passed local database and browser checks.

2026-12-16 HQ-15 published at 478a72d. HQ-16 local checks passed, including concurrent reviews and budget rollover.

2026-12-19 HQ-17 - Founder delivery and duplicate checks passed with a simulated provider. Verify Gmail after deployment.
