---
name: CareerSync
description: Criteria-based AI hiring & job matching platform. M6 Design System (Cool Gray canvas, Deep Forest + Emerald accent, Jet Black ink pills; light sky-gradient marketing landing per D97) implemented in `frontend/src/styles/tokens.css` (D96).
scope:
  app: landing, seeker workspace, recruiter workspace, and auth surfaces
colors:
  bg: "#f1f3f5"
  panel: "#f1f3f5"
  surface: "#ffffff"
  sunken: "#f5f7f9"
  chip: "#ebeff3"
  chip-hover: "#e1e6ec"
  tag: "#eef2f5"
  ink: "#111315"
  ink-2: "#343a40"
  muted: "#666d76"
  line: "#e5e8ec"
  line-strong: "#cfd6de"
  accent: "#19c38d"
  accent-hover: "#14aa7a"
  on-accent: "#06251c"
  accent-soft: "#d8f6ea"
  accent-wash: "#e6f9f1"
  ring: "#19c38d"
  accent-text: "#0b6e4f"
  focus: "#0f766e"
  halo: "0 0 0 3px rgb(25 195 141 / 0.28)"
  disabled: "#e7eaee"
  on-disabled: "#8b929b"
  ai: "#0b6e4f"
  ai-text: "#0b6e4f"
  ai-soft: "#e6f9f1"
  ai-line: "#b7ebd6"
  ai-on-dark: "#a7f3d0"
  ai-gradient: "linear-gradient(135deg, #19c38d, #0d8a64)"
  match-from: "#093126"
  match-to: "#0d3e30"
  on-match: "#ffffff"
  on-match-muted: "rgb(255 255 255 / 0.78)"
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
  card-title: { fontSize: "17px", fontWeight: 700 }
  heading: { fontSize: "17px", fontWeight: 700 }
  body: { fontSize: "14.5px", fontWeight: 400 }
  meta: { fontSize: "13.5px", fontWeight: 400 }
  caption: { fontSize: "12.5px", fontWeight: 400 }
  tiny: { fontSize: "11.5px", fontWeight: 500 }
rounded:
  sm: "8px"
  chip: "10px"
  md: "12px"
  card: "18px"
  match: "20px"
  panel: "24px"
  pill: "999px"
shadow:
  card: "0 1px 2px rgb(16 24 40 / 0.04)"
  float: "0 4px 14px rgb(16 24 40 / 0.08)"
  pop: "0 12px 28px rgb(16 24 40 / 0.12)"
spacing: [4, 8, 12, 14, 16, 20, 24, 32]
layout:
  breakpoints: ["1200px", "1120px", "960px", "720px", "640px"]
  sidebar-expanded: "248px"
  sidebar-collapsed: "72px"
  topbar-height: "64px"
  aside: "330px"
---

# Design System: CareerSync

Tokens live in [`frontend/src/styles/tokens.css`](frontend/src/styles/tokens.css): the `--ds-*` and `--color-*` tokens power the M6 design system (D96), shared cleanly across the Seeker and Recruiter workspaces.

## Overview

**Current codebase state (D87, D96; landing per D97):** The marketing landing page (`pages/public/Home.tsx`) is light: a sky-gradient stage (`--mkt-sky-top` / `--mkt-sky-mid` / `--mkt-sky-low`), a floating pill navigation, white sections with `22px–32px` rounded cards on `--mkt-light-card`, Jet Black and Emerald pill buttons, Motion effects (`motion/react` through `pages/public/landingMotion.tsx`: word-by-word entrances, scroll-filled headings, a scroll-linked rising preview, parallax screenshots, count-ups, an auto-advancing Before/After card and steps with a pause control, sticky stacked rule cards) inside `MotionConfig reducedMotion="user"`, and real product screenshots from the seeded demo in `frontend/src/assets/landing/` next to the interactive `LandingPreview`. All authenticated workspaces, auth pages (`#093126` Deep Forest split-frame), and AI voice interview room follow the M6 design system — cool gray canvas (`#f1f3f5`), crisp white `18px–20px` cards (`#ffffff`), Jet Black primary pills (`#111315`), Emerald highlights (`#19c38d` with `#06251c` dark forest ink for WCAG AAA 7.16:1 contrast), Deep Forest match/evaluation panels (`#093126` → `#0d3e30`), Mint verbatim CV evidence callouts (`#d8f6ea`), Amber verification warnings (`#fff9ec`), and a collapsible left SaaS sidebar (`248px` / `72px`) paired with a `64px` top utility bar (`AppShell.tsx`).

**Key characteristics:**
- One palette for both roles. Seekers and companies share every color; the role shows in the navigation and wording only.
- Responsive web: CSS `@media` rules (`1200px`, `1120px`, `960px`, `720px`, `640px`) collapse multi-column grids, switch data tables into stacked mobile cards, and provide mobile search + focus-trapped drawer navigation.
- UI copy is English (`en.ts`, D94) with full key parity in `ko.ts`.
- Motion is feedback: page enters, press scale, and loading shimmers; all transitions and animations honor `prefers-reduced-motion: reduce`. Only the landing uses the `motion` package (D97); app pages use CSS transitions.

## Colors

- **Canvas (`--ds-bg`, `#f1f3f5`):** the cool gray workspace backdrop behind cards and panels.
- **Surface (`--ds-surface`, `#ffffff`) & Sunken (`--ds-sunken`, `#f5f7f9`):** crisp cards and recessed inputs/wells.
- **Chips (`--ds-chip`, `#ebeff3`, hover `#e1e6ec`):** segmented pill tracks, neutral chips, and quiet hover states.
- **Ink (`--ds-ink`, `#111315`), ink-2 (`#343a40`), muted (`#666d76`):** headings and selected pills; body copy; metadata and placeholders.
- **Lines (`--ds-line`, `#e5e8ec`, strong `#cfd6de`):** hairlines inside cards and control borders.
- **Emerald Accent (`--ds-accent`, `#19c38d`, hover `#14aa7a`, `--ds-on-accent`, `#06251c`):** primary emerald CTAs, score rings, and checked toggles. Never pairs bright emerald with white text.
- **Jet Black Ink Action (`--ds-ink-btn`, `#111315`, hover `#252a2e`):** primary workspace action pills and active navigation items.
- **Focus (`--ds-focus`, `#0f766e`) & Halo (`0 0 0 3px rgb(25 195 141 / 0.28)`):** keyboard-only `:focus-visible` outlines.
- **Deep Forest Match Gradient (`#093126` → `#0d3e30`):** match score cards, AI fit summaries, and auth split panels. White text with `#a7f3d0` / `rgb(255 255 255 / 0.78)` secondary text.

### Named rules
**The Dark Ink On Mint Rule.** Emerald (`#19c38d`) carries dark forest ink (`#06251c`, 7.16:1 WCAG AAA), never white text.

**The Black Is Selected Rule.** Selected tabs, active sidebar items, and pressed filter pills use Jet Black (`#111315`) with white text or crisp surface elevation.

**The Amber Is Absence Rule.** Amber (`--color-gap*`) marks missing CV skills/certificates and verification prompts.

**The Red Is For Errors Rule.** Danger red (`--color-danger*`) marks validation errors, failed requests, and destructive confirmations.

**The Points Not Percent Rule (D47).** Seeker match scores display `pts` (`Math.floor`), never `%`, so scores are never mistaken for hiring probabilities.

**The Logo Colors Stay In The Logo Rule.** `LogoMark` keeps its black/white/emerald mark intact.

## Typography

`Pretendard Variable` (self-hosted woff2), weights **400 / 500 / 600 / 700**.
Prose paragraphs (`<p>`) inside `[data-theme='app']` use `text-wrap: pretty`. One `<h1>` per page with semantic `<h2>`/`<h3>` hierarchy.

## Layout

**Signed-in shell** (`components/layout/AppShell.tsx`):
- **Collapsible Left Sidebar (`248px` expanded / `72px` collapsed desktop / `272px` focus-trapped drawer `<=960px`):**
  - **Seekers:** Overview (`Dashboard`) · Jobs & tracking (`AI Jobs`, `Browse jobs`, `Saved jobs`, `Applications`, `Received offers`) · AI career tools (`AI CV Analysis`, `AI Interviews`) · Footer (`Settings`).
  - **Companies:** Overview (`Dashboard`) · Hiring pipeline (`Applicants` with split-pane evaluation, `Talent pool`, `Sent offers`, `AI Interviews`, `Criteria & jobs`) · Footer (`Company profile`).
- **Top Utility Bar (`64px`):** mobile drawer toggle, global search (with `<=640px` toggle bar), quick primary CTA (`Upload CV` / `New job`), notifications link, and profile avatar.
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
