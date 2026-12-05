# PropSite

A multi-tenant website builder for real estate agents and builders. One server hosts many client websites, each on its own domain, all managed by a super admin.

![Demo client website](docs/website.png)

## Features
- **Super admin:** create clients, assign domains, set plans and expiry, enable or disable sites, reset passwords
- **Client panel:** property listings with photos, sold/rented tracking, lead management, themes and branding
- **Public sites:** six categories (plot, building sale, flat sale, flat rent, building rent, PG), a sold/rented showcase, search, enquiry form
- **AI writing (optional):** property descriptions and website copy through the Anthropic API, with a template fallback when no key is set

## Tech stack
Node.js 22, Express 5, SQLite (`node:sqlite`), server-rendered HTML and CSS, Multer, Node test runner, Caddy for on-demand HTTPS

## How it works
- The request's hostname selects the tenant (custom domain or subdomain)
- Client panel queries are scoped to the logged-in tenant
- Passwords are hashed with scrypt; session tokens are stored hashed; panel forms are CSRF-protected
- Uploads are checked by file signature, not by file name

## Run locally
```
npm install
npm run seed
npm start
```
Open http://localhost:3001/login. The seed command prints the generated passwords. The demo site is at http://localhost:3001/site/demo/

## Tests
```
npm test
```

## Deployment
See [DEPLOY.md](DEPLOY.md) (Hinglish).

## Not built yet
Online payments, AI chatbot, drag-and-drop editing, lead notifications.

![Super admin dashboard](docs/super-admin.png)
