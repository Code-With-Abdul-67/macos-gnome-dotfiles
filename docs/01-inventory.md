# 01 — Inventory of the source machine

Captured 2026-12-24 from the machine this repo was taken from. Everything here is
read from that machine, not from memory.

## System

| Fact | Value |
|---|---|
| OS | Debian testing (`trixie`/`forky` line), kernel `7.2.9+deb14-amd64` |
| Session | GNOME, **Wayland** (`XDG_SESSION_TYPE=wayland`) |
| Shell | **GNOME Shell 50.5** |
| Display | 1920x1200, scale factor 1 |
| Shell extensions on disk | 17 |
| Theme directories in `~/.themes` | 121 (only `WhiteSur-Dark` is shipped here) |
| Icon themes in `~/.local/share/icons` | 11 |
| Cursor themes in `~/.icons` | 3 (`Apple-cursors`, `WhiteSur-cursors`, `WhPbqU-MacTahoe`) |

## The live theme stack

Read with `gsettings` / `dconf read` — these are the values that actually drive
the desktop, not what any `.ini` file claims.

| Key | Value |
|---|---|
| `org.gnome.desktop.interface gtk-theme` | `WhiteSur-Dark` |
| `org.gnome.desktop.interface icon-theme` | `MacTahoe-GlassDock` (one-icon overlay over `MacTahoe-Glass` — see [05](05-dock-icons.md)) |
| `org.gnome.desktop.interface cursor-theme` | `MacTahoe-light` |
| `org.gnome.desktop.interface color-scheme` | `prefer-dark` |
| `org.gnome.desktop.interface accent-color` | `slate` (overridden to `#0A84FF` in CSS) |
| `org.gnome.desktop.interface font-name` | `Inter 11` |
| `org.gnome.desktop.interface document-font-name` | `Inter 11` |
| `org.gnome.desktop.interface monospace-font-name` | `JetBrainsMono Nerd Font 11` *(not installed)* |
| `org.gnome.desktop.interface gtk-key-theme` | `Mac` |
| `org.gnome.desktop.interface cursor-size` | 24 |
| `org.gnome.desktop.wm.preferences theme` | `WhiteSur-Dark` |
| `org.gnome.desktop.wm.preferences titlebar-font` | `Inter Bold 11` |
| `org.gnome.desktop.wm.preferences button-layout` | `close,minimize,maximize:` (left) |
| `/org/gnome/shell/extensions/user-theme/name` | `WhiteSur-Dark` |

## Theme layers, and which app class each one reaches

| Layer | Path | Reaches |
|---|---|---|
| Shell theme | `~/.themes/WhiteSur-Dark/gnome-shell/gnome-shell.css` | top bar, panel menus, dash, **shell modal dialogs** |
| GTK3 theme | `~/.themes/WhiteSur-Dark/gtk-3.0/` | GTK3 apps |
| GTK4 theme | `~/.themes/WhiteSur-Dark/gtk-4.0/` | GTK4/libadwaita apps — but only via `~/.config/gtk-4.0/gtk.css` |
| Metacity theme | `~/.themes/WhiteSur-Dark/metacity-1/` | title bars of X11/XWayland windows without CSD |
| Icons | `~/.local/share/icons/MacTahoe-Glass` | app icons in the dock and grid |
| Icons (parent) | `~/.local/share/icons/MacTahoe-dark` | every icon `MacTahoe-Glass` does not override |
| Cursors | `~/.local/share/icons/MacTahoe-light/cursors` (124 cursors) | pointer, resize handles, text caret |

`MacTahoe-Glass` is a thin overlay: 17 hand-built SVG tiles that inherit from
`MacTahoe-dark` via `index.theme` → `Inherits=MacTahoe-dark,hicolor`. Both are
shipped here; without the parent, most icons fall back to stock hicolor.

## Fonts

| Font | Source |
|---|---|
| Inter (all weights) | apt `fonts-inter` 4.1 — present on the source machine |
| JetBrains Mono | apt `fonts-jetbrains-mono` — **not installed** on the source machine |
| JetBrainsMono Nerd Font | not installed anywhere (the monospace key dangles) |
| SF Pro Text (Bold, Regular, Medium, MediumItalic), SF Pro Rounded (Regular) | `~/.fonts` — Apple-licensed, **not shipped** |

`fc-match "JetBrainsMono Nerd Font"` on the source machine returns
`NotoSans-Regular.ttf` — i.e. the monospace setting silently falls back today.

## Installed but unused

Available on the source machine and deliberately not shipped (they are not part of
the look, and each one is tens of megabytes):

- `~/.themes`: 120 further variants — the full `MacTahoe-{Dark,Light}-*` family
  (every accent colour, `-solid`, `-hdpi`, `-xhdpi`), `WhiteSur-{Dark,Light}-*`,
  `Tahoe-Dark`
- `~/.local/share/icons`: `Mkos-Big-Sur*` (3 variants, ~240 MB), `WhiteSur`,
  `WhiteSur-dark`, `WhiteSur-light`, `MacTahoe`, `MacTahoe-light`
- `~/.icons`: `Apple-cursors`, `WhiteSur-cursors`, `WhPbqU-MacTahoe`

To use one of them instead, change the theme names and re-run `capture.sh` — or
just point gsettings at it:

```bash
gsettings set org.gnome.desktop.interface icon-theme 'Mkos-Big-Sur-Night'
```

## Packages that matter

```
gnome-shell 50.5-1            gnome-shell-common 50.5-1
gnome-shell-extension-manager 0.6.5-2
gnome-shell-extension-prefs 50.5-1
gnome-tweaks 49.0-1
fonts-inter 4.1+ds1-4
```

No third-party repositories are required for the look; every theme and extension
in this repo is vendored.
