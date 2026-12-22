# Crystal Hub Dashboard

A separate Railway web service for the Crystal Hub Discord marketplace bot. It reads and manages the same MongoDB collections as the bot.

## Deploy on Railway
1. Push this repository to GitHub.
2. In Railway, create a new service from this same GitHub repository.
3. Set the service's **Root Directory** to `/dashboard`.
4. Railway will install dependencies and run `npm start` automatically.
5. Add the environment variables from `.env.example`.
6. Use the same `MONGODB_URI` as your bot service. Do not expose it in frontend code.
7. Generate a Railway public domain.

## Discord OAuth setup
In Discord Developer Portal → your application → OAuth2, add this exact redirect URL:
`https://YOUR-RAILWAY-DOMAIN/auth/callback`
Copy the Client ID and Client Secret into Railway variables. Set `DASHBOARD_GUILD_ID` to the server ID the dashboard should manage. Users must have Manage Server or Administrator permission in that server.

## Features
- Discord OAuth2 sign-in and server permission check
- Revenue, order, customer and product overview
- Seven-day revenue chart and best-selling products
- Product list with enable/disable and featured controls
- Order history with status filtering
- Store presentation and maintenance-mode settings
- Session storage in MongoDB; no dashboard password stored

## Notes
- This dashboard uses the existing `guilds`, `products`, and `purchases` collections.
- Analytics are based on completed orders and their stored Robux amounts. Robux is not converted to GBP.
- Product creation and file uploads remain in the bot's existing slash-command workflow for now.
- Keep the Discord client secret, session secret and MongoDB URI private.
