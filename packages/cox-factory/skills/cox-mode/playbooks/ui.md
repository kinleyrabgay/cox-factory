# UI

A page, screen or component from a design or a description. Runs the feature pipeline with these changes.

1. **Design-system discovery** (scout): the components, tokens, layout primitives, icon set and i18n setup the blueprint names. Reuse beats new. List what will be reused.
2. **Plan every state:** loading, empty, error, partial data, long text, many items, no permission, and each breakpoint or device class the blueprint `surfaces` lists. Each state is a test case.
3. **Build mobile-first** (or the blueprint's stated order). Follow its i18n, theming and accessibility rules.
4. **Visual proof loop** (cap 3 rounds): capture the screen at every surface width or device, in every theme the app ships, and compare with the design. Critique concretely (spacing, alignment, type, color, overflow), then refine. Web: a browser at the listed widths. Mobile: golden tests and emulator or simulator screenshots. Desktop: window sizes.
5. **Accessibility:** labels and semantics, focus or traversal order, contrast in each theme, touch target size on mobile.
6. Review, ship. The PR includes the screenshots, side by side with the design where one exists.

Done means the screenshots match. "Looks fine" is not evidence.
