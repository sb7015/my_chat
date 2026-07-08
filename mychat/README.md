---
title: MyChat
emoji: 💬
colorFrom: yellow
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# MyChat

Bring-your-own-key chat app with a Claude-style interface. Runs on Hugging Face free tier.

**Features**

- Anthropic API or any OpenAI-compatible endpoint (OpenAI, OpenRouter, OpenCode Zen, DeepSeek, local servers)
- Model list fetched live from your provider; selector in the sidebar
- Document creation in the browser: Word (.docx), PowerPoint (.pptx), Excel (.xlsx), HTML — preview + download
- Automatic context management: long chats are summarized at ~70% of the model's context window
- Usage tracking: exact input/output tokens per request, viewable by day, by chat, and by model
- All data (chats, usage, settings, API key) lives in **your browser only** — IndexedDB + localStorage. Nothing is stored on the server. Export/Import backup available in Settings.

## Deploy on Hugging Face (free)

1. Create a new Space at huggingface.co/new-space → SDK: **Docker** → template: **Blank** → hardware: **CPU basic (free)**.
2. Upload every file in this folder to the Space (web upload or `git push`). Keep `README.md` at the root — its front matter tells HF to use Docker on port 7860.
3. Wait for the build (~3–5 min). Open the Space URL.
4. Click **Settings · API key** in the sidebar → pick provider → paste your API key → **Fetch available models** → select one → Save.

Notes:

- Free Spaces sleep after ~48h of inactivity; first load after sleep takes 30–60 s.
- The Space disk is ephemeral — irrelevant here, since nothing is stored server-side.
- Your API key stays in your browser's localStorage and is sent only with each request to *your own* Space, which forwards it to the provider. Anyone who can open your Space URL can use the app (with their own key); set the Space to **private** to gate it behind your HF login.
- `http://` base URLs (e.g. a local LLM server) only work when the server can reach them — use `npm run dev` locally for that.

## Local development

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build locally:

```bash
npm run build && npm start
# or
docker build -t mychat . && docker run -p 7860:7860 mychat
```

## How documents work

The model is instructed (via system prompt) to emit a fenced `docspec` JSON block when you ask for a file. The app parses it, shows an artifact chip, renders a preview, and generates the real file **client-side** (`docx`, `pptxgenjs`, `xlsx` libraries). No server round-trip, no file storage.

## How context management works

Before each request the app estimates payload size (~4 chars/token). If it exceeds 70% of the model's context window, everything except the last 8 messages is summarized by the same model into a rolling summary prepended to the system prompt. Summarization calls are counted in Usage (kind: `summary`).
