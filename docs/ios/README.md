# docs/ios — iOS port package

| File | Purpose |
|---|---|
| [IOS_PORT_PLAN.md](IOS_PORT_PLAN.md) | **Current plan** (2026-11-14): owner decisions (CI-built, monorepo, no roulette, iOS 17+), Liquid Glass design system with fallback, App Review hardening, milestones M0 to M8, what the owner provides |
| [APP_REVIEW_NOTES.md](APP_REVIEW_NOTES.md) | Text for the App Review notes field, how a reviewer tests the app, and answers to likely review questions (milestone M7) |
| [APP_REVIEW_REPLY_5.6.md](APP_REVIEW_REPLY_5.6.md) | Reply to the guideline 5.6 rejection of 1.0.0 (37) and the appeal text for the App Review Board |
| [APP_STORE_PUBLISHING.md](APP_STORE_PUBLISHING.md) | Every App Store Connect screen and field in order, with the values to enter |
| [IOS_HANDOVER_v1.4.0.md](IOS_HANDOVER_v1.4.0.md) | 1.4.0 summary, 3-way file mapping (web, Kotlin, Swift), corrected facts, iOS constraints, exact uk/en strings, milestones M0 to M6, decision gates, bootstrap prompt (section 10) |

The contract is [`../../spec/`](../../spec/README.md) and its golden vectors in `spec/vectors/`. This package replaces the iOS parts of the root `IOS_HANDOVER.md` and `ANDROID_UPDATE_SPEC.md`, which contain wrong REM ids, a wrong App Group id and a wrong source layout.

Status: the iOS code lives in [`../../ios/`](../../ios/); milestones M0 to M6 are done and M7 is in progress. The status line at the top of `IOS_PORT_PLAN.md` is the current record.
