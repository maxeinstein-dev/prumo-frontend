# Prumo — web e app

Frontend do Prumo, gerenciador de finanças pessoais com suporte a casa compartilhada: site em React e app Android (Capacitor).

- Product page: https://maxsueleinstein.dev/prumo/ (on the portfolio since 15/12/2026)
- Site: https://prumo.maxsueleinstein.dev — the app, the login (`/login`) and the public demo with fictitious data
  (`/demo`, or `/demo?tela=/app/...` to open on one screen). Signed out, the root (`/`) sends the browser to the product
  page; signed in, it opens the app; in the Android app it opens the login (`src/utils/landingRoute.ts`).
- API: [prumo-backend](https://github.com/maxeinstein-dev/prumo-backend) (Node.js/Fastify)

## Tech stack

- **React 18** + **TypeScript**
- **Vite** – build
- **Tailwind CSS** – styling
- **Firebase** – auth (Google, email)
- **React Query** – server state
- **Recharts** – charts

## Hosting (self-hosted)

You can serve the built frontend from any static host. Build with `npm run build` and set `VITE_API_BASE_URL` to your backend URL. Some options:

- **[Vercel](https://vercel.com)** – static sites, env vars, preview deploys
- **[Netlify](https://netlify.com)** – static hosting, env vars, redirects
- **[Cloudflare Pages](https://pages.cloudflare.com)** – free tier, global CDN
- **Any static host** – upload the `dist/` folder; ensure API URL is set at build time

Use the same Firebase project as your backend and restrict allowed domains in the Firebase Console.

## How to run

### Prerequisites

- Node.js 20+
- Prumo backend running ([prumo-backend](https://github.com/maxeinstein-dev/prumo-backend) or your own deploy)
- Firebase project with Authentication enabled (same project as the backend)

### 1. Install dependencies

```bash
npm install
```

### 2. Environment variables

```bash
cp .env.example .env
```

Edit `.env` with your Firebase config and backend URL:

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_FIREBASE_API_KEY` | Yes | Firebase API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | e.g. `your-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Yes | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Yes | Storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Yes | Sender ID |
| `VITE_FIREBASE_APP_ID` | Yes | Web app ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | No | Analytics (optional) |
| `VITE_API_BASE_URL` | Yes | Backend URL, e.g. `http://localhost:3000` |
| `VITE_SENTRY_DSN` | No | Sentry (optional) |
| `VITE_FLAG_MAINTENANCE` | No | `true` for maintenance mode |
| `VITE_PREMIUM_FOR_ALL_USERS` | No | Feature flag (optional) |

Firebase keys: [Firebase Console](https://console.firebase.google.com) → Project → Project settings → Your apps.

### 3. Start the frontend

**Development:**

```bash
npm run dev
```

Open `http://localhost:5173` (or the port Vite shows).

**Production:**

```bash
npm run build
npm run preview
```

Output is in `dist/`. Serve with any static server (Nginx, Vercel, etc.) and set the API URL via `VITE_API_BASE_URL` at build time.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview production build locally |
| `npm run lint` | Lint |

## Tests

Measured locally on 15/12/2026 (Prumo test count on the portfolio: "9,300+"):

| Suite | Where | Command | Tests |
|-------|-------|---------|-------|
| Logic | this repository, CI | `npm test` | 2,566 passed |
| Dialog simulation | this repository, CI | `npm run test:sim` | 703 passed (2 pending) |
| Android app (Kotlin, JVM) | `android/`, not in CI | `./gradlew testDebugUnitTest` (JDK 21, after `npx cap sync android`) | 89 passed |
| API | [prumo-backend](https://github.com/maxeinstein-dev/prumo-backend) `2d56c17` | `npx vitest run` with `TEST_DATABASE_ADMIN_URL` | 5,936 passed |
| Ops scripts | [prumo-ops](https://github.com/maxeinstein-dev/prumo-ops) `77891da` | `bash tests/*.test.sh` | 33 passed |

Total: 9,327 automated tests. There are no end-to-end tests and no coverage measurement.
To measure again, run each command and read the `passed` line it prints last (for Gradle, the XML results in
`android/app/build/test-results/testDebugUnitTest`). The portfolio says "9,300+": update it if the total drops below that.

## Android app updates

The Android app (Capacitor) gets screen changes over the air: a merge to `main` publishes the app screen package and
`/app-update/manifest.json` with the site, and the app downloads it by itself. A new APK is only needed for native
changes (bump `android/version.properties`). See [`docs/atualizacao-do-app.md`](docs/atualizacao-do-app.md).

## Features

- Dashboard with charts and summaries
- Accounts, transactions, categories
- Budgets and savings goals
- Recurring transactions
- Import of bank statements (OFX/CSV) and of monthly budget sheets ("MaxFin" format: one tab as .csv or the whole workbook as .xlsx) with preview, deduplication and category mapping
- Households (share with others)
- Light/dark theme and multiple languages (PT-BR, EN, ES, FR, etc.)

## License

MIT
