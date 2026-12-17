// The size limit of one MCP tool result. Claude Code puts a tool result into the model's context
// only up to about 50 000 characters; a longer one is replaced by a short preview. Every result of
// this server stays below RESULT_LIMIT, so the model always sees all of it.

/** The most characters of one serialized tool result. */
export const RESULT_LIMIT = 45_000;

/** The length of a value as the server sends it (minified JSON). */
export const resultChars = (value) => JSON.stringify(value).length;

/** The first maxChars characters of text, never ending inside a surrogate pair. */
export function cutText(text, maxChars) {
  if (text.length <= maxChars) return text;
  let end = Math.max(0, maxChars);
  const code = text.charCodeAt(end - 1);
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end--;
  return text.slice(0, end);
}
