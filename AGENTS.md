# Project: VitalOS — Personal AI Performance Coach

## Tech Stack (100% Open-Source Friendly)
- Framework: Next.js 15 (App Router, TypeScript)
- Styling: Tailwind CSS + shadcn/ui + Lucide icons + Recharts
- Database: Supabase (PostgreSQL) via `@supabase/supabase-js`
- AI: Vercel AI SDK (`ai`) with pluggable model provider (Gemini / OpenRouter)

## Design System ("Client-Ready & Classy")
- Aesthetic: Ultra-clean, high-contrast dark mode by default (inspired by Whoop, Oura, and Linear).
- Palette: Deep obsidian background (`#09090B`), subtle elevated cards (`#111114`) with 1px hairline borders (`#27272A`), crisp white typography, muted zinc labels, and restrained semantic accents (emerald for recovery/optimal, amber for caution, rose for strain/alert).
- Layout: Generous whitespace, tabular numbers (`tabular-nums`) for all metrics, clean bento-grid dashboard, smooth hover states, and full mobile responsiveness.
- No cluttered gradients, no generic stock icons, no unstyled tables.

## Engineering Rules
- Never hardcode API keys; always use `.env.local` and document variables in `.env.example`.
- All AI coaching prompts must frame the assistant as a **Performance & Fitness Coach** (never a medical doctor) and include a brief disclaimer when discussing abnormal lab markers.
- Always run `npm run build` after major changes and verify UI visually with `/browser`.