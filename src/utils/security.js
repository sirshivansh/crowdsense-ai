/**
 * Security utilities for safe input validation and HTML escaping.
 */
const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
};

const HTML_ESCAPE_RE = /[&<>"'/]/gi;

export const Security = {
  /**
   * Escapes HTML-significant characters to prevent XSS if a string is ever
   * placed in an HTML context (prefer textContent whenever possible).
   *
   * @param {unknown} str
   * @returns {string}
   */
  sanitize(str) {
    if (typeof str !== 'string') return '';
    return str.replace(HTML_ESCAPE_RE, (ch) => HTML_ESCAPE_MAP[ch]);
  },

  /**
   * Validates that a user-selected value belongs to an explicit allowlist.
   *
   * @param {unknown} value
   * @param {readonly unknown[]} allowed
   * @returns {boolean}
   */
  isValidSelection(value, allowed) {
    return Array.isArray(allowed) && allowed.includes(value);
  },
};
