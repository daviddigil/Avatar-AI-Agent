# ChatCartPro Avatar Agent

A multilingual **avatar AI shopping agent** that plugs into any e-commerce store. It finds products, checks live stock, places orders and answers customers in their own language, all through a talking avatar.

![chat](docs/screenshot-chat.png)

## Pages
`/` landing page (industries, features, FAQ, live demo widget) · `/agent.html` full chat · `/admin.html` avatar studio · `/widget.js` embed script

## Three engine options (pick one per avatar)
| Engine | Face | Brain | Keys |
|---|---|---|---|
| **HeyGen streaming avatar** | Realistic HeyGen video avatar that lip-syncs the agent's answers (`task_type: repeat`) | First configured LLM below | `HEYGEN_API_KEY` + one LLM |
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
npm start              # http://localhost:3000
```
Docker: `docker build -t chatcartpro-agent . && docker run -p 3000:3000 --env-file .env chatcartpro-agent`

## Deploy live (about 5 minutes)
**Render:** New → Blueprint → select this repo. `render.yaml` sets up the service, a health check, a persistent disk and a generated `ADMIN_TOKEN`. Add your API keys in the dashboard.
It also runs on Railway, Fly.io, Cloud Run or any VPS via the Dockerfile.

## Tests
```bash
npm test      # 10 API/agent tests: tool loop, ordering, stock, languages, connectors, auth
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
