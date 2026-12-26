// Turns what the user typed into a Personal Meeting Link, or null.

const ZOOM_HOST_RE = /(^|\.)(zoom\.us|zoom\.com|zoom-x\.de)$/;
const PATH_RE = /^\/(j\/\d{9,11}|my\/[A-Za-z0-9.]+)\/?$/;
const ALIAS_RE = /^[A-Za-z][A-Za-z0-9.]{4,39}$/;

export function toMeetingLink(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;

  const digits = text.replace(/[\s-]/g, '');
  if (/^\d{9,11}$/.test(digits)) return `https://zoom.us/j/${digits}`;
  if (ALIAS_RE.test(text) && !ZOOM_HOST_RE.test(text)) return `https://zoom.us/my/${text}`;

  let url;
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (!ZOOM_HOST_RE.test(url.hostname) || !PATH_RE.test(url.pathname)) return null;
  return url.href;
}
