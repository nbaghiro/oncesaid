# Deploying Oncesaid

How Oncesaid's site and API go live, following LingerCam's setup. The site is a free static site
on Render, the API runs on Render Starter in Ohio, Postgres is on Neon's Free plan in AWS
us-east-2, sealed backups are on Cloudflare R2, and email goes through Resend. `render.yaml` holds
the services and their settings.

Steps marked **Naib** need your accounts. Steps marked **Claude** run from the terminal here.

## Where it stands

Updated 2026-11-15.

| Resource                             | Id                                                    | State                                                    |
| ------------------------------------ | ----------------------------------------------------- | -------------------------------------------------------- |
| GitHub `nbaghiro/oncesaid` (private) |                                                       | `main` and `build/v1` pushed. `main` is what deploys.    |
| R2 bucket `oncesaid`                 | Cloudflare account `ebd017dd7cd53f94f99fb89d90102c07` | Created, location ENAM, CORS rule set. No access keys.   |
| Neon project `oncesaid`              |                                                       | Not created: waiting on a Free organization (below).     |
| Render env group `oncesaid-backend`  |                                                       | Not created: waiting on Render's access to the repo.     |
| `oncesaid-api`                       |                                                       | Not created: waiting on the repo, Neon, R2 keys, Resend. |
| `oncesaid-site`                      |                                                       | Not created: waiting on Render's access to the repo.     |
| Resend domain `oncesaid.app`         |                                                       | Not added.                                               |

Two things stopped the setup partway:

- **Render can't read the repository.** It's private, and Render's GitHub app doesn't have access
  to it, so `render services create` answers "repository URL is invalid or unfetchable".
  LingerCam's repository is public, which is why it didn't come up there.
- **There's no Free Neon organization.** The only organization on the Neon account is Galleo,
  which is on Launch, and the personal account can't hold projects. A project in Galleo would be
  billed by the hour, which is outside what was agreed for this tier.

## Costs

| Piece           | Where                    | Plan                     | About                                     |
| --------------- | ------------------------ | ------------------------ | ----------------------------------------- |
| `oncesaid-site` | Render static site       | Free                     | $0                                        |
| `oncesaid-api`  | Render web service, Ohio | Starter, 0.5 CPU, 512 MB | $7 a month                                |
| Postgres        | Neon, AWS us-east-2      | Free                     | $0 within 100 CU-hours a month and 1 GB   |
| Sealed backups  | Cloudflare R2            | Free tier                | $0 within 10 GB stored                    |
| Email           | Resend                   | Free                     | $0 within 3,000 emails a month, 100 a day |

Neon's Free plan always scales to zero after 5 minutes idle, and suspends the compute for the rest
of the month once a project uses 100 CU-hours. At 0.25 CU that's about 400 hours, a little over
half a month, so the database has to sleep when nobody is using it. Two things in the API make
that possible: Render's frequent `/health` check answers without touching the database (the
database and storage are checked by `/health/deep`), and the connection pool closes connections
after a minute idle. The first request after a quiet spell waits a few hundred milliseconds while
the compute wakes.

The API keeps its rate limits in memory, so it runs as one instance.

## 1. GitHub (Naib)

- [ ] github.com → Settings → Applications → Render → Configure → Repository access: add
      `nbaghiro/oncesaid`. Then tell Claude, who creates the Render services (step 6).

## 2. Neon (Naib, then Claude)

- [ ] Neon console → organization switcher → Create organization, on the **Free** plan (for
      example "Oncesaid"). Tell Claude its id (`neonctl orgs list` shows it once it exists).
- [ ] Claude: create the project `oncesaid` in that organization with `neonctl projects create`,
      region `aws-us-east-2`, Postgres 18, then read the **direct** connection string (the host without
      `-pooler`) for `DATABASE_URL`. The API drops Neon's `channel_binding=require` and keeps
      `sslmode=require` (`connectionUrl` in `apps/api/src/db.ts`).

If you'd rather put it in the Galleo organization on Launch, say so: with scale to zero on, it's
billed only for the hours the compute is awake, at $0.106 per CU-hour and $0.35 per GB-month.

## 3. Cloudflare R2 (Naib)

- [x] 2026-11-15: bucket `oncesaid` created with `wrangler`, location ENAM, with the CORS rule
      below. Phones upload and download through signed URLs and don't send an `Origin`, so the
      rule only matters if a page on the site ever reads the bucket.
- [ ] R2 → Manage API tokens → Create API token → **Object Read & Write**, limited to the
      `oncesaid` bucket. The Access Key ID is `S3_ACCESS_KEY_ID`, the Secret Access Key is
      `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` is
      `https://ebd017dd7cd53f94f99fb89d90102c07.r2.cloudflarestorage.com`.

```json
[
    {
        "AllowedOrigins": ["https://oncesaid.app", "https://www.oncesaid.app"],
        "AllowedMethods": ["GET", "PUT", "HEAD"],
        "AllowedHeaders": ["*"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3600
    }
]
```

## 4. Email (Naib)

- [ ] Resend → Domains → Add `oncesaid.app`. Add the records it lists in Squarespace DNS: an MX
      and an SPF TXT on `send`, and the DKIM TXT on `resend._domainkey`. Copy the values from
      Resend, since the DKIM key is unique to the domain. Add the DMARC record below yourself,
      then wait for Resend to show the domain as verified.
- [ ] Resend → API keys → Create, with **Sending access** for `oncesaid.app` only.
      `SMTP_URL` is `smtp://resend:<api key>@smtp.resend.com:587`. Sign-in codes come from
      `Oncesaid <hello@oncesaid.app>` (`MAIL_FROM` in `render.yaml`).
- [ ] Make sure `support@oncesaid.app` receives mail, since the site, the legal pages and the
      waitlist's error message all point people there. LingerCam's way works here too: add
      `oncesaid.app` to the galleo.app Workspace as a user alias domain and add Google's MX record
      (`smtp.google.com`, priority 10) at Squarespace.

| Type | Host     | Value                                               |
| ---- | -------- | --------------------------------------------------- |
| TXT  | `_dmarc` | `v=DMARC1; p=none; rua=mailto:support@oncesaid.app` |

## 5. App Review login (Naib)

- [ ] Choose an address you control and six digits. `REVIEW_ACCOUNTS` is that one pair,
      `email:123456`, and nothing else. It signs in with the fixed code and gets no email. The
      API refuses to start if the pair is malformed. Production never runs the seed, so the local
      test accounts in `test-accounts.md` don't exist there.

## 6. Render (Claude, then Naib)

Render's CLI can't apply a Blueprint, so the services are created with `render services create`
and Render's API from the values in `render.yaml`, as LingerCam's were. Once step 1 is done:

- [ ] Claude: create `oncesaid-site` (static, root `apps/site`, publish `dist`,
      `PUBLIC_WAITLIST_URL=https://api.oncesaid.app/v1/waitlist`) and add the domains
      `oncesaid.app` and `www.oncesaid.app`. Render redirects www to the apex.
- [ ] Claude: create the env group `oncesaid-backend` with the plain values and a generated
      `SESSION_SECRET`, and `oncesaid-api` (Starter, Ohio, the pre-deploy migration, health
      check `/health`, `TRUST_PROXY=1`, `CORS_ORIGINS`) with the domain
      `api.oncesaid.app`. Deploys won't pass until the secrets below are in.
- [ ] Naib: Render → Env Groups → `oncesaid-backend`, fill in `DATABASE_URL` (step 2),
      `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (step 3), `SMTP_URL` (step 4) and
      `REVIEW_ACCOUNTS` (step 5). Then Manual Deploy on `oncesaid-api`.

The order on each API deploy is build, then `db:migrate` against Neon, then the API starts. The
API refuses to start in production without `SESSION_SECRET`, the S3 settings or `SMTP_URL`, and
says which one in the log.

## 7. DNS at Squarespace (Naib)

Squarespace → Domains → oncesaid.app → DNS → Custom records. These are Render's standard records;
check them against what each service's Custom Domains page shows once it exists, in case Render
gives a service a different `onrender.com` name:

| Type  | Host  | Value                        |
| ----- | ----- | ---------------------------- |
| A     | `@`   | `216.24.57.1`                |
| CNAME | `www` | `oncesaid-site.onrender.com` |
| CNAME | `api` | `oncesaid-api.onrender.com`  |

Remove any Squarespace default A or CNAME records on `@` and `www` first, or Render can't verify
the domain. Then Render → each service → Settings → Custom Domains → Verify. Certificates follow
within a few minutes.

## Checks (Claude)

- [ ] `https://oncesaid-site.onrender.com/` and then `https://oncesaid.app/` serve the site, and
      `https://www.oncesaid.app/` redirects to it.
- [ ] `https://api.oncesaid.app/health/deep` answers `{"ok":true,"database":true,"storage":true}`.
- [ ] A test sign-up on `/get/` is stored, then deleted.
- [ ] The review login signs in on a phone build pointed at `https://api.oncesaid.app`.

## Redeploying

- **The site** rebuilds on every push to `main` that changes `apps/site`. After setting
  `PUBLIC_APP_STORE_URL` or `PUBLIC_PLAY_STORE_URL` on `oncesaid-site`, run a manual deploy, since
  they're read at build time.
- **The API** redeploys on every push to `main`. A change to `render.yaml` isn't applied by
  itself: use `render services update` or the dashboard.
- **A bad deploy:** Render → the service → Deploys → roll back. A migration that already ran
  isn't undone by that, so migrations stay additive.
- **Lost data:** Neon → the project → Restore, within the Free plan's short restore window. Backups hold only sealed files the server can't read, and every phone keeps
  its own journal, so the database holds accounts, sessions, entry versions and the waitlist.
