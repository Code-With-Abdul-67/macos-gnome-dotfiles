# 05 — Dock icons: the liquid-glass variants

Three icon themes sit on this machine, and only one is active. All three are in
`assets/icons/` and all three are generated from the same source art
(`MacTahoe-dark`), so nothing here is hand-drawn.

| Theme | What it is | Active? |
|---|---|---|
| `MacTahoe-dark` | the upstream macOS-Tahoe icon set; the parent of everything below | parent only |
| `MacTahoe-Glass` | 19 apps overridden with a translucent white glass tile + their normal colour glyph; every other app falls through to `MacTahoe-dark`. **Ghostty's entry is the dark glass tile** (dark plate, silver ghost) | parent of the active theme |
| `MacTahoe-GlassDark` | the same 20 apps as **dark glass**: near-black translucent tile, silver glyph, hairline rim — the uniform monochrome dock | not active |
| `MacTahoe-GlassDock` | **active.** A one-icon overlay: `Inherits=MacTahoe-Glass,MacTahoe-dark,hicolor`, contains only `syncthing.svg` (light blue-white glass tile, blue logo) | yes |

`gsettings get org.gnome.desktop.interface icon-theme` → `MacTahoe-GlassDock`.

So the dock as it looks: every icon is the normal colour `MacTahoe-Glass` art,
Ghostty is the dark glass tile, Syncthing is the blue glass tile.

## Why an overlay theme instead of editing the active one

St caches icon textures per **icon name + size**, and only re-resolves them when the
icon-theme **name** changes:

- dropping `apps/scalable/syncthing.svg` into the already-active `MacTahoe-Glass` and
  reloading the dock changed the strip by RMSE **0.4** (nothing);
- switching the theme away and back re-uses the old cached entry, same result;
- switching to a theme with a **new name** changed it immediately.

That is why `MacTahoe-GlassDock` exists: a thin overlay with a new name per icon set.
Everything it does not contain still resolves to `MacTahoe-Glass`, so the rest of the
dock is byte-for-byte unchanged (verified by column-diffing the dock strip before and
after: only the intended ~59 px tile differs).

## The recipe

`scripts/build_glass_dark.py` renders each parent icon at 512 px through GTK
(`Gtk.IconTheme.set_custom_theme('MacTahoe-dark')`), then rewrites the pixels:

1. **Plate model** — the most common 4-bit colour bucket of the opaque pixels, fitted as
   a top→bottom gradient. A ring sample just inside the squircle is poisoned by glyphs
   that reach the tile edge (Ghostty's ghost), which is why the histogram is used.
2. **Glyph mask** — pixels far from the plate gradient (`|px - plate(y)| > 18`, soft ramp
   to 56) so anti-aliased edges survive.
3. **Dark glass (default style)** — plate becomes a white veil at alpha **0.085 → 0.030**
   top→bottom (so the dock's own blur shows through), glyph becomes neutral silver
   **150–255** keeping its luminance shading, plus a 2 px hairline rim at white
   **0.20 → 0.10**.
4. **Blue glass (`STYLES['syncthing']`)** — veil `rgb(228,240,255)` at **0.44 → 0.30**,
   rim **0.28 → 0.12**, glyph lerped between `rgb(62,136,214)` (dark parts of the logo)
   and white (bright parts).

Measured against a reference macOS screenshot: tile interior `rgb(29,45,52)` at the top
fading to `rgb(17,33,42)` over a `rgb(11,22,28)` dock, rim ≈ white 20 %, glyph
`rgb(197,217,227)`. In the live dock the dark tiles read p50 luminance **15–36** with
glyphs at p90 **150–255**.

Full-bleed artwork with no plate to model (`Hermes`, one Brave PWA icon) is copied
as-is — it already reads as a dark monochrome tile.

## Regenerate

```bash
# all 20 apps as the dark glass variant, into its own theme
/usr/bin/python3 scripts/build_glass_dark.py --out ~/.local/share/icons/MacTahoe-GlassDark

# a single app with a style override (blue glass Syncthing)
/usr/bin/python3 scripts/build_glass_dark.py --only syncthing --out ~/.local/share/icons/MacTahoe-GlassDock

# then make the shell pick it up (icon art is only re-resolved on a theme-name change)
gsettings set org.gnome.desktop.interface icon-theme MacTahoe-GlassDock
gnome-extensions disable dash2dock-motion@unmade.space
gnome-extensions enable  dash2dock-motion@unmade.space
```

`--only NAME --out DIR` writes one icon and never touches `index.theme`, so it is safe to
point at an existing theme.

## Verifying a change

The dock auto-hides behind maximised windows (`dock-fixed=false`), so a screenshot taken
without pinning it shows the app's pixels instead of the dock:

```bash
dconf write /org/gnome/shell/extensions/dash2dock-motion/dock-fixed true
# screenshot via the portal, crop the icon band, compare per tile
dconf write /org/gnome/shell/extensions/dash2dock-motion/dock-fixed false
```

Then compare each ~59 px tile against candidates rendered from the theme files
(GTK render → composite over the dock colour → RMSE). That is how "the tile is the new
art, not a stale texture" was confirmed: blue art RMSE **35** vs old dark art **88** on
the same tile.

## Not shipped: the automatic rule

A `dock-glass-sync` helper was written that reads
`org.gnome.shell favorite-apps`, resolves each `.desktop` `Icon=` and renders the dark
glass variant for every pinned app into a hashed overlay theme. It was rejected — the
colour dock is wanted — so it is **not** part of this repo and nothing on the machine
runs it. Reproduce it from the recipe above if that ever changes.
