# PropSite: setup and deployment guide

## Run on your computer (Node 22.13 or newer)
```
npm install
npm run seed      # demo data; the generated passwords are printed in the terminal
npm start
```
- Login: http://localhost:3001/login
- Demo website: http://localhost:3001/site/demo/
- For local testing do not set `NODE_ENV=production` in `.env`, otherwise login cookies will not work over plain HTTP.
- `npm test` runs the tests.

## Put it on a server (VPS)
1. Get an Ubuntu VPS. Install Node 22 and Caddy.
2. Put the code in `/opt/propsite` and run `npm install --omit=dev`.
3. Copy `.env.example` to `.env` and fill in your values. Change the super admin password.
4. `useradd -r propsite && chown -R propsite /opt/propsite`
5. Copy `propsite.service` to `/etc/systemd/system/`, then `systemctl enable --now propsite`.
6. Put the `Caddyfile` at `/etc/caddy/Caddyfile` and run `systemctl reload caddy`.
7. Open only ports 22, 80 and 443 in the firewall. Keep port 3001 closed to the outside.

## Give a client a website on their own domain
1. The client buys a domain, for example `sharmabuilders.com`.
2. In the domain's DNS add an `A` record for `@` and one for `www`, both pointing to your server IP.
3. In Super Admin, open the client, enter the domain and save.
4. HTTPS is issued automatically the first time the site is opened.

For free subdomains, point `*.sites.yourcompany.com` to the server IP. Also add an `A` record for your panel domain (`ADMIN_HOST`).

## AI writing
Set `ANTHROPIC_API_KEY` in `.env` (paid API, billed to you). Without a key a simple built-in text is used. `AI_DAILY_LIMIT` is the per-client daily limit.

## Lead alerts
**Email.** Fill in the `SMTP_*` values in `.env` (for Gmail, turn on 2-Step Verification and create an App Password). Each client then enters a **Lead alert email** under Website Design.

**WhatsApp (Meta Cloud API).**
1. Create an app at developers.facebook.com, add the **WhatsApp** product and connect a business number.
2. Create a **message template** named `new_lead`, category **Utility**, body: `New enquiry: {{1}}, mobile {{2}}, property {{3}}.` Approval can take hours to days.
3. Put the permanent access token and Phone Number ID in `WA_TOKEN` and `WA_PHONE_ID`.
4. Each client enters a **Lead alert WhatsApp number** (with country code) under Website Design.

Meta charges for template messages sent by a business (see Meta's pricing page). Without any setup, the Leads page still has a **WhatsApp** button next to every lead that opens a ready-to-send message.

## Backup
All data is in the `data/` folder. Back it up daily (copying while the app is stopped is safest).

## Not built yet
Online payments (Razorpay), AI chatbot, chat-based editing, drag-and-drop builder, team members, sitemap and SEO.
Login sessions and rate limits live in one server's memory and database. For large scale you would move to PostgreSQL and cloud file storage.
Check privacy and RERA rules for client data and leads for your own situation.
