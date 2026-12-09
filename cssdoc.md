
- **144 CSS files / 27,930 lines**
- Main entry loads theme.css, base.css, misc.css, `layout/layoutnew.css`, and social icons.
- Components additionally import page-specific styles dynamically.

### High priority

1. **Undefined CSS custom properties**
   - Found 42 usages across 19 files.
   - Examples: `--elevation-4`, `--font-weight-semibold`, `--success-color`, `--shadow-card-hover`, and `--border-color`.
   - Some are protected by fallbacks; others are not. Add definitions or replace them with existing theme tokens.

2. **Conflicting duplicate selectors**
   - Shared selectors such as `.tab-*`, `.buttonx`, `.chat-*`, `.filter-row`, and `.empty-state` are redefined in multiple files.
   - Because styles load page-by-page, cascade order becomes unpredictable.

3. **Keyboard-focus accessibility**
   - 51 `outline: none` patterns were found.
   - Several do not include an obvious replacement `:focus-visible` treatment.

### Medium priority

- **20 `!important` declarations** and several `100vw` / `100vh` usages may cause mobile overflow or reduced-viewport problems.
- **29 three-plus-digit `z-index` values**, including 10 uses of `9999`, indicate stacking conflicts.
- theme.css contains 601 hexadecimal color matches and themesNew.css 309. This creates theme maintenance and contrast risks.
- `body` in base.css uses `min-height: 120vh`, causing unnecessary vertical scrolling.
- global.css and themesNew.css appear not to be imported anywhere.
- 30 CSS files are not referenced by source filename imports, but dynamic imports or indirect loading may account for some.

### Recommended cleanup order

1. Centralize tokens in theme.css.
2. Replace undefined variables and hardcoded status colors.
3. Consolidate repeated tab/chat/filter/button rules.
4. Introduce a small z-index scale.
5. Replace broad `outline: none` rules with visible `:focus-visible` styles.
6. Remove confirmed unused CSS and imports.