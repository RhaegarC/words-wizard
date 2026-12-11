/**
 * Feature 42. Handwriting photos are normalised in the browser before upload:
 * the long edge is capped at 1600px and the result is JPEG. The dimension rule
 * is pure; the canvas work is verification-only.
 */

export const DICTATION_PHOTO_MAX_EDGE = 1600
export const DICTATION_PHOTO_QUALITY = 0.85

export interface Dimensions {
  readonly width: number
  readonly height: number
}

/** The largest size with the same aspect ratio that fits in `max` on each edge. */
export function fitWithin(width: number, height: number, max: number): Dimensions {
  const largest = Math.max(width, height)

  if (width <= 0 || height <= 0 || largest <= max) {
    return { width: Math.max(0, width), height: Math.max(0, height) }
  }

  const scale = max / largest

  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  }
}

/** Decode, scale and re-encode a chosen image as a JPEG blob. */
export async function normalisePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)

  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      throw new Error("The image has no dimensions.")
    }

    const size = fitWithin(
      bitmap.width,
      bitmap.height,
      DICTATION_PHOTO_MAX_EDGE,
    )
    const canvas = document.createElement("canvas")
    canvas.width = size.width
    canvas.height = size.height

    const context = canvas.getContext("2d")

    if (context === null) {
      throw new Error("The browser cannot normalise the photo.")
    }

    context.drawImage(bitmap, 0, 0, size.width, size.height)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob === null
            ? reject(new Error("The browser cannot encode the photo."))
            : resolve(blob),
        "image/jpeg",
        DICTATION_PHOTO_QUALITY,
      )
    })
  } finally {
    bitmap.close()
  }
}
