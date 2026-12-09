# UI

A page, screen or component from a design or a description. Runs the feature pipeline with these changes.

1. **Design-system discovery** (scout): the components, tokens, layout primitives, icon set and i18n setup the blueprint names. Reuse beats new. List what will be reused.
2. **Plan every state:** loading, empty, error, partial data, long text, many items, no permission, and each breakpoint or device class the blueprint `surfaces` lists. Each state is a test case.
3. **Build mobile-first** (or the blueprint's stated order). Follow its i18n, theming and accessibility rules.
4. **Visual proof loop** (cap 3 rounds): audit the built screen against the design with the `ui-audit` method (`../../ui-audit/SKILL.md`: Figma node per `../references/figma.md`, every surface width and theme, every designed state, computed styles against Figma's values and tokens). Fix the high and medium findings, then audit again.
5. **Accessibility:** labels and semantics, focus or traversal order, contrast in each theme, touch target size on mobile.
6. Review, ship. The PR includes the screenshots, side by side with the design where one exists.

Done means the screenshots match. "Looks fine" is not evidence.
