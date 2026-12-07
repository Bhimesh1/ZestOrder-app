# Deploying ZestOrder

| | Address | Where it runs |
|---|---|---|
| **App** (this repo) | https://app-zestorder.bhimesh.de | IONOS VPS, Docker, using the VPS's shared Postgres and Caddy |
| **Landing page** ([`ZestOrder`](https://github.com/Bhimesh1/ZestOrder) repo) | https://zestorder.bhimesh.de | Render, free static site |

---

## How it runs

```mermaid
flowchart LR
    V[Visitor] -->|HTTPS| CF[Cloudflare DNS<br/>DNS only, no proxy]
    CF --> C
    subgraph VPS["IONOS VPS (Docker)"]
        C[Caddy<br/>ports 80 / 443<br/>automatic HTTPS] -->|zestorder-app:3000| A[ZestOrder app<br/>Next.js standalone]
        M[migrate<br/>runs once per deploy] --> P
        A --> P[(PostgreSQL 16<br/>one database per app<br/>no public port)]
        B[backup-all<br/>cron, 03:00] --> P
    end
    A -->|menu files| G[Google Gemini]
```

- **One request:** Cloudflare only answers the DNS lookup. The browser connects straight to **Caddy** on the VPS, which holds the HTTPS certificate (from Let's Encrypt, renewed automatically), compresses responses, allows uploads up to 25 MB, and forwards to the app container by its network name `zestorder-app`.
- **The app** is the Next.js standalone server from the [`Dockerfile`](../Dockerfile), running as a non-root user. It has no published port: only Caddy can reach it, over the Docker network `platform`.
- **The database** is the shared PostgreSQL 16 container. ZestOrder has its own database and its own database user (`zestorder`), which can't see other apps' data. Postgres has no published port either.
- **Each deploy** first runs the one-off **`migrate`** container (`prisma migrate deploy`). The new app container only starts once migrations have succeeded, so the app never runs against an older schema.
- **Secrets** live in `/opt/zestorder/.env.production` on the server (never in git): `DATABASE_URL`, `AUTH_SECRET`, `GEMINI_API_KEY`, `DOMAIN`.

### Releasing a change

1. Work on a branch, then merge it into `main` on GitHub.
2. On the server, pull and rebuild ([1.7](#17-deploy-an-update)):

   ```bash
   ssh <vps> 'cd /opt/zestorder && git pull && docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build'
   ```

3. Docker builds the new image while the old container keeps serving, runs the migrations, then swaps the app container. Expect a few seconds of downtime during the swap.

For a risky change, check it on a test copy first ([1.11](#111-test-copy-before-a-risky-release)).

---

## 1. The VPS: one shared Postgres and Caddy, many apps

The VPS is set up so more apps can run on it later. Shared services live in `/opt/platform` (from [`deploy/platform/`](../deploy/platform/)); each app lives in its own folder and brings only its own containers.

```
/opt/platform              shared, started once
  ├─ postgres              PostgreSQL 16. One database + user per app. No public port.
  ├─ caddy                 Ports 80/443. HTTPS for every site in sites/*.caddy
  ├─ sites/zestorder.caddy app-zestorder.bhimesh.de → zestorder-app:3000
  ├─ bin/new-app-db        creates a database + user for a new app
  └─ bin/backup-all        nightly backup of every database
/opt/zestorder             this repo
  ├─ migrate               runs once per deploy: applies database migrations, then stops
  └─ app                   the Next.js server, reachable by Caddy as "zestorder-app"
```

All containers share the Docker network `platform`. Postgres and the apps are only reachable through it, never from the internet.

### 1.1 DNS records (Cloudflare → bhimesh.de → DNS → Records)

| Type | Host name | Points to | For |
|---|---|---|---|
| A | `app-zestorder` | the VPS's IPv4 address, **DNS only** (grey cloud) | the app |
| CNAME | `zestorder` | `zestorder.onrender.com`, **DNS only** | the landing page |

Keep both on **DNS only**: Caddy and Render each get their own HTTPS certificate, which needs the requests to reach them directly.

The old address `partyorder.bhimesh.de` stays as a proxied CNAME, and a Cloudflare Redirect Rule (Rules → Redirect Rules) forwards it with a 301 to `https://zestorder.bhimesh.de`, keeping the path and query string.

### 1.2 Open the firewall

IONOS panel → **Servers & Cloud** → your VPS → **Network → Firewall policies**. Allow incoming **TCP 22, 80, 443** and **UDP 443**.

### 1.3 Prepare the server (once)

SSH in (`ssh root@YOUR_VPS_IP`), then:

```bash
# Docker + Compose
curl -fsSL https://get.docker.com | sh

# Building an app needs ~2 GB of memory. On a 1–2 GB VPS, add swap first:
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### 1.4 Start the shared platform (once)

Copy `deploy/platform/` from this repo to `/opt/platform` on the server, then:

```bash
cd /opt/platform
chmod 755 bin/*
umask 077; echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)" > .env   # Postgres admin password
docker compose up -d postgres
```

Start Caddy (`docker compose up -d`) once the first app is running.

### 1.5 ZestOrder: code, database and secrets

```bash
git clone https://github.com/Bhimesh1/app-ZestOrder.git /opt/zestorder
cd /opt/zestorder
cp .env.production.example .env.production
/opt/platform/bin/new-app-db zestorder >> .env.production   # adds DATABASE_URL
nano .env.production
```

Fill in:

- `DOMAIN`: `app-zestorder.bhimesh.de` (already filled in)
- `AUTH_SECRET`: `openssl rand -base64 32`
- `GEMINI_API_KEY`: your free key from https://aistudio.google.com/apikey

### 1.6 Start it

```bash
cd /opt/zestorder
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
cd /opt/platform && docker compose up -d   # Caddy, if not running yet
```

The first build takes a few minutes. Then:

```bash
docker ps                                                                              # platform-postgres, platform-caddy, zestorder-app "Up"
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f app       # app logs (Ctrl+C to stop watching)
```

Open https://app-zestorder.bhimesh.de and sign up.

### 1.7 Deploy an update

```bash
cd /opt/zestorder
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations run automatically before the new app starts.

### 1.8 Adding another app

Say the app is called `myapp`, runs on port 3000 and should live at `myapp.bhimesh.de`:

1. **DNS**: in Cloudflare, an A record `myapp` → the VPS's IP, **DNS only**.
2. **Database**: `mkdir -p /opt/myapp && /opt/platform/bin/new-app-db myapp >> /opt/myapp/.env.production`
3. **Compose**: in the app's own compose file, join the shared network and give the app a name Caddy can reach. No `ports:`, no database container:

   ```yaml
   services:
     app:
       build: .
       restart: unless-stopped
       environment:
         DATABASE_URL: ${DATABASE_URL}
       networks:
         platform:
           aliases: [myapp-app]
   networks:
     platform:
       external: true
   ```

4. **Caddy**: create `/opt/platform/sites/myapp.caddy`:

   ```
   myapp.bhimesh.de {
   	encode zstd gzip
   	reverse_proxy myapp-app:3000
   }
   ```

   then `cd /opt/platform && docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`. Caddy gets the certificate by itself.

Keep each Caddy alias unique across apps (`zestorder-app`, `myapp-app`, …).

### 1.9 Daily database backup

`/opt/platform/bin/backup-all` dumps every database (and the users) to `/opt/platform/backups`, readable by root only, and deletes files older than 14 days. It runs every night at 03:00:

```bash
(crontab -l 2>/dev/null; echo "0 3 * * * /opt/platform/bin/backup-all >> /var/log/platform-backup.log 2>&1") | crontab -
```

The backups are on the same server as the data. Copy them off the server now and then (or set up an off-server copy). The IONOS panel can also take whole-server snapshots.

To restore one app's database:

```bash
cd /opt/platform
docker compose exec -T postgres pg_restore -U postgres -d zestorder --clean --if-exists --no-owner --role=zestorder < backups/zestorder-2026-12-07.dump
```

### 1.10 Optional: bring over the data from the old Render database

On the old Render database's page, copy its **External Database URL**. Then, on the VPS:

```bash
cd /opt/platform
docker run --rm postgres:16-alpine pg_dump -Fc "PASTE_EXTERNAL_URL_HERE" > backups/from-render.dump
docker compose exec -T postgres pg_restore -U postgres -d zestorder --clean --if-exists --no-owner --role=zestorder < backups/from-render.dump
```

### 1.11 Test copy before a risky release

A throwaway copy of the app with its own empty database, next to the real one, reachable only through an SSH tunnel. Use it to try a change on the real server before releasing it.

**1. Copy the code you want to test** (from your machine, in the repo; `git add` the files you changed first):

```bash
git archive $(git write-tree) | ssh <vps> 'rm -rf /opt/zestorder-test && mkdir -p /opt/zestorder-test && tar -x -C /opt/zestorder-test'
```

**2. On the server, give it a database and a secret:**

```bash
cd /opt/zestorder-test
/opt/platform/bin/new-app-db zestorder_test > .env.test
echo "AUTH_SECRET=$(openssl rand -hex 32)" >> .env.test
```

**3. Create `/opt/zestorder-test/compose.test.yml`.** It is like the production file, but with its own project name, no Caddy alias, the AI switched off, and the app on a local-only port:

```yaml
name: zestorder-test
services:
  migrate:
    build: { context: ., target: deps }
    command: ["npx", "prisma", "migrate", "deploy"]
    environment:
      DATABASE_URL: ${DATABASE_URL}
    networks: [platform]
    restart: "no"
  app:
    build: .
    environment:
      DATABASE_URL: ${DATABASE_URL}
      AUTH_SECRET: ${AUTH_SECRET}
      NEXTAUTH_SECRET: ${AUTH_SECRET}
      NEXTAUTH_URL: http://localhost:3001
    ports: ["127.0.0.1:3001:3000"]
    depends_on:
      migrate: { condition: service_completed_successfully }
    networks: [platform]
networks:
  platform:
    external: true
```

**4. Start it, and open a tunnel from your machine:**

```bash
docker compose -f compose.test.yml --env-file .env.test up -d --build     # on the server
ssh -N -L 3001:127.0.0.1:3001 <vps>                                        # on your machine
```

Open http://localhost:3001 and sign up with a test account.

**5. Remove it afterwards:**

```bash
cd /opt/zestorder-test && docker compose -f compose.test.yml --env-file .env.test down --rmi local -v
cd /opt/platform && docker compose exec -T postgres psql -U postgres -c "DROP DATABASE IF EXISTS zestorder_test;" -c "DROP ROLE IF EXISTS zestorder_test;"
rm -rf /opt/zestorder-test
```

### 1.12 Logs and troubleshooting

```bash
cd /opt/zestorder
docker compose -f docker-compose.prod.yml --env-file .env.production ps              # is everything up?
docker compose -f docker-compose.prod.yml --env-file .env.production logs -f app     # app logs
docker compose -f docker-compose.prod.yml --env-file .env.production logs migrate    # last migration run
cd /opt/platform && docker compose logs -f caddy                                      # certificates, proxy errors
```

| Symptom | Where to look |
|---|---|
| Site doesn't load, certificate error | Caddy logs. Check the DNS record is **DNS only** and ports 80/443 are open (1.1, 1.2) |
| `502 Bad Gateway` | The app container is down or still starting: `ps` and the app logs |
| Deploy stops with the app not starting | The `migrate` logs: a migration failed, so the app was not started |
| Signed out after every deploy, or sign-in loops | `AUTH_SECRET` changed or is missing in `.env.production` |
| "AI reading isn't set up yet" | `GEMINI_API_KEY` is missing in `.env.production`. Add it and run `up -d` again |
| AI often busy | Free-tier limits. The app falls back to reading without AI; see [MENU_IMPORT.md](MENU_IMPORT.md) |
| Build killed, out of memory | Add swap (1.3) |

### 1.13 Rolling back

Code can be rolled back by checking out an earlier commit and rebuilding:

```bash
cd /opt/zestorder
git log --oneline -5
git checkout <good-commit>
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
git checkout main            # once the fix is merged, go back to following main
```

Migrations are **not** undone by this. If a release changed the database, restore the backup taken before it instead (1.9).

---

## 2. Landing page on Render (free static site)

1. Render dashboard → **New → Blueprint** → connect the `ZestOrder` landing-page repo, branch `main`.
2. Render reads `render.yaml` and creates a static site called **zestorder**, live at `https://zestorder.onrender.com` (or a similar name if that one is taken).
3. `render.yaml` already adds the custom domain `zestorder.bhimesh.de`. Add the CNAME from 1.1, then click **Verify** in the site's **Settings → Custom Domains**. Render then issues the HTTPS certificate.

Static sites on Render are free and don't go to sleep.

The landing page's Log in / Sign up links already point to https://app-zestorder.bhimesh.de.
