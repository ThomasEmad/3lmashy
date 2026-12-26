# The free tier, in numbers

Written 26 December. Every figure below is either measured on the live site
tonight or read from the provider's own documentation on the same day, with the
source named. Nothing here is a promise that the site holds at any scale: it is
where it stops, and what it costs to keep going.

## What we run on

| Piece | Plan | What is included | Source |
| --- | --- | --- | --- |
| Frontend (Next.js) | Vercel Hobby | 100 GB fast data transfer, 1,000,000 CDN requests, 1,000,000 function invocations, 4 hours of function active CPU, 360 GB-hrs provisioned memory, per month | vercel.com/docs/pricing |
| Backend (Django) | Render free web service | 750 instance hours per month per workspace, 0.1 CPU, 512 MB RAM, spins down after 15 minutes with no traffic | render.com/docs/free |
| Database | Neon free | 100 CU-hours per project per month, 1 GB storage, 5 GB public network transfer per month; compute is suspended when either runs out | neon.com/docs/introduction/plans |
| Email | Gmail SMTP via the frontend | free, and rate limited by Google, not by us | - |

## What one person costs, measured

Cold cache, 390px, live site, tonight:

| Page | Requests | JavaScript | Total transfer | Load |
| --- | --- | --- | --- | --- |
| Home (map) | 21 | 162 KB | 177 KB | 0.49 s |
| Available list | 18 | 115 KB | 133 KB | 0.70 s |
| Task detail | 23 | 126 KB | 145 KB | 0.52 s |
| Earnings | 18 | 110 KB | 128 KB | 0.38 s |

Re-measured at 09:02 after the night's changes; the task page carries two more
requests than the first measurement because it now fetches the hand-over code
and the next-step card.

Database queries per screen, measured: list 2, filtered list 2, task detail 5,
offers 7, earnings 1, messages 2. No N+1: the counts do not grow with the rows.

API latency from Cairo to the live backend, warm: 225-250 ms for the list and
for one task.

## What breaks first

Working from the numbers above, in the order the walls are actually hit:

1. **Vercel CDN requests.** A page load is ~20 requests (the page plus its
   chunks and images). 1,000,000 included requests / 20 = **about 47,000 page
   views a month, roughly 1,600 a day**. This is the first ceiling, and it is
   the one nobody expects, because it is requests and not bandwidth. Bandwidth
   at 177 KB a view would allow ~590,000 views - twelve times more.
2. **Vercel function CPU.** Every page here is server rendered, so each view is
   one invocation and some CPU. 4 hours of active CPU a month at a generous
   0.2 s per render is **~72,000 renders a month (~2,400 a day)**. Similar
   order to the request ceiling, and it moves with how heavy the page is.
3. **Neon network transfer.** 5 GB a month. An API response here is 2-20 KB, so
   this is roughly **500,000 API calls a month**. A session makes maybe 10, so
   this lands near the Vercel wall rather than before it.
4. **Neon compute hours.** 100 CU-hours at the smallest compute (0.25 CU) is
   **400 hours of database being awake per month**. With scale-to-zero that is
   plenty for a site with quiet hours; it binds only if traffic is continuous
   for more than about 13 hours a day, every day.
5. **Render instance hours.** 750 hours is just under 31 days, so one always-on
   free service uses the whole allowance with nothing to spare. The 15-minute
   spin-down is what makes this survivable, and it is also the thing a first
   visitor feels: a cold start of tens of seconds after a quiet period.
6. **Storage.** 1 GB on Neon. A task with its history is a few KB, so this is
   tens of thousands of tasks - not the first wall.

## In one sentence

On the free tier the site comfortably serves a neighbourhood: a few hundred
sessions a day. Somewhere around **1,500-2,500 page views a day** the first two
walls arrive together, and after that the site does not get slow, it stops:
Vercel pauses what is over the included amount and Neon suspends the compute
with an HTTP 402 until the next month.

## What going past it costs

Cheapest first step that removes the two earliest walls, at today's published
prices:

- **Vercel Pro: $20/month.** Removes the request, bandwidth and CPU ceilings in
  one move, and includes 1 TB of fast data transfer.
- **Neon Launch: pay as you go.** At ~120 CU-hours and 2 GB, roughly
  **$12-13/month** by their own example table. Removes the compute-hour and
  transfer walls.
- **Render Starter: $7/month.** One always-on small instance, no spin-down, so
  the cold start disappears.

So **about $27-40 a month** takes the site from "a neighbourhood" to "a city
district" without changing a line of code. Nothing here needs a redesign: the
queries are already flat, the pages are already paginated, and the connection
reuse is already in place.

## What we did to make the free tier last longer

- Database connections are reused for 60 seconds with a health check, instead of
  one connection per request.
- The category catalogue is cached for five minutes.
- Lists are paginated at 20 with a "see more" link, so one screen never asks for
  everything.
- Every endpoint has a rate ceiling (60 requests a minute anonymous, 300 for a
  signed-in person). The busiest screen polls once every 12 seconds, so a real
  person never meets it; a runaway client does.
- The task list, its filters and its sorts all run on indexes that already exist
  for the columns the queries use.

## What is deliberately not done

- No text-search index (a trigram index needs a Postgres extension). Search is
  over a handful of rows today; it becomes worth it in the tens of thousands.
- No CDN caching of the HTML: every page is per-person and server rendered. That
  is what makes the request ceiling the first wall, and it is the right trade
  while correctness matters more than scale.
- No queue or background worker. Notifications are written inline; if sending
  ever moves to push or SMS it needs a worker, and Render's free tier has no
  background worker without a paid instance.
