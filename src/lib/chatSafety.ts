// Shared safety helper to detect external links / executable URI schemes in customer live chat messages.
// Designed to block phishing and malware links without flagging normal emails or punctuated sentences.

const PROTOCOL_OR_SCHEME_RE = /\b(?:https?|ftp|javascript|data|vbscript)\s*:/i;
const WWW_LINK_RE = /\bwww\.[a-z0-9-]+(?:\.[a-z]{2,})+/i;
const SHORTENER_LINK_RE =
  /\b(?:bit\.ly|tinyurl\.com|t\.co|rb\.gy|cutt\.ly|is\.gd|shorturl\.at|goo\.gl|tiny\.cc)\/\S*/i;
const BARE_DOMAIN_LINK_RE =
  /(?<![@\w.-])(?:[a-z0-9-]{2,}\.)+(?:com|net|org|ng|xyz|top|click|link|shop|info|io|me|app|live|ru|tk|ml|ga|cf|gq|biz|co|uk|us|online|site|store|vip|cc|ws)\b(?=\/|\?|\s|$|[),.;!?])/i;

export const CHAT_LINK_BLOCKED_MESSAGE =
  "For everyone's safety, website links are not allowed in Live Chat. Please send plain text details or upload a clear photo/receipt instead.";

/**
 * Returns true if the text contains a website URL, shortener link, or script URI scheme.
 * Safe emails (e.g. name@gmail.com) and decimal prices (e.g. 15000.00) are allowed.
 */
export function containsSuspiciousLink(text: string): boolean {
  const value = (text || '').trim();
  if (!value) return false;

  if (PROTOCOL_OR_SCHEME_RE.test(value)) return true;
  if (WWW_LINK_RE.test(value)) return true;
  if (SHORTENER_LINK_RE.test(value)) return true;

  // Strip valid email addresses before checking bare domain names so customers can share emails safely.
  const withoutEmails = value.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '');
  if (BARE_DOMAIN_LINK_RE.test(withoutEmails)) return true;

  return false;
}
