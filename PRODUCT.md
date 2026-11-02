# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Pinned by the owner's brief: React + TypeScript + Vite + Tailwind CSS + React Flow + PWA (frontend); Python + FastAPI + SQLAlchemy + Alembic + SQLite (backend); Ollama running a Qwen ~4B model on CPU (AI). Frontend and backend are separate projects talking over REST.

## Users
A single owner: one person keeping a private record of the people in their life. They use it on several authorized devices (Windows PC, Android/iPhone, tablet) through the browser, all reading the same server. No other accounts.

## Product Purpose
Constela ("Segundo Cérebro") stores, organizes, connects and retrieves personal memories, starting with people: who they are, what they like and dislike, how they relate to each other, what happened together, which gifts were given. A local AI turns facts shared in chat into validated structured records, asks for clarification when needed, and answers questions using only what was recorded. Success: the owner can capture a memory in seconds after meeting someone and can recall anything about a person before seeing them again.

## Positioning
A private, self-hosted memory of people with an AI that runs on the owner's own machine: answers cite recorded facts, chat statements become validated records, manual AI capture retains an editable preview, and contradictions become explicit conflicts instead of silent overwrites.

## Operating Context
Used equally in two modes: quick capture and lookup on the phone (right after a conversation, or just before meeting someone), and longer organization sessions on the PC (reviewing profiles, the mind map, connections). The server is the owner's home PC (Xeon E5-2699 v3, 16 GB RAM, no usable GPU), so AI answers are slow-ish on CPU and stream token by token. Access over the local Wi-Fi first; remote access over HTTPS/VPN later.

## Capabilities and Constraints
- MVP module is People; the architecture (entities) must stay open to places, projects, ideas and events later.
- Unknown fields stay empty; the AI must never fill them by guessing.
- Chat can add people, memories and supported details from the owner's statements. Ambiguous identities require clarification; deletion and conflict resolution use the dedicated controls.
- Profile details do not require a memory: AI capture defaults to profile updates, and memory creation is opt-in. Optional automatic mode checks the owner's text instead of trusting model event flags. Likes, personality, care and uncertain observations remain distinct; confirmations list actual additions.
- Every core action must work on the phone (no desktop-only features); test widths 360, 390, 768, 1024, 1440 px.
- PWA install + static caching; no offline data editing in the MVP.
- No data leaves the server without explicit authorization (no external fonts/CDNs/analytics). The one opt-in exception is Google Calendar: after the owner creates credentials and authorizes, study blocks (subject name and time) are written to a dedicated "Constela · Estudos" calendar and appointments are read (read-only) to plan around them.
- UI language: Brazilian Portuguese.

## Brand Commitments
Product name: **Constela** (chosen by the owner). "Segundo Cérebro" is the descriptor/subtitle. No logo, colors or typography were pre-defined. Dark mode is the default; light mode optional (from the brief).

## Evidence on Hand
No real user data ships with the app. Demo data is optional, clearly labeled ("Demonstração") and removable in one action. Never fabricate people, testimonials or usage numbers in the UI.

## Product Principles
1. Capture first: recording a memory must be the fastest thing to do from anywhere in the app.
2. Facts over guesses: show where every AI statement comes from; distinguish confirmed facts from interpretations.
3. Conversation first: organize what the owner shares in chat, ask when identity is unclear, and preserve explicit conflict resolution. Manual capture retains editable previews.
4. Equal on every screen: the phone experience is as complete as the desktop one.
5. Private by construction: local AI, local fonts, authenticated sessions, nothing public.

## Accessibility & Inclusion
Keyboard navigation and screen-reader support are required by the brief (accessible component primitives, visible focus, labeled controls), plus comfortable touch targets on mobile.
