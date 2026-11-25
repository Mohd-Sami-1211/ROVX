# ROVX–Bhaderwah 26

Next.js App Router website written in JavaScript and JSX for the first ROVX event on 13 December 2026. The same application runs under native Next.js or the Sites Vinext adapter for Cloudflare Workers.

## Run with Next.js

Use Node.js 22.13 or newer (Node 24 recommended) and npm.

```sh
npm ci
npm run db:migrate:local
npm run dev
```

Open `http://127.0.0.1:3000`. Local participant applications are stored durably in `.data/rovx.sqlite`, excluded from source control. Set `ROVX_SQLITE_PATH` to an absolute file path to use another persistent disk location. Run migrations with the same environment before starting the server.

```sh
npm test
npm run build
npm run test:next
npm start
```

Native Next commands use webpack with an explicit server storage alias. The runtime check starts a temporary server and test database, verifies HTTP registration behavior, then stops and removes them. A Node deployment using SQLite needs persistent writable disk.

## Application flow

`POST /api/registrations` accepts multipart form data with JSON participant details in `application`, required `identityProof`, and optional `vehiclePhoto`. It validates the origin, request size, vehicle category, vehicle number, and uploads before writing. Both uploads allow up to 2 MB per file. The private database stores new attachments in `registration_attachment_parts`. To recover an attachment, concatenate its `data` BLOBs in ascending `part` order for the same `registration_id` and `kind`. The media types are in `registrations`. Older registrations store attachments directly in that table. Retrying the same submission key and payload returns the original reference. A changed payload with that key is rejected. Applications are subject to organizer review.

Success responses are `201` for a new application and `200` for a replay, with `{ reference, status: "application_received", replayed, message }`. Invalid fields return `400` with `{ error, fieldErrors }`. No public participant listing is exposed. The form preserves its exact payload and submission key when a response is uncertain.

## Organizer dashboard and Gmail

The dashboard at `/sam/nimda` uses the same database as the registration endpoint. Apply the latest migrations before enabling admin access. Set the following as server-side environment variables or hosting secrets, and use `.env.local` for local Next.js.

| Variable | Value |
| --- | --- |
| `ROVX_ADMIN_PASSWORD` | A strong, unique organizer password of at least 16 characters |
| `ROVX_ADMIN_SESSION_SECRET` | An independently generated random value of at least 32 characters |
| `ROVX_GMAIL_CLIENT_ID` | OAuth client ID from the Google Cloud project with Gmail API enabled |
| `ROVX_GMAIL_CLIENT_SECRET` | The matching OAuth client secret |
| `ROVX_GMAIL_REFRESH_TOKEN` | Offline token granted by `bagspackgo01@gmail.com` for `https://www.googleapis.com/auth/gmail.send` |

Authorize Gmail once with the sender account using the [Google OAuth web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server). Use offline access to obtain the refresh token. A Google OAuth app in Testing issues Gmail refresh tokens that expire after seven days. Store all credentials in the server environment and use separate credentials for local development and production. [Google token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

Receipt and decision emails are queued in the database when the corresponding change is saved. The server attempts Gmail delivery after returning the response. Waitlisting and changing the Reviewed checkbox update the dashboard without sending decision emails. If Gmail setup or delivery is interrupted, open **Email** in the dashboard to inspect the queue and retry pending messages. For a production smoke test, submit with a test inbox and dummy documents, then verify that the receipt and one decision email reach the inbox.

Use the **Sponsors** tab to add, edit, reorder or remove public sponsor entries. Main sponsors require a featured heading. Logos accept JPEG, PNG or WebP. The dashboard resizes larger images before upload to fit the 500 KB storage limit.

## Vercel deployment with Cloudflare D1

Use the native `npm run build` on Vercel. At runtime the app selects the D1 REST adapter when Vercel system variables are exposed or `CLOUDFLARE_D1_DATABASE_ID` is present. Set these values in the Vercel project's **Production** environment.

| Variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | ID of the Cloudflare account that owns the database |
| `CLOUDFLARE_D1_DATABASE_ID` | UUID of `rovx-registrations` |
| `CLOUDFLARE_API_TOKEN` | Server-side secret with the D1 Edit permission on that account |

Apply the tracked schema to the new production database before deploying. From the repository, log in to the Cloudflare account with Wrangler and pass the database ID you copied.

```sh
npx wrangler login
npm run db:migrate:d1 -- YOUR_DATABASE_ID
```

Wrangler tracks migrations already applied by this command. Keep local Next.js on its SQLite database by using the default environment. Add the organizer and Gmail settings above to Production as needed. After deploying, verify a registration with dummy files on `rovx.bagspackgo.com` and check that it appears in the live dashboard.

## Sites / Cloudflare deployment

The existing Site identity remains in `.openai/hosting.json`. Its `DB` binding is provisioned by Sites. Storage is selected at build time:

- Native Next.js: `lib/registration-store.node.js`, using `node:sqlite`.
- Vercel: `lib/registration-store.d1-rest.js`, using the Cloudflare D1 REST API.
- Sites / Vite: `lib/registration-store.d1.js`, using Cloudflare D1 and Drizzle.

The Worker bundle does not import the filesystem SQLite adapter. Native Next does not import `cloudflare:workers`.

```sh
npm run dev:sites
npm run build:sites
npm run start:sites
```

For the Sites plugin's required `build-site.mjs` helper, set `ROVX_BUILD_TARGET=sites` in that command's environment. It invokes `npm run build`, which selects the Sites build for that explicit target. Without the variable, `npm run build` builds native Next.js. Use the Sites source workflow and native deployment tools to publish; building alone does not publish.

## Schema migrations

Schema source is `db/schema.js`. Generate a new migration after changing it:

```sh
npm run db:generate
npm run db:migrate:local
```

The local Node migration runner records checksums and skips applied migrations. Do not change previously applied SQL or Drizzle metadata. Sites applies tracked D1 migrations during deployment.

For the separate local Worker preview database, build the Sites target once, then apply each new migration in order:

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_striped_mockingbird.sql
```

Replace the SQL filename with the pending migration. Do not replay migrations already applied to that local Worker database. Native Next SQLite, local Worker D1, and hosted D1 are separate databases.
