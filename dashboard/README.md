# Crystal Hub Dashboard

Vault-inspired control panel for the Crystal Hub Discord marketplace bot. It runs as a separate Railway web service and reads/writes the bot's existing MongoDB collections.

## Railway deployment
1. Push this repository to GitHub.
2. In Railway, create a new service from this repository.
3. Set the service Root Directory to `/dashboard`.
4. Add a Railway Volume to this dashboard service, mounted at `/app/storage`. This stores product delivery files persistently.
5. Generate a public domain for the dashboard.
6. Add the environment variables below.
7. Deploy. Railway runs `npm start` automatically.

## Required environment variables
- `MONGODB_URI`: use the same MongoDB connection string as the Crystal Hub bot.
- `DISCORD_CLIENT_ID`: your Discord application client ID.
- `DISCORD_CLIENT_SECRET`: Discord OAuth2 client secret.
- `DISCORD_TOKEN`: reuse the existing Crystal Hub bot token (required only for the Publish to Discord button). The dashboard also accepts `DISCORD_BOT_TOKEN` if you prefer a separate variable name.
- `DISCORD_REDIRECT_URI`: `https://YOUR-DOMAIN/auth/callback`.
- `DASHBOARD_GUILD_ID`: Discord server ID to manage.
- `SESSION_SECRET`: long random secret (32+ characters).
- `NODE_ENV`: `production`.

Recommended:
- `UPLOAD_DIR`: `/app/storage` (must match the Railway Volume mount path).
- `PUBLIC_BASE_URL`: your public dashboard URL, e.g. `https://crystal-hub.up.railway.app`. No trailing slash.

## Discord OAuth2
In Discord Developer Portal → your application → OAuth2, add the exact redirect URL:
`https://YOUR-DOMAIN/auth/callback`
The dashboard requests identify and guilds scopes. The signed-in user must have Manage Server or Administrator permission in the configured server.

## Dashboard features
- Overview with all-time and selectable-period KPIs, revenue chart, order statuses, top products and recent orders.
- Analytics for 7, 30, 90 or 365 days, product performance and repeat customers.
- Product creation, editing, featuring, activation, hiding and removal.
- Publish active product listings directly into the configured Discord store channel.
- ZIP/image file uploads (24 MB max) stored on the dashboard Railway Volume.
- Order history and status filters.
- Customer purchase totals and Roblox usernames.
- Customer reviews and dashboard activity log.
- Storefront, Discord channel/role, delivery message and maintenance settings.
- Discord OAuth2 login and permission checks.

## Product files
The product editor accepts direct ZIP/image uploads to `/api/uploads` or an existing HTTPS file URL. Attach the Railway Volume to this dashboard service so uploads survive deploys. The bot receives the public file URL and sends the file to customers through Discord DMs.

## Important
- The dashboard uses the bot's existing `guilds`, `products`, and `purchases` collections; do not create a second marketplace database.
- Removing a product hides it from the live catalogue. Historical purchase records remain intact.
- Orders are read-only in the dashboard so staff cannot accidentally mark an unverified Gamepass purchase as paid or delivered.
- Revenue is shown in Robux, not converted to GBP.
- Keep MongoDB, Discord client secret and session secret private.
