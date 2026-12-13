/**
 * User-generated content sanitization & spreadsheet formula-injection protection.
 */

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_TAG_RE = /<[^>]*>/g;
const DANGEROUS_URI_RE = /^(?:javascript|data|vbscript):/i;

export function sanitizeText(value: unknown, maxLength = 500, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(CONTROL_CHARS_RE, '')
    .replace(HTML_TAG_RE, '')
    .trim();
  return cleaned.slice(0, maxLength);
}

export function sanitizeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function sanitizeTags(tags: unknown, maxCount = 20): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of tags) {
    const clean = sanitizeText(item, 40);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

export function sanitizeMetadata(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 30);
  const out: Record<string, string> = {};
  for (const [key, val] of entries) {
    const cleanKey = sanitizeText(key, 60);
    const cleanVal = sanitizeText(String(val ?? ''), 200);
    if (cleanKey && !DANGEROUS_URI_RE.test(cleanVal)) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

/**
 * Neutralizes spreadsheet formula prefixes (=, +, -, @, tab, carriage return)
 * and properly quotes RFC 4180 CSV cells.
 */
export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  text = text.replace(CONTROL_CHARS_RE, '');
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}
