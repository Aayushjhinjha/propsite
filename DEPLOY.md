# PropSite: setup aur live karne ka guide

## Kya hai
- **Super Admin (aap):** client banana, domain jodna, plan, expiry, website chalu/band, password reset.
- **Client panel:** listings aur photos, Sold/Rented mark karna, leads, template/rang/content, AI likhai.
- **Public website:** Plot/Land, Building (Sale), Flat (Sale), Flat Rent, Building Rent, PG Rent, aur alag Sold/Rented page. Enquiry form aur WhatsApp button.
- 3 templates: Modern, Classic Builder, Luxury Dark.

## Apne computer par chalana (Node 22.13 ya naya)
    npm install
    npm run seed      # demo data; super admin aur demo client ke password terminal mein dikhenge
    npm start
- Login: http://localhost:3001/login (super admin email: admin@example.com)
- Demo website: http://localhost:3001/site/demo/
- Local testing mein .env mein `NODE_ENV=production` mat rakhein, warna HTTP par login nahi tikega.
- `npm test` se tests chalte hain.

## Server (VPS) par live karna
1. Ubuntu VPS lein. Node 22 aur Caddy install karein.
2. Code `/opt/propsite` mein rakhein, `npm install --omit=dev` chalayein.
3. `.env.example` ko `.env` banakar apni values bharein. Super password zaroor badlein.
4. `useradd -r propsite && chown -R propsite /opt/propsite`
5. `propsite.service` ko `/etc/systemd/system/` mein copy karein, phir `systemctl enable --now propsite`.
6. `Caddyfile` ko `/etc/caddy/Caddyfile` mein rakhein, `systemctl reload caddy`.
7. Firewall mein sirf 22, 80, 443 kholein. Port 3001 bahar se band rahe.

## Client ko uske naam ke domain par website dena
1. Client ka domain khareedein (ya wo khud khareede), jaise `sharmabuilders.com`.
2. Domain DNS mein: `A` record `@` -> server IP, aur `A` record `www` -> server IP.
3. Super Admin > client > Domain mein `sharmabuilders.com` likhkar Save.
4. Pehli baar kholne par SSL apne aap banega.

Free subdomain ke liye DNS mein `*.sites.yourcompany.com` ko server IP par point karein.
Apne panel domain (`ADMIN_HOST`) ka bhi A record banayein.

## AI
`.env` mein `ANTHROPIC_API_KEY` daalein (paid API, kharcha aapka). Key na ho to simple built-in text banta hai.
`AI_DAILY_LIMIT` har client ki roz ki limit hai.

## Backup
Poora data `data/` folder mein hai. Roz backup lein (app band karke copy karna sabse safe).

## Abhi isme nahi hai (agla version)
Online payment (Razorpay), AI chatbot, chat se editing, drag-and-drop builder, team members, SMS/WhatsApp lead alert, SEO sitemap.
Login aur rate limit memory mein ek server ke hisaab se hain. Bade scale par PostgreSQL aur cloud storage lagana hoga.
Client ke data aur leads ke liye privacy policy aur RERA niyam apne hisaab se check karein.

## Lead alert: WhatsApp (Meta Cloud API)
Naye enquiry par builder ke WhatsApp par message. Ye Meta ka official tareeka hai.
1. developers.facebook.com par app banayein aur **WhatsApp** product jodein, ek business number lagayein.
2. **Message template** banayein: naam `new_lead`, category **Utility**, body: `Nayi enquiry: {{1}}, mobile {{2}}, property {{3}}.` Meta ki manzoori aane mein kuch ghante se kuch din lag sakte hain.
3. Permanent access token aur Phone Number ID `.env` ke `WA_TOKEN` aur `WA_PHONE_ID` mein daalein.
4. Client panel > Website Design mein **Lead alert WhatsApp number** bharein (91 ke saath).
Dhyan: business ki taraf se bheje template messages par Meta paise leta hai (price Meta ki site par dekhein). Bina setup ke bhi leads page par har lead ke saath **WhatsApp karein** button chalta hai.
