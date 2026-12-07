# Deploying ZestOrder

| | Address | Where it runs |
|---|---|---|
| **App** (this repo) | https://app-zestorder.bhimesh.de | IONOS VPS, Docker, using the VPS's shared Postgres and Caddy |
| **Landing page** (`landing-page` repo) | https://zestorder.bhimesh.de | Render, free static site |

---

## 1. The VPS: one shared Postgres and Caddy, many apps

The VPS is set up so more apps can run on it later. Shared services live in `/opt/platform` (from [`deploy/platform/`](deploy/platform/)); each app lives in its own folder and brings only its own containers.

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

---

## 2. Landing page on Render (free static site)

1. Render dashboard → **New → Blueprint** → connect the `ZestOrder` landing-page repo, branch `main`.
2. Render reads `render.yaml` and creates a static site called **zestorder**, live at `https://zestorder.onrender.com` (or a similar name if that one is taken).
3. `render.yaml` already adds the custom domain `zestorder.bhimesh.de`. Add the CNAME from 1.1, then click **Verify** in the site's **Settings → Custom Domains**. Render then issues the HTTPS certificate.

Static sites on Render are free and don't go to sleep.

The landing page's Log in / Sign up links already point to https://app-zestorder.bhimesh.de.
