import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  animate,
  m,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import s from './Home.module.css';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/** Motion setup for the landing only (D97): lazy-loaded DOM features, reduced motion from the user's settings. */
const loadFeatures = () => import('./landingMotionFeatures').then((mod) => mod.default);

export function LandingMotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Fades, lifts and un-blurs its children once they scroll into view. */
export function Reveal({ children, className, delay = 0, id }: { children: ReactNode; className?: string; delay?: number; id?: string }) {
  return (
    <m.div
      id={id}
      className={className}
      initial={{ opacity: 0, y: 36, filter: 'blur(8px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.8, delay, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}

/** Shows a short text word by word on mount (hero) or when it scrolls into view. */
export function WordReveal({ text, onView = false }: { text: string; onView?: boolean }) {
  const words = text.split(' ');
  const shown = { opacity: 1, y: 0, filter: 'blur(0px)' };
  return (
    <>
      {words.map((word, idx) => (
        <m.span
          key={`${word}-${idx}`}
          className={s.word}
          initial={{ opacity: 0, y: '0.4em', filter: 'blur(10px)' }}
          {...(onView ? { whileInView: shown, viewport: { once: true, amount: 0.6 } } : { animate: shown })}
          transition={{ duration: 0.7, delay: 0.08 * idx, ease: EASE_OUT }}
        >
          {word}
        </m.span>
      ))}
    </>
  );
}

function FillWord({ word, progress, range }: { word: string; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.22, 1]);
  return (
    <m.span className={s.word} style={{ opacity }}>
      {word}
    </m.span>
  );
}

/** Colours a heading in word by word as it moves up through the viewport. */
export function ScrollFillText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.9', 'start 0.4'] });
  const words = text.split(' ');
  return (
    <span ref={ref} className={s.fillText}>
      {words.map((word, idx) => (
        <FillWord key={`${word}-${idx}`} word={word} progress={scrollYProgress} range={[idx / words.length, (idx + 1) / words.length]} />
      ))}
    </span>
  );
}

/** Counts the leading number of `value` up from 0 when it scrolls into view ("2 of 3" counts the 2). */
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const match = /^(\d+)(.*)$/.exec(value);
  const hasNumber = match !== null;
  const target = match ? Number(match[1]) : 0;
  const suffix = match ? match[2] : '';
  const count = useMotionValue(0);
  const rounded = useTransform(() => `${Math.round(count.get())}${suffix}`);

  useEffect(() => {
    if (!hasNumber || !inView) return;
    const controls = animate(count, target, { duration: 1.4, ease: EASE_OUT });
    return () => controls.stop();
  }, [inView, target, count, hasNumber]);

  if (!match) return <span>{value}</span>;
  return (
    <span ref={ref} aria-label={value}>
      <m.span aria-hidden="true">{rounded}</m.span>
    </span>
  );
}

/** Cycles big words with a mirrored reflection (decorative; give screen readers the words elsewhere). */
export function WordCycler({ words, interval = 2200 }: { words: string[]; interval?: number }) {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % words.length), interval);
    return () => window.clearInterval(timer);
  }, [words.length, interval, reduce]);

  const word = words[index];
  return (
    <span className={s.cycler} aria-hidden="true">
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={word}
          className={s.cyclerWord}
          data-tone={index}
          initial={{ opacity: 0, y: 28, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -28, filter: 'blur(8px)' }}
          transition={{ duration: 0.45, ease: EASE_OUT }}
        >
          <span className={s.cyclerFace}>{word}</span>
          <span className={s.cyclerMirror}>{word}</span>
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/** Tilts its child toward the pointer on devices that hover; flat everywhere else and with reduced motion. */
export function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const [canHover, setCanHover] = useState(false);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [6, -6]), { stiffness: 200, damping: 20 });
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-8, 8]), { stiffness: 200, damping: 20 });

  useEffect(() => {
    setCanHover(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }, []);

  const enabled = canHover && !reduce;
  return (
    <m.div
      className={className}
      style={enabled ? { rotateX, rotateY, transformPerspective: 1000 } : undefined}
      onPointerMove={(event) => {
        if (!enabled) return;
        const rect = event.currentTarget.getBoundingClientRect();
        px.set((event.clientX - rect.left) / rect.width - 0.5);
        py.set((event.clientY - rect.top) / rect.height - 0.5);
      }}
      onPointerLeave={() => {
        px.set(0);
        py.set(0);
      }}
    >
      {children}
    </m.div>
  );
}

/** Moves its child a little slower than the page as it scrolls by. */
export function Parallax({ children, className, distance = 48 }: { children: ReactNode; className?: string; distance?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);
  return (
    <m.div ref={ref} className={className} style={{ y }}>
      {children}
    </m.div>
  );
}

/** Decorative full-width photo behind a section; it drifts a little slower than the page. */
export function Backdrop({ src, className, eager = false }: { src: string; className?: string; eager?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['-5%', '5%']);
  return (
    <div ref={ref} className={`${s.backdrop} ${className ?? ''}`} aria-hidden="true">
      <m.img src={src} alt="" style={{ y }} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </div>
  );
}

/** A cloud image drifting slowly sideways and back, forever; it stays put when reduced motion is on. */
export function DriftingCloud({
  src,
  className,
  distance = 90,
  duration = 40,
}: {
  src: string;
  className?: string;
  distance?: number;
  duration?: number;
}) {
  return (
    <m.img
      src={src}
      alt=""
      aria-hidden="true"
      className={className}
      animate={{ x: [0, distance, 0] }}
      transition={{ duration, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}

/** Rises, straightens and grows the hero preview as the page scrolls toward it. */
export function HeroRise({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start 0.25'] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [18, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [40, 0]);
  return (
    <m.div
      ref={ref}
      className={className}
      style={{ scale, rotateX, y, transformPerspective: 1400 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.9, delay: 0.5, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}

/**
 * Advances an index every `interval` ms until the user pauses it or picks an item.
 * Returns the index, a setter that stops the auto-advance, and the paused flag with its toggle.
 */
export function useAutoAdvance(count: number, interval: number) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    if (reduce || paused || hovered) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), interval);
    return () => window.clearInterval(timer);
  }, [count, interval, reduce, paused, hovered]);

  return {
    index,
    running: !reduce && !paused,
    hovered,
    choose: (next: number) => {
      setIndex(next);
      setPaused(true);
    },
    togglePaused: () => setPaused((p) => !p),
    hoverProps: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: () => setHovered(true),
      onBlur: () => setHovered(false),
    },
  };
}

export { AnimatePresence, m, EASE_OUT };
