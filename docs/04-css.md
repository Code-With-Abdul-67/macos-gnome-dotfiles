# 04 — The CSS layers

The look is not one file. Four separate CSS surfaces are involved, each reaching a
different kind of window, and a change in one does nothing for the others.

| # | File | Reaches | Shipped as |
|---|---|---|---|
| 1 | `~/.themes/WhiteSur-Dark/gnome-shell/gnome-shell.css` | top bar, panel menus, dash, **shell modal dialogs** (logout / restart / polkit / run) | inside `assets/themes/WhiteSur-Dark.tar.zst`, readable copy in `config/shell-theme/gnome-shell.css` |
| 2 | `~/.config/gtk-4.0/gtk-Dark.css` | GTK4 / libadwaita apps: Nautilus, GNOME Settings, Extension Manager, popovers and context menus | `config/gtk-4.0/` |
| 3 | `~/.config/gtk-3.0/gtk.css` | GTK3 apps — here, Chromium/Brave's own GTK chrome | `config/gtk-3.0/` |
| 4 | `~/.local/share/gnome-shell/extensions/*/stylesheet.css` | each extension's own widgets | vendored with the extension |

## 1. Shell theme — the patched part

WhiteSur's shell theme is 133 KB. Exactly one block was changed, the shell's modal
dialogs, which shipped as a flat `rgba(36,36,36,0.96)` slab:

```css
/* Modal Dialogs */
.modal-dialog, .candidate-popup-content {
  background-color: rgba(30, 31, 36, 0.62);
  border-radius: 20px;
  border: solid rgba(255, 255, 255, 0.16);
  border-width: 1px;
  box-shadow: 0 18px 56px 0 rgba(0, 0, 0, 0.55);
}
```

0.62 alpha is what makes the logout/restart dialog read as glass over the desktop
instead of a grey rectangle. Raise it towards 0.9 for a more solid card.

Reload without logging out: `gnome-extensions disable/enable user-theme@…` (one
Adwaita flash, the bar comes back with the theme).

## 2. GTK4 / libadwaita — `~/.config/gtk-4.0/gtk-Dark.css`

`gtk.css` and `gtk-dark.css` are symlinks to `gtk-Dark.css` (kept **relative** in
this repo so the path survives a different username). The file is WhiteSur's
generated GTK4 CSS (298 KB) plus three appended blocks:

**a. Apple system blue.** `gsettings accent-color` can only select named colours;
`blue` renders libadwaita's `#3584e4`, which is duller than macOS. The last
`@define-color` wins, so these are pinned at the end of the file:

```css
@define-color accent_bg_color #0A84FF;
@define-color accent_color    #0A84FF;
@define-color accent_fg_color #FFFFFF;
@define-color link_color      #0A84FF;
```

Note that `accent-color` is `'slate'` in the dconf snapshot — the CSS override is
what you actually see. Change one without the other and the desktop looks wrong.

**b. GNOME Settings' sidebar title.** GNOME Settings 51 is an
`AdwNavigationSplitView`; its sidebar header truncates the title to `Settin…`.
macOS System Settings shows no title there, so it is hidden — scoped to the
sidebar pane so the content pane keeps its page title:

```css
navigation-split-view sidebar-pane headerbar windowtitle,
navigation-split-view sidebar-pane headerbar .title { opacity: 0; }
```

**c. Glass popovers.** WhiteSur paints every GTK4 popover at 96 % opacity, so
context menus and hamburger menus measure as a perfectly uniform block. Override:

```css
popover > contents, popover > arrow,
popover.menu > contents, popover.menu > arrow,
popover.menu.background > contents, popover.menu.background > arrow {
  background-color: rgba(30, 31, 36, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 18px 48px 0 rgba(0, 0, 0, 0.55);
}
```

Two traps: the selectors **repeat the theme's own two-class rule**
(`popover.menu.background > contents`), because a plain `popover > contents`
appended later has lower specificity and silently loses; and 0.82 is the knob —
lower reads as muddy over app content (there is no blur behind an in-window
popover), higher goes back to a flat slab.

Validate without launching anything:

```bash
/usr/bin/python3 -c "import gi; gi.require_version('Gtk','4.0'); \
  from gi.repository import Gtk; \
  Gtk.CssProvider().load_from_path('/home/USER/.config/gtk-4.0/gtk-Dark.css')"
```

It raises on any parse error. Use `/usr/bin/python3` — the `gi` module is a system
package.

## 3. GTK3 — `~/.config/gtk-3.0/gtk.css`

Only one block: Brave/Chromium's GTK chrome, darkened to match the shell
(`rgba(23,23,29,0.96)` window, `rgba(30,30,37,0.92)` toolbar, `rgba(27,27,34,0.96)`
menus with a 14 px radius). Chromium draws its own title bar and cannot render the
traffic-light dots, so this only fixes the colours around it.

`~/.config/gtk-3.0/settings.ini` is legacy on this machine — it still names
`MacTahoe-Dark` and `Mkos-Big-Sur-Night`. GTK apps read the theme from gsettings,
which says `WhiteSur-Dark`. The file is shipped as captured; do not "fix" it unless
you are sure nothing reads it.

## 4. Extension stylesheets

The big ones, all vendored:

| Extension | Lines | What it styles |
|---|---|---|
| `macos-notification-center@pulsar.local` | 1849 | the drawer: pods, grid, calendar, range bars |
| `dash2dock-motion@unmade.space` | 1494 | the dock, generated from the GTK theme |
| `macos-control-centre-lg@pulsar.local` | 526 | the CC grid, tiles, sliders |
| `sysmon@pulsar.local` | 425 | the bar modules and their popups |
| `liquid-glass@…` | 104 | shader-rendered surfaces, minimal CSS |

Three rules learned the hard way and worth keeping:

- **One `box-shadow` per rule in St CSS.** A comma list logs
  `Ignoring excess values in shadow definition` and drops everything after the
  first.
- **`!important` in an extension stylesheet beats the extension's own inline
  style.** `background-color: transparent !important` on the dock slab wipes the
  tint that `custom-background-color` sets inline.
- **Never a negative margin.** St stores margins unsigned: `margin-top: -3px`
  wraps to ~2^32 and the widget reports an infinite height, clipping every sibling.

A stylesheet edit applies on `gnome-extensions disable/enable <uuid>`; a JS edit
does not.
