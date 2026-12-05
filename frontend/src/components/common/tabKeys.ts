import type { KeyboardEvent } from 'react';

const KEYS = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];

/**
 * Keyboard for a tablist (WAI-ARIA tabs, automatic activation): set as the role="tablist" element's onKeyDown. Arrows move to
 * and select the next tab, wrapping at the ends; Home/End jump to the first/last. Selecting is the tab's own click, so each
 * page keeps its own state; give the selected tab tabIndex 0 and the others -1.
 */
export function onTabListKey(e: KeyboardEvent<HTMLElement>) {
  if (!KEYS.includes(e.key)) return;
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
  const i = tabs.findIndex((tab) => tab.contains(e.target as Node));
  if (i < 0) return;
  const n = tabs.length;
  const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key as 'Home'];
  e.preventDefault();
  tabs[to].focus();
  tabs[to].click();
}
