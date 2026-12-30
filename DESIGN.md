---
name: CareerSync
description: Criteria-based AI hiring & job matching platform. Unified light sky-stage, Deep Forest, Emerald, and Jet Black palette (landing per D97, inner UI scoped via `[data-theme='app']` in `frontend/src/styles/app.css` over `tokens.css`).
scope:
  app: landing, seeker workspace, recruiter workspace, and auth surfaces
colors:
  bg: "#f4f9fc"
  panel: "#f3f6f8"
  surface: "#ffffff"
  sunken: "#f3f6f8"
  chip: "#ebeff3"
  chip-hover: "#dfe5ec"
  tag: "#e6f2fa"
  sky-top: "#cfe6f5"
  sky-mid: "#e6f2fa"
  sky-low: "#f4f9fc"
  ink: "#111315"
  ink-2: "#343a40"
  muted: "#4b5563"
  line: "#dfe5ec"
  line-strong: "#c5d6e3"
  accent: "#19c38d"
  accent-bright: "#24d69e"
  accent-hover: "#14aa7a"
  on-accent: "#06251c"
  accent-soft: "#d8f6ea"
  accent-wash: "#e6f9f1"
  ring: "#19c38d"
  accent-text: "#0b6e4f"
  focus: "#0f766e"
  focus-on-dark: "#a7f3d0"
  halo: "0 0 0 3px rgb(25 195 141 / 0.28)"
  disabled: "#e7eaee"
  on-disabled: "#8b929b"
  ai: "#0b6e4f"
  ai-text: "#0b6e4f"
  ai-soft: "#e6f9f1"
  ai-line: "#b7ebd6"
  ai-on-dark: "#a7f3d0"
  ai-gradient: "linear-gradient(in oklab 135deg, #19c38d, #0d8a64)"
  scrim: "rgb(7 9 8 / 0.56)"
  match-from: "#093126"
  match-to: "#0d3e30"
  match-deep: "#070908"
  on-match: "#ffffff"
  on-match-muted: "rgb(255 255 255 / 0.78)"
  blue: "#0e7490"
  blue-soft: "#e6f2fa"
  blue-text: "#0c4a6e"
  danger: "#b42318"
  danger-soft: "#fef3f2"
  danger-line: "#f04438"
  gap: "#b45309"
  gap-strong: "#92400e"
  gap-line: "#f3dba4"
  gap-soft: "#fff9ec"
  gap-badge: "#fef2d6"
typography:
  family: "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif"
  weights: [400, 500, 600, 700]
  section: { fontSize: "22px", fontWeight: 700 }
  title: { fontSize: "clamp(24px, 2.6vw, 32px)", fontWeight: 700 }
  card-title: { fontSize: "18px", fontWeight: 700 }
  heading: { fontSize: "18px", fontWeight: 700 }
  body: { fontSize: "16px", fontWeight: 400 }
  control: { fontSize: "14.5px", fontWeight: 500 }
  meta: { fontSize: "13.5px", fontWeight: 400 }
  caption: { fontSize: "12.5px", fontWeight: 400 }
  tiny: { fontSize: "12px", fontWeight: 500 }
rounded:
  sm: "8px"
  chip: "10px"
  md: "12px"
  card: "18px"
  match: "20px"
  panel: "24px"
  pill: "999px"
shadow:
  card: "0 2px 8px rgb(16 24 40 / 0.04), 0 1px 2px rgb(16 24 40 / 0.02)"
  float: "0 10px 30px rgb(16 24 40 / 0.08)"
  pop: "0 24px 60px rgb(16 24 40 / 0.1)"
spacing: [4, 8, 12, 14, 16, 20, 24, 32]
layout:
  breakpoints: ["1200px", "1120px", "960px", "720px", "640px"]
  sidebar-expanded: "248px"
  sidebar-collapsed: "72px"
  topbar-height: "64px"
  aside: "330px"
---

# Design System: CareerSync

Base tokens live in [`frontend/src/styles/tokens.css`](frontend/src/styles/tokens.css); the inner app palette overrides live under `[data-theme='app']` in [`frontend/src/styles/app.css`](frontend/src/styles/app.css), bringing the landing page's full light sky-stage, Emerald, Deep Forest, and Jet Black palette across the Seeker and Recruiter workspaces without altering the landing page.

## Overview

**Current codebase state (D87, D96; landing per D97):** The marketing landing page (`pages/public/Home.tsx`) is light: a sky-gradient stage (`--mkt-sky-top` / `--mkt-sky-mid` / `--mkt-sky-low`) under our own generated landscape photos (sky with drifting clouds, meadow, hills, dusk valley in `assets/landing/bg/`, faded into white at their edges, D128), a floating pill navigation, white sections with `22px–32px` rounded cards on `--mkt-light-card`, Jet Black and Emerald pill buttons, Motion effects (`motion/react` through `pages/public/landingMotion.tsx`) inside `MotionConfig reducedMotion="user"`, and real product screenshots next to the interactive `LandingPreview`. All authenticated workspaces, auth pages (sky-stage backdrop with Deep Forest split-frame), and AI voice interview rooms inherit this exact landing palette via `[data-theme='app']` — airy sky-tinted canvas (`#f4f9fc` with a subtle `#e6f2fa` top wash), frosted glass sidebar and `64px` top utility bar (`AppShell.tsx`), crisp white `18px–20px` cards (`#ffffff`) on sky-cool hairlines (`#dfe5ec`), Jet Black primary pills (`#111315`), luminous Emerald gradient CTAs (`#24d69e` → `#19c38d` → `#14aa7a` with `#06251c` dark forest ink for WCAG AAA 7.16:1 contrast), Deep Forest match/evaluation panels (`#0d3e30` → `#093126` → `#070908` with emerald radial glow), Mint verbatim CV evidence callouts (`#d8f6ea`), and Amber verification warnings (`#fff9ec`).

**Key characteristics:**
- One palette for both roles. Seekers and companies share every color; the role shows in the navigation and wording only.
- Responsive web: CSS `@media` rules (`1200px`, `1120px`, `960px`, `720px`, `640px`) collapse multi-column grids, switch data tables into stacked mobile cards, and provide focus-trapped drawer navigation.
- UI copy is in English (default, `en.ts`), Korean (`ko.ts`, the source of the keys) and Vietnamese (`vi.ts`) with full key parity, switched at runtime by `LanguageSwitcher` (D94, D99).
- Motion is feedback: landing-derived `cubic-bezier(0.22, 1, 0.36, 1)` transitions, short fade-and-rise page/split-pane entrances (`transform` and `opacity` only), animated AI score rings and criterion bars, lists that fade in as one piece, and lazy-loaded `domMax` shared-element sliding pills on tabs and sidebar navigation (`appMotion.tsx`); all animations honor `prefers-reduced-motion: reduce`.

## Colors

- **Airy Sky Canvas (`--ds-bg`, `#f4f9fc`) & Sky Wash (`#cfe6f5` → `#e6f2fa` → `#f4f9fc`):** the light sky-tinted workspace backdrop derived from the landing stage (`--mkt-sky-*`), fixed to the viewport. The top bar repeats the same wash, opaque, so it and the see-through sidebar read as one surface while the page scrolls.
- **Surface (`--ds-surface`, `#ffffff`) & Cool Sky Wells (`--ds-panel` / `--ds-sunken`, `#f3f6f8`):** crisp white cards over soft sky-tinted recessed inputs and list surfaces (`--mkt-light-card`).
- **Chips (`--ds-chip`, `#ebeff3`, hover `#dfe5ec`) & Sky Tags (`--ds-tag` / `--ds-blue-soft`, `#e6f2fa`):** segmented pill tracks, neutral chips, and sky-harmonized info badges (`#0c4a6e` text on `#e6f2fa`).
- **Ink (`--ds-ink`, `#111315`), ink-2 (`#343a40`), muted (`#4b5563`):** headings and selected pills; body copy; metadata and placeholders.
- **Lines (`--ds-line`, `#dfe5ec`, strong `#c5d6e3`):** sky-cool hairlines inside cards and control borders.
- **Emerald Accent (`--ds-accent`, `#19c38d`, bright `#24d69e`, hover `#14aa7a`, `--ds-on-accent`, `#06251c`):** luminous vertical-gradient primary CTAs, score rings, and checked toggles. Never pairs bright emerald with white text.
- **Jet Black Ink Action (`--ds-ink-btn`, `#111315`, hover `#252a2e`):** primary workspace action pills and active navigation items with crisp dark pill elevation.
- **Focus (`--ds-focus`, `#0f766e`) & Halo (`0 0 0 3px rgb(25 195 141 / 0.28)`):** keyboard-only `:focus-visible` outlines. Dark panels switch the outline to `--ds-focus-on-dark` (`#a7f3d0`), because the teal one is only 2.6:1 on Deep Forest.
- **Deep Forest Match Gradient (`#0d3e30` → `#093126` → `#070908` with radial `rgb(25 195 141 / 0.22)` glow):** match score cards, AI fit summaries, and auth split panels. White text with `#a7f3d0` / `rgb(255 255 255 / 0.78)` secondary text.

### Named rules
**The Dark Ink On Mint Rule.** Emerald (`#19c38d`) carries dark forest ink (`#06251c`, 7.16:1 WCAG AAA), never white text.

**The Black Is Selected Rule.** Selected tabs, active sidebar items, and pressed filter pills use Jet Black (`#111315`) with white text or crisp surface elevation.

**The Amber Is Absence Rule.** Amber (`--color-gap*`) marks missing CV skills/certificates and verification prompts.

**The Red Is For Errors Rule.** Danger red (`--color-danger*`) marks validation errors, failed requests, and destructive confirmations.

**The Points Not Percent Rule (D47).** Seeker match scores display `pts` (`Math.floor`), never `%`, so scores are never mistaken for hiring probabilities.

**The Tinted Shadow Rule.** Shadows and scrims are tinted (navy on light surfaces, forest on dark), never pure black, and the light comes from above. Two-color gradients interpolate in OKLab.

**The Logo Colors Stay In The Logo Rule.** `LogoMark` keeps its black/white/emerald mark intact.

## Typography

`Pretendard Variable` (self-hosted woff2), weights **400 / 500 / 600 / 700**.
Body text (paragraphs, descriptions, messages) and inputs are `16px`; buttons, tabs and chips `14.5px` (`--ds-text-control`); labels, metadata, tables and badges are smaller, never under `12px`. IDs, codes and data tables use `tabular-nums slashed-zero`.
Prose paragraphs (`<p>`) inside `[data-theme='app']` use `text-wrap: pretty`. One `<h1>` per page with semantic `<h2>`/`<h3>` hierarchy.

## Layout

**Signed-in shell** (`components/layout/AppShell.tsx`):
- **Collapsible Left Sidebar (`248px` expanded / `72px` collapsed desktop / `272px` focus-trapped drawer `<=960px`):**
  - **Seekers:** Overview (`Dashboard`) · Jobs & tracking (`AI Jobs`, `Browse jobs`, `Saved jobs`, `Applications`, `Received offers`) · AI career tools (`AI CV Analysis`, `AI Interviews`) · Footer (`Settings`).
  - **Companies:** Overview (`Dashboard`) · Hiring pipeline (`Applicants` with split-pane evaluation, one column at `<=1180px`, `Talent pool`, `Sent offers`, `AI Interviews`, `Criteria & jobs`) · Footer (`Company profile`).
- **Top Utility Bar (`64px`):** mobile drawer toggle, global search (hidden at `<=640px`, where Explore and Applicants have their own), quick primary CTA (`Upload CV` / `New job`), notifications link, and profile avatar.
- **Guest shell (`GuestShell`):** sticky `64px` light header over the centered workspace stage.
- **Auth pages (`AuthFrame`):** sticky header over a `5fr / 7fr` Deep Forest split layout.

## Components & Accessibility

- **ScoreRing (`DesignBlocks.tsx` & `Match.tsx`):** defaults to `pts` on large rings (`>=56px`) and unitless on compact rings (`<56px`), using `Math.floor` and token colors.
- **Tabs (`DesignBlocks.module.css` & `workspace.module.css`):** `.tabs` / `.tab` / `.tabActive` and `.segmented` / `.segBtn` share consistent `role="tablist"` / `role="tab"` / `aria-selected` semantics and `:focus-visible` outlines.
- **Touch targets & Mobile:** interactive icon controls maintain `>=36px` on desktop and `>=42px–44px` on mobile/coarse pointers; data tables collapse cleanly into labeled cards at `<=720px`.
- **Route code splitting (`router.tsx`):** all route pages (including `SeekerInterviews` / `livekit-client`) load lazily via `React.lazy` + `Suspense`.

### AI Markers (`components/common/Ai.tsx`)

Every AI feature, generated block, and in-progress analysis is explicitly marked so AI outputs are visually separated from user-authored content and always carry `AiNotice` ("AI analysis is for reference only. The company makes the final hiring decision."):
- `AiMark`: compact pill tag leading AI action buttons, AI tab headers, and AI Fit scores (`--ds-ai`).
- `AiBox`: framed container distinguishing AI-analyzed or AI-generated content (`--ds-ai-soft` / `--ds-ai-line`).
- `AiBusy`: animated progress notice while background evaluation, drafting, or question generation runs.
