# Proofline

Proofline is a campus placement workspace for QUASAR PS03. It connects evidence-backed skill reviews, mock assessments, learning plans, and drive eligibility.

## Run with Node.js and PostgreSQL

Use Node.js 24 and an empty PostgreSQL database. Set `DATABASE_URL` to its connection string and `PROOFLINE_SETUP_KEY` to a random secret of at least 24 characters. Set `PUBLIC_ORIGIN` to the exact origin when using a custom hostname or a local address other than `http://localhost:10000`. Render supplies its default origin.

```sh
npm ci
npm run build
npm start
```

Open the app and choose **Sign in**, then **Create first officer account**. Enter the setup key from the service environment. The officer creates the first workspace and can issue email-bound invitation links for other accounts.

## Deploy on Render

The `render.yaml` Blueprint defines a Node web service and a private Render PostgreSQL database. Render creates the setup key. The app creates its tables on startup and reports readiness at `/healthz`.

The included free PostgreSQL plan expires after 30 days. Choose a longer-lived PostgreSQL database for ongoing use. The Render database starts empty. The ChatGPT Sites version has separate storage and authentication.

Job and study planning use built-in rules by default. To enable model-assisted drafts, set `PROOFLINE_AI_KEY` for Gemini. To send campaigns, set `PROOFLINE_MAIL_KEY` for Resend and `PROOFLINE_MAIL_FROM` to a verified sender. Set these in the host's secret settings.
