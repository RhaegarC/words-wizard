/**
 * Feature 46. The image-first rule for portal word rows: an authored image
 * wins, otherwise the emoji, otherwise the book placeholder. Kept pure so the
 * two PackContents sites cannot disagree.
 */

export interface WordThumbSource {
  readonly image: string | null
  readonly emoji?: string | null
}

export type WordThumbnail =
  | { readonly kind: "image"; readonly src: string }
  | { readonly kind: "emoji"; readonly value: string }

export function wordThumbnail(word: WordThumbSource | undefined): WordThumbnail {
  const image = word?.image?.trim() ?? ""

  if (image !== "") {
    return { kind: "image", src: image }
  }

  return { kind: "emoji", value: word?.emoji ?? "📘" }
}
