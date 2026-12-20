# ChatCartPro Avatar Agent

A multilingual sales and customer support agent with a self-service avatar studio, business knowledge, commerce tools, lead capture and an embeddable visitor experience.

**Early access:** [Avatar Studio](https://avatar.chatcartpro.com/dashboard.html), [interactive demo](https://avatar.chatcartpro.com/call.html?agent=demo), and [ChatCartPro product page](https://chatcartpro.com/ai-avatar-agent/).

## Customer application

- `/dashboard.html` — register, configure an avatar, import a website page or text document, connect a Shopify catalog, publish and review leads/conversations.
- `/agent.html?agent=demo` (also `/call.html?agent=demo`) — public sample-store conversation with product results, sandbox live video and confirmed demo checkout.
- `/embed.js` — the dashboard provides an embed snippet for each published agent.

For realistic live video, set `LIVEAVATAR_API_KEY` and `OPENAI_API_KEY` in the server environment. Start with `LIVEAVATAR_SANDBOX=true`. To enable a paid, trained avatar, set `LIVEAVATAR_SANDBOX=false` and `LIVEAVATAR_AVATAR_ID` or the portrait-specific `LIVEAVATAR_AVA_ID`, `LIVEAVATAR_MAYA_ID` and `LIVEAVATAR_ALEX_ID` values. The original marketing portraits require separate LiveAvatar training before their provider IDs can be used. Never enable a production avatar without validating the live session and provider limits.

The video path uses LiveAvatar LITE and WebRTC with OpenAI Realtime 24 kHz PCM speech. The default conversation model is `gpt-6-luna`, speech is `gpt-realtime-2.1-mini`, and microphone transcription uses `gpt-transcribe`. Text chat is available when video or speech is unconfigured. Browser speech recognition is the fallback when the OpenAI microphone pipeline is unavailable. The initial self-service storefront integration is Shopify; the legacy admin APIs also contain WooCommerce and custom store connectors. Human contact requests are recorded in the dashboard for team follow-up. Existing ChatCartPro shared account and knowledge integrations, self-hosted video and continuous full-duplex streaming are future work.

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

For persistent deployment, configure a stable `DB_FILE` outside the application release directory and set `NODE_ENV=production`. Workspace data uses a sibling JSON file and is suitable for an early-access single-process instance. A production multi-instance rollout should migrate to a shared database and session store. In production, legacy administration and legacy provider token endpoints require a configured `ADMIN_TOKEN`. Customer workspaces use their own authenticated sessions.

## Legacy demonstration and admin tools

![chat](docs/screenshot-chat.png)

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
