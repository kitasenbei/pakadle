export const LIMITS = {
  name_length: 100,
  password_min: 10,
  password_max: 200,
  description_length: 500,
  round_name_length: 50,
  link_length: 255,
  background_bytes: 5 * 1024 * 1024,
  // The small copy the event list shows; the browser makes it when the image is uploaded.
  thumbnail_bytes: 256 * 1024,
  background_types: ['image/png', 'image/jpeg', 'image/webp'],
  participants_per_generation: 256,
  slots_per_match: 16,
} as const
