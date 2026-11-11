/**
 * Media & Thumbnail Normalization Utilities.
 */

// Elegant charcoal fallback SVG placeholder encoded as data URI
export const FALLBACK_THUMBNAIL_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360" fill="none">
      <rect width="640" height="360" fill="#1E1E1E"/>
      <circle cx="320" cy="180" r="44" fill="#292929" stroke="#333333" stroke-width="2"/>
      <path d="M312 164L336 180L312 196V164Z" fill="#FF5F1F"/>
    </svg>`
  );

/**
 * Normalizes a thumbnail URL.
 * - Fixes protocol-relative URLs (e.g. //yt3.ggpht.com/... -> https://yt3.ggpht.com/...)
 * - Provides reliable YouTube default fallback if URL is empty or malformed
 */
export function normalizeThumbnailUrl(url?: string, videoId?: string): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    if (videoId) {
      return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }
    return FALLBACK_THUMBNAIL_SVG;
  }

  const trimmed = url.trim();

  // Fix protocol-relative URLs
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  // Ensure http/https scheme
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:')) {
    return `https://${trimmed}`;
  }

  return trimmed;
}

/**
 * Selects best available thumbnail from YouTube snippet thumbnails object.
 * Priority: maxres -> high -> medium -> default -> fallback
 */
export function selectBestThumbnail(thumbnails?: any, videoId?: string): string {
  if (!thumbnails || typeof thumbnails !== 'object') {
    if (videoId) return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return FALLBACK_THUMBNAIL_SVG;
  }

  const candidate =
    thumbnails.maxres?.url ||
    thumbnails.high?.url ||
    thumbnails.medium?.url ||
    thumbnails.default?.url;

  return normalizeThumbnailUrl(candidate, videoId);
}

