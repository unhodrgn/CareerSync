import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig, m } from 'motion/react';

const loadAppFeatures = () => import('./appMotionFeatures').then((mod) => mod.default);

/** Crisp spring tuned for Operate-mode sliding pills (fast settle, no bouncy overshoot). */
export const PILL_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 36,
  mass: 0.85,
};

/**
 * Inner-app Motion provider (scoped to AppShell, GuestShell, and AuthFrame — never touches the landing page).
 * Lazy-loads domMax so layoutId shared-element transitions stay out of the first bundle,
 * and honors the user's prefers-reduced-motion setting automatically.
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadAppFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Shared-element pill background that glides smoothly between active tabs or sidebar links. */
export function SlidingPill({
  layoutId,
  className,
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <m.span
      layoutId={layoutId}
      className={className}
      transition={PILL_SPRING}
      aria-hidden="true"
    />
  );
}
