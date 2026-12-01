# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/).

## [0.1.0-beta.3] - 2026-12-01

Checked against OpenCode v2 2.4.3.

### Fixed

- **Compaction no longer wipes older history.** The default `minimal` checkpoint handed v2 a one-line
  stats header, and v2 replaces everything older than its recent tail with that checkpoint — the model
  forgot the earlier conversation. Now the hook prunes `input.messages` and v2 writes its usual summary from
  the smaller transcript. `summaryStyle` (now unset by default) opts back into our own checkpoint text.
- **Auto-compress uses the real context size.** The estimate now counts the system prompt and tool schemas
  (~18k tokens on a stock v2 setup), and the window comes from the model (`ctx.model`), capped at 128k.
  Before, it was a fixed 128k and messages only. `contextLimitTokens` still pins it.
- **No stats message in chat.** It was posted as a real user message — stored in history, and the model
  replied to it. The TUI toast carries the numbers.
- **Two pending `/compress` requests no longer clash.** One flag file per session (`force-<sessionID>`)
  instead of one shared file that two requests turned into invalid JSON.

### Changed

- `protectedTools` now defaults to `todowrite todoread subagent skill question edit write patch`.
  `protectedTools: []` turns it off.
- Removed the chat position bar (`positionBar`) with the chat message.
- New `hooks` test suite drives the real plugin through a fake v2 `ctx`.

## [0.1.0-beta.2] - 2026-10-05

- Root `index.js` entry (points at `dist/index.js`); source moved under `src/`.

## [0.1.0-beta.1] - 2026-10-04

**Beta.** Jev-scored context compression for OpenCode v2. Behaviour and configuration may change
between `0.1.x` releases; support is best-effort with no SLA.

Jev (a small judgment model) decides what is still worth keeping; the plugin does the trimming. Your
stored conversation is never rewritten behind your back — only the request that goes to the model is
slimmed.

### What you get

- **Smaller context, lower cost.** Stale tool calls are dropped and bulky tool results trimmed. It only
  runs when you ask (`/compress`), when the model decides to, or when the context approaches its limit —
  never on every turn.
- **Jev judges, you stay in control.** Four modes; the default keeps anything an answer still references,
  with no model call at all.
- **Compress prose, not just tools.** `/compress` also asks Jev which older messages are no longer
  needed and drops them.
- **The model can tidy up by itself.** A `compress` tool lets the agent compress when it sees the context
  getting large.
- **See what happened.** A `▣ Jev Context Compactor | …` line in chat with a bar showing where it cut,
  a per-session list in the sidebar, and toasts.
- **No surprises.** If Jev can't help — no key, an error, or simply nothing worth cutting — OpenCode
  behaves exactly as before.

### Notes

- Needs `TYPESAFE_API_KEY` (bring your own key). Without it, the plugin does nothing.
