# Supabase Auth Setup

This repository includes the application-side Supabase SSR authentication foundation. It is not live until the publishable key and redirect settings are configured.

## 1. Local web environment

Copy `apps/web/.env.example` to `apps/web/.env.local` and set:

- `NEXT_PUBLIC_SUPABASE_URL`: the project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the project's publishable key
- `NEXT_PUBLIC_SITE_URL`: `http://localhost:3000` for local development

The publishable key is intended for browser use. Never put a Supabase secret/service-role key in a `NEXT_PUBLIC_*` variable or commit any real key to Git.

## 2. Supabase Dashboard URL configuration

Open Authentication > URL Configuration in the Supabase Dashboard.

For local development:
- Site URL: `http://localhost:3000`
- Redirect URL allow list: `http://localhost:3000/auth/confirm`

When a production domain is selected, add its exact HTTPS callback URL, for example `https://YOUR_DOMAIN/auth/confirm`, and set `NEXT_PUBLIC_SITE_URL` to the production origin. Do not use a wildcard redirect for production.

## 3. Email confirmation

The signup flow calls Supabase Auth email/password signup and redirects the confirmation email to `/auth/confirm`. That route exchanges the PKCE code for a session and then redirects to `/workspace`.

Configure the email provider and SMTP settings in Supabase before inviting real users. For production, use a verified sender and suitable rate limits.

## 4. Test checklist

1. Start the web application with the configured local environment.
2. Register a test account using `/login`.
3. Confirm the email using the link received.
4. Verify that the browser lands on `/workspace`.
5. Refresh the page and verify the session remains valid.
6. Sign out and verify that `/workspace` redirects back to `/login`.

Do not use a real account password from another service for this test.

## 5. Security boundaries

- Server-side page protection uses `auth.getClaims()` to verify JWT claims.
- Supabase sessions are stored in cookies via `@supabase/ssr`.
- The Next.js 16 `proxy.ts` refreshes sessions.
- No database profile table exists yet; do not store roles in user-editable metadata.
- Any future exposed table must have RLS enabled and ownership-aware policies before use.
- Never authorize a user based only on a client-submitted user ID or unverified `getSession()` payload.
