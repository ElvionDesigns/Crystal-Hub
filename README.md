# Crystal Hub

A Discord-only digital marketplace bot for ZIP files, images and text products. Products are paid for with Roblox Gamepasses and delivered through Discord DMs after ownership verification.

## Requirements
- Node.js 20.11+
- Discord application/bot with Server Members Intent enabled
- MongoDB connection string
- Roblox Gamepass IDs
- Dock configured to assign a verification role after a member links/verifies their Roblox account

## Setup
1. Create a Discord application and bot in the Discord Developer Portal.
2. Invite it with `bot` and `applications.commands` scopes. Grant View Channels, Send Messages, Embed Links, Attach Files and Read Message History.
3. Copy `.env.example` to `.env` and fill in the values.
4. In Dock, configure the role that is assigned after successful Roblox verification. Put that role ID in `DOCK_VERIFIED_ROLE_ID` only if you use the same role for all servers; otherwise select the role separately with `/setup`.
5. Run `npm install`.
6. Run `npm run deploy` to register slash commands.
7. Run `npm start`.

## Commands
- `/setup store_channel log_channel verified_role`
- `/product-create name type description gamepass_id price file text`
- `/products`
- `/purchase product_id`
- `/claim product_id roblox_username`
- `/my-purchases`

## Dock verification note
This version uses the verified Discord role assigned by Dock as the gate for marketplace actions. The claim command also asks for a Roblox username and checks Gamepass ownership against Roblox. For a stronger account-binding guarantee, add Dock's supported API/webhook integration to map the verified Discord member to their exact Roblox user ID. Do not treat a user-entered Roblox username alone as proof of account linkage. Dock API endpoints and authentication are intentionally not guessed; configure that adapter from Dock's current developer documentation.

## Roblox payment note
Roblox Gamepasses are the payment instrument. The bot checks the pass listing and price when a product is created, then checks whether the claiming Roblox account owns the pass. Roblox ownership can take time to update. A successful ownership check is not a payment webhook and cannot independently prove which Discord user initiated the purchase. Use a unique Gamepass per product and ensure the pass is owned by the store's Roblox experience/group as required by Roblox.

## Security and operational notes
- Keep bot tokens, MongoDB credentials and Dock secrets in environment variables.
- Never commit `.env`.
- Product files are delivered using Discord's attachment URL; keep files hosted in a stable location if you need long-term delivery guarantees.
- Configure the bot's role hierarchy and channel permissions carefully.
- Test with a private server and low-value test Gamepass before selling access to customers.

## Railway
Create a Railway service from this repository, set the environment variables, and deploy. Set the start command to `npm start`. Run `npm run deploy` once after adding or changing slash commands.
