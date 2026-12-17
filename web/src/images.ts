// Photos are made smaller on the device before they are locked: a bill stays readable at 2000 px.
// PDFs and statements are kept exactly as they are.

const MAX_SIDE = 2000
const THUMB_SIDE = 240

async function decode(blob: Blob): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(blob)
  } catch {
    return null
  }
}

function draw(img: ImageBitmap, side: number): HTMLCanvasElement {
  const scale = Math.min(1, side / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * scale))
  c.height = Math.max(1, Math.round(img.height * scale))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

const toBlob = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('The photo could not be read.'))), 'image/jpeg', q))

/** The bytes to keep, their type and name, and a small preview for images. */
export async function prepare(file: Blob & { name?: string }): Promise<{ bytes: Uint8Array; mime: string; name: string; thumb?: string }> {
  const name = file.name || 'file'
  const original = { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || 'application/octet-stream', name }
  if (!file.type.startsWith('image/')) return original
  const img = await decode(file)
  if (!img) return original
  try {
    const thumb = draw(img, THUMB_SIDE).toDataURL('image/jpeg', 0.7)
    // Already small: keep the original bytes.
    if (Math.max(img.width, img.height) <= MAX_SIDE && file.size <= 900 * 1024) return { ...original, thumb }
    const small = await toBlob(draw(img, MAX_SIDE), 0.85)
    if (small.size >= file.size) return { ...original, thumb }
    return { bytes: new Uint8Array(await small.arrayBuffer()), mime: 'image/jpeg', name: name.replace(/\.[^.]+$/, '') + '.jpg', thumb }
  } finally {
    img.close()
  }
}

const FOOD_SIDE = 1280

/** A food photo: always drawn again, small, as JPEG. That also drops what the camera wrote in it (place, phone). */
export async function mealPhoto(file: Blob): Promise<{ bytes: Uint8Array; thumb: string }> {
  const img = await decode(file)
  if (!img) throw new Error('That picture could not be read. Try a JPG or PNG.')
  try {
    const small = await toBlob(draw(img, FOOD_SIDE), 0.8)
    return { bytes: new Uint8Array(await small.arrayBuffer()), thumb: draw(img, THUMB_SIDE).toDataURL('image/jpeg', 0.7) }
  } finally {
    img.close()
  }
}

export function megabytes(n: number): string {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`
}
