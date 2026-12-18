import { describe, expect, it } from "vitest"

import { draftOnlyWordIds, type AdminSnapshot } from "../admin"

function snapshot(
  topics: Array<{ id: string; status: "draft" | "active" }>,
  words: Array<{ id: string; topicIds: string[] }>,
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
      archivedAt: null,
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
