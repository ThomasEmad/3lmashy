# The night of 26 December, in one page

Every line below is on the live site and was seen working there. The pixel that
proves it is named in brackets and sits in the run's downloads folder.

## What a person can do now that they could not at midnight

1. Talk inside the task instead of swapping numbers. Both sides, on the task page, with phone numbers blocked in the text. (msg-1-customer.png)
2. Find one task in a growing list: search, sort, and filters, with the filters in the URL so a filtered list can be sent to someone. (filters-2-search.png)
3. See what they earned. /earnings lists completed tasks, the amount, and what is still held. (earnings-2.png)
4. Read a notification that says what happened, in Arabic, one sentence per kind. (notif-customer.png)
5. See who they are choosing before they choose: rating, completed count, or "منفّذ جديد" on the offer row. (chosen-card.png)
6. Never see two prices for one trip without a word separating them: the agreed amount once accepted, the budget before, and the other number always named. (price-1-task.png)
7. Change a published task instead of cancelling and writing it again: price, time, or title, until someone is chosen. Saving says "التعديل اتحفظ." and the header shows the new number. (edit-1-form.png, edit-2-saved.png)
8. Publish in one pass from a saved place, with a day and an hour, and see the same choices come back on the task. (pub-a.png)
9. Read a price card that adds up: the kilos they typed next to the band, the two amounts the server used, and a rounding line only when rounding actually happened. (suggest-kilos.png)
10. Not cancel a task by accident: the button is quiet and asks first. (cancel-6-confirm.png)
11. Know what happens next at a glance, with the hand-over code on the first screen instead of behind a button at the bottom. (nextstep-1-customer.png)
12. Tell the customer you cannot reach them, once per quarter hour, without dropping the task. (noanswer-4-executor.png, nudge2-notification.png)
13. Use a product that looks like one company: one icon per tab, skeletons sized so the layout does not jump, Arabic labels on every dropdown. (noanswer-4-executor.png)

## The whole path, done once end to end

On task #26, in one run, with the real codes: published with a saved address and
a chosen hour, an executor offered, the customer accepted, the executor typed
the pickup code the customer's page was showing (963529), marked picked up, then
in transit, the customer's page issued the delivery code (143553), the executor
typed it, the task went to delivered, the customer confirmed, and both sides
rated 5. The completed task reads مكتمل with the agreed 60.00 against a 51.00
budget, and the executor's earnings screen reads "اتحصّل 60.00 ج.م · من 1 مشوار
خلّص". (completed-26.png)

## What is still missing, and why

- Delivery instructions ("leave it with the doorman") and a recipient ("ordering for my sister"): both need a field on the task, and the recipient one needs a decision only the owner can make: whose number the executor calls.
- Two tasks at the same time: nothing stops an executor accepting two. It needs a schedule model.
- A minimum-history gate on offers: the row shows the history, but refusing new accounts is a policy call, not a code one.
- The staff dispute queue: built, unverified, because verifying it needs a second staff account and I will not create one in his database.
- Push or SMS: notifications are in-app only. A background worker is not on Render's free tier.
- Photo upload: evidence is a link or a reference, and the page says so.
- No expiry on an offer, and no nudge when nobody offers.

## The numbers

Measured on the live site at 09:02, cold cache, 390px:
- Home 21 requests, 177 KB, 0.49 s
- Available list 18 requests, 133 KB, 0.70 s
- Task page 23 requests, 145 KB, 0.52 s
- Earnings 18 requests, 128 KB, 0.38 s
- Database queries per screen: 1 to 7, and they do not grow with the number of rows.

The ceiling, in one number: **about 1,500 to 2,500 page views a day**, and the first wall is Vercel's included requests, not bandwidth. Past that the site does not slow down, it stops until the month turns. Roughly $27-40 a month (Vercel Pro, Neon Launch, Render Starter) moves it from a neighbourhood to a city district with no code change. docs/CEILING.md has each provider's own figure and source.

Tests: 298 backend tests pass, run in two batches.
