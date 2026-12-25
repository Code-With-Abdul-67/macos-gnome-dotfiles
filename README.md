# macOS-style GNOME — dotfiles and installer

A complete, self-contained snapshot of one Debian/GNOME desktop dressed as macOS:
themes, icons, cursors, wallpaper, **17 GNOME Shell extensions with every one of
their settings**, and the CSS layers that make it read as macOS rather than
"Adwaita with a wallpaper".

`install.sh` rebuilds all of it on another GNOME machine in one run. Nothing is
downloaded: the themes, the icon sets and the extension code are in this repo.

Source machine: Debian testing, **GNOME Shell 50.5**, **Wayland**, 1920x1200.

---

## What this reproduces

| Layer | Value | Where it comes from |
|---|---|---|
| Shell theme (bar, menus, dash, modal dialogs) | `WhiteSur-Dark` | `assets/themes/WhiteSur-Dark.tar.zst` |
| GTK3 / GTK4 application theme | `WhiteSur-Dark` | same tarball + `config/gtk-3.0`, `config/gtk-4.0` |
| Icons | `MacTahoe-GlassDock` (one-icon overlay over `MacTahoe-Glass`, over `MacTahoe-dark`) — see [docs/05](docs/05-dock-icons.md) | `assets/icons/*.tar.zst` |
| Cursors | `MacTahoe-light` | `assets/icons/MacTahoe-light.tar.zst` |
| UI font | `Inter 11` | apt `fonts-inter` |
| Monospace | `JetBrainsMono Nerd Font 11` | see [Caveats](#caveats) |
| Wallpaper | macOS Big Sur daylight | `assets/wallpaper/` |
| Colour scheme | `prefer-dark` | `dconf/desktop-theme.ini` |
| Window buttons | left, `close,minimize,maximize:` | same |
| Shell extensions | 17, vendored with settings | `extensions/` |
| dconf keys | 490 across 47 sections | `dconf/desktop-theme.ini` |

Extension set (all enabled, all vendored):

`user-theme` · `blur-my-shell` · `liquid-glass` · `dash2dock-motion` ·
`lintel@topbar` · `just-perfection-desktop` · `appmenu` ·
`appindicatorsupport` · `alcatraz` · `CoverflowAltTab` · `spotlight@nin` ·
`compiz-alike-magic-lamp-effect` · `monitor@astraext` · `cc-single@pulsar.local` ·
`macos-control-centre-lg@pulsar.local` · `macos-notification-center@pulsar.local` ·
`sysmon@pulsar.local`

Four of those (`@pulsar.local`) and the SysMon bar are local work written for this
desktop — they exist nowhere upstream, which is why the code is vendored rather
than fetched.

---

## Requirements

- GNOME Shell **45 or newer** (captured on 50.5; the extensions in here target 45–50)
- Wayland or X11, GNOME session only
- `dconf`, `gsettings`, `zstd`, `glib-compile-schemas`, `rsync`
  (`sudo apt install zstd rsync libglib2.0-bin dconf-cli`)
- A normal user account — the script refuses to run as root

---

## Install

```bash
git clone <this-repo> ~/macos-gnome-dotfiles
cd ~/macos-gnome-dotfiles

./install.sh --dry-run     # prints every action, changes nothing
./install.sh               # real run; asks before apt
```

Then **log out and back in**. Extensions and the shell theme are only loaded at
login; `killall gnome-shell` on Wayland ends your session instead.

Flags: `--yes` (no prompts) · `--dry-run` · `--no-backup` · `--skip-packages` ·
`--keep-wallpaper` · `--uninstall`.

### What the installer actually does

1. Backs up the current desktop to `~/.local/share/macos-gnome-dotfiles/backup-<timestamp>/`
   (`dconf dump /`, the extension list, the theme names, `~/.config/gtk-*`).
2. Installs `fonts-inter` and `fonts-jetbrains-mono` via apt if missing (the only
   step that needs sudo, and it asks first).
3. Unpacks the theme and icon sets into `~/.themes` and `~/.local/share/icons`.
4. Syncs `config/gtk-3.0` and `config/gtk-4.0` into `~/.config/`.
5. Copies the 17 extensions into `~/.local/share/gnome-shell/extensions/` and
   compiles their GSettings schemas. An extension directory that already exists is
   **mirrored** (`rsync --delete`), so files that are not in this repo are removed
   from it — that is what makes the result identical. Everything else in `$HOME`
   is only ever added to, never deleted.
6. Validates `dconf/desktop-theme.ini` with `dconf compile`, then loads it with
   `dconf load /`.
7. Sets the wallpaper (the keyfile carries a placeholder, the path is per-user).
8. Enables only the extensions that exist on disk.
9. Reads the settings back and prints them.

Everything is idempotent — re-running is safe.

### What it does not touch

No `/etc`, no GRUB, no kernel, no gdm3, no fstab, no packages beyond the two font
packages, no user account changes. All file writes are inside `$HOME`.

---

## Verify

The installer prints the read-back values itself. To check independently:

```bash
gsettings get org.gnome.desktop.interface gtk-theme        # 'WhiteSur-Dark'
gsettings get org.gnome.desktop.interface icon-theme       # 'MacTahoe-GlassDock'
gsettings get org.gnome.desktop.interface cursor-theme     # 'MacTahoe-light'
dconf read /org/gnome/shell/extensions/user-theme/name     # 'WhiteSur-Dark'
gnome-extensions list --enabled | wc -l                    # 17
```

`gsettings get org.gnome.shell.extensions.user-theme name` fails with
*"No such schema"* on a stock GNOME — the schema lives in the extension's own
`schema/` dir. `dconf read` always works.

---

## Revert

```bash
./install.sh --uninstall
```

Restores the most recent backup's dconf database and `~/.config/gtk-*`. It does
**not** delete the themes or extensions it installed — remove those from
`~/.themes`, `~/.local/share/icons` and `~/.local/share/gnome-shell/extensions`
if you want them gone.

Manual revert of a single change is always one key:

```bash
dconf reset -f /org/gnome/shell/extensions/liquid-glass/
```

---

## Layout

```
install.sh                  the installer
scripts/capture.sh          re-snapshot this machine into the repo
scripts/build_glass_dark.py generate the liquid-glass dock icon variants
dconf/
  desktop-theme.ini         490 keys, 47 sections — loaded with `dconf load /`
extensions/
  extensions.txt            the 17 uuids to enable
  installed/<uuid>/         the exact running code of each extension
config/
  gtk-3.0/ gtk-4.0/         GTK config, CSS overrides, assets
  shell-theme/gnome-shell.css   the patched WhiteSur shell CSS (readable copy)
assets/
  themes/ icons/ wallpaper/  binary layers, zstd-compressed
docs/
  01-inventory.md           the source machine, layer by layer
  02-settings-reference.md  what each dconf section controls
  03-extensions.md          per-extension purpose and key settings
  04-css.md                 every CSS override and why it exists
  05-dock-icons.md          the dock icon themes, the recipe, why an overlay theme
```

`scripts/capture.sh` regenerates everything from a live desktop — run it after
changing something, commit, and the repo follows.

---

## Caveats

Read this before filing a bug.

- **GNOME version is pinned in practice.** These extensions were running on 50.5.
  Extension code is vendored, so on an older shell some of them will refuse to
  load (their `metadata.json` declares a version range). Nothing is silently
  downgraded — check `gnome-extensions info <uuid>`.
- **The extensions need a logout.** Their JavaScript is cached per shell process;
  `gnome-extensions disable/enable` does not re-import it. Only dconf values and
  stylesheets apply live.
- **`JetBrainsMono Nerd Font` is not shipped and not in apt.** The setting points
  at the Nerd Font build; apt only has `JetBrains Mono`. Either drop the Nerd Font
  into `~/.fonts`, or accept the fallback. The installer warns either way.
- **SF Pro is not shipped.** It is Apple-licensed. The theme works without it;
  only `SF Pro Text` (one weight) was present on the source machine anyway.
- **Stale entries are dropped on purpose.** The source machine's
  `enabled-extensions` listed 30 uuids for the 16 extensions installed at the time —
  the other 14
  pointed at directories that no longer exist and failed silently at login. The
  installer enables only the extensions that exist on disk. The original 30-entry list is quoted in
  `docs/02-settings-reference.md` if you want it back.
- **Personal data is excluded.** Calculator history, calendar/mail accounts,
  per-app notification rules, file-chooser state, the shell's command history and
  the WiFi/EAP profiles are not in this repo. `scripts/capture.sh` still writes a
  full `dconf dump /` to `~/.local/share/macos-gnome-dotfiles/` (never inside the
  repo) so nothing is lost on the source machine.
- **`~/.config/gtk-3.0/settings.ini` on the source machine still says
  `MacTahoe-Dark`.** That file is legacy: GTK reads the theme from gsettings,
  which says `WhiteSur-Dark`. It is shipped as captured, not "fixed", so the repo
  matches the machine.
- **Colour is per-user, not per-theme.** `accent-color` is `slate` here, and
  libadwaita's accent is overridden to `#0A84FF` inside
  `config/gtk-4.0/gtk-Dark.css`. Change one and the other looks wrong.

---

## Credits

Themes and extensions are other people's work, vendored here for reproduction:

- [WhiteSur GTK theme](https://github.com/vinceliuice/WhiteSur-gtk-theme) — vinceliuice
- [MacTahoe GTK](https://github.com/vinceliuice/MacTahoe-gtk-theme) /
  [MacTahoe icons](https://github.com/vinceliuice/MacTahoe-icon-theme) — vinceliuice
- [Blur my Shell](https://github.com/aunetx/blur-my-shell) — aunetx
- [Lintel](https://github.com/eliotBenitez/lintel) — eliotBenitez
- [Liquid Glass](https://github.com/ryohsuke1231/liquid-glass) — ryohsuke1231
- [Spotlight](https://github.com/itsnin/spotlight) — itsnin
- [Dash2Dock Motion](https://github.com/Unmade760/dash2dock-motion) — Unmade760
- [Astra Monitor](https://github.com/AstraExt/astra-monitor) — AstraExt
- [Just Perfection](https://gitlab.com/justperfection.channel/just-perfection-desktop),
  [AppIndicator Support](https://github.com/ubuntu/gnome-shell-extension-appindicator),
  [AppMenu](https://github.com/ChathurangaBW/AppMenu),
  [Alcatraz](https://github.com/saikatnjm/alcatraz),
  [CoverflowAltTab](https://github.com/dmo60/CoverflowAltTab),
  [Compiz alike magic lamp](https://github.com/hermes83/compiz-alike-magic-lamp-effect),
  [User Themes](https://gitlab.gnome.org/GNOME/gnome-shell-extensions)

`install.sh`, `scripts/capture.sh`, the dconf snapshot and the `@pulsar.local`
extensions are this repo's own content.
