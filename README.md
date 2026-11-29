# ROOF — concept womenswear store, cut in Cairo (built by Jovix)

Static site + Vercel serverless functions. No framework, no build step. The Jovex platform (analytics, Control Center, AI) runs on the same deployment.

## Run locally
```
python3 -m http.server 8780
# open http://127.0.0.1:8780
```
Ordering works locally too; the email step is skipped because `/api/order` only runs on Vercel.

## Deploy on Vercel
1. Push the folder contents to the repo root.
2. Vercel → Add New → Project → import the repo. Framework preset: **Other**. Root directory: `./`. No build command.
3. Optional, to send real order emails, add these in Project → Settings → Environment Variables:
   - `RESEND_API_KEY` — from resend.com
   - `ORDER_FROM` — e.g. `ROOF <orders@your-domain.com>` (the domain must be verified in Resend)
   - `STORE_EMAIL` — where the store owner receives a copy of every order
   - `SITE_URL` — e.g. `https://roof-store.vercel.app` (used for links and images in the email)
   Without them the site still works and shows the email preview page after every order.

## Jovex platform

What it adds on top of the store, without changing the store's design:
- **Analytics SDK** (`js/jovex/sdk.js`): page views, product views, search, bag, checkout, purchase, forms, CTAs, stylist events, scroll depth, rage and dead clicks, Core Web Vitals and JS errors. Nothing is sent until the visitor accepts analytics in the consent card (Global Privacy Control counts as a no). No form values, keystrokes or page text are ever recorded.
- **Storefront features**: smart search (`/` or Ctrl+K; English, Egyptian Arabic, typos, “under 3000”, search by photo colour on the device), the “Ask ROOF” stylist, recently viewed, “Picked for you”, compare (`compare.html`), live stock and back-in-stock alerts, verified-buyer reviews, delivery dates, coupons, and an opt-in checkout reminder.
- **Control Center** (`/admin/`): overview, live visitors with globe, website health and site audit, analytics, customer journey (sessions, funnels, paths, digital twin), heatmaps and session replay, products and stock, orders, customers (Customer 360, segments, export and erase), marketing (UTM, coupons), AI Analyst, forecast and what-if, automation, A/B experiments, notifications, reports, settings (team, roles, integrations, audit log, privacy).
- Without a database the Control Center opens in **sample mode**: generated data, labelled “Sample data — not real traffic” on every screen, never mixed with real data.

### Order tracking
- Every order is stored with its expected delivery window (zone days from the catalogue, Fridays skipped) and a history of status changes.
- Statuses: new → confirmed → packed → shipped → out for delivery → delivered (or cancelled / refunded). Update them from Control Center → Orders, with courier, tracking number, a new date and a note; the customer is emailed at each step (untick to skip).
- The confirmation email and every update carry a signed tracking link (`order.html?id=…&t=…`), so the customer can follow the order on any device. Customers without the link can look it up with order number + email. The page never shows address, phone or email.
- Late orders (past their date, not delivered) get a filter in Orders and a daily alert from the “Late delivery” workflow.

### Security
- Owner created once with `ADMIN_SETUP_TOKEN`; teammates are invited with a one-time password.
- scrypt passwords, lockout after 5 failures, two-factor (TOTP) required for everyone, secrets encrypted at rest with `JOVEX_SECRET`.
- HttpOnly `__Host-` session cookie, SameSite=Strict, CSRF header, origin checks, 30-minute idle and 12-hour absolute expiry, session rotated after two-factor.
- Roles enforced on the server for every request: Owner, Manager, Marketing, Support. Contact details are masked for roles without access.
- Every table carries `site_id`; every query filters on it.
- Rate limits on login, ingestion, orders, reviews, coupons and the stylist. No raw IP addresses are stored.
- Audit log for every change, nightly retention clean-up, customer export and erasure.

### AI (free models, rotated)
The stylist and the analyst use free tiers through one OpenAI-compatible client. Add any of these keys; when one hits its limit, it is benched and the next answers. With none, the stylist answers from catalogue search and the analyst shows rule-based insights.
- `GROQ_API_KEY` (console.groq.com), `GEMINI_API_KEY` (aistudio.google.com), `CEREBRAS_API_KEY` (cloud.cerebras.ai), `OPENROUTER_API_KEY` (openrouter.ai), `MISTRAL_API_KEY` (console.mistral.ai)
- Optional: `GROQ_MODEL`, `GEMINI_MODEL`, `CEREBRAS_MODEL`, `OPENROUTER_MODEL`, `MISTRAL_MODEL` to change models when free catalogues change, and `AI_ORDER` (e.g. `groq,gemini,openrouter`)
The models only see catalogue facts and measured numbers; product ids, sizes and colours they return are checked before anything is shown.

### Environment variables for the platform
- `DATABASE_URL`: Postgres connection string (Neon free tier works; Vercel → Storage → Neon adds it for you)
- `JOVEX_SECRET`: 32+ random characters
- `ADMIN_SETUP_TOKEN`: 24+ random characters, used once to create the owner at `/admin/`
- `CRON_SECRET`: 16+ random characters; Vercel uses it to call the nightly job
- `JOVEX_SITE_ID` (optional, default `roof`), `SITE_NAME` (optional)
- `SITE_URL` (already listed above) is also the allowed analytics origin

First run: set the variables, redeploy, open `/admin/`, enter the setup token, then scan the two-factor QR code. Tables are created automatically.

## Pages
- `index.html` — hero, categories, the drop (pinned horizontal track), campaign film, atelier films, Fabric Lab, Tonight in Cairo, lookbook
- `shop.html` — categories (`?c=outerwear|knitwear|tailoring|shirts|bottoms|accessories|saved`), material filter, sort
- `product.html?id=…` — swipe gallery with thumbnails and loupe, drag-to-turn studio views, size finder, cost per wear, Fabric Lab, complete the look
- `tryon.html` — the shopper uploads a photo, taps shoulders and hips, and the jacket and bottom are fitted to the body on a canvas. The photo never leaves the browser.
- `fit.html`, `look.html`, `checkout.html`, `order.html`, `email.html`
- `compare.html` — up to three pieces side by side
- `admin/` — Jovex Control Center (not indexed)

## Where things live
- `js/shared/catalog.js` — categories, materials (feel ratings, weight, macro shot), products, prices, shipping zones
- `js/shared/config.js` — WhatsApp number, InstaPay address, wallet number, cash-on-delivery fee
- `js/i18n.js` — every English and Arabic string
- `js/motion.js` — reveals, parallax, the pinned track, the branded loader
- `js/fabric.js` — Fabric Lab: procedural, lit cloth swatches; suede can be brushed
- `js/pages/tryon.js` — try-on canvas, body marks and garment anchors
- `js/shared/fit.js` — size recommendation from height and weight
- `api/order.js` — validates the order, re-prices it from the catalog (and the coupon table), records it for the Control Center and sends the emails
- `api/collect.js` — analytics ingestion; `api/shop.js` — stock, reviews, coupons, checkout reminders, experiment config; `api/assistant.js` — the stylist; `api/admin.js` — every Control Center endpoint; `api/cron.js` — nightly automations and retention
- `api/_lib/` — database, auth and roles, crypto (scrypt, TOTP, encryption), rate limits, AI rotation, automations, schema
- `js/jovex/` — SDK, shared analysis engine (used by the server and by sample mode), catalogue search
- `js/features/` — search overlay, stylist, product-page additions, recently viewed and compare
- `admin/` — the Control Center (`admin/js/views/` one file per section)

## Image slots (`media/shots/`)
A product shows the oxblood ROOF placeholder until its photos exist.
- `{product-id}-1.jpg … -N.jpg`: N is `shots` in the catalog (0 means no photos yet). `-1` is the card image, `-2` the hover image.
- `views` in the catalog (`front`, `side`, `back`) points at studio slots and turns on the drag-to-turn viewer. No product has it yet.
- `tryon: 'top' | 'bottom'` in the catalog adds a piece to the try-on studio. It needs `media/cutouts/{product-id}.png`, a transparent front view.
- `macro` on a material is the close-up next to its Fabric Lab swatch (`media/shots/{macro}.jpg`).
- `look-1.jpg … look-3.jpg` (one per entry in `js/shared/looks.js`), `story-1.jpg`, `story-2.jpg`, `campaign.jpg`, `edit-1.jpg`, `hero.jpg`

`film: true` on a product opens its gallery with `media/video/{id}.mp4`.

Only full-resolution photographs are used. Pieces with `shots: 0` stay out of the shop, the categories and the layering tool until their photos exist. A direct link still opens them.

## Films (`media/video/`)
- `hero.mp4`, `campaign.mp4`, `edit-street.mp4`, and one film per photographed jacket (`{product-id}.mp4`): slow camera moves made from the full-resolution stills
- `atelier-hide|pattern|cut|bench|stitch|finish.mp4`: the six chapters of the atelier reel, made from the GIF library stills after cleaning and 2x upscaling. Posters are `media/shots/atelier-*.jpg`
Films load and play only while on screen, and stay still under reduced motion. To replace one with real footage, keep its name.

## Notes
- Vercel Hobby runs cron once a day; “Run checks now” in Automation runs it on demand.
- Card numbers never leave the browser. Real payments need a gateway (Paymob, Kashier or Fawry) wired into `api/order.js`.
- The footer and checkout say this is a concept store. Keep that until real payments are connected.
