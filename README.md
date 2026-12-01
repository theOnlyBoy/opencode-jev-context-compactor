# 🗜️ opencode-jev-context-compactor

<p>
  <img alt="status: beta" src="https://img.shields.io/badge/status-beta-orange">
  <a href="https://www.npmjs.com/package/opencode-jev-context-compactor"><img alt="npm version" src="https://img.shields.io/npm/v/opencode-jev-context-compactor?color=blue&include_prereleases"></a>
  <img alt="license: MIT" src="https://img.shields.io/badge/license-MIT-green">
  <img alt="OpenCode v2" src="https://img.shields.io/badge/OpenCode-v2%20(tested%202.4.3)-111">
  <img alt="scored by Jev" src="https://img.shields.io/badge/scored%20by-Jev-9b59b6">
  <img alt="node" src="https://img.shields.io/badge/node-%E2%89%A5%2022-brightgreen">
</p>

> ⚠️ **Beta (`0.1.x`).** Behaviour and settings may still change. Best-effort, no support promise —
> [open an issue](https://github.com/theOnlyBoy/opencode-jev-context-compactor/issues) if something breaks.

**Keeps your OpenCode v2 sessions lean.** Long sessions fill up with old tool output — files read an hour
ago, test runs since fixed, searches nobody needs. This plugin asks [Jev](https://docs.typesafe.ai), a small
and cheap judgment model, which of those still matter, then trims the rest from what goes to your model.
Your saved conversation is never rewritten.

## ⚡ Quick start

1. Add it to your OpenCode v2 config (`~/.config/opencode/opencode.json`):

   ```jsonc
   {
     "plugins": ["opencode-jev-context-compactor@beta"]
   }
   ```

2. Make `TYPESAFE_API_KEY` available to OpenCode (your own key from TypeSafe).
3. Restart OpenCode. That's it — it works in the background.

No key, or Jev unreachable? The plugin simply does nothing, and OpenCode behaves as before.

**Upgrading:** OpenCode keeps its cached copy of a plugin, so to move to a new release, put the exact
version in the entry (`"opencode-jev-context-compactor@0.1.0-beta.3"`) and restart.

## 🕹️ Using it

It kicks in three ways:

- **On its own** — when a request reaches 60 % of your model's context window (counting the system prompt
  and tool definitions too; windows above 128k tokens are treated as 128k, so trimming starts early enough
  to save money).
- **When you ask** — type `/compress` in the TUI. It trims now, then OpenCode compacts the session as usual —
  but its summary is written from the trimmed conversation, so it's cheaper and keeps what still matters.
- **When the agent asks** — the model gets a `compress` tool it can call when it notices the context is
  getting heavy.

Normal turns below the threshold are left completely alone.

## 👀 What you'll see

- **A toast** — `compressing…`, then something like `▣ Jev Context Compactor | -49% · -4.1K removed,
  3.2K left`, or `nothing to compress`.
- **A sidebar list** — one line per compression in this session (`• -49% 4.1K→3.2K` and the time).
- **Nothing in the chat** from the plugin itself. After `/compress` you'll see OpenCode's normal compaction
  summary.

## 🛡️ What it won't do

- **Rewrite your history.** Only the request sent to the model is trimmed; the stored session stays as it
  was (until OpenCode itself compacts it, as it always does).
- **Delete on a guess.** Jev's answers can only *shorten* an old tool result (the first lines stay, with a
  note to re-run the tool). Removing a call outright needs proof: the same call was repeated later, or a
  failed call was later fixed.
- **Touch protected tools.** Results from todos, subagents, skills, questions, edits and writes (and any
  `protectedFiles`) are never trimmed.
- **Forget what's still in use — automatically.** On its own it keeps the last couple of messages and
  anything a later message refers to (a file path, a command, an id). `/compress` is deliberately bolder:
  you asked, so Jev judges everything that isn't protected.

## 📤 What is sent to Jev

When it runs, the plugin sends Jev (TypeSafe's API) the conversation text with long messages shortened, the
names and inputs of tool calls (shortened), and your last three prompts as context. Tool **outputs** are not
sent — only a short note about each one. On `/compress` it also sends older chat messages (up to 2,000
characters each) to ask which ones are no longer needed.

Cost and speed: one Jev request per run (two on `/compress`), typically 0.3–0.9 s each in our logs; a call
judged once is not asked about again in the same session.

## ⚙️ Settings

Optional — the defaults are meant to be left alone. Set them as plugin options:

```jsonc
{
  "plugins": [
    { "package": "opencode-jev-context-compactor@beta", "options": { "autoAtPercent": 50 } }
  ]
}
```

| option | default | what it does |
|---|---|---|
| `autoAtPercent` | `60` | start trimming when a request fills this % of the context window |
| `contextLimitTokens` | `0` (auto) | the window to measure against: `0` = your model's, capped at 128k; a number pins it |
| `preserveRecentMessages` | `10` | recent messages left as-is when OpenCode compacts (automatic trimming keeps at most the last 2; `/compress` keeps none) |
| `protectedTools` | todos, subagent, skill, question, edit, write, patch | tool results that are never trimmed; `[]` turns this off |
| `protectedFiles` | — | path patterns (e.g. `"src/**"`) whose tool results are never trimmed |
| `prune` | `true` | `false` turns trimming off entirely |
| `strategy` | `factsFirst` | `factsFirst`: keep what later messages refer to without asking Jev, ask about the rest · `judgement`: ask Jev about everything · `deterministic`: no Jev calls, just shorten old results · `auto`: `factsFirst` when something can be pinned, else `judgement` |
| `keepThreshold` | `0.15` | how sure Jev must be that something still matters to keep it whole |
| `minResultChars` | `4000` | leave OpenCode's own compaction alone when the session holds less tool output than this |
| `minReductionRatio` | `0.1` | skip compaction when trimming would save less than this share |
| `summaryStyle` | unset | leave unset. Set it to hand OpenCode our own text as the compaction summary instead of its own: `stats`, `outline`, `verbatim`, or `minimal` (a stats line only — the model then forgets older history) |
| `model` | `jev-1.13.0` | Jev model |
| `timeoutMs` | `30000` | give up on a Jev request after this long |

Most settings also have an environment variable (`FAST_JEV_AUTO_AT_PERCENT`, `FAST_JEV_PRESERVE_RECENT`,
`FAST_JEV_PROTECTED_TOOLS`, …). Plugin options win over environment variables.

## 🩺 Troubleshooting

- **Nothing seems to happen.** Usually there's nothing worth trimming yet. Check the log:
  `$TMPDIR/opencode-jev-context-compactor.log` — `context.skip` lines say why (`not-forced`, `no-gain`).
- **`nothing to compress` after `/compress`.** The session has no old tool output left to trim.
- **No log at all.** The plugin didn't load — check the entry is under `"plugins"` (v2) and restart
  OpenCode. (Without `TYPESAFE_API_KEY` it still loads and logs `setup`; it just never trims.)
- **Stats file:** `$XDG_DATA_HOME/opencode/jev-context-compactor/stats.jsonl` (default
  `~/.local/share/…`), one line per run.

## 🔬 Develop

```sh
npm install
npm run build     # tsc → dist/
npm test          # policy · mapper · facts · cache · prose · manual · config · hooks
npm run demo      # offline, deterministic
```

Bug reports and small, focused PRs are welcome — see `CONTRIBUTING.md`, keep `npm test` green.
[Issues](https://github.com/theOnlyBoy/opencode-jev-context-compactor/issues) ·
[Pull requests](https://github.com/theOnlyBoy/opencode-jev-context-compactor/pulls)

## 🙏 Credits & licence

The scoring engine is the vendored `fast-jev-compaction` library (MIT) by
[tamaratran](https://github.com/tamaratran/fast-jev-compaction), kept byte-identical; the OpenCode v2
adapter, mapper and policy are this project's. See `src/vendor/fast-jev-compaction/LICENSE` and
`THIRD_PARTY_NOTICES.md`. MIT — see `LICENSE`.
