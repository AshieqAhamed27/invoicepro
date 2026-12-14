# ClientFlow usability repairs
Local changes only. No deployment or live payments.

- Plans and checkout now use /payment/plans. Removed conflicting pricing and feature claims.
- Added contact creation, reuse, failure states and retry. Simplified signup, home and invoice actions.
- Restored Light, Dark and System. Fixed contrast on sampled screens and kept the invoice document white.
- Recurring invoices require a client email. Retry uses the original invoice and an idempotent schedule identifier.
- Added invoice milestones, checkout and share events. WhatsApp drafts are not delivery confirmations.
- Frontend CI build passed. CI reused existing prerendered HTML. Backend tests passed 11/11 including customer_journey. Git diff check passed.
- Local Chrome with stubbed API responses covered selected customer screens at 360 and 390px and desktop. Home, invoice and checkout were additionally checked at 768, 1024 and 1440px. Sampled contrast checks excluded gradients, transparent surfaces and images.
- Exercised registration, hashing, login, welcome email, WhatsApp and plan verification using simulated storage and provider responses. Confirmed Founder term persistence, TDS amount and failed-login response handling.
- Generated PDF and one-page A4 Chrome print output for a sample invoice. Verified ₹1,180 gross minus ₹100 TDS gives ₹1,080 in PDF, reminder and print. No physical printer used.
- Pending staging verification: registration, real database and provider configuration, payment settlement, physical printing and long-document visual checks, delivery, analytics ingestion and accessibility including 200% zoom. Verify live prices before release. Ship frontend and backend together.
