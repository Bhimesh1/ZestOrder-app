# Deploying ZestOrder

| | Address | Where it runs |
|---|---|---|
| **App** (this repo) | https://app-zestorder.bhimesh.de | IONOS VPS, Docker. Postgres runs on the same VPS, so the database costs nothing extra. |
| **Landing page** (`landing-page` repo) | https://zestorder.bhimesh.de | Render, free static site |

---

## 1. App on the IONOS VPS

What runs on the server (`docker-compose.prod.yml`):

| Container | What it does |
|---|---|
| `caddy` | Public entry on ports 80/443. Gets and renews the HTTPS certificate automatically. |
| `app` | The ZestOrder Next.js server. |
| `migrate` | Runs once per deploy: applies new database migrations, then stops. |
| `db` | PostgreSQL 16. Not reachable from the internet, only from `app`. |

### 1.1 DNS records (IONOS → Domains & SSL → bhimesh.de → DNS)

| Type | Host name | Points to | For |
|---|---|---|---|
| A | `app-zestorder` | the VPS's IPv4 address | the app |
| CNAME | `zestorder` | `zestorder.onrender.com` (the address Render shows for the site) | the landing page |

Changes usually work within minutes, sometimes up to an hour.

### 1.2 Open the firewall

IONOS panel → **Servers & Cloud** → your VPS → **Network → Firewall policies**. Allow incoming **TCP 22, 80, 443** and **UDP 443**.

### 1.3 Prepare the server (once)

SSH in (`ssh root@YOUR_VPS_IP`), then:

```bash
# Docker + Compose
curl -fsSL https://get.docker.com | sh

# Building the app needs ~2 GB of memory. On a 1–2 GB VPS, add swap first:
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### 1.4 Get the code and set the secrets

```bash
git clone https://github.com/Bhimesh1/menurelay.git /opt/zestorder
cd /opt/zestorder
git checkout rename/zestorder        # or main, once merged

cp .env.production.example .env.production
nano .env.production
```

Fill in:

- `DOMAIN`: `app-zestorder.bhimesh.de` (already filled in)
- `POSTGRES_PASSWORD` and `AUTH_SECRET`: run `openssl rand -base64 32` twice and paste one result into each
- `GEMINI_API_KEY`: your free key from https://aistudio.google.com/apikey

### 1.5 Start it

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

The first build takes a few minutes. Then:

```bash
docker compose -f docker-compose.prod.yml ps          # app, db, caddy "running"; migrate "exited (0)"
docker compose -f docker-compose.prod.yml logs -f app # app logs (Ctrl+C to stop watching)
```

Open https://app-zestorder.bhimesh.de and sign up.

### 1.6 Deploy an update

```bash
cd /opt/zestorder
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations run automatically before the new app starts.

### 1.7 Daily database backup

```bash
crontab -e
```

Add this line. It takes a backup at 03:00 every night and keeps 14 days of them in `/opt/zestorder/backups`:

```cron
0 3 * * * cd /opt/zestorder && docker compose -f docker-compose.prod.yml exec -T db pg_dump -U zestorder -Fc zestorder > backups/zestorder-$(date +\%F).dump && find backups -name '*.dump' -mtime +14 -delete
```

Copy a backup off the server now and then. The IONOS panel can also take whole-server snapshots.

To restore a backup:

```bash
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U zestorder -d zestorder --clean --if-exists < backups/zestorder-2026-12-07.dump
```

### 1.8 Optional: bring over the data from the old Render database

On the old Render database's page, copy its **External Database URL**. Then, on the VPS:

```bash
docker run --rm postgres:16-alpine pg_dump -Fc "PASTE_EXTERNAL_URL_HERE" > backups/from-render.dump
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U zestorder -d zestorder --clean --if-exists --no-owner < backups/from-render.dump
```

---

## 2. Landing page on Render (free static site)

1. Render dashboard → **New → Blueprint** → connect the `menurelay-landing-page` repo, branch `rename/zestorder` (or `main` once merged).
2. Render reads `render.yaml` and creates a static site called **zestorder**, live at `https://zestorder.onrender.com` (or a similar name if that one is taken).
3. `render.yaml` already adds the custom domain `zestorder.bhimesh.de`. Add the CNAME from 1.1, then click **Verify** in the site's **Settings → Custom Domains**. Render then issues the HTTPS certificate.

Static sites on Render are free and don't go to sleep.

The landing page's Log in / Sign up links already point to https://app-zestorder.bhimesh.de.
