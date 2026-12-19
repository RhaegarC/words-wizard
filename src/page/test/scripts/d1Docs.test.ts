import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

describe("D1 command documentation", () => {
  it("uses the DB binding and the Worker Wrangler config in SQL examples", () => {
    const worker = read("docs/develop/worker.md")
    const operations = read("docs/operations.md")

    expect(worker).toContain(
      "pnpm exec wrangler d1 execute DB --local --config worker/wrangler.jsonc --file=../docs/develop/content/scripts/InitData.sql",
    )
    expect(worker).not.toContain("d1 execute words-wizard-prd")
    expect(operations).toContain(
      "pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc",
    )
    expect(operations).not.toContain("d1 execute words-wizard-prd")
  })
})
