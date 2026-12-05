/** A link from stored or generated data is followed only when it is http(s): never `javascript:` or `data:`. */
export function safeUrl(url: string): string | undefined {
  try {
    return ['http:', 'https:'].includes(new URL(url).protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}
