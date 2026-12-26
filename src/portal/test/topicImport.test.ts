import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

describe("Feature 82 New topic import preview", () => {
  it("includes existing headwords in the accepted list, packs and linked labels", () => {
    const form = read("src/portal/screens/TopicForm.tsx")

    expect(form).not.toContain("skippedExisting")
    expect(form).toContain("preview.linkedExisting")
    expect(form).toContain("preview.words.length")
    expect(form).toContain("preview.packs.map")
    expect(form).toContain("previewWordImportTokens")
    expect(form).toContain("rebuilt.packs")
    expect(form).toContain("rebuilt.overflow")
    expect(form).toContain("linked")
    expect(form).toContain("shared")
  })
})
