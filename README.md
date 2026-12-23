# ChatCartPro Avatar Agent

A multilingual sales and customer support agent with a self-service avatar studio, business knowledge, commerce tools, lead capture and an embeddable visitor experience.

**Early access:** [Avatar Studio](https://avatar.chatcartpro.com/dashboard.html), [interactive demo](https://avatar.chatcartpro.com/call.html?agent=demo), and [ChatCartPro product page](https://chatcartpro.com/ai-avatar-agent/).

## Customer application

- `/dashboard.html` — register, configure an avatar, import a website page or text document, manage multiple avatars and Shopify/WooCommerce stores, subscribe to a plan, publish and review leads/conversations.
- `/agent.html?agent=demo` (also `/call.html?agent=demo`) — public sample-store conversation with product results, sandbox live video and confirmed demo checkout.
- `/embed.js` — the dashboard provides an embed snippet for each published agent.

For realistic live video, set `LIVEAVATAR_API_KEY` and `OPENAI_API_KEY` in the server environment. Start with `LIVEAVATAR_SANDBOX=true`. To enable a paid, trained avatar, set `LIVEAVATAR_SANDBOX=false` and `LIVEAVATAR_AVATAR_ID` or the portrait-specific `LIVEAVATAR_AVA_ID`, `LIVEAVATAR_MAYA_ID` and `LIVEAVATAR_ALEX_ID` values. The original marketing portraits require separate LiveAvatar training before their provider IDs can be used. Never enable a production avatar without validating the live session and provider limits.

The video path uses LiveAvatar LITE and WebRTC with OpenAI Realtime 24 kHz PCM speech. The default conversation model is `gpt-6-luna`, speech is `gpt-realtime-2.1-mini`, and microphone transcription uses `gpt-transcribe`. Text chat is available when video or speech is unconfigured. Browser speech recognition is the fallback when the OpenAI microphone pipeline is unavailable. The self-service storefront integrations are Shopify GraphQL and WooCommerce REST. Both support store authorization and manual credentials. Human contact requests are recorded in the dashboard for team follow-up. Existing ChatCartPro shared account and knowledge integrations, self-hosted video and continuous full-duplex streaming are future work.

### Simli cloud video (optional)

Set SIMLI_API_KEY in the server environment. Once avatars are trained, set SIMLI_AVA_FACE_ID, SIMLI_MAYA_FACE_ID and SIMLI_ALEX_FACE_ID to their Simli face IDs. To test the cloud streaming pipeline with Simli's stock faces, set SIMLI_USE_PRESETS=true; the customer call page labels these as preset previews. Each configured Simli avatar uses the existing OpenAI audio and business conversation pipeline. Simli speech requires PCM16 mono at 16 kHz, so the application converts the existing 24 kHz speech output. Simli caps these sessions at five minutes with a one-minute idle limit.

The existing LiveAvatar integration is used when a Simli face is not configured. Train a custom face through Simli's dashboard or its Trinity API; custom creations require available generation allowance. The avatar provider key never goes to the browser.
### Custom avatar training

The `avatar-training/` directory holds single-person portrait sources. Use the account's allowed custom avatar slots, starting with a 720p training resolution unless 1080p training is included in your LiveAvatar plan. From the repository root, with credentials saved privately in `.env`:

```sh
node --env-file=.env scripts/liveavatar-training.mjs check
node --env-file=.env scripts/liveavatar-training.mjs list
node --env-file=.env scripts/liveavatar-training.mjs create ava 720
node --env-file=.env scripts/liveavatar-training.mjs status
```

The training command records submitted avatar IDs in the Git-ignored `data/` folder and avoids submitting an already-recorded avatar again. Training can take about 24 hours. Use the same commands for `maya` and `alex` when slots are available. Once an avatar is ACTIVE, add the printed portrait-specific ID to the deployed environment and disable sandbox mode only after a successful session test.

For persistent deployment, configure a stable DB_FILE outside the application release directory and set NODE_ENV=production. Node 22.13+ is required. Workspace records are held in an AES-256-GCM encrypted SQLite database with an atomic write-ahead log. On first launch it migrates the existing sibling JSON file into SQLite and retains an encrypted legacy snapshot. Set DATA_ENCRYPTION_KEY to a stable 32-byte base64 key before first launch, or retain the automatically generated sibling key file with database backups. The current deployment uses a single Node process; multiple concurrent application instances require a shared transactional persistence and session store.

### SaaS plans and usage

Trial: 10 video minutes, one avatar, one store. Standard: 1,000 minutes, three avatars and three stores, $20 / AED 74 / INR 1,850 per month. Custom: 5,500 minutes, ten avatars, ten stores and five custom generations, $69 / AED 254 / INR 6,400 per month. Each tenant shares an allowance across all its agents, and the public demo has its own allowance. Video sessions reserve up to five minutes; LiveAvatar returns unused whole minutes on a confirmed server-side stop. Simli sessions retain their reserved allocation because the server cannot independently verify browser-side stop. The provider token limits Simli session duration and the app enforces a session timeout. Text chat remains available after video minutes run out. Super administrators may suspend businesses and change manually assigned plans; paid subscription changes are managed by Stripe.

### Store connections

Studio supports one-click Shopify authorization and WooCommerce application authorization, as well as existing merchant API credentials. For Shopify create an app in the Dev Dashboard, set SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET, and allow the exact redirect https://avatar.chatcartpro.com/api/commerce/shopify/callback. The app requests product, inventory, draft-order and order access. The connector exchanges for expiring offline credentials and refreshes them automatically. WooCommerce approval redirects to the merchant site and delivers the API keys through the HTTPS callback. Each store connection belongs to one tenant; each avatar is assigned to one connected store. Checkout revalidates products and pricing and sends shoppers to the merchant's payment page.

### Pay-as-you-go minutes (overage)
Clients on a paid plan can opt in (Dashboard → Plan & billing) to keep using video after their included minutes run out. They set a monthly cap of extra minutes, and extra minutes are billed on the next Stripe invoice. Without opt-in, video stops at the allowance and text chat continues.

Stripe setup, once per currency:
1. Create a **Billing Meter** with event name `chatcartpro_overage_minutes` (or set `STRIPE_METER_EVENT_NAME`), aggregation `sum`.
2. Create a **metered recurring monthly price** on that meter. The unit amount must equal the per-minute rate: defaults are 4 cents, 15 fils and 350 paise, or set `OVERAGE_RATE_USD` / `OVERAGE_RATE_AED` / `OVERAGE_RATE_INR` in minor units.
3. Put the price IDs in `STRIPE_PRICE_OVERAGE_USD`, `STRIPE_PRICE_OVERAGE_AED` and `STRIPE_PRICE_OVERAGE_INR`.

The server checks the Stripe price (active, currency, unit amount, metered) before it lets a client opt in, then attaches it to their subscription. When a call ends, any minutes beyond the plan are sent to the meter once (idempotent per call, retried every minute if Stripe is unreachable). Set the rate from your Simli and OpenAI cost per minute plus margin.

Minutes are counted exactly: a call ended by the visitor counts its real duration, rounded up to the minute. A call that is only closed by the timeout keeps its full reserved time (up to 5 minutes), because Simli's stream cannot be stopped from the server.

### Subscription billing and super admin

Use a restricted Stripe API key (STRIPE_SECRET_KEY) and create two separate subscription products with recurring monthly prices in USD, AED and INR. Put the price IDs in STRIPE_PRICE_STANDARD_USD/AED/INR and STRIPE_PRICE_CUSTOM_USD/AED/INR. Set STRIPE_WEBHOOK_SECRET for an endpoint at https://avatar.chatcartpro.com/api/billing/webhook. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed, charge.refunded, charge.dispute.created and radar.early_fraud_warning.created. The server verifies the webhook signature and maps subscriptions to stored Stripe customer IDs. Enable Stripe Customer Portal for subscription management. Configure tax registrations and collection in Stripe before charging customers where required.

The super-admin console at /super-admin.html accepts an explicitly granted Studio administrator account or SUPER_ADMIN_TOKEN/ADMIN_TOKEN. For the first role grant, set SUPER_ADMIN_CLAIM_HASH to the SHA-256 of a randomly generated one-time token, sign in as the chosen owner, and submit that token to POST /api/super-admin/claim. The database records the grant and refuses reuse. Remove the setup hash after the grant. Never share administration credentials with business customers. The console lists tenant accounts, agents, stores, subscription state, allocated minutes and active subscription revenue by currency. It can suspend accounts and grant plans for manually managed businesses. The customer Studio uses independent account authentication and never receives the super-admin credential.

## Legacy demonstration and admin tools

![chat](docs/screenshot-chat.png)

## Quick setup for clients (`/start.html`)
New accounts land here: pick a face, add their own OpenAI key, paste one embed line. Each client's key powers their avatar's voice and answers and is stored encrypted; the platform's OpenAI/Gemini keys are only used for the public demo. `SIMLI_MAX_CONCURRENT` caps simultaneous calls across all clients. The developer API stays off unless `DEVELOPER_API_ENABLED=true`.

## Run on Windows
With Docker Desktop installed: `powershell -ExecutionPolicy Bypass -File .\run-local.ps1`. It starts Docker, creates `.env` if needed, builds, runs and opens the setup page.

## Pages
`/` current product landing page (industries, features, FAQ and modern demo link) · `/legacy-agent.html` legacy full chat · `/admin.html` legacy avatar studio · `/widget.js` legacy embed script. Existing `/agent.html?avatar=...` and `?provider=...` links continue to open the legacy agent.

### Legacy engine options
| Engine | Face | Brain | Keys |
|---|---|---|---|
| **Retired HeyGen streaming API** | Legacy interface retained for existing demonstrations | First configured LLM below | Use LiveAvatar in the current customer application |
| **Self-hosted** | Built-in SVG or photo avatar with lip-sync and browser voice | Any OpenAI-compatible server (Ollama, vLLM, LM Studio) | `SELF_HOSTED_LLM_URL` |
| **Google Gemini / OpenAI** | Built-in avatar (Gemini Live / OpenAI Realtime token endpoints included) | Gemini or GPT with tool calling | `GEMINI_API_KEY` / `OPENAI_API_KEY` |

With **no keys at all** it still works: a built-in rule-based brain handles search, stock, orders and order status in 7 languages. That's useful for demos and as a fallback if an LLM call fails.

**Design choice:** every engine shares *one* agent brain and *one* set of store tools (`search_products`, `check_stock`, `create_order`, `order_status`). The avatar is only the face and voice. So store logic, safety rules and languages behave the same across engines.

## Store connectors
- **Shopify**: Admin API. Orders become *draft orders*, and the customer gets Shopify's secure checkout link.
- **WooCommerce**: REST v3. Creates a pending order and returns its payment URL.
- **Any other platform** (Magento, BigCommerce, custom): implement 4 small REST endpoints (see `src/stores/custom.js`).
- **Demo store**: built in.

The agent never collects card numbers. Payment always goes through the store's own checkout.

## Video-call widget
One script tag adds a floating avatar bubble. Visitors open a panel ("Have Questions? → Talk to Ava"), watch a "joining…" screen, then enter a video-call view with live captions, a self tile, mute, hang-up, fullscreen and a menu for language and typed input. Camera stays off, and voice input uses the browser's speech recognition (Chrome or Edge). Logo, headline and blurb are set per avatar in the studio.

## Avatar studio (`/admin.html`)
Create avatars with a name, persona, colours **or an uploaded photo**, voice, default language (or auto-detect), engine, HeyGen avatar ID and store instructions (shipping, returns, tone). Connect your store with a live connection test. Copy the one-line embed snippet:
```html
<script src="https://YOUR-HOST/widget.js" data-avatar="default"></script>
```

## Run
```bash
cp .env.example .env   # fill in the keys you have
npm install
node --env-file=.env src/start.js  # http://localhost:3000
```
Docker: `docker build -t chatcartpro-agent . && docker run -p 3000:3000 --env-file .env chatcartpro-agent`

## Deploy live (about 5 minutes)
**Render:** New → Blueprint → select this repo. `render.yaml` sets up the service, a health check, a persistent disk and a generated `ADMIN_TOKEN`. Add your API keys in the dashboard.
It also runs on Railway, Fly.io, Cloud Run or any VPS via the Dockerfile.

## Tests
```bash
npm test      # 13 API/agent tests including workspace, checkout, and Realtime voice rendering
npm run e2e   # Playwright: chat → search → order → Spanish → avatar studio → Hindi → embed widget
```
CI runs both on every push (`.github/workflows/ci.yml`).

## Roadmap ideas
- Product cards with images and "add to cart" buttons in the chat
- Abandoned-cart recovery: avatar follows up over WhatsApp or email
- Analytics dashboard: conversations, conversion rate, top questions, languages
- RAG over store FAQs and policies; human handoff
- Voice-to-voice mode on OpenAI Realtime / Gemini Live with the same store tools
- Postgres + multi-tenant accounts for selling ChatCartPro as SaaS
