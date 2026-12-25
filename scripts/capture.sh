#!/usr/bin/env bash
# ============================================================================
#  capture.sh — re-snapshot this machine's macOS-style GNOME configuration
#                into the repository (dconf, extensions, CSS, themes, fonts).
#
#  Run it on the source machine whenever you change something and want the
#  repo to follow.  It never writes outside the repository.
#
#    ./scripts/capture.sh            # refresh everything
#    ./scripts/capture.sh --no-assets# refresh text config only (fast)
# ============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions"
ICON_DIR="$HOME/.local/share/icons"
THEME_DIR="$HOME/.themes"
ASSETS=1
[[ "${1:-}" == "--no-assets" ]] && ASSETS=0

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }

# ---------------------------------------------------------------------------
# 0. Raw safety copy of the whole desktop, kept OUTSIDE the repo: a full
#    `dconf dump /` contains personal state (calculator history, mail
#    accounts, per-app notification rules) that must not be published.
# ---------------------------------------------------------------------------
RAW="$HOME/.local/share/macos-gnome-dotfiles"
mkdir -p "$RAW"
dconf dump / > "$RAW/full-dconf-dump-$(date +%F-%H%M%S).ini"
ls -1t "$RAW"/full-dconf-dump-*.ini 2>/dev/null | tail -n +11 | xargs -r rm -f
say "raw dump -> $RAW (last 10 kept, never committed)"

# ---------------------------------------------------------------------------
# 1. dconf — curated snapshot, one file that `dconf load /` can consume.
# ---------------------------------------------------------------------------
say "capturing dconf"

# Namespaces that make up the look.  Everything else on the desktop (app
# window state, calculator history, per-app notification rules, …) is
# personal data and is deliberately not shipped.
NS=(
  org/gnome/desktop/interface
  org/gnome/desktop/wm/preferences
  org/gnome/desktop/wm/keybindings
  org/gnome/desktop/background
  org/gnome/desktop/calendar
  org/gnome/desktop/input-sources
  org/gnome/desktop/peripherals/keyboard
  org/gnome/desktop/peripherals/mouse
  org/gnome/desktop/peripherals/touchpad
  org/gnome/desktop/screensaver
  org/gnome/desktop/session
  org/gnome/desktop/sound
  org/gnome/desktop/notifications
  org/gnome/mutter
  org/gnome/shell
  org/gnome/settings-daemon/plugins/color
  org/gnome/settings-daemon/plugins/media-keys
  org/gnome/settings-daemon/plugins/power
)

# Sections whose owning extension is NOT installed any more — shipping them
# only creates dead keys.
DROP_NS=(
  org/gnome/shell/extensions/Logo-menu
  # app state, not desktop configuration
  org/gnome/shell/weather
  org/gnome/shell/world-clocks
  org/gnome/shell/extensions/battery-power-mode-indicator
  org/gnome/shell/extensions/com/github/hermes83/compiz-windows-effect
  org/gnome/shell/extensions/dash-to-panel
  org/gnome/shell/extensions/dash2dock-lite
  org/gnome/shell/extensions/freon
  org/gnome/shell/extensions/macosdock
  org/gnome/shell/extensions/openbar
  org/gnome/shell/extensions/pulsaros-global-menu
  org/gnome/shell/extensions/quick-settings-tweaks
  org/gnome/shell/extensions/speed-meter
  org/gnome/shell/extensions/vitals
  org/gnome/shell/extensions/vitalswidget
)

# Single keys that are personal state, not configuration.
DROP_KEYS='^(command-history|looking-glass-history|welcome-dialog-last-shown-version|application-children|saved-pathbar-path|saved-view|window-height|window-width|window-is-maximized|is-maximized)='
# Per-application notification sections.
DROP_SECTIONS='^org/gnome/desktop/notifications/application/'

OUT="$ROOT/dconf/desktop-theme.ini"
: > "$OUT"

for n in "${NS[@]}"; do
  dconf dump "/$n/" | awk -v ns="$n" '
    /^\[.*\]$/ {
      sub(/^\[/, ""); sub(/\]$/, "")
      if ($0 == "/") print "[" ns "]"; else print "[" ns "/" $0 "]"
      next
    }
    { print }
  ' >> "$OUT"
done

# Filter, then make the two extension lists reflect reality instead of the
# leftovers that accumulate in enabled-extensions on a long-lived profile.
tmp="$(mktemp)"
awk -v dropns="$(printf '%s\n' "${DROP_NS[@]}")" -v dropsec="$DROP_SECTIONS" '
  BEGIN {
    n = split(dropns, a, "\n")
    for (i = 1; i <= n; i++) dropped[a[i]] = 1
  }
  /^\[/ {
    sec = $0; gsub(/^\[|\]$/, "", sec)
    keep = 1
    for (d in dropped) {
      if (sec == d || index(sec, d "/") == 1) keep = 0
    }
    if (sec ~ dropsec) keep = 0
    if (keep) print $0
    next
  }
  keep { print }
' "$OUT" > "$tmp"
mv "$tmp" "$OUT"

# Personal keys and the extension lists, removed/regenerated below.
grep -vE "$DROP_KEYS" "$OUT" > "$tmp" || true
mv "$tmp" "$OUT"

# Installed extensions = the enabled set we want on a fresh machine.
ENABLED=()
for d in "$EXT_DIR"/*; do
  [[ -d "$d" ]] && ENABLED+=("$(basename "$d")")
done
mapfile -t ENABLED < <(printf '%s\n' "${ENABLED[@]}" | sort)
printf '%s\n' "${ENABLED[@]}" > "$ROOT/extensions/extensions.txt"

# Replace the enabled/disabled lists inside the [org/gnome/shell] section.
python3 - "$OUT" "$ROOT/extensions/extensions.txt" <<'PY'
import sys, ast
ini, listfile = sys.argv[1], sys.argv[2]
uuids = [l.strip() for l in open(listfile) if l.strip()]
lines = open(ini).read().splitlines()
out, in_shell = [], False
for line in lines:
    if line.startswith('['):
        in_shell = (line == '[org/gnome/shell]')
    if in_shell and line.startswith('enabled-extensions='):
        out.append('enabled-extensions=' + repr(uuids))
        continue
    if in_shell and line.startswith('disabled-extensions='):
        out.append('disabled-extensions=@as []')
        continue
    out.append(line)
open(ini, 'w').write('\n'.join(out) + '\n')
PY

# Wallpaper: portable placeholder, resolved at install time.
python3 - "$OUT" <<'PY'
import sys, re
p = sys.argv[1]
s = open(p).read()
s = re.sub(r"picture-uri='file://[^']*'", "picture-uri='file://@WALLPAPER@'", s)
s = re.sub(r"picture-uri-dark='file://[^']*'", "picture-uri-dark='file://@WALLPAPER@'", s)
open(p, 'w').write(s)
PY

say "dconf -> dconf/desktop-theme.ini ($(grep -c '=' "$OUT") keys)"

# Guard: a group that appears twice would be applied twice by `dconf load`.
dups="$(grep '^\[' "$OUT" | sort | uniq -d || true)"
if [[ -n "$dups" ]]; then
  printf '\033[1;31merror:\033[0m duplicate sections in %s:\n%s\n' "$OUT" "$dups" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 2. Extensions — vendor the exact code that is running.
# ---------------------------------------------------------------------------
say "capturing extensions"
rm -rf "$ROOT/extensions/installed"
mkdir -p "$ROOT/extensions/installed"
for d in "$EXT_DIR"/*; do
  [[ -e "$d" ]] || continue
  uuid="$(basename "$d")"
  if [[ -L "$d" ]]; then
    # e.g. lintel@topbar -> ~/lintel (a git checkout). Copy the files, not the link.
    cp -a --dereference "$d" "$ROOT/extensions/installed/$uuid"
    ( cd "$d" && git rev-parse HEAD > "$ROOT/extensions/installed/$uuid/.source-commit" 2>/dev/null ) || true
    ( cd "$d" && git remote get-url origin > "$ROOT/extensions/installed/$uuid/.source-url" 2>/dev/null ) || true
  else
    cp -a "$d" "$ROOT/extensions/installed/$uuid"
  fi
  # strip editor/agent leftovers from the copy
  find "$ROOT/extensions/installed/$uuid" \( -name '*.bak' -o -name '*.backup' -o -name '*.before-*' \
        -o -name '*.stock-*' -o -name '*.withfix-*' -o -name '*.predesat-*' \
        -o -name '*.pre-[0-9]*' -o -name '*.opaque-*' -o -name '.git' \) \
        -prune -exec rm -rf {} + 2>/dev/null || true
done
say "extensions -> extensions/installed ($(ls -1 "$ROOT/extensions/installed" | wc -l) dirs)"

# ---------------------------------------------------------------------------
# 3. CSS / GTK config
# ---------------------------------------------------------------------------
say "capturing gtk config"
for v in 3.0 4.0; do
  src="$HOME/.config/gtk-$v"
  dst="$ROOT/config/gtk-$v"
  [[ -d "$src" ]] || continue
  mkdir -p "$dst"
  rsync -a --delete \
    --exclude '*.bak' --exclude '*.before-*' --exclude 'bookmarks' \
    "$src/" "$dst/"
  # keep css symlinks relative so the repo works for any username
  for f in "$dst"/*.css; do
    [[ -L "$f" ]] || continue
    base="$(basename "$(readlink "$f")")"
    [[ -e "$dst/$base" ]] && ln -sfn "$base" "$f"
  done
done

# Shell theme CSS lives in the theme tarball; also keep a plain copy so the
# patches we made are reviewable as diffs.
mkdir -p "$ROOT/config/shell-theme"
theme="$(dconf read /org/gnome/shell/extensions/user-theme/name | tr -d "'")"
if [[ -f "$THEME_DIR/$theme/gnome-shell/gnome-shell.css" ]]; then
  cp -a "$THEME_DIR/$theme/gnome-shell/gnome-shell.css" "$ROOT/config/shell-theme/gnome-shell.css"
fi

# ---------------------------------------------------------------------------
# 4. Binary assets (themes, icons, cursors, wallpaper, fonts)
# ---------------------------------------------------------------------------
if (( ASSETS )); then
  say "capturing theme assets"
  mkdir -p "$ROOT/assets/themes" "$ROOT/assets/icons" "$ROOT/assets/wallpaper"
  pack() { # pack <source-dir> <dest.tar.zst> [tar excludes...]
    local src="$1" dst="$2"; shift 2
    ( cd "$(dirname "$src")" && tar -cf - "$@" "$(basename "$src")" | zstd -19 -q -T0 -f -o "$dst" )
    printf '  %-46s %s\n' "$(basename "$dst")" "$(du -h "$dst" | cut -f1)"
  }
  [[ -d "$THEME_DIR/$theme" ]] && pack "$THEME_DIR/$theme" "$ROOT/assets/themes/$theme.tar.zst"
  # icon-theme.cache is a generated binary index; the *.pre-* / *.opaque-* files
  # are local A/B copies of a single icon, not part of the theme
  ICON_EXCLUDES=(--exclude=icon-theme.cache --exclude='*.pre-*' --exclude='*.opaque-*' --exclude='*.bak')
  [[ -d "$ICON_DIR/MacTahoe-Glass" ]] && pack "$ICON_DIR/MacTahoe-Glass" "$ROOT/assets/icons/MacTahoe-Glass.tar.zst" "${ICON_EXCLUDES[@]}"
  [[ -d "$ICON_DIR/MacTahoe-GlassDark" ]] && pack "$ICON_DIR/MacTahoe-GlassDark" "$ROOT/assets/icons/MacTahoe-GlassDark.tar.zst" "${ICON_EXCLUDES[@]}"
  # the active theme: a thin overlay over MacTahoe-Glass (see docs/05-dock-icons.md)
  [[ -d "$ICON_DIR/MacTahoe-GlassDock" ]] && pack "$ICON_DIR/MacTahoe-GlassDock" "$ROOT/assets/icons/MacTahoe-GlassDock.tar.zst" "${ICON_EXCLUDES[@]}"
  # parent icon theme: cursors are not needed (cursor theme is separate)
  [[ -d "$ICON_DIR/MacTahoe-dark" ]] && pack "$ICON_DIR/MacTahoe-dark" "$ROOT/assets/icons/MacTahoe-dark.tar.zst" \
      --exclude=cursors --exclude=cursors_scalable --exclude=icon-theme.cache
  cursor="$(gsettings get org.gnome.desktop.interface cursor-theme | tr -d "'")"
  [[ -d "$ICON_DIR/$cursor" ]] && pack "$ICON_DIR/$cursor" "$ROOT/assets/icons/$cursor.tar.zst" \
      --exclude=icon-theme.cache
  wl="$(dconf read /org/gnome/desktop/background/picture-uri | tr -d "'" | sed 's|^file://||')"
  if [[ -f "$wl" ]]; then
    cp -a "$wl" "$ROOT/assets/wallpaper/macos-big-sur-daylight.jpg"
    printf '  %-46s %s\n' "wallpaper" "$(du -h "$ROOT/assets/wallpaper/macos-big-sur-daylight.jpg" | cut -f1)"
  fi
  # SF Pro / SF Pro Rounded are Apple-licensed: they are NOT redistributed
  # here.  Drop your own copies into ~/.fonts before running install.sh.
  say "note: SF Pro fonts are not captured (Apple licence) — see docs/01-inventory.md"
fi

say "done"
