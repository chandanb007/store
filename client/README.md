# Store – client

The shop and admin panel (React, Vite, Tailwind).

1. `npm install`
2. Copy `.env.example` to `.env` and set `VITE_API_URL` to the server's address.
3. `npm run dev` opens the store at http://localhost:3000 (this computer only).

`npm run build` writes the site to `dist/`. There are two ways to put it online:

- **The API server serves it (recommended).** Set `SERVE_STORE=TRUE` and `STORE_URL` in the server's `.env`. Every page then arrives with its own title, description, photo and product details, which Google, WhatsApp and Facebook need. Removed pages answer "not found" and renamed ones lead to their new address. Let nginx or a CDN in front of it handle HTTPS and compression.
- **Another web server serves it.** Send the security headers listed in `vite.config.ts`, answer unknown addresses with `index.html`, and pass `/robots.txt` and `/sitemap.xml` on to the API server. Google still works, since it runs the page's scripts. Link previews on WhatsApp and Facebook show no product details.
