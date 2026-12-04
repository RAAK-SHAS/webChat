# Project memory

## Product intent & audience

- Chat application with voice/video calling capabilities, now explicitly including **group calls**.
- Mobile-oriented UX (draggable self-view, phone testing expected).
- Recent additions: live participant status panel for group calls; screen sharing during calls.

## Brand personality & voice

- Practical, task-driven communication tone; assistant openly states limitations (e.g., single-peer connection constraint, no self-testing of calls).

## Visual design & UX direction

- **Call screen:** full-height layout; top bar with contact name + call timer/status; bottom bar with large controls (mute, camera, end call).
- **Self-view:** small draggable camera preview box; "Camera off" placeholder when camera disabled.
- **Participant status panel (group calls only):** lists each other member with live status — "Ringing…" (pulsing amber), "Answered" (green), "Declined", "No answer". Hidden for one-to-one calls.
- **Screen share:** monitor icon replaces camera with screen (audio continues); toggling off returns camera.
- **Reconnecting state:** timer text switches to "Reconnecting…"; theme has a warning color variant used for status states.
- **Responsive:** works on desktop and mobile.

## Decisions, constraints & rationale

- **Tech stack:** Vite + React.
- **Participant status architecture:** new database table; each device reports its own call status (ringing on incoming, answered on accept, declined on reject); all callers subscribe for live updates. Main chat view passes the list into the call screen.
- **Data typing:** join query returned an array shape making type cast wrong; profiles fetched separately with a plain shape and mapped in code.
- **Screen share:** already worked for group calls (same media path); verified, no change needed.
- **Key limitation (stated to user):** each participant connects to only one remote peer (first to answer) — sees/hears one stream only. Full mesh/multi-party conferencing would require major connection redesign; user may scope it.
- **Call cleanup:** on end call, streams stopped and WebRTC connection closed (verified correct earlier).
- **Scope management:** bounded call-screen work prioritized over broader design refresh and long feature list.

## Open questions & assumptions

- **Multi-party conferencing:** whether user wants full "everyone sees everyone" mesh — explicitly offered as a scope decision.
- **Testing gap:** no assistant-side testing; user asked to validate group call (ringing → answered transitions, screen share) with 2–3 accounts.
- **Dropped call-screen features (still not built):** flip camera, speaker toggle, call-ended summary, call entries in chat history.
- **Outstanding backlog:** design refresh and long feature list remain pending; next priority still undecided.