# CivicLens Pune

Multimodal civic notice decoder and Pune Metro / municipal accessibility assistant powered by **Google GenAI SDK** (`@google/genai`) with `gemini-3.5-flash-lite`.

## Features
- **3 Input Modes**: Photo upload / live camera capture, live browser voice recording (Marathi / Hindi / English) + text box with Pune Area / Metro Station selector, and 3 one-click bundled local SVG sample presets.
- **Structured Gemini JSON**: Enforces strict JSON schema returning `issue_title`, `summaries` (`english`, `marathi`, `hindi`), `category`, `urgency`, `accessibility_impact_score` (1–10), `target_authority`, `department`, `action_steps`, and `grievance_draft`.
- **Accessibility First**: Pink Line-inspired civic UI with Large Text mode, High Contrast mode, `Read Aloud` Web Speech Synthesis, and 1–10 Accessibility Impact Meter.
- **Action & Verification**: 1-click Copy Letter, Open in Email (`mailto:`), Share via WhatsApp, collapsible Raw Gemini JSON inspector, and `localStorage`-persisted Recent Pune Reports feed.

## Local Development
```bash
npm install
# Option A: Set environment variable
set GEMINI_API_KEY=your_api_key_here
npm start
```
Open `http://localhost:8080` (or paste a key for local testing in the top-right **API Key** drawer, stored in `sessionStorage`).

## Deploy to Google Cloud Run
```bash
gcloud run deploy civiclens-pune \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=your_api_key_here
```
