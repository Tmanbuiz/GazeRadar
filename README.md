# GazeRadar

A personal opportunity desk for **Jobs, Housing and Any Website**. Source lives in [Tmanbuiz/GazeRadar](https://github.com/Tmanbuiz/GazeRadar); the application runs only in the owner's Cloudflare account.

## Current implementation

### Jobs

- Choose a PDF, DOCX or TXT CV, or enter skills and preferred job titles manually. PDF and Word text extraction runs in the browser; the original file and full text are never sent to GazeRadar. Only the editable fields explicitly saved by the user reach D1.
- Review suggested skills/titles, preferred locations, work arrangement, employment type and minimum annual CAD salary. The skill vocabulary is intentionally limited and users can correct or supplement it. Optional AI title suggestions (Groq) are off unless the user ticks the box and send only saved job titles and skills; suggested titles can be saved as **related titles**. An optional, per-draft **AI cover-letter draft** (Cloudflare Workers AI, Groq fallback) sends only the job text, saved titles/skills, name and the CV lines shown to the user; drafts are edited and sent by the person, never automatically.
- Add an employer's public **board** URL on Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Recruitee or Personio, or a readable careers/detail page. Official board endpoints (fixed, documented hosts in `lib/ats.ts`) return individual jobs with published pay where the employer provides it; HTML pages with `JobPosting` JSON-LD or microdata/RDFa also produce jobs. Ordinary pages produce text-change alerts rather than invented job records.
- A careers page that links to or embeds an official board is detected, and the watch card offers to watch the complete board directly. New watches on official boards default to hourly checks.
- Pay is read from structured fields first. When only the posting text states pay, a conservative parser accepts figures tied to a period ("$22.50 per hour", "$2,968 bi-weekly") or labelled as salary, and marks them "read from the posting text". Ranges are kept; a range whose top end meets the minimum is shown with a note to confirm the starting rate. Daily rates are never converted.
- Related titles: curated title families (`lib/title-families.ts`), near matches that share the core noun and a qualifier ("Youth Care Worker" for "youth support worker"), and titles the person saved. They appear as "Related title", never as an exact match.
- Optional **Render JavaScript** per watch uses Cloudflare Browser Run (binding `BROWSER`) within a daily allowance (`RENDER_DAILY_LIMIT`, default 40 pages/day; the Workers Free plan includes 10 browser minutes/day).
- Optional **AI fit ordering** (Workers AI `bge-m3` embeddings, binding `AI`) sorts current matches by similarity to saved titles and skills and labels the closest third. It never filters or hides jobs. Embeddings are cached in D1 and pruned after 60 days; `AI_DAILY_LIMIT` caps new embeddings (default 10,000/day).
- Matches explain title/skill overlap, location, pay information and items to review. They use Strong match / Possible match / Stretch role rather than a fabricated percentage. Missing information is stated explicitly; qualifications and eligibility are never guaranteed.
- Track jobs through Saved → Applied → Interview → Offer / Not selected, or dismiss them. These choices follow the listing URL across sources in the same account, including sources added later. Pipeline items take notes and a follow-up date; the scheduler places a follow-up reminder in Alert inbox on that date, and saved jobs with a published deadline get one "closing soon" reminder within 48 hours of it. Reminders use the existing email and device settings.
- Cards show when GazeRadar first saw each job and sort newest first, because applying early matters.
- **Source packs** (`lib/source-packs.ts`) add hand-checked New Brunswick employer pages in one step. The opt-in **employer board directory** lists boards other users chose to share: only the public URL, the employer name taken from the listings, the board type and a region are stored (no owner column), and only after a successful structured check. Remove an entry with `DELETE FROM source_directory WHERE url=?`.
- Suggested watches use Job Bank and, for New Brunswick cities, CareerBeacon. Workopolis is no longer suggested: it is an Indeed-run portal and is likely to block monitoring.

### Housing

- Save rent/buy preferences with **separate monthly rent and purchase budgets**, locations (Fredericton neighbourhoods such as Nashwaaksis or Skyline Acres count as Fredericton), minimum bedrooms, bathrooms, size and lot (acres), a move-in date, property type and **must-haves** (in-suite laundry, parking, pets allowed, dishwasher, air conditioning and more). A listing that clearly rules out a must-have is hidden; one that does not mention it stays with a note to confirm.
- Readable `RealEstateListing`, `House`, `Apartment`, `ApartmentComplex` (with unit types), `Offer`/`itemOffered` and related JSON-LD produce property cards with bathrooms, size, pets, amenities, coordinates and move-in dates. Listing text fills in what structured data leaves out (rent vs sale, rooms, size, lot, what's included, utilities, condo and parking fees, move-in date, address).
- **Rental and property-manager pages without listing data:** GazeRadar opens up to 3 linked listing pages per check (the same budget as linked job pages) and reads each one (a sample, never a complete feed). A single listing page is read from its text.
- **Listing alerts by email:** each account can get a private forwarding address (`listings+h…@INBOUND_EMAIL_DOMAIN`). Forward saved-search alerts from REALTOR.ca, Kijiji or rental sites; listings are read from the message, matched and alerted. Links are not fetched and raw emails are not stored. Gmail's forwarding confirmation code is shown in the app. Up to 60 emails per account per day.
- **Add a listing** by link, by pasted text, or both — including Facebook Marketplace links that can't be read automatically. The iPhone app accepts `gazeradar://add?url=…` from a one-time Shortcuts share action (instructions in the app); the web accepts `?add=`.
- **Insights on every card:** photo, rooms/size/availability, features, an all-in monthly estimate (rent plus utilities not included and parking; or mortgage, property tax, heating and insurance), the difference from your current place per month and year, price per square foot, price drops, how long a listing has been seen, and a comparison with CMHC's October 2026 average rent for that bedroom count in New Brunswick centres (`lib/market.ts`, update yearly). Rental-scam patterns (deposit before viewing, wire transfers, owner abroad, keys by mail, far below the area average) are flagged as prompts to slow down.
- **Travel times** to up to 4 saved places (work, daycare, school) with an optional free openrouteservice key (`ORS_API_KEY`); geocodes and times are cached.
- **Housing pipeline:** Saved → Contacted → Viewing booked → Applied → Approved/Declined, with notes, viewing reminders about two hours ahead, follow-ups and a documents checklist (renting or buying). Compare up to three homes next to your current place.
- **Money & mortgage:** Canadian payment maths (semi-annual compounding for fixed rates, accelerated options, year-by-year balance), minimum down payment, mortgage-insurance premiums (+0.20% for 30 years; 30-year insured terms for first-time buyers and new builds), the stress test (greater of rate + 2% or 5.25%), CMHC debt limits (39% / 44%), New Brunswick's 1% transfer tax on the greater of price and assessment, cash to close, what you could afford, a down-payment plan with FHSA and HBP room, a programs checklist, and on job cards the home price a job's pay could support. A starting rate comes from the Bank of Canada Valet API (cached 12 hours). Money settings are optional, private to the account and deletable.
- **Fredericton source packs** for apartment managers and rental listing sites. Pack watches check the site's `robots.txt` before every read and skip pages a site asks tools not to read.
- Choose price, published status, description, open-house or photo-link changes. Photo comparisons concern links, not image downloads. Price comparisons require two known prices in the same currency. An existing tracked home's changes remain reportable even if its new price exceeds the search budget.
- A 404/410 after a successful check creates one **Listing unavailable** alert, preserving the old baseline; it never claims that the home sold. A listing absent from complete source data is labelled absent from that source, not confirmed sold. Failure to extract details is a failed check, not a zero price or removal.
- With status alerts enabled, a retained property returning after an absence from complete source data creates one source-return alert, even if its details are unchanged. The alert asks users to verify current availability; reappearance alone does not establish that it is back on the market. Partial source data never establishes an absence.
- REALTOR.ca, Kijiji and Facebook Marketplace block automated reading and are not monitored directly; their own email alerts and the Add a listing form are the supported routes. MLS® data in bulk is only available through CREA's DDF® with a REALTOR® partner. There is no bot-check bypass.

### Any Website and shared watchlist

- Monitor a public HTTPS HTML/text page with optional comma-separated keyword phrases. Keywords match word starts; short terms (3 characters or fewer) and quoted terms match whole words. A leading `-` excludes a phrase.
- The first ordinary-page check stores hashed lines as a baseline. Later checks report matching additions. Jobs without explicit keywords use the saved job titles/skills. All page-text alerts are leads to inspect, not verified listings.
- Large unexpected page changes preserve the baseline first. After two failures and an hour since the last good check, an ordinary page may be rebased without generating alerts. Previously structured sources must remain readable as structured data; bot/error pages cannot silently replace those details.
- Add/edit preferences, pause/resume, search, manual checks, owner-scoped inbox and deletion confirmation.

## Scheduled checks and email

The Worker exports a `scheduled` handler and `wrangler.json` installs `*/5 * * * *` in **Cloudflare**, with no ChatGPT automation or hosted component.

- Per-watch targets: 1, 6 (default), 12 or 24 hours, or weekly. Each run takes up to 6 distinct due sources (3 at a time); watches that share a URL share one fetch, so every watch on that source is checked. About 1,700 source checks a day fit before Queues are needed (see `docs/WATCH_CAPACITY.md`). Each run then sends reminders and up to 3 (or 10 when alerts are open) eligible email accounts. A watch's next check time moves forward as soon as its check starts, so a check that is killed part-way cannot block the queue. This conservative first-release budget can delay checks under load; intervals are targets, not delivery guarantees. Raise batch sizes only after checking the owner's plan/usage.
- Check leases prevent concurrent duplicate checks. Failed checks keep the previous baseline, display a recovery message and back off (up to a week).
- Email defaults **off**. Users explicitly choose change emails, a daily summary or a weekly summary, optionally receiving a no-change summary. Per-watch email can be disabled independently. Enabling email starts with future changes; turning it off retires pending emails.
- Only an address verified through the email-code sign-in can receive alerts. Cloudflare Access-only users need email verification before enabling delivery. Arbitrary recipient addresses are not accepted.
- Email uses Cloudflare Email Service when the `EMAIL` send_email binding and `ALERT_EMAIL_FROM` are configured, otherwise the same Zoho Mail OAuth adapter as sign-in, with cached access tokens, one refresh/retry on 401, allowed Zoho hosts only, no credential-bearing redirects, timeouts and provider errors. Secrets stay server-side.
- Emails include detected times, source links, monitoring failures and a signed unsubscribe link. Opening unsubscribe is a confirmation page; only submitting it changes preferences. Daily/weekly emails begin one period after saving. Up to 30 source events fit in an email; additional pending events continue in later batches.
- Pending event IDs are retired only after provider acceptance. Failed sends retry with backoff. A provider accepting a message immediately before an infrastructure/database failure can still lead to a duplicate retry; this is not an exactly-once mail system. Provider acceptance is not proof of inbox delivery.
- Alert emails go only to approved addresses: `atoyejet@gmail.com` and `atoyesunny@gmail.com` by default, or the comma-separated `ALERT_EMAIL_ALLOWLIST` Worker variable. Set `ALERT_EMAIL_ALLOWLIST` to `*` to allow every account's own verified sign-in address (recommended only with Email Service). Otherwise any other account has alert email turned off and cannot enable it; in-app and device alerts are unaffected, and sign-in codes still go to any address.
- Limits: 200 alert-send attempts/day by default (`ALERT_EMAIL_DAILY_LIMIT`, up to 10,000), separate from the 300 sign-in code emails/day; Zoho account limits also apply. These are protective app caps, not a claim that a free account can deliver that many messages.
- Settings show the last real scheduler run and last accepted alert email. Missing credentials are shown as pending setup. The implementation has not configured or verified the owner's live Zoho credentials from this workspace.

## Limits and source access

20 watches/account; at least 60 seconds between manual checks; 18-second source timeout; 4 redirect attempts; HTML response up to 1 MB and 1,500 lines; provider responses up to 4 MB, first 100 jobs per board (Workday is read in pages of 20); structured data capped at 100 records/source; 200 automatically retained discoveries/watch, plus items explicitly saved, applied or dismissed; 30 displayed lines/change alert; inbox shows latest 100 events and retains the newest 500 plus undelivered events. New discoveries are processed before older automatic history is trimmed, so filling the history does not stop future matches. Current source items take priority over absent history. An older, unsaved item outside that history may be treated as a new discovery if encountered again. A truncated source never proves an old listing is absent. Legacy baselines remain readable.

CVs: up to 5 MB, PDFs up to 20 pages, text PDFs only. Scanned/image PDFs need manual entry; encrypted or malformed documents can fail. CV text is temporary browser memory. Saved job/housing profiles can be replaced/deleted. Deleting a watch also deletes its discovered items and alerts.

Sources requiring authenticated sessions, OCR, broader job/property feeds and partnership integrations remain future work. Do not assume access to Indeed, Google, CREA/DDF or Zillow inventory. Use permitted source-specific integrations and attribution before expanding coverage.

## Development and validation

```sh
pnpm install --frozen-lockfile
pnpm run dev
pnpm run build
pnpm exec tsc --noEmit
node --experimental-strip-types --test tests/*.test.mjs
```

New schema changes use `pnpm run db:generate`; preserve previously applied migrations. Tests run real migration SQL in `node:sqlite` and cover authentication, source bounds, matching, baselines, leases, property price/removal alerts, mail scheduling, retries, isolation and unsubscribe. For local D1, run:

```sh
pnpm exec wrangler d1 migrations apply DB --local --config wrangler.json --persist-to .wrangler/state
```

The production deployment script resolves source migrations to an absolute path; generated configuration lives in `dist/server`, not alongside the source `drizzle` folder.

`pnpm run dev` runs fully locally. Workers AI and Browser Run have no local emulator, so AI ordering, AI drafts and JavaScript rendering stay off there. To try them against the real services, run `pnpm exec wrangler login` once and start with `GAZERADAR_REMOTE_DEV=1 pnpm run dev` (this uses your account's AI and Browser Run allowance).

## Hosting — owner's Cloudflare account only

Live hostname: https://gazeradar.wiantribe.com. The default https://gazeradar.atoyejet.workers.dev address reaches the same Worker when enabled. `wiantribe.com` must remain in the same Cloudflare account as the Worker.

Do not create, publish, update or mirror this application using ChatGPT Sites or ChatGPT-hosted runtimes. The previous Site was deleted at the owner's request. Do not reintroduce ChatGPT hosting configuration, connectors, identity headers or sign-in links.

Cloudflare Workers Builds:

- Build: `pnpm run build`
- Deploy: `pnpm run deploy`

Wrangler provisions/reuses D1. The deploy script resolves inherited binding IDs, then applies migrations from the source directory. The build token needs appropriate Worker/D1 permissions and stays in Cloudflare settings. `keep_vars` preserves runtime variables set in the dashboard. Verify migrations complete and the `*/15 * * * *` trigger appears after deployment.

## Zoho setup (reuse the existing mailbox)

The planned sender is **gazeradar@wiantribe.com**. The default endpoints are Zoho's Canada data centre; choose the endpoints belonging to the **mailbox's actual data centre**, not the recipient's country. See [Zoho setup and launch checks](docs/ZOHO_AND_LAUNCH.md).

Worker secrets: `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`, `AUTH_SECRET`, `TURNSTILE_SECRET`.

Worker ordinary variables: `ZOHO_ACCOUNT_ID`, `ZOHO_FROM`, `TURNSTILE_SITE_KEY`. Optional: `ZOHO_ACCOUNTS_URL`, `ZOHO_MAIL_URL`, `APP_URL` (default `https://gazeradar.wiantribe.com`). Never commit secrets or put them into client code.

## Optional Cloudflare features

`wrangler.json` binds **Workers AI** (`AI`) and **Browser Run** (`BROWSER`); both work on the Workers Free plan within Cloudflare's daily allowances and need no extra resources. Two features need a one-time setup in the owner's account before their bindings are added:

- **Email Service for alerts and sign-in codes.** Onboard the sending domain (for example `wiantribe.com`) to Email Service, then add `"send_email": [{"name": "EMAIL"}]` to `wrangler.json` and set the `ALERT_EMAIL_FROM` variable (for example `gazeradar@wiantribe.com`). Sending to arbitrary recipients requires Workers Paid. Until then, Zoho stays in use.
- **Queues for scheduled checks** (only needed above roughly 1,700 source checks a day). See `docs/WATCH_CAPACITY.md`.

- **Listing alerts by email (inbound).** Each account's address is a plus-address such as `listings+h…@in.wiantribe.com`, so one routing rule serves everyone (Email Routing allows catch-all rules only on apex domains). In the Cloudflare dashboard, open **Email Service → Email Routing**, add a subdomain under **Settings → Subdomains** (for example `in.wiantribe.com`), turn on **Subaddressing** in the same settings, and create one routing rule `listings@in.wiantribe.com` → **Send to a Worker → gazeradar**. Then set the variable `INBOUND_EMAIL_DOMAIN` to the subdomain (`keep_vars` keeps dashboard variables across deploys; `INBOUND_EMAIL_LOCAL` changes `listings` if needed). Caution: `wiantribe.com` receives mail through Zoho. Don't accept a prompt to enable Email Routing on the apex domain itself — that adds and locks Cloudflare MX records on `wiantribe.com` and would stop Zoho mail. If the dashboard insists on the apex, use a domain that has no mailbox instead. Email Routing is available on the Free plan; on Workers Free, an unusually large alert email can exceed the per-message CPU limit and be skipped.
- **Travel times.** Create a free openrouteservice key and add it as the secret `ORS_API_KEY` (`pnpm exec wrangler secret put ORS_API_KEY`). The free plan allows 500 matrix requests a day; GazeRadar caps itself at 300 matrices and 300 geocodes a day and caches results for 30–90 days. Attribution: © openrouteservice.org by HeiGIT, map data © OpenStreetMap contributors.

Optional variables: `RENDER_DAILY_LIMIT` (default 40), `AI_DAILY_LIMIT` (default 10,000 embeddings), `ALERT_EMAIL_DAILY_LIMIT` (default 200), `ALERT_EMAIL_ALLOWLIST` (`*` to allow every verified account), `INBOUND_EMAIL_DOMAIN`, `INBOUND_EMAIL_LOCAL` (default `listings`), `ORS_API_KEY` (secret).

## Account authentication

Email-code sign-in creates a private account on the first successful verification. Codes are random, HMAC-stored, single-use, valid 10 minutes, with 5 wrong attempts maximum. Sessions use a random token in a 30-day `__Host-gz_session` cookie (HttpOnly, Secure, SameSite=Lax); only its hash is stored. State-changing requests require the site's own origin. Turnstile and per-address/IP/global limits protect code requests.

Optional Cloudflare Access support verifies signed JWTs using `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD`. Protect every enabled hostname consistently. Access subjects and email-code subjects remain separate identities; old records are never silently reassigned. Client-supplied user-ID headers and hardcoded shared identities are never trusted.

### Linked job discovery and shortlists

Readable job boards without their own structured listings can discover job data
from up to three direct posting links per check. Only the source origin and
recognized official board hosts, Job Bank `/jobposting/` pages and ApplyToJobs posting hosts are followed. Each
posting still needs readable JobPosting structured data; link text alone never
becomes a job. Linked discovery is a partial sample and cannot prove a job has
closed. JavaScript-only or blocked boards remain unsupported. Direct employer
feeds are preferable for complete coverage.

Jobs and homes can be compared three at a time. Overview includes one account
 goal with private notes and up to 20 shortlisted opportunities. Goals use the
existing profiles table; no database migration is required. A user can explicitly
create a seven-day, read-only snapshot share. Anyone with the link can read its
goal title and listing names/URLs. Notes, CV preferences and account details are
excluded. Tokens are randomly generated (256 bits), stored only as SHA-256 hashes,
and revocable. A new share replaces the previous link. Saving a goal does not
publish it or change an existing shared snapshot.
