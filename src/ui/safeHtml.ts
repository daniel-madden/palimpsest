/**
 * PALIMPSEST — XSS-Safe HTML Template & Label Lookup Helpers
 *
 * `html` is a tagged template literal that HTML-escapes every interpolated value
 * by default. Pre-sanitized or static markup fragments MUST be explicitly wrapped
 * in `raw(...)` (or produced by a nested `html` call) so every unescaped fragment
 * is auditable at the call site.
 */

// Persisted JSON must never qualify as a trusted template fragment.
const trusted = Symbol('trusted markup');
export interface SafeHtml {
  readonly [trusted]: true;
  readonly __safeHtml: string;
}

export function isSafeHtml(value: unknown): value is SafeHtml {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as SafeHtml)[trusted] === true &&
    typeof (value as SafeHtml).__safeHtml === 'string'
  );
}

/**
 * Escape untrusted or persisted text before interpolating into HTML text or attributes.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Mark a trusted static HTML string (such as an inline SVG icon) as safe to embed
 * inside an `html` template without escaping.
 */
export function raw(trustedHtml: string): SafeHtml {
  return { [trusted]: true, __safeHtml: trustedHtml };
}

function serializeInterpolation(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  if (isSafeHtml(value)) return value.__safeHtml;
  if (Array.isArray(value)) return value.map(serializeInterpolation).join('');
  return escapeHtml(value);
}

/**
 * Tagged template literal that escapes every interpolation by default.
 * Supports nested `SafeHtml` values and arrays of `SafeHtml` values.
 */
export function html(strings: TemplateStringsArray, ...values: unknown[]): SafeHtml {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i]!;
    if (i < values.length) {
      out += serializeInterpolation(values[i]);
    }
  }
  return { [trusted]: true, __safeHtml: out };
}

/** Extract the serialized HTML string from a `SafeHtml` fragment. */
export function renderHtml(fragment: SafeHtml): string {
  return fragment.__safeHtml;
}

/** Assign a `SafeHtml` fragment to an element's `innerHTML`. */
export function setSafeHtml(element: Element, fragment: SafeHtml): void {
  element.innerHTML = fragment.__safeHtml;
}

/**
 * Safe dictionary label lookup that blocks prototype-chain hits and guarantees
 * unknown keys never render the literal string "undefined".
 */
export function safeLabel<K extends string>(
  map: Readonly<Record<K, string>>,
  key: unknown,
  fallback = 'Unknown',
): string {
  if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key)) {
    const val = (map as Record<string, string>)[key];
    if (typeof val === 'string' && val.length > 0) {
      return val;
    }
  }
  return fallback;
}
