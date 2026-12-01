#!/usr/bin/env node
/**
 * Drives the real plugin (`dist/index.js`) through a fake v2 `ctx` with a mocked Jev endpoint (no network):
 * the compaction hook, the auto threshold (model window + system/tools), and manual `/compress` flags.
 * Run after `npm run build`.
 */
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

let passed = 0
const ok = (name) => {
  passed++
  console.log(`ok: ${name}`)
}

// isolate: no stray FAST_JEV_* from the shell, files in a temp dir, a fake key (never sent anywhere)
for (const k of Object.keys(process.env)) if (k.startsWith("FAST_JEV_")) delete process.env[k]
const dir = mkdtempSync(join(tmpdir(), "jcc-hooks-"))
process.env.FAST_JEV_STATS_FILE = join(dir, "stats.jsonl")
process.env.FAST_JEV_V2_LOG = join(dir, "plugin.log")
process.env.TYPESAFE_API_KEY = "test-key"

// mock Jev: keep calls, judge results stale, keep prose
globalThis.fetch = async (_url, init) => {
  const { questions } = JSON.parse(init.body)
  const answers = {}
  for (const k of Object.keys(questions)) {
    answers[k] = { noul: k.startsWith("result_") ? 0.05 : k.startsWith("drop_m") ? 0 : 0.9 }
  }
  return new Response(JSON.stringify({ answers }), { status: 200 })
}

const plugin = (await import("../dist/index.js")).default

async function boot(options = {}) {
  const hooks = {}
  const tools = []
  const calls = { prompt: [], compact: [] }
  await plugin.setup({
    options,
    session: {
      hook: async (name, cb) => {
        hooks[name] = cb
      },
      prompt: async (a) => calls.prompt.push(a),
      compact: async (a) => calls.compact.push(a),
    },
    tool: { transform: async (cb) => cb({ list: () => tools, add: (t) => tools.push(t) }) },
    model: {
      transform: async (cb) =>
        cb({
          list: () => [
            { providerID: "p", id: "small", limit: { context: 10_000 } },
            { providerID: "p", id: "huge", limit: { context: 1_048_576 } },
          ],
        }),
    },
  })
  return { hooks, tools, calls }
}

const BIG = "Z".repeat(6000)
const convo = () => [
  { role: "user", content: [{ type: "text", text: "please read the file" }] },
  { role: "assistant", content: [{ type: "tool-call", id: "c1", name: "read", input: { path: "big/file.md" } }] },
  { role: "tool", content: [{ type: "tool-result", id: "c1", name: "read", result: { type: "text", value: BIG } }] },
  { role: "assistant", content: [{ type: "text", text: "done" }] },
  { role: "user", content: [{ type: "text", text: "next" }] },
]
const event = (sessionID, model, extra = {}) => ({
  sessionID,
  model: { providerID: "p", id: model },
  system: [],
  tools: {},
  messages: convo(),
  ...extra,
})
const pruned = (ev) => JSON.stringify(ev.messages).includes("truncated by Jev")

// --- 1. compaction: default hands OpenCode the pruned transcript, no stats-line checkpoint ----------
{
  const { hooks } = await boot({ preserveRecentMessages: 2 })
  const ev = event("ses_C", "small")
  await hooks.compaction(ev)
  assert.equal(ev.result, undefined, "no result → OpenCode writes its own summary")
  assert.ok(pruned(ev) && !JSON.stringify(ev.messages).includes(BIG), "summariser input is pruned")
  ok("compaction: default prunes the summariser input and leaves `result` unset")
}
{
  const { hooks } = await boot({ preserveRecentMessages: 2, summaryStyle: "stats" })
  const ev = event("ses_S", "small")
  await hooks.compaction(ev)
  assert.match(ev.result?.summary ?? "", /^Jev Context Compactor -\d+%/, "opt-in style still sets the checkpoint")
  ok("compaction: explicit summaryStyle keeps the old checkpoint behaviour")
}

// --- 2. auto threshold: system prompt + tools count, window comes from the model -------------------
{
  const { hooks } = await boot()
  const small = event("ses_1", "small")
  await hooks.context(small)
  assert.ok(!pruned(small), "~1.5k tokens of 10k: not forced")
  ok("context: below threshold leaves the request alone")

  const withSystem = event("ses_2", "small", { system: [{ type: "text", text: "S".repeat(20_000) }] })
  await hooks.context(withSystem)
  assert.ok(pruned(withSystem), "+5k tokens of system prompt crosses 60% of the 10k window")
  ok("context: system prompt counts towards the threshold")

  const huge = event("ses_3", "huge", { system: [{ type: "text", text: "S".repeat(20_000) }] })
  await hooks.context(huge)
  assert.ok(!pruned(huge), "1M window is capped at 128k: ~6.5k tokens is far below 60%")
  ok("context: big-window models use the 128k cap")
}
{
  const { hooks } = await boot({ contextLimitTokens: 2000 })
  const ev = event("ses_4", "huge")
  await hooks.context(ev)
  assert.ok(pruned(ev), "explicit contextLimitTokens wins over the model window")
  ok("context: explicit contextLimitTokens overrides the model window")
}

// --- 3. manual `/compress`: per-session flags, real compaction, no chat prompt ---------------------
{
  const { hooks, tools, calls } = await boot()
  const compress = tools.find((t) => t.name === "compress")
  await compress.execute({}, { sessionID: "ses_A" })
  await compress.execute({}, { sessionID: "ses_B" })

  const b = event("ses_B", "huge")
  await hooks.context(b)
  assert.ok(pruned(b), "B's own flag forces B")
  const a = event("ses_A", "huge")
  await hooks.context(a)
  assert.ok(pruned(a), "A's flag survived B's request")
  ok("manual: two pending requests each reach their own session")

  const again = event("ses_A", "huge")
  await hooks.context(again)
  assert.ok(!pruned(again), "a flag is consumed once")
  ok("manual: a flag forces exactly one request")

  assert.deepEqual(calls.compact.map((c) => c.sessionID).sort(), ["ses_A", "ses_B"], "real compaction per session")
  assert.equal(calls.prompt.length, 0, "no stats message posted into the chat")
  ok("manual: triggers compaction, posts no chat message")
}

rmSync(dir, { recursive: true, force: true })
console.log(`\n${passed} checks passed`)
