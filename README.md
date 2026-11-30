# Pakadle Management

Run competitions across multiple events: participants, stages, matches with any number of sides, and access
decided by policies. Three npm workspaces, all TypeScript:

- `shared`: what the server and the app agree on: fixed lists, limits, the zod schemas every request body is
  validated with, and the shape of every response.
- `backend`: Hono on Node's built-in SQLite, queried through Drizzle. Request bodies go through
  `@hono/zod-validator` with the shared schemas. The schema itself is owned by the migrations in `src/db.ts`;
  `src/schema.ts` describes the same tables to Drizzle.
- `frontend`: React with Fluent UI. Server data goes through TanStack Query (`src/api/queries.ts`), pages through
  TanStack Router on hash URLs (`src/router.tsx`), forms through react-hook-form with the shared schemas. Code is
  grouped by feature under `src/features`.

## Run locally

Requires Node.js 22.13 or newer.

```bash
npm install
cp backend/.env.example backend/.env   # then set ADMIN_TOKEN
npm run dev                            # API on :8000, app on http://localhost:5173
```

`ADMIN_TOKEN` is the access token of the built-in owner account. Everyone else gets a token from inside the app.

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `npm test`          | Backend tests, then frontend tests (Vitest, Testing Library, msw)   |
| `npm run e2e`       | Builds the app and runs the Playwright tests against a fresh server |
| `npm run typecheck` | Type-check every workspace                                          |
| `npm run lint`      | ESLint, with type-aware rules and React's hook rules                |
| `npm run knip`      | Unused files, exports and dependencies                              |
| `npm run format`    | Format everything                                                   |
| `npm run build`     | Build the frontend and the server bundle                            |

The first `npm run e2e` needs a browser: `npx playwright install chromium`.

## Deploy

Production is one container that serves both the API and the built frontend, on the same server as Pakadle and
through the same kind of pipeline: checks and the image build happen on the workstation, the image goes to the
registry on the server through an SSH tunnel, and a `git push` to a bare repository on the server swaps the
container, waits for `/healthz` to report the new build, and rolls back if it does not.

```bash
./deploy/ship.sh
```

It ships the commit at `HEAD`, never the working tree, and only from `main`.

### First-time setup

Once, as root on the server, with the whole `deploy/` directory:

```bash
tar cz deploy | ssh root@<host> 'mkdir -p /tmp/pm && tar xz -C /tmp/pm && bash /tmp/pm/deploy/provision.sh'
```

It creates `/srv/pakadle-management`, a bare repository with the deploy hook, the service unit, a sudo rule that
lets the deploy user restart this one service, and the nginx site. It generates the owner access token, stores it
in `/srv/pakadle-management/deploy/secrets.env` and prints it once. It does not touch Pakadle.

Then:

1. Point `management.pakadle.fun` at the server.
2. On the server: `certbot --nginx -d management.pakadle.fun`
3. On the workstation: `git remote add production ssh://pakadle@<host>/srv/pakadle-management/repo.git`
4. `./deploy/ship.sh`

### Rolling back by hand

On the server:

```bash
cp /srv/pakadle-management/deploy/previous.env /srv/pakadle-management/deploy/current.env
sudo systemctl restart pakadle-management
```

### Data

The database is the single file `/srv/pakadle-management/data/pakadle-management.db`.

A timer backs it up every day at 19:00 UTC (4:00 AM in Japan) (`deploy/backup.sh`, installed as `pakadle-management-backup.timer`):
SQLite writes a consistent snapshot through the running container, the copy is checked, and it is kept compressed in
`/srv/pakadle-management/backups/nightly-*.db.gz` for 14 days. Install it once, as root on the server:

```bash
install -m 755 deploy/backup.sh /usr/local/bin/pakadle-management-backup
install -m 644 deploy/pakadle-management-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now pakadle-management-backup.timer
```

To restore one, stop the service, put the copy in place and start it again:

```bash
systemctl stop pakadle-management
gunzip -c /srv/pakadle-management/backups/nightly-<stamp>.db.gz > /srv/pakadle-management/data/pakadle-management.db
chown pakadle:pakadle /srv/pakadle-management/data/pakadle-management.db
systemctl start pakadle-management
```

Still back it up by hand before a deploy that changes the schema.
