# Scenarios, from each chair

The product is judged from the person's side, not the builder's. This is the map
we build against: every case a real person thinks about, what the product does
today, and whether that is enough. Written 26 December, before the UX pass.

Legend: **built** = works on the live site; **partial** = something happens but
not enough; **left** = deliberately not built tonight, with the reason.

## The customer's chair

| Scenario | What the product does today | Verdict |
| --- | --- | --- |
| Nobody offers on my task | Task sits in PUBLISHED / RECEIVING_OFFERS with a "لسه محدش قدّم عرض" card | **partial** — no nudge, no expiry, no way to widen it |
| The offers are too expensive | Offer rows show "أعلى من ميزانيتك" and a ranked list with five factors | **built** |
| The executor is late | Live tracking, messaging, and a DELAYED_EXECUTION dispute category | **built** |
| The item arrives damaged | Evidence links, dispute categories DAMAGED_ITEM, staff resolution | **built** (staff console still behind a second staff account) |
| I am not home | No way to say "leave it with the doorman" except the description field | **left** — needs a delivery-instructions field on the task, not tonight |
| I changed my mind | Cancel from any pre-delivery state | **built** |
| I want it tomorrow, not now | `scheduled_at` exists and the form has a date/hour picker, but it sits inside the collapsed "تفاصيل إضافية" section | **partial** — the capability is there, the surface is wrong; fixed in the UX pass |
| I am ordering for someone else | No recipient name or recipient phone on the task | **left** — needs a schema decision (whose number the executor calls) that belongs to the owner |
| I want to agree the price before I commit | Price suggestion, editable, plus messaging once someone is assigned | **built** |
| I cannot reach the executor | Messaging on the task, and the phone number is deliberately not shared | **built** |

## The executor's chair

| Scenario | What the product does today | Verdict |
| --- | --- | --- |
| The customer is not answering | Messaging; no read receipts | **partial** — a nudge and a "no answer" escalation are not built |
| The address is wrong | Pickup pin, map, and messaging to correct it | **built** |
| The item is heavier than described | The weight and size are on the task page and the offer card, and the price formula is driven by them | **built** |
| The customer refuses the hand-over code | The task cannot complete without the code; the dispute path records it | **built** |
| The trip is not worth the money | The offer is the executor's own price; he simply does not offer | **built** |
| Two tasks clash | Nothing stops him accepting two tasks at the same time | **left** — needs a schedule model; it is a real gap and it is next after search |
| Where is my money | No earnings record at all | **left tonight** — the ledger has the numbers, the screen does not; next chunk |

## Both chairs at once

Someone can be a customer on one task and an executor on another; the account
model already allows it and nothing in the flows breaks. The one thing that
would break is self-dealing, and that is refused at the offer step: you cannot
offer on your own task.

## Fraud, as its own set of cases

| Case | What the product does | Verdict |
| --- | --- | --- |
| Customer claims it never arrived | Hand-over codes: delivery only completes with the code the customer read out, and the completion is recorded with both actors | **built** |
| Executor takes the item and disappears | Tracking, evidence, dispute, and a state history that names who did what and when | **built** |
| A fake offer from someone who never intended to deliver | Offers are ranked by a five-factor score that includes completed and cancelled counts, and the row shows the rating once there is one | **partial** — no minimum-history gate |
| A phone number used to move the deal off the platform | Contact guard blocks phone numbers and handles in task text, offers, messages and disputes | **built** |
| A dispute opened to extort a refund | Disputes freeze the task and go to staff, who hear both sides; the record is kept | **partial** — no penalty for a dispute opened and withdrawn repeatedly |
| The same person on both sides | Refused: you cannot offer on your own task | **built** |

## What tonight builds from this map

1. Search and filters on the task list, so a growing list stays usable.
2. The executor's earnings record, because "where is my money" is the question
   a person asks on day two.
3. The surface fixes the map points at: the schedule picker out of the collapsed
   section, and a "nobody offered yet" state that tells the customer what to do.
