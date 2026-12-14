# Project memory

## Product intent & audience

- Chat application with voice/video calling, including **full mesh group calls** (everyone sees/hears everyone).
- Mobile-oriented UX (draggable self-view, phone testing expected).
- Other features: screen sharing, live participant status panel, mute/camera/flip camera/speaker controls.
- Recent additions: `CallSummaryModal` (call-ended summary) and `MessageMenu` (message actions), plus `usePinToVisualBottom` hook — all present and wired into the app.

## Brand personality & voice

- Practical, task-driven tone; assistant is transparent about limits (e.g., build-only verification, no visual browser testing available).

## Visual design & UX direction

- **"Pulse" theme:** near-black background, animated dot-network backdrop (`DotBackground` rendered once at app root), Space Grotesk typography, glassmorphism cards, gradient primary buttons; tokens/classes via `theme.css` + `useTheme()` hook at root.
- **Theme picker:** Violet, Ocean, Emerald, Rose color variants (user-selectable); theme has a warning color variant for status states.
- **Sign-in page:** centered layout; 76px logo (`logo-img`, /pulse-logo.png) above "Pulse Chat" title and "Welcome back" subtitle; 440px `.glass` card with `.field`-styled labelled Email/Password inputs, `.btn-primary` Sign in button, sign-up link below.
- **Themed loading screen and chat branding** confirmed present.
- **Call screen:** full-height layout; top bar with contact name + call timer/status; bottom bar with large controls.
- **Self-view:** small draggable camera preview; "Camera off" placeholder.
- **Group call grid:** tile per remote participant (name, initial-letter placeholder, "Connecting…" badge); own tile + N−1 remotes. One-to-one calls keep the old full-screen remote view.
- **Participant status panel (group calls):** "Ringing…" (pulsing amber), "Answered" (green), "Declined", "No answer". Hidden for one-to-one.
- **Screen share:** monitor icon replaces camera with screen (audio continues).
- **Reconnecting state:** timer text switches to "Reconnecting…".
- **Responsive:** desktop and mobile.

## Decisions, constraints & rationale

- **Tech stack:** Vite + React.
- **UI-only restyle constraint (active user directive):** no changes to backend, database, auth, or business logic; existing form handling preserved exactly. Theme hook separate from light/dark context, initialized at root without touching auth.
- **Theme wiring:** `theme.css` imported in `index.css`; `DotBackground` and `useTheme()` mounted once at app root.
- **Full mesh implemented:** each answering participant connects directly to every other answerer — replaces earlier single-peer limitation.
- **Participant status architecture:** dedicated database table; each device reports its own status; callers subscribe for live updates; chat view passes list into call screen.
- **Call cleanup:** on end, streams stopped and WebRTC connections closed.
- **Known limitation:** group *voice* calls play the first-connected peer most prominently until per-person audio mixing is added.
- **Empty `src/main.tsx` is a known recurring problem:** the app renders blank when present; build still "succeeds" because an empty entry imports nothing, so builds are not a reliable signal for this. User-side GitHub sync fixes were attempted; latest check (after sync) found the entry still empty.

## Open questions & assumptions

- **Testing gap:** no assistant-side visual/call testing; user asked to validate full mesh with 3 accounts. Sign-in restyle verified by build only.
- **Restyle scope:** Pulse theme confirmed across sign-in, loading, and chat branding; call-UI screens' theming still to confirm.
- **Audio mixing:** whether the voice-call imbalance bothers the user enough to scope mixing work.
- **Dropped call-screen features:** call-ended summary now appears added via `CallSummaryModal` (needs verification it renders correctly); call entries in chat history still not built.
- **Outstanding backlog:** long feature list pending; restyle effort may supersede the earlier "design refresh" item.