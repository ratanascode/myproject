# Design tokens

The CRM keeps its house style. Tokens live in `app/globals.css` (Tailwind reads them in `tailwind.config.ts`).

| Group | Tokens |
|---|---|
| Colour | `--bg` `--fg` `--muted` `--line` `--panel` `--canvas` `--brand` `--brand-fg` · status `--ok` `--warn` `--bad` |
| Charts | `--chart` `--chart-2` `--chart-3` `--soft` |
| Themes | Monochrome and Lavender, each light and dark (`data-skin`, `.dark`) |
| Type | Inter (text), Poppins (headings), Kantumruy Pro (Khmer) |
| Shape | `--radius` 12px cards, 8px controls, 36px control height |
| Depth | `--shadow`, `--shadow-up` |
| Motion | `--ease`, `--dur-fast` 120ms, `--dur` 160ms; off with reduced motion |

## Allowed exceptions
- **White paper** (quotes, invoices, postcards, slides) stays white in dark mode: it is what gets printed.
- **Excel look-alikes** (Monthly reports pivot navy `#104861`) match the Excel file being copied.
- **Dim backdrops** behind windows use black at low opacity in both modes.

## Rule for fixes
Any other fixed colour that breaks dark mode or a theme is replaced with a token.
