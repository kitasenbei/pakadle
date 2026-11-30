// The event list shows images as 88px squares. This makes a copy twice that size on its short
// side (sharp on high-density screens) and keeps the shape, so the chosen focus still applies.
const SHORT_SIDE = 176
const LONG_SIDE_LIMIT = SHORT_SIDE * 4

export async function makeThumbnail(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, SHORT_SIDE / Math.min(bitmap.width, bitmap.height))
    const width = Math.min(LONG_SIDE_LIMIT, Math.max(1, Math.round(bitmap.width * scale)))
    const height = Math.min(LONG_SIDE_LIMIT, Math.max(1, Math.round(bitmap.height * scale)))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    // JPEG has no transparency; white matches the card behind it.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No thumbnail'))), 'image/jpeg', 0.85),
    )
  } finally {
    bitmap.close()
  }
}

/** Where the small copy of an event's image is served; the version busts the cache when the image changes. */
export function thumbnailUrl(event: { id: number; background_updated_at: string | null }): string {
  return `/api/events/${event.id}/thumbnail?v=${encodeURIComponent(event.background_updated_at ?? '')}`
}

export function backgroundUrl(event: { id: number; background_updated_at: string | null }): string {
  return `/api/events/${event.id}/background?v=${encodeURIComponent(event.background_updated_at ?? '')}`
}
