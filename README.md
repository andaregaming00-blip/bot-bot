# Pulse Studio Bot v2

Order pipeline, plugin shop, tickets, reviews, portfolio, giveaways, announcements and automatic backups in one bot.

## 1. Create the bot (Discord Developer Portal)
1. https://discord.com/developers/applications > New Application > name it Pulse Studio.
2. Upload `pulse_studio_avatar.png` as the App Icon and as the bot avatar.
3. Bot tab: Reset Token and copy it. Turn on **Server Members Intent**.
4. General Information: copy the Application ID (this is CLIENT_ID).
5. Invite the bot (replace YOUR_CLIENT_ID):
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot%20applications.commands&permissions=268684304
6. In Server Settings > Roles, drag the bot's role ABOVE the Customer and Member roles, or it cannot hand them out.

## 2. Configure
Copy `.env.example` to `.env` and fill it in (turn on Developer Mode in Discord to copy IDs).
Only DISCORD_TOKEN, CLIENT_ID, GUILD_ID, STAFF_ROLE_ID and TICKET_CATEGORY_ID are essential. The rest unlock features:

| Setting | What it enables |
|---|---|
| CUSTOMER_ROLE_ID | Buyers get this role after delivery. It is also pinged for plugin updates. |
| REVIEWS_CHANNEL_ID | Reviews are posted here. |
| UPDATES_CHANNEL_ID | Plugin update announcements go here. |
| BACKUP_CHANNEL_ID | Private channel that gets an automatic backup every 12 hours. |
| TRANSCRIPT_CHANNEL_ID | Private channel that gets a transcript of every closed ticket. |
| AUTO_ROLE_ID | Role given to every new member. You can also set it with `/autorole set`. |

**Edit `src/content.js`** before going live: payment instructions, FAQ answers and pricing lines. They are placeholders until you change them.

## 3. Run
```
npm install
npm start
```
The bot registers its slash commands by itself every time it starts. Watch the console: it prints
`Registered 27 slash commands` when it works, or tells you exactly what is wrong (wrong server ID, bot not invited).

## 4. Set up the server (once)
1. In your tickets channel: `/ticket-panel`
2. In your shop channel: `/shop-post` (this panel updates itself when you change the shop)
3. Add plugins: `/shop-add name:... price:15 description:... buy_url:... category:... version:1.0.0 delivery_url:...`
4. Add past work: `/portfolio-add`
5. Optional: Server Settings > Integrations > your bot, to limit the staff commands to your staff role.

## How an order works
1. Customer opens a ticket and fills in a short brief (what, version/software, budget/deadline).
2. Staff run `/quote price:40 description:...` in the ticket. The customer sees Accept / Decline buttons.
3. On accept, payment instructions are posted. After you receive payment: `/order-status` > In progress.
4. Move it along with `/order-status` (In review, etc.). The customer is pinged in the ticket and sent a DM each time.
5. `/deliver user:@customer file:... order_id:1` sends the file by DM (or into the ticket if their DMs are closed), marks the order delivered and gives the Customer role.
6. The customer gets a Leave a review button. Reviews are posted in your reviews channel.

Selling a ready-made plugin? After payment: `/deliver user:@customer product:BossPlus`. It sends the saved delivery link or your attached file, logs the sale and asks for a review.

## Commands
Everyone: /shop /orders /portfolio /reviews /pricing /faq /help
Staff: /quote /order-status /deliver /ticket-add /ticket-remove /stats
Staff also: /sneakpeek
Admins: /website-sync /autorole /ticket-panel /shop-post /shop-add /shop-remove /shop-sale /shop-update /portfolio-add /portfolio-remove /giveaway-start /giveaway-end /giveaway-reroll /announce /backup /restore

## Protect your data
Orders, reviews and the shop live in `data/data.json`. Some free hosts wipe files on restart.
- Set BACKUP_CHANNEL_ID and the bot posts a backup file every 12 hours and 30 seconds after each start.
- To recover on a new or wiped host: download the latest backup file from that channel and run `/restore file:<backup>`.

## Notes
- Image links for shop items and portfolio must be permanent (for example Imgur). Discord upload links expire.
- Never share your bot token. If it leaks, reset it in the Developer Portal.
- Revenue in `/stats` counts delivered orders and sales logged with `/deliver`. It is not connected to your payment processor.

## Website sync
Connects the bot to your Pulse Studio website (React + Express + Firebase project).

What syncs:
- **Website order -> Discord:** the order posts into your private orders channel (through the website's webhook). The bot imports it with its PS-XXXX reference and, if the customer is already in your server, opens their ticket with the brief filled in. If they are not in the server yet, the ticket opens when they join.
- **Discord -> website:** `/quote`, `/order-status` and `/sneakpeek` show up in the customer's order timeline on the website.
- **Website admin panel -> Discord:** status changes made in the studio panel update the order and ping the customer in their ticket.
- **Shop -> website:** your `/shop-add` plugins appear in the website catalog (with price and Buy link). Reviews appear in a Reviews section.
- **Portfolio, announcements, giveaways, stats -> website:** `/portfolio-add`, `/announce` and running `/giveaway-start` giveaways show on the site (giveaways with a live countdown and an Enter in Discord link), along with delivered orders, plugin and review counts.

Setup:
1. Discord Developer Portal > Bot: turn on **Message Content Intent** (next to Server Members Intent).
2. Make a private staff channel for website orders. Create a webhook in it and paste that webhook URL into the website's `DISCORD_WEBHOOK_URL`.
3. Pick a long random password. Set it as `DISCORD_BOT_SECRET` on BOTH the website and the bot.
4. In the bot settings fill in `WEBSITE_URL`, `DISCORD_BOT_SECRET`, `WEB_ORDERS_CHANNEL_ID` and `DISCORD_INVITE_URL`.
5. Restart the bot, then run `/website-sync` in Discord. It reports whether the website accepted the shop and reviews.

Notes:
- The website's own database order record (status shown at the top of the order card) is not changed by the bot. The Discord updates appear in the order timeline.
- The website keeps pushed data in files on its server. If your website host wipes its disk, run `/website-sync` (the bot also resends every 6 hours).
