# Watch capacity

Ordinary accounts have a 20-watch limit. The owner-requested exemption is configured
in the server-only `WATCH_UNLIMITED_EMAIL_HASHES` Worker variable in `wrangler.json`.
It contains comma-separated SHA-256 hashes of normalized, verified GazeRadar login
emails. These hashes are configuration, not passwords or authentication tokens.

The server resolves the authenticated owner to the existing users table. A
connected Gmail address, request-body email, browser state, or arbitrary Access
subject cannot claim an exemption. No authentication behavior changes. The
authenticated notification-settings response reports `watchLimit: null` for an
exempt account, and Settings displays "No watch count limit".

Only the count limit is removed for allowlisted accounts. URL validation,
duplicate checks, request size limits, ownership checks, check throttles, bounded
scheduler batches and delivery limits remain in effect. An unlimited count does
not guarantee unlimited processing throughput or exact checking times, and may
increase the owner's Cloudflare usage. No schema migration is required.

## Scheduler throughput

The cron runs every 5 minutes. Each run checks up to 6 distinct due sources, 3 at a
time; watches that share a URL (for example two people following the same employer
board) share one fetch and are all checked. That is about 1,700 source checks a day.
Hourly checks on 20 official boards for one person use about 480 of them.

Reminders (follow-ups and closing-soon notices) and email/device delivery run after
the checks in the same invocation.

### Moving checks to Cloudflare Queues

When usage approaches the cron budget, hand checks to a queue. Queues are available
on the Workers Free plan (10,000 operations a day) and Paid plan.

1. `npx wrangler queues create gazeradar-checks`
2. Add to `wrangler.json`:

   ```json
   "queues": {
     "producers": [{ "binding": "CHECK_QUEUE", "queue": "gazeradar-checks" }],
     "consumers": [{ "queue": "gazeradar-checks", "max_batch_size": 5, "max_retries": 2 }]
   }
   ```

3. Deploy. With `CHECK_QUEUE` bound, each cron run leases up to 40 due source groups
   for 10 minutes and sends them to the queue; the `queue` handler in
   `worker/index.ts` checks them with the same per-watch locks. Without the binding,
   the cron checks sources itself as before.
