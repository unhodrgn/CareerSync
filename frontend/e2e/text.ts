// UI text as the app shows it in English, read from the same file, so a wording change does not break the flows.
import en from '../src/i18n/en.ts';

type Key = keyof typeof en;

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
