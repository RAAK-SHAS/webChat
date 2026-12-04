# Project memory

## Product intent & audience

- Chat application with voice/video calling, including **full mesh group calls** (everyone sees/hears everyone).
- Mobile-oriented UX (draggable self-view, phone testing expected).
- Other features: screen sharing, live participant status panel, mute/camera/flip camera/speaker controls.

## Brand personality & voice

- Practical, task-driven tone; assistant is transparent about limits (e.g., build-only verification, no visual browser testing available).

## Visual design & UX direction

- **"Pulse" theme (UI-only restyle, in progress):** near-black background, animated dot-network backdrop (`DotBackground` rendered once at app root), Space Grotesk typography, glassmorphism cards, gradient primary buttons; tokens/classes supplied via `theme.css` and applied via `useTheme()` hook at root.
- **Sign-in page (done):** centered layout; 76px logo (`logo-img`, /pulse-logo.png) above "Pulse Chat" title and "Welcome back" subtitle; 440px `.glass` card with `.field`-styled labelled Email/Password inputs, `.btn-primary` Sign in button, "Don't have an account? Sign up" link below.
- **Call screen:** full-height layout; top bar with contact name + call timer/status; bottom bar with large controls.
- **Self-view:** small draggable camera preview; "Camera off" placeholder.
- **Group call grid:** tile per remote participant (name, initial-letter placeholder before video arrives, "Connecting…" badge while link forms); shows own tile plus N−1 remotes.
- **One-to-one calls:** keep the old full-screen remote view; grid only for group calls.
- **Participant status panel (group calls):** per-member live status — "Ringing…" (pulsing amber), "Answered" (green), "Declined", "No answer". Hidden for one-to-one.
- **Screen share:** monitor icon replaces camera with screen (audio continues).
- **Reconnecting state:** timer text switches to "Reconnecting…"; theme has a warning color variant for status states.
- **Responsive:** desktop and mobile.

## Decisions, constraints & rationale

- **Tech stack:** Vite + React.
- **UI-only restyle constraint (active user directive):** no changes to backend, database, auth, or business logic; existing form handling (validation, loading, error, sign-in/sign-up flow) preserved exactly. Theme hook is separate from existing light/dark context and initialized at root without touching auth.
- **Theme wiring:** `theme.css` imported in `index.css`; `DotBackground` mounted once at app root; `useTheme()` called at root.
- **Full mesh implemented:** each answering participant connects directly to every other answerer — replaces the earlier single-peer limitation.
- **Participant status architecture:** dedicated database table; each device reports its own status (ringing on incoming, answered on accept, declined on reject); callers subscribe for live updates; main chat view passes list into call screen.
- **Data typing:** join query returned array shape breaking type cast; profiles fetched separately with plain shape and mapped in code.
- **Call cleanup:** on end, streams stopped and WebRTC connections closed.
- **Known limitation:** group *voice* calls play the first-connected peer most prominently until per-person audio mixing is added (offered to scope if user objects).
- **Scope management:** bounded call-screen work prioritized over broader design refresh; theme assets user-provided rather than designed from scratch.

## Open questions & assumptions

- **Testing gap:** no assistant-side call testing; user asked to validate full mesh with 3 accounts (group video call, both others answer, confirm each sees both remote videos). Sign-in restyle verified by build only, not visually.
- **Restyle scope:** only sign-in restyled so far — remaining screens (chat, call UI) presumably should adopt the Pulse theme; confirmation pending.
- **Audio mixing:** whether the voice-call imbalance bothers the user enough to scope mixing work.
- **Dropped call-screen features (still not built):** call-ended summary, call entries in chat history. (Flip camera and speaker toggle are now built.)
- **Outstanding backlog:** long feature list pending; restyle effort may supersede/absorb the earlier "design refresh" item.