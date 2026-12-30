import type { Location } from 'react-router';

/** Link state that tells the next page where the visitor came from, for its back link. */
export interface CameFrom {
  from: string;
}

export function cameFrom({ pathname, search }: Pick<Location, 'pathname' | 'search'>): CameFrom {
  return { from: `${pathname}${search}` };
}

/** The page a link state names, or null when the page was opened directly (a shared link, a new tab). */
export function fromOf(state: unknown): string | null {
  const from = (state as Partial<CameFrom> | null)?.from;
  return typeof from === 'string' && from.startsWith('/') ? from : null;
}
