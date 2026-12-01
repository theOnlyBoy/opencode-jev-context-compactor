import assert from "node:assert/strict"
import { proseDrops } from "../dist/prose.js"

let passed = 0
const ok = (name) => {
  passed++
  console.log(`ok: ${name}`)
}

// ---- proseDrops ------------------------------------------------------------
const asks = []
const fakeAsker = (noulByIndex) => ({
  async ask(_state, questions) {
    asks.push(Object.keys(questions))
    const answers = {}
    for (const key of Object.keys(questions)) {
      const i = Number(key.replace("drop_m", ""))
      answers[key] = { noul: noulByIndex(i) }
    }
    return { answers }
  },
})

const long = (n) => "x".repeat(n)
const lib = [
  { role: "user", text: long(500) }, // 0 candidate
  { role: "assistant", text: long(500) }, // 1 candidate
  { role: "user", text: "short" }, // 2 too small
  { role: "assistant", text: long(500), toolUses: [{}] }, // 3 has tools
  { role: "user", text: long(500) }, // 4 protected tail
  { role: "assistant", text: long(500) }, // 5 protected tail
]

// everything unnecessary -> only the two eligible indices drop
let drops = await proseDrops(fakeAsker(() => 0.9), lib, 2)
assert.deepEqual([...drops].sort(), [0, 1], "drops only eligible, non-tool, non-tail messages")
ok("proseDrops: eligibility (size / tools / protected tail)")

// threshold respected
drops = await proseDrops(fakeAsker(() => 0.5), lib, 2)
assert.equal(drops.size, 0, "nothing drops below threshold")
ok("proseDrops: threshold respected")

drops = await proseDrops(fakeAsker((i) => (i === 0 ? 0.95 : 0.1)), lib, 2)
assert.deepEqual([...drops], [0], "only messages Jev is sure about drop")
ok("proseDrops: per-message decision")

// no candidates -> no Jev call
asks.length = 0
drops = await proseDrops(fakeAsker(() => 0.9), [{ role: "user", text: "short" }], 2)
assert.equal(drops.size, 0, "no candidates, no drops")
assert.equal(asks.length, 0, "no Jev call when there are no candidates")
ok("proseDrops: no candidates -> no Jev call")

console.log(`\n${passed} checks passed`)
