# Deploying the JKUAT Campus Map

Recommended: one Linux server (Ubuntu LTS), PostgreSQL with PostGIS, Python 3.12+, Node 22+, and Caddy for HTTPS.
The browser only ever talks to Next.js. Next.js forwards /api requests to FastAPI on localhost.

## 1. Server preparation

- Create an unprivileged user, for example `campusmap`, and clone the repository to `/srv/jkuat-map`.
- Install PostgreSQL and the PostGIS package for your PostgreSQL version.
- Open only ports 80 and 443 (and SSH) in the firewall. PostgreSQL, FastAPI (8000) and Next.js (3000) must stay on localhost.

## 2. Database

```
sudo -u postgres psql -c "CREATE DATABASE jkuat_map;"
sudo -u postgres psql -d jkuat_map -c "CREATE EXTENSION postgis; CREATE EXTENSION pg_trgm;"
```

Use a dedicated database password, not the default postgres one.

## 3. Backend

```
cd /srv/jkuat-map/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Fill in `.env`:

- `DATABASE_URL` with the real password.
- `SECRET_KEY`: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
- `ENCRYPTION_KEY`: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
- `COOKIE_SECURE=true` and `CORS_ORIGINS` set to the public https address.

Then:

```
.venv/bin/alembic upgrade head
.venv/bin/python -m app.scripts.seed_categories
.venv/bin/python -m app.scripts.create_admin you@jkuat.ac.ke
```

Keep both keys safe. Changing `SECRET_KEY` signs everyone out. Changing `ENCRYPTION_KEY` makes the stored SMTP password unreadable, so enter it again in Email settings.

## 4. Frontend

Set the API address before building, because Next.js bakes the proxy rule in at build time.

```
cd /srv/jkuat-map/frontend
cp .env.example .env.production
npm ci
npm run build
```

## 5. Services (systemd)

`/etc/systemd/system/campusmap-api.service`

```
[Unit]
Description=JKUAT Campus Map API
After=network.target postgresql.service

[Service]
User=campusmap
WorkingDirectory=/srv/jkuat-map/backend
ExecStart=/srv/jkuat-map/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips 127.0.0.1
Restart=always

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/campusmap-web.service`

```
[Unit]
Description=JKUAT Campus Map web
After=network.target

[Service]
User=campusmap
WorkingDirectory=/srv/jkuat-map/frontend
ExecStart=/usr/bin/npm run start -- --hostname 127.0.0.1 --port 3000
Restart=always

[Install]
WantedBy=multi-user.target
```

```
sudo systemctl daemon-reload
sudo systemctl enable --now campusmap-api campusmap-web
```

`--proxy-headers --forwarded-allow-ips 127.0.0.1` makes the audit log record each visitor's real IP address instead of the proxy's.

## 6. HTTPS with Caddy

`/etc/caddy/Caddyfile`

```
campus.example.ac.ke {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Caddy obtains and renews the certificate automatically. Point the domain's DNS record at the server first. Live location in phones only works over HTTPS.

## 7. Backups

Nightly database dump and a copy of the uploaded reference map:

```
0 2 * * * pg_dump -U postgres -Fc jkuat_map > /backups/jkuat_map_$(date +\%F).dump
5 2 * * * rsync -a /srv/jkuat-map/backend/media/ /backups/media/
```

- Keep at least 14 days and copy them off the server.
- Test a restore into a scratch database every quarter: `createdb scratch && pg_restore -d scratch file.dump`.

## 8. Upgrading

```
cd /srv/jkuat-map && git pull
cd backend && .venv/bin/pip install -r requirements.txt && .venv/bin/alembic upgrade head
cd ../frontend && npm ci && npm run build
sudo systemctl restart campusmap-api campusmap-web
```

Run `python -m pytest -q` in `backend` and `npm run build` before deploying.

## 9. Security checklist

- HTTPS only; `COOKIE_SECURE=true`.
- Strong unique passwords; every admin has their own account; use Admin, not Super admin, for everyday editors.
- PostgreSQL listens on localhost only.
- Audit retention set in Admin, Data retention. IP addresses are personal data under the Kenya Data Protection Act, so mention this in your privacy notice. Visitors' GPS positions never leave their phones.
- Email stays off until a test message succeeds in Email settings.

## 10. Troubleshooting

- Blank map: open `/api/v1/public/map`. A 404 means nothing has been published yet.
- 403 on login or saving: the address in the browser must be in `CORS_ORIGINS`.
- Everyone's IP shows as 127.0.0.1: the `--proxy-headers` flags are missing.
- Location says "outside the campus": calibrate again in Admin, GPS calibration, then publish.
- Check `journalctl -u campusmap-api -f` for errors.