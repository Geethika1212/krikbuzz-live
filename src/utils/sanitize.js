/**
 * Strips control characters, collapses excessive whitespace, and trims text.
 * Note: Frontend ALWAYS renders user/AI text with textContent (never unsafe innerHTML).
 */
export function sanitizePlainText(input, maxLength = 500) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
}

/**
 * Strips basic markdown fences / script tags from AI output before returning to clients.
 */
export function sanitizeAiText(input, maxLength = 1500) {
  if (typeof input !== 'string') return '';
  return sanitizePlainText(
    input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<[^>]+>/g, ''),
    maxLength
  );
}

/**
 * Redacts obvious sensitive patterns (API keys, emails, Bearer tokens) before any external LLM call.
 */
export function stripSensitiveData(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .slice(0, 600);
}
