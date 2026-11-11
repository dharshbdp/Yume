/**
 * Universal text normalization & HTML entity decoder.
 * Handles named entities (&amp;, &quot;, &#39;, &apos;, &lt;, &gt;, &ndash;, &mdash;, &hellip;)
 * and numeric entities (decimal &#123; and hexadecimal &#x1F600;).
 */
export function decodeHtmlEntities(str?: string): string {
  if (!str) return '';

  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    });
}

/**
 * Truncates text cleanly at word boundaries with ellipsis.
 */
export function truncateText(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text || '';
  const trimmed = text.substring(0, maxLength);
  const lastSpace = trimmed.lastIndexOf(' ');
  return lastSpace > 0 ? `${trimmed.substring(0, lastSpace)}…` : `${trimmed}…`;
}

