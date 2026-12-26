# 3LMashy, what changed in the night

Everything below is on the live site and was seen working there. The pixel for
each line is named so it can be checked.

## What a person can do now that they could not at midnight

1. **Talk inside the task** instead of swapping phone numbers, both sides, with
   numbers blocked in the text. (msg-1-customer.png)
2. **Find one task in a growing list**: search, sort, and time filters on the
   available list; typing "شنطة" narrows 8 published tasks to 3 and offers
   "امسح" to clear it. Re-checked live at 10:01.
   (audit-available-filtered.png)
3. **See what they earned**: completed tasks, the amount, and what is held.
   (earnings-2.png)
4. **Read a notification that says what happened**, one Arabic sentence per
   kind. (notif-customer.png, nudge2-notification.png)
5. **See who they are choosing**: rating, completed count, or "منفّذ جديد" on
   the offer row. (chosen-card.png)
6. **Never see two unexplained prices**: the agreed amount once accepted, the
   budget before, and the other number always named. (price-1-task.png,
   completed-26.png)
7. **Change a published task** instead of cancelling and rewriting it: price,
   time, or title, until someone is chosen; saving says "التعديل اتحفظ." and the
   header shows the new number. (edit-1-form.png, edit-2-saved.png)
8. **Publish in one pass** from a saved place, with a day and an hour, and see
   the same choices come back on the task. (pub-a.png)
9. **Read a price card that adds up**: the kilos they typed next to the band,
   the two amounts the server actually used, and a rounding line only when
   rounding happened. (suggest-kilos.png)
10. **Know what happens next** at the top of the task page, with the hand-over
    code on the first screen instead of behind a button at the bottom.
    (nextstep-1-customer.png)
11. **Tell the customer you cannot reach them** without dropping the task, once
    per quarter hour, with the note and the notification both saying where the
    executor actually is. (noanswer-4-executor.png, nudge2-notification.png)

## The whole path, done once end to end

On task #26, in one run, with the real codes: published with a saved address and
a chosen hour, an executor offered, the customer accepted, the executor typed
the pickup code the customer's page was showing (963529), marked picked up, then
in transit; the customer's page issued the delivery code (143553); the executor
typed it, the task went to delivered; the customer confirmed, and both rated 5.
The finished task reads مكتمل with 60.00 agreed against a 51.00 budget, and the
executor's earnings reads "اتحصّل 60.00 ج.م · من 1 مشوار خلّص".
(completed-26.png)

## Defects fixed, not features

- A wrong URL answered in English ("404: This page could not be found"). Now
  Arabic, with three ways back. The crash screen too. (notfound-ar.png)
- Cancelling fired on one tap from a full-width red button. It asks first now,
  and the red fill is gone from every control. (cancel-6-confirm.png)
- The price card's own arithmetic did not add up: it rebuilt the base from the
  distance rounded on screen. It now prints the amounts the server used.
  (suggest-kilos.png)
- The "customer is not answering" note sat on finished tasks telling people to
  cancel completed errands; it now exists only in the three statuses where it
  means something. (completed-26.png)
- Three tabs on the executor's bar had the same icon; one glyph per destination
  now, and a fallback that cannot duplicate. (noanswer-4-executor.png)
- The nudge button vanished for two hours after one send, so the second nudge
  the server allows could not be sent at all. It returns at the quarter hour.

## What is still missing, and why

- **Delivery instructions** ("leave it with the doorman") and **a recipient**
  ("ordering for my sister"): both need a field on the task, and the recipient
  one needs a decision only the owner can make: whose number the executor calls.
- **Two tasks at once**: nothing stops an executor accepting two. Needs a
  schedule model.
- **A minimum-history gate on offers**: the row shows the history, but refusing
  new accounts is a policy call, not a code one.
- **The staff dispute queue**: built, unverified, because verifying it needs a
  second staff account and none should be created in the user's database.
- **Push or SMS**: notifications are in-app only; a worker is not on Render's
  free tier.
- **Photo upload**: evidence is a link or reference, and the page says so.
- **No expiry on an offer, and no nudge when nobody offers.**

## The numbers

Measured on the live site at 09:02, cold cache, 390px: home 21 requests / 177 KB
/ 0.49 s; available list 18 / 133 KB / 0.70 s; task page 23 / 145 KB / 0.52 s;
earnings 18 / 128 KB / 0.38 s. Database queries per screen 1 to 7, and they do
not grow with the rows. API from Cairo to the live backend: 0.23-0.27 s warm.

The ceiling in one number: **about 1,500 to 2,500 page views a day.** The first
wall is Vercel's included request count, not bandwidth; past it the site does not
slow down, it stops until the month turns. Roughly **$27-40 a month** (Vercel
Pro, Neon Launch, Render Starter) moves it from a neighbourhood to a city
district with no code change. docs/CEILING.md carries each provider's own figure
and source.

Tests: 298 backend tests pass, run in two batches.
