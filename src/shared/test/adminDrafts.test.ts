import { describe, expect, it } from "vitest"

import { draftOnlyWordIds, type AdminSnapshot } from "../admin"

function snapshot(
  topics: Array<{ id: string; status: "draft" | "active"; createdAt?: number }>,
  words: Array<{
    id: string
    topicIds: string[]
    archivedAt?: number | null
    createdAt?: number
  }>,
): AdminSnapshot {
  return {
    contentVersion: "0.1.0",
    dataset: "dev",
    topics: topics.map((topic, index) => ({
      id: topic.id,
      title: topic.id,
      titleZh: topic.id,
      icon: "T",
      description: "d",
      descriptionZh: "d",
      sortOrder: index + 1,
      status: topic.status,
      archivedAt: null,
      ...(topic.createdAt === undefined ? {} : { createdAt: topic.createdAt }),
    })),
    packs: [],
    words: words.map((word) => ({
      id: word.id,
      text: word.id,
      phonetic: "",
      partOfSpeech: "",
      meaningEn: "",
      meaningZh: "",
      definitionEn: "",
      definitionZh: "",
      examples: [],
      image: null,
      level: 1,
      tags: [],
      topicIds: word.topicIds,
      archivedAt: word.archivedAt ?? null,
      ...(word.createdAt === undefined ? {} : { createdAt: word.createdAt }),
    })),
    memberships: [],
  }
}

describe("draftOnlyWordIds", () => {
  it("hides words that belong only to draft topics", () => {
    const hidden = draftOnlyWordIds(
      snapshot(
        [
          { id: "live", status: "active" },
          { id: "draft", status: "draft" },
        ],
        [
          { id: "w-draft", topicIds: ["draft"] },
          { id: "w-shared", topicIds: ["live", "draft"] },
          { id: "w-live", topicIds: ["live"] },
          { id: "w-free", topicIds: [] },
        ],
      ),
    )

    expect([...hidden]).toEqual(["w-draft"])
  })

  it("does not hide a live word reused into a draft topic created later", () => {
    const hidden = draftOnlyWordIds(
      snapshot(
        [{ id: "draft", status: "draft", createdAt: 200 }],
        [
          { id: "w-reused", topicIds: ["draft"], createdAt: 100 },
          { id: "w-new", topicIds: ["draft"], createdAt: 200 },
        ],
      ),
    )

    expect([...hidden]).toEqual(["w-new"])
  })

  it("keeps archived library words visible when linked into a draft", () => {
    const hidden = draftOnlyWordIds(
      snapshot(
        [{ id: "draft", status: "draft" }],
        [{ id: "w-archived", topicIds: ["draft"], archivedAt: 123 }],
      ),
    )

    expect(hidden.size).toBe(0)
  })

  it("hides nothing when there are no draft topics", () => {
    const hidden = draftOnlyWordIds(
      snapshot(
        [{ id: "live", status: "active" }],
        [{ id: "w-free", topicIds: [] }],
      ),
    )

    expect(hidden.size).toBe(0)
  })
})
