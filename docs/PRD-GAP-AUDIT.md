# 3LMashy — PRD gap audit (stage 1 build, 25 Dec 2026)

One row per requirement in the PRD, audited against the code in this repository and the
deployed services (Render backend, Vercel frontend, Neon Postgres). Statuses:

- **Built** — implemented and exercised (tests and/or a real click or API call).
- **Partial** — something real exists, but the requirement is not met end to end.
- **Missing** — nothing in the codebase does this.
- **Deferred** — belongs to a later stage by design; listed so it is not forgotten.

A model that exists with no API or screen behind it is **Partial (model only)**, never Built.

## 2. Product strategy

| § | Requirement | Status | Note |
|---|---|---|---|
| 2.2.1 | Any eligible user can request a task | Built | Customer role + verified phone gate |
| 2.2.2 | Any eligible user can become an executor | Partial | Role exists; no switch/apply flow in the UI |
| 2.2.3 | Some tasks require extra qualifications | Partial | `requires_qualification` flag on category; no qualification records |
| 2.2.4 | Categories configurable by admins | Partial | Model + seeded command; no admin create/edit screen |
| 2.2.5 | Predefined services or custom requests | Built | Four categories incl. custom |
| 2.2.6 | Executors discover tasks / get recommendations | Partial | Public list + map; no recommendation |
| 2.2.7 | Local and intercity operations | Partial | Coordinates and governorate-agnostic data; no intercity logic |
| 2.2.8 | Controlled backend state transitions | Built | State machine + 409 on illegal moves, tested |
| 2.2.9 | Financial operations auditable | Built | Append-only ledger, UPDATE/DELETE rejected by trigger |
| 2.2.10 | Fraud prevention and user protection are core | Partial | Risk score + signals model + staff intervention; no detection rules |

## 3. User types and roles

| § | Requirement | Status | Note |
|---|---|---|---|
| 3.1 | Customer registers and verifies | Built | OTP register + verify |
| 3.1 | Browse categories | Built | `/api/v1/categories/` + categories screen |
| 3.1 | Create predefined task | Built | |
| 3.1 | Create custom task | Built | `custom` category |
| 3.1 | Specify pickup and destination | Built | Centre-pin map picker, destination optional |
| 3.1 | Set preferred execution time | Built | Optional schedule in the form |
| 3.1 | Review executor offers | Partial | Offers API returns them; no customer-facing offer list screen |
| 3.1 | Select an executor | Partial | Only the accept path (executor accepts); no customer picks from several offers |
| 3.1 | Pay applicable amounts | Missing | No payment provider |
| 3.1 | Track active tasks | Partial | Status timeline on the task page; no live map tracking |
| 3.1 | Confirm pickup and delivery | Partial | Transitions exist; no OTP-gated confirmation UI |
| 3.1 | Submit complaints / request dispute review | Missing | `Dispute` model only |
| 3.1 | Rate completed tasks | Missing | No rating model |
| 3.1 | View financial and task history | Partial | Task history yes; financial history only via ledger rows (staff) |
| 3.2 | Executor registers and completes identity verification | Partial | Phone verification only |
| 3.2 | Browse available tasks | Built | `/available` + map home |
| 3.2 | Receive matching recommendations | Missing | |
| 3.2 | Submit offers | Missing | `TaskOffer` model + serializer; no create endpoint or screen |
| 3.2 | Accept assigned tasks | Built | Accept with row lock; concurrency tested |
| 3.2 | Register planned journeys | Missing | `Trip` model only |
| 3.2 | Intercity execution | Missing | |
| 3.2 | Update task progress | Built | Transition endpoint + UI actions |
| 3.2 | Submit receipts / evidence | Missing | `TaskEvidence` model only; no upload |
| 3.2 | Pickup and delivery verification | Partial | Transitions exist; no OTP confirmation |
| 3.2 | View earnings and obligations | Missing | |
| 3.2 | Submit appeals and dispute responses | Missing | |
| 3.3 | Admin control center (13 capabilities) | Partial | Dashboard, users, tasks, intervention, audit log; the rest missing (see §14) |
| 3.4 | Configurable staff roles (9) | Partial | `StaffRole` enum with all nine; enforcement is coarse (staff vs. not) |
| 3.4 | Permissions enforced by the backend | Partial | Role checks exist; per-staff-role permissions do not |

## 4. Accounts and verification

| § | Requirement | Status | Note |
|---|---|---|---|
| 4.1 | Public registration | Built | Phone + name + password + role, then OTP |
| 4.1 | Collect identification data | Partial | Name and phone only |
| 4.2 | Phone verification | Built | Hashed single-use OTP, rate limited |
| 4.2 | Identity document verification | Missing | |
| 4.2 | Payment method verification | Missing | |
| 4.2 | Risk-based extra verification | Partial | `risk_score` field exists, nothing drives it |
| 4.2 | Six verification states | Built | UNVERIFIED/PENDING/VERIFIED/RESTRICTED/SUSPENDED/UNDER_REVIEW |
| 4.3 | Executor eligibility checks per category | Partial | Flag exists; not enforced on accept |

## 5. Service marketplace

| § | Requirement | Status | Note |
|---|---|---|---|
| 5.1 | Create / edit / deactivate categories | Partial | Model + seed command; no admin write endpoints |
| 5.1 | Configure required fields | Built | `required_fields` JSON, validated on create |
| 5.1 | Define qualifications, pricing rules, evidence rules, cancellation rules, limits | Partial | Evidence and qualification flags exist; rules are global, not per category |
| 5.2 | Predefined task types per category | Built | |
| 5.3 | Custom tasks | Built | `custom` category |
| 5.3 | Admin approval / rejection of custom tasks | Missing | |
| 5.4 | Prohibited and restricted tasks | Partial | Contact-detail guard only; no prohibited-goods policy engine |

## 6. Task creation and orders

| § | Requirement | Status | Note |
|---|---|---|---|
| 6.1 | Category, description, pickup, destination, time, purchase amount, requirements, attachments | Partial | All but attachments and executor requirements |
| 6.2 | EGP 1,000 all-in ceiling | Built | Enforced in service and database, tests agree |
| 6.2 | Deposits separate, own limit | Missing | No deposit subsystem |
| 6.2 | Purchase above approval needs customer approval | Partial | Approved amount stored; no approval-on-change flow |
| 6.3 | Full lifecycle including exceptional states | Built | All 16 statuses, transition table, tested both directions |
| 6.3 | Direct API requests cannot bypass rules | Built | Tested (`PUBLISHED → DELIVERED` returns 409) |
| 6.4 | Cancellation restricted after pickup | Built | Transition table refuses it; intervention path required |
| 6.4 | Exceptional intervention workflow | Partial | Staff intervention + audit row; no dedicated workflow states beyond the table |

## 7. Offers and matching

| § | Requirement | Status | Note |
|---|---|---|---|
| 7.1 | Multiple offers per task with amount, ETA, profile, reliability | Partial | Model has amount, ETA, message; no profile/route fields |
| 7.2 | Multi-factor ranking, configurable weights | Missing | |
| 7.2 | Fair treatment of new executors | Missing | |
| 7.3 | Offer windows, min/max values, auto-close, expiry, duplicate protection, disclosure | Missing | Model has status incl. EXPIRED; nothing drives it |

## 8. Trips and route matching

| § | Requirement | Status | Note |
|---|---|---|---|
| 8.1 | Executors register planned trips | Missing | `Trip` model only |
| 8.2 | Automatic trip discovery with consent | Missing | |
| 8.3 | Route matching (8 factors) | Missing | |
| 8.4 | Live tracking with permission limits | Missing | |

## 9. Financial system

| § | Requirement | Status | Note |
|---|---|---|---|
| 9.1 | Dedicated ledger, every movement recorded | Built | Immutable `LedgerEntry`, four account types |
| 9.1 | Distinguish payments, deposits, compensation, commission, refunds, claims, provider fees, adjustments | Partial | Account/direction model covers the shape; only commission and order value are written today |
| 9.2 | Hybrid security deposit with rules and communication | Missing | |
| 9.3 | Deposit refund rules | Missing | |
| 9.4 | Purchase tasks: approved budget, actual, receipt, approval, reimbursement | Partial | Approved amount stored; the rest missing |
| 9.5 | Commission on completed tasks | Built | Rate configurable, computed in piasters, ledger rows |
| 9.6 | Payment provider integration | Missing | No provider, no card, by instruction |

## 10. Fraud and trust & safety

| § | Requirement | Status | Note |
|---|---|---|---|
| 10.1 | Risk scoring with the listed indicators | Partial | `risk_score` + `RiskSignal` model; no indicators computed |
| 10.1 | No single signal proves fraud | Built | Model comment + no automatic action |
| 10.2 | Transaction holds, review, restrictions, documented decisions, appeals | Partial | Staff intervention writes audit + history; holds and appeals missing |
| 10.3 | Investigation record (indicators, transactions, evidence, reviewer, decision, appeal) | Partial | Audit log records the action; no investigation entity |

## 11. Delivery verification and evidence

| § | Requirement | Status | Note |
|---|---|---|---|
| 11.1 | OTP for pickup and delivery confirmation | Partial | Purposes exist in the enum; transitions do not require a code |
| 11.1 | Time-limited, single-use, rate-limited, hashed, attempt-protected | Built | For registration/login |
| 11.2 | Category-dependent evidence (receipts, photos, approvals) | Partial | `TaskEvidence` model; no upload endpoint or storage |
| 11.2 | Avoid collecting unnecessary personal images | Deferred | Policy decision, no collection yet |

## 12. Disputes and compensation

| § | Requirement | Status | Note |
|---|---|---|---|
| 12.1 | Report a problem against a task, eight categories | Missing | `Dispute` model only |
| 12.2 | Negligence policy | Deferred | PRD says not approved |
| 12.3 | Ten-step investigation workflow | Missing | |
| 12.4 | Compensation rules | Deferred | PRD says not defined |

## 13. Customer support

| § | Requirement | Status | Note |
|---|---|---|---|
| 13.1 | In-app live chat with ticket fields | Missing | |
| 13.2 | Separate support teams | Partial | Staff roles exist |
| 13.3 | 24/7 availability and history | Missing | |

## 14. Admin and operations

| § | Requirement | Status | Note |
|---|---|---|---|
| 14.1 | Dashboard (active, completed, pending, disputed, suspicious, payment failures, refunds, revenue, workload, geography) | Partial | Counts for tasks/users/status; no money, fraud or geography panels |
| 14.2 | User search, profiles, verification, history, risk flags, restrictions, appeals | Partial | List + detail; no search, no restriction action, no appeals |
| 14.3 | Task search, state history, intervention, evidence, failed execution, escalation | Partial | List, detail with history, intervention; no search or evidence |
| 14.4 | Fraud management screens | Missing | |
| 14.5 | Financial management screens | Missing | |
| 14.6 | Service and pricing management | Missing | |
| 14.7 | Trip management | Missing | |
| 14.8 | Dispute center | Missing | |
| 14.9 | Support center | Missing | |
| 14.10 | RBAC with approvals for sensitive actions | Partial | Staff roles; no approval step |
| 14.11 | Audit log with employee, action, target, time, reason, before/after, approval | Partial | Immutable audit rows with actor, action, target, reason, metadata; no before/after diff or approval record |
| 14.12 | Emergency controls (category, area, payment, task type, capability) | Missing | |

## 15. Notifications

| § | Requirement | Status | Note |
|---|---|---|---|
| 15 | Notifications for the twelve listed events | Missing | `Notification` model only; no delivery, no channels |
| 15 | Configurable channels and preferences | Missing | |

## 16. User interfaces

| § | Requirement | Status | Note |
|---|---|---|---|
| 16.1 | Customer app areas (11) | Partial | Home map, categories, create, task detail, history, profile menu; offers, payments, support, tracking missing |
| 16.2 | Executor app areas (10) | Partial | Discovery, accept, active tasks; offers, trips, earnings, verification, performance missing |
| 16.3 | Admin app with modules and role access | Partial | Dashboard, tasks, users, audit; the rest missing |
| 16 | Arabic and English | Partial | Arabic only by instruction; English strings exist in data, not in the UI |
| 16 | Mobile and desktop | Built | Verified at 390x844 and 1440x900 |

## 17. Non-functional

| § | Requirement | Status | Note |
|---|---|---|---|
| 17.1 | Secure auth, backend authorization, sessions, rate limiting, validation | Built | Session auth, CSRF, throttling on OTP, DRF validation |
| 17.1 | Secure file uploads | Missing | No uploads |
| 17.1 | Sensitive-data encryption, admin MFA | Partial | Passwords hashed, OTP hashed; no MFA |
| 17.2 | Performance targets and load testing | Missing | |
| 17.3 | Scalability across governorates and volume | Partial | Stateless API, pooled Postgres; no evidence at load |
| 17.4 | Recovery, retries, idempotent money, monitoring, backups | Partial | Health endpoints, Neon backups (provider); no retries or alerting |
| 17.5 | Privacy: minimal data, access limits, retention, access records | Partial | Names hidden before acceptance now; no retention policy |
| 17.6 | Clear boundaries, documented APIs, tests, error handling, migrations, logs | Built | 119 tests, structured JSON logs, versioned migrations |

## 18. Analytics

| § | Requirement | Status | Note |
|---|---|---|---|
| 18 | Marketplace, financial, trust and operations metrics | Missing | Only dashboard counts |

## 19. Business model

| § | Requirement | Status | Note |
|---|---|---|---|
| 19 | Commission revenue on completed tasks | Built | Rate in settings, computed per task, ledger rows |

## 20. Product constraints

| § | Constraint | Status | Note |
|---|---|---|---|
| 20.1 | Maximum order value EGP 1,000 | Built | |
| 20.2-3 | Deposits separate with own limit | Missing | |
| 20.4 | Executors may submit offers | Missing | No offer submission |
| 20.5 | Offer ranking by price, time, trust | Missing | |
| 20.6 | Some services need qualifications | Partial | Flag only |
| 20.7 | Planned and discovered journeys | Missing | |
| 20.8 | Identity and payment verification per risk | Partial | Phone only |
| 20.9 | Cancellation restricted after pickup | Built | |
| 20.10 | OTP for pickup and delivery | Partial | Purposes defined, not enforced |
| 20.11 | Suspicious transactions stoppable without banning | Partial | Intervention + audit |
| 20.12 | Administrative actions auditable | Built | |
| 20.13 | Sensitive operations need permissions/approvals | Partial | Permissions coarse, no approvals |
| 20.14 | 24/7 in-app support | Missing | |
| 20.15 | Every financial movement recorded | Built | Ledger with immutability triggers |
| 20.16 | Custom requests comply with rules and law | Partial | Contact guard only |

## What this adds up to

The spine is real: accounts with OTP, configurable categories, the full task state machine with
16 statuses enforced at the backend, an immutable ledger, an immutable audit log, staff
intervention, and a tested API (119 tests). What is not built is everything that turns a task
board into a marketplace: offers as a two-sided flow, trips and route matching, money movement
and deposits, disputes, notifications, support, and most of the admin console.

## Recommended order for the next stages

1. **Offers as a two-sided flow** (submit, list for the customer, select) — the reverse auction is the product's core and today only the executor's accept path exists.
2. **Notifications** (in-app first, then SMS/email once a provider is configured) — every later feature needs to tell someone something happened.
3. **Pickup and delivery OTP wired into the transitions**, plus evidence upload, so a task can be proven done.
4. **Disputes and the staff decision path**, on top of the audit log that already exists.
5. **Trips and route matching**, which is the differentiator the PRD opens with.
6. **Payments, deposits and refunds** — blocked on a provider and on the PRD's own open decisions (§23).
7. **Admin console completion and analytics** once there is money and disputes to show.
