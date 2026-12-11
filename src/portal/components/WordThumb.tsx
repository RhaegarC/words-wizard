import type { WordThumbSource } from "../thumbnail"
import { wordThumbnail } from "../thumbnail"

/** One word's image or emoji; decorative, because the row's text names it. */
export function WordThumb({
  word,
  className,
}: {
  word: WordThumbSource | undefined
  className?: string
}) {
  const art = wordThumbnail(word)

  if (art.kind === "image") {
    return <img src={art.src} alt="" className={className} />
  }

  return (
    <span className={className} aria-hidden="true">
      {art.value}
    </span>
  )
}
