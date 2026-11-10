# Project memory

## Product intent & audience

- Chat application with voice/video calling capabilities.
- Mobile-oriented UX (self-view draggable pattern, reference to phone testing).

## Brand personality & voice

- Practical, task-driven communication tone in assistant updates.

## Visual design & UX direction

- **Call screen:** full-height layout; top bar with contact name + call timer/status; bottom bar with large controls (mute, camera, end call).
- **Self-view:** small draggable camera preview box; shows "Camera off" placeholder when camera disabled.
- **Reconnecting state:** timer text switches to "Reconnecting…" and restores on reconnection.
- **Theme:** includes a warning color variant used for reconnecting/status states.
- **Responsive:** designed to work on both desktop and mobile; phone testing expected by user.

## Decisions, constraints & rationale

- **Tech stack:** Vite + React.
- **Call cleanup:** on end call, camera and microphone streams are stopped and the WebRTC connection is closed. This logic was verified as already correct.
- **Reconnecting flag:** added to call state; passed from main chat view to call screen.
- **Scope management:** bounded call-screen work was prioritized over the broader design refresh and long feature list due to large remaining backlog.
- **Build verification:** project builds successfully after call-screen rewrite; browser/device testing not done by assistant.

## Open questions & assumptions

- **Next priority undecided:** user has not yet chosen between design refresh and long feature list.
- **Dropped call-screen features (still not built):** flip camera, speaker toggle, screen share, call-ended summary, call entries in chat history.
- **Testing gap:** call screen needs real device/browser validation for both video and voice calls.
- **Previous days' pending work:** design refresh and long feature list remain outstanding; full scope not yet enumerated in memory.