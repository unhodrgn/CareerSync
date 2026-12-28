# UI Rules

Follow these rules whenever you create or change UI. If a rule conflicts with an explicit request from me, my request wins. If you have to break a rule, tell me which one and why.

## Layout

**1. Line everything up**
- Items in the same group share the same edge or centre line. No element sits a few pixels off.
- Use the project's spacing scale, not one-off pixel values.
- Align icons with the text beside them by eye, not only by their box.

**5. Button on one line**
- A button label never wraps to a second line. Use `white-space: nowrap`.
- If the label does not fit, shorten the words or stack the buttons. Do not shrink the text.

**12. No side scroll**
- The page never scrolls sideways, from 320px wide up.
- Fix the element that overflows. Do not hide the problem with `overflow-x: hidden` on `body`.
- Wide tables and code blocks scroll inside their own container.

**15. No jumping page**
- Content does not move while the page loads or when state changes.
- Set `width` and `height` or `aspect-ratio` on images, videos and embeds.
- Skeletons are the same size as the content they replace.
- Reserve space for scrollbars, error messages and loading states. Hover must not change an element's size.

## Text

**9. Readable text**
- Contrast is at least 4.5:1 for normal text and 3:1 for large text (24px and up, or bold from about 19px).
- Body text is at least 16px, with a line height around 1.5 and lines of about 45–75 characters.
- Text over an image needs an overlay or a solid background behind it.

**13. No thin small text**
- Text under 18px uses font weight 400 or heavier.
- Weights 100–300 are only for large headings.

**7. Slash the zeros**
- Use `font-variant-numeric: slashed-zero` where 0 and O can be confused: IDs, codes, serial numbers, data.
- Add `tabular-nums` where numbers line up in columns or change live.
- Check that the font supports these features. If it does not, use one that does for those values.

**17. Hang the quotes**
- In large quotes and pull quotes, the opening quote mark sits outside the text's left edge, so the letters line up.
- Use `hanging-punctuation: first`. Not every browser supports it, so check, and use a small negative `text-indent` where it does not work. Never apply both at once.
- Use curly quotes (“ ”), not straight ones (" ").

## Colour

**10. Use my colours**
- Use only the colours, tokens or theme variables already in the project. No hardcoded new colours.
- Do not fall back to default library colours or a generic purple/blue gradient.
- If the project has no palette, or a needed colour is missing, ask me first.

**4. One kind of grey**
- Pick one grey family (warm, cool or neutral) and use it everywhere: text, borders, backgrounds.
- Never mix families, such as `slate` with `stone` in Tailwind.

**6. Soft gradients**
- Blend colours that are close to each other, with no hard edges, muddy middle or visible bands.
- Prefer interpolating in OKLab: `linear-gradient(in oklab, ...)`.

**16. Coloured shadows**
- Tint shadows with the hue of the background or the element. No pure black shadows.
- Keep them soft and low in opacity, with one light direction across the whole page.

## Motion

**3. Smooth, or none**
- An animation runs smoothly or it is removed. No stutter.
- Animate `transform` and `opacity`. Avoid animating `width`, `height`, `top`, `left` or `margin`.
- Respect `prefers-reduced-motion`.

**8. Fade it together**
- When a group fades, put the opacity on the parent, so it fades as one piece.
- Do not fade each child separately: overlapping parts show through each other.

## Feedback and accessibility

**11. Keep the outline**
- Never remove the focus outline without a clear replacement.
- Style it with `:focus-visible`, with at least 3:1 contrast against what surrounds it.

**14. Say what's wrong**
- An error says what went wrong and how to fix it, next to the place where it happened.
- Bad: "Invalid input." Good: "Password needs at least 8 characters."
- Do not show an error by colour alone, and keep what the user already typed.

## Page metadata

**2. Title and preview**
- Every page has its own clear `<title>` and meta description. No "Vite App" or "Untitled".
- Set a favicon and the link preview tags: `og:title`, `og:description`, `og:image`, `twitter:card`.

## Before you say it is done

- [ ] Checked at 320px, 768px and 1440px: no side scroll, no wrapped buttons, everything lines up
- [ ] Tabbed through the page: focus is always visible
- [ ] Reloaded the page: nothing jumps
- [ ] Triggered the error states: each one says what is wrong and how to fix it
- [ ] Only project colours, one grey family, no pure black shadows
- [ ] Title and link preview are set

Report which checks you actually ran and which you could not.

## Git

No git commit, no git push. I review with `git diff` and commit myself.
