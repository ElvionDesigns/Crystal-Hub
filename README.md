# Crystal Hub Ultimate (v2.0)

Crystal Hub is a Discord-only digital marketplace for Roblox Gamepass products. It manages listings, creates pending orders, checks Roblox Gamepass ownership, delivers digital files/text by DM, and records sales in MongoDB.

## Included in this upgrade
### Storefront
- Create ZIP, image and text products.
- Product categories, descriptions and stock limits.
- Roblox Gamepass ID and exact live price validation when creating products.
- Optional HTTPS information button.
- Publish each product as its own post in the configured Discord forum.
- Publish active products as individual posts in the configured store forum.
- Browse products or filter by category.

### Orders and delivery
- Purchase instructions with a direct Roblox Gamepass button.
- Dock verified-role gate before starting or claiming an order.
- Pending order records; claims must match a recent order created by /purchase.
- Roblox username lookup and Gamepass ownership check.
- Pending-to-verifying order lock to prevent simultaneous claims.
- Completed order history and duplicate-delivery prevention.
- Automatic ZIP/image/text DM delivery.
- Staff-only re-delivery for completed orders.
- Failure reasons and claim attempt tracking.

### Staff tools and analytics
- Product enable/disable and safe soft-delete.
- Customer order lookup.
- Completed order and revenue analytics.
- Top-selling product report.
- Configurable storefront, verification role and log channel.
- Transaction and product creation logs.

## Requirements
- Node.js 20.11 or newer
- Discord bot with Guilds and GuildMembers intents
- MongoDB database
- Roblox Gamepass IDs
- Dock configured to assign a verification role after a member links/verifies a Roblox account

## Installation
1. Create a Discord application and bot in the Discord Developer Portal.
2. Invite it with the bot and applications.commands scopes.
3. Grant View Channels, Send Messages, Embed Links, Attach Files and Read Message History permissions.
4. Enable the Server Members intent in the Discord Developer Portal.
5. Copy .env.example to .env and fill in the required secrets.
6. Run npm install.
7. Run npm run check to check JavaScript syntax.
8. Run npm run deploy to register slash commands.
9. Run npm start.

## Commands
| Command | Purpose |
|---|---|
| /setup | Configure store forum, Dock verified role and logs |
| /product-create | Create a ZIP, image or text product |
| /product-toggle | Enable or hide a product |
| /product-delete | Soft-delete a listing without deleting order history |
| /products | Browse products; optional category filter |
| /storefront-publish | Publish active products as forum posts |
| /purchase | Start a pending order and show the Gamepass link |
| /claim | Check ownership and deliver a recent pending order |
| /my-purchases | View completed purchases |
| /stats | View sales and revenue analytics |
| /order-search | Look up a customer's orders |
| /redeliver | Re-send a completed order to its customer |

## Important Roblox and Dock limitations
**A verified Discord role is not, by itself, proof that the Roblox username entered into /claim belongs to that Discord member.** This version checks that the member has the Dock-assigned role and then checks Gamepass ownership for the username they enter. It does not yet call a Dock account-link API because the exact Dock API contract and credentials must be supplied from Dock's current developer documentation. Do not advertise this as cryptographic account binding.

Roblox Gamepass ownership checks confirm that the entered Roblox account owns the pass. They do not provide a payment webhook identifying the Discord buyer. For stronger buyer attribution, connect a supported Dock account-link lookup and/or a trusted Roblox purchase receipt integration before using this for high-value sales.

The product's Gamepass price must match the listed price. Roblox ownership may take a short time to update after purchase. Roblox API rate limits and outages can temporarily prevent claims.

## File delivery notes
Discord attachment URLs may expire or become inaccessible. For production sales, store delivery files in durable private object storage (for example, S3-compatible storage) and save stable object keys/URLs in MongoDB. This version retains the existing Discord attachment URL delivery approach; re-upload files if old links stop working.

## Security and production checklist
- Keep .env out of Git; never share bot tokens or database credentials.
- Use a private test server and a low-value test Gamepass first.
- Use a separate Gamepass per product.
- Restrict Manage Server commands to trusted staff.
- Back up MongoDB regularly.
- Set up persistent file storage before relying on long-term automated file delivery.
- Do not promise automatic refunds: Roblox Gamepass purchases and reversals are controlled by Roblox.

## Railway
Deploy this repository as a Railway Node.js service, add DISCORD_TOKEN, DISCORD_CLIENT_ID, MONGODB_URI and optional BRAND_NAME environment variables, and use npm start as the start command. Run npm run deploy whenever slash commands change.