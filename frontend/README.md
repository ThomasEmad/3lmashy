# frontend

Next.js (App Router) + TypeScript + Tailwind, Arabic-first and RTL from the root layout.
It talks to the stage-1 backend through a same-origin rewrite (`/api/*` -> `API_BASE_URL`),
so the Django session cookie stays first-party and no CORS is involved.

## Run

```bash
npm install
API_BASE_URL=http://127.0.0.1:8000 NEXT_PUBLIC_SHOW_DEV_OTP=1 npm run dev
```

The backend must be running on `API_BASE_URL`. `NEXT_PUBLIC_SHOW_DEV_OTP=1` shows the
development OTP code on the verification screen (it is read from the dev-only endpoint,
which returns 404 unless Django runs with DEBUG on and the development OTP provider).

## Screens

- `/` home, `/categories`, `/tasks/new` (dynamic fields per category, live piaster and
  1,000 EGP limit meter)
- `/register`, `/verify`, `/login`
- `/tasks` customer list, `/tasks/[id]` detail with the full state timeline
- `/available` executor browse and accept
- `/staff`, `/staff/tasks`, `/staff/tasks/[id]` (intervention with mandatory reason),
  `/staff/users`

## Design

A small design system in `components/ui.tsx` (buttons, cards, chips, fields, alerts,
empty states, stats) with tokens in `tailwind.config.ts`: deep teal brand, saffron accent,
sand background, Noto Kufi Arabic for headings and IBM Plex Sans Arabic for body text.
Mobile-first; the layout is designed at 390px first.
