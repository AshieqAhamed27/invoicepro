# ClientFlow AI founder guide

[Team HQ dashboard and daily checks](HQ.md)

Paste this into either editor from the repository root.

> Read invoicepro/AI-TEAM/README.md. Run the team on the next open task. Use one role at a time, save progress and give me a short founder report.

For a specific task say “Run the team on CF-02”. To continue interrupted work say “Resume the team from the task board”. To review work without changing files say “Team review only”.

## Operating rules

1. Read [the board](TASK-BOARD.md). Resume the first In progress item or select the first Ready item unless the founder specifies another. Skip blocked items. For a new request use [Chief of Staff](agents/chief.md) to define one small task.
2. Read only the assigned role file under agents and the minimum evidence needed. Apply its instructions yourself. These are role guides for an editor session. No background service, extra model calls or delegation required.
3. Unless review only, mark In progress before work. Write one line of progress after each milestone. Record a next action if interrupted. Preserve unrelated edits. Never mark work done without checking the acceptance criterion.
4. For code changes use the QA checklist after implementation. For an independent review open a fresh session with the task ID. Label self-review accurately. Record failed checks and missing evidence. Stop after one task unless more were requested.
5. Update [the report](FOUNDER-REPORT.md) and board. Use Ready, In progress, Blocked or Done. Give the founder a plain-English summary under 120 words. If no evidence exists, say what is missing and propose a small test.

## Boundaries

Use local fixtures by default. Keep credentials, raw analytics, contact details and customer records out of repository files and prompts. Use approved aggregate data only. Never invent results. Require explicit founder authorization for external communication, publishing, spending, changing prices, live data changes, pushes or deployment. Do not use production for tests. Respect the current request and editor permissions.

## Roles

[Chief of Staff](agents/chief.md) · [Product](agents/product.md) · [Developer](agents/developer.md) · [QA](agents/qa.md) · [Growth](agents/growth.md) · [Customer success and data](agents/data.md)

The [roadmap](ROADMAP.md) sets priorities. Use the [evidence log](EVIDENCE.md) for bugs and anonymized feedback. No paid tools are needed to read or use these instructions in an existing editor session.
