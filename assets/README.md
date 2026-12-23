# Assets

![The Cynetrax logo in use](logo/overview.png)

| Folder | What is in it |
| --- | --- |
| `logo/` | The full logo and the hound alone, as SVG |
| `icon/` | The app icon as SVG, and as PNG in every size the extension uses |
| `store/` | Pictures and text for the Chrome and Firefox store pages. See [its notes](store/README.md) |
| `scripts/` | What makes the PNG files. After a change, run `npm run icons`, or `npm run build && npm run store` |

## Which logo to use

The logo is a mouse pointer that is also a hound with its nose up. "Cyn-" comes from the Greek for dog, and "trax" sounds like tracks: it follows the list from page to page.

| File | Use |
| --- | --- |
| `logo.svg`, `mark.svg` | On white or light grey |
| `logo-on-green.svg`, `mark-on-green.svg` | On the brand green, `#007a4d` |
| `logo-black.svg`, `logo-white.svg`, `mark-black.svg`, `mark-white.svg` | One colour only |
| `icon.svg` | App and store icon, 32px and up |
| `icon-16.svg` | 16px only |

The lettering is Figtree, turned into shapes, so the font is not needed. Keep clear space of at least the width of the ear on every side, and do not mirror the hound: a mouse pointer points up and to the left.

The extension uses its own copies: `public/icon/` (written by `npm run icons`) and `src/ui/Logo.tsx` (change it by hand to match `logo.svg`).
