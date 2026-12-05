// In-memory cache of useApi answers (never stored on disk), cleared whenever the token changes (sign-in, sign-out, expired
// session), so one account never sees another's data. At most MAX entries; the oldest goes first.
const MAX = 50;
const entries = new Map<string, unknown>();

export function cached<T>(key: string): T | undefined {
  return entries.get(key) as T | undefined;
}

export function remember(key: string, value: unknown): void {
  entries.delete(key);
  entries.set(key, value);
  if (entries.size > MAX) entries.delete(entries.keys().next().value as string);
}

export function clearApiCache(): void {
  entries.clear();
}
