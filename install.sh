#!/usr/bin/env bash
# ============================================================================
#  macOS-style GNOME — one-shot installer
#
#  Rebuilds this exact desktop on another GNOME 45+ machine: shell theme,
#  GTK theme, icons, cursors, wallpaper, 17 shell extensions with their
#  settings, and the GTK/shell CSS overrides that make it read as macOS.
#
#  Usage:
#     ./install.sh --dry-run     # show every action, change nothing
#     ./install.sh               # install (asks before using sudo)
#     ./install.sh --yes         # no prompts
#
#  Options:
#     --dry-run          print what would happen, touch nothing
#     --yes              assume yes (non-interactive)
#     --no-backup        skip the safety backup (not recommended)
#     --skip-packages    do not call apt at all
#     --keep-wallpaper   do not replace the current wallpaper
#     --uninstall        restore the backup taken by the last run
#
#  Nothing here restarts gnome-shell.  Extensions and the shell theme are
#  only loaded at login, so the last step is a logout.
# ============================================================================
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions"
THEME_DIR="$HOME/.themes"
ICON_DIR="$HOME/.local/share/icons"
STATE_DIR="$HOME/.local/share/macos-gnome-dotfiles"
WALLPAPER_DEST="$HOME/.local/share/backgrounds/macos-big-sur-daylight.jpg"

DRY=0; YES=0; BACKUP=1; PACKAGES=1; WALLPAPER=1; UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --dry-run)        DRY=1 ;;
    --yes|-y)         YES=1 ;;
    --no-backup)      BACKUP=0 ;;
    --skip-packages)  PACKAGES=0 ;;
    --keep-wallpaper) WALLPAPER=0 ;;
    --uninstall)      UNINSTALL=1 ;;
    -h|--help)        sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------- output ----
c_ok=$'\033[1;32m'; c_act=$'\033[1;34m'; c_warn=$'\033[1;33m'; c_err=$'\033[1;31m'; c_off=$'\033[0m'
step() { printf '\n%s==>%s %s\n' "$c_act" "$c_off" "$*"; }
ok()   { printf '    %s✓%s %s\n' "$c_ok" "$c_off" "$*"; }
warn() { printf '    %s!%s %s\n' "$c_warn" "$c_off" "$*"; }
die()  { printf '%serror:%s %s\n' "$c_err" "$c_off" "$*" >&2; exit 1; }
run()  { # run <description> <command...>
  local desc="$1"; shift
  if (( DRY )); then
    printf '    %s[dry-run]%s %s\n' "$c_warn" "$c_off" "$desc"
  else
    "$@" && ok "$desc"
  fi
}

confirm() {
  (( YES )) && return 0
  local reply
  read -r -p "    $1 [y/N] " reply
  [[ "$reply" =~ ^[Yy] ]]
}

# --------------------------------------------------------------- preflight --
step "preflight"
(( EUID != 0 )) || die "run as your normal user, not root (sudo is used only for apt)"
command -v dconf >/dev/null || die "dconf not found — this is not a GNOME system"
command -v gsettings >/dev/null || die "gsettings not found"
(( DRY )) || command -v zstd >/dev/null || die "zstd not found: sudo apt install zstd"
(( DRY )) || command -v glib-compile-schemas >/dev/null || warn "glib-compile-schemas missing (package: libglib2.0-bin) — extension settings will not load"

SHELL_VER="$(gnome-shell --version 2>/dev/null | awk '{print $3}' || true)"
ok "GNOME Shell ${SHELL_VER:-unknown}"
if [[ -n "${SHELL_VER:-}" ]]; then
  major="${SHELL_VER%%.*}"
  (( major >= 45 )) || warn "captured on GNOME 50; older shells will reject several extensions"
fi
ok "session: ${XDG_SESSION_TYPE:-unknown} (${XDG_CURRENT_DESKTOP:-unknown})"

# ---------------------------------------------------------------- uninstall --
if (( UNINSTALL )); then
  step "uninstall — restoring the most recent backup"
  last="$(ls -1d "$STATE_DIR"/backup-* 2>/dev/null | sort | tail -1 || true)"
  [[ -n "$last" ]] || die "no backup found in $STATE_DIR"
  ok "backup: $last"
  if [[ -f "$last/dconf-full.ini" ]]; then
    run "restore all dconf keys" dconf load / < "$last/dconf-full.ini"
  fi
  if [[ -d "$last/config" ]]; then
    for v in 3.0 4.0; do
      [[ -d "$last/config/gtk-$v" ]] || continue
      run "restore ~/.config/gtk-$v" rsync -a --delete "$last/config/gtk-$v/" "$HOME/.config/gtk-$v/"
    done
  fi
  [[ -f "$last/enabled-extensions.txt" ]] && warn "extensions were installed by this repo; remove them from $EXT_DIR manually if unwanted"
  step "done — log out and back in"
  exit 0
fi

# ------------------------------------------------------------------ backup --
STAMP="$(date +%F-%H%M%S)"
B="$STATE_DIR/backup-$STAMP"
if (( BACKUP )); then
  step "backup current desktop to $B"
  if (( DRY )); then
    printf '    %s[dry-run]%s dconf dump / > %s/dconf-full.ini\n' "$c_warn" "$c_off" "$B"
  else
    mkdir -p "$B/config"
    dconf dump / > "$B/dconf-full.ini"
    ok "dconf-full.ini ($(wc -l < "$B/dconf-full.ini") lines)"
    dconf read /org/gnome/shell/enabled-extensions > "$B/enabled-extensions.txt" 2>/dev/null || true
    gsettings get org.gnome.desktop.interface gtk-theme  > "$B/themes.txt" 2>/dev/null || true
    gsettings get org.gnome.desktop.interface icon-theme >> "$B/themes.txt" 2>/dev/null || true
    gsettings get org.gnome.desktop.interface cursor-theme >> "$B/themes.txt" 2>/dev/null || true
    dconf read /org/gnome/shell/extensions/user-theme/name >> "$B/themes.txt" 2>/dev/null || true
    for v in 3.0 4.0; do
      [[ -d "$HOME/.config/gtk-$v" ]] && cp -a "$HOME/.config/gtk-$v" "$B/config/" || true
    done
    ok "gtk configs + theme names"
    printf '    revert everything:  %s/install.sh --uninstall\n' "$REPO"
  fi
fi

# ---------------------------------------------------------------- packages --
if (( PACKAGES )); then
  step "system packages"
  # Inter is the UI font of this look; JetBrains Mono is the terminal font.
  NEED=()
  dpkg -s fonts-inter             >/dev/null 2>&1 || NEED+=(fonts-inter)
  dpkg -s fonts-jetbrains-mono    >/dev/null 2>&1 || NEED+=(fonts-jetbrains-mono)
  if (( ${#NEED[@]} )); then
    warn "missing: ${NEED[*]}"
    if confirm "install with apt (needs sudo)?"; then
      if (( DRY )); then
        printf '    %s[dry-run]%s sudo apt install -y %s\n' "$c_warn" "$c_off" "${NEED[*]}"
      else
        sudo apt install -y "${NEED[@]}" && ok "apt install ${NEED[*]}"
      fi
    else
      warn "skipped — text will render in a fallback font"
    fi
  else
    ok "fonts-inter, fonts-jetbrains-mono already present"
  fi
fi

# ------------------------------------------------------------------ themes --
step "themes, icons, cursors"
mkdir -p "$THEME_DIR" "$ICON_DIR" "$HOME/.local/share/backgrounds"
for tarball in "$REPO"/assets/themes/*.tar.zst; do
  [[ -f "$tarball" ]] || continue
  name="$(basename "$tarball" .tar.zst)"
  if [[ -d "$THEME_DIR/$name" ]]; then
    run "replace ~/.themes/$name" bash -c "rm -rf '$THEME_DIR/$name' && zstd -dc '$tarball' | tar -xf - -C '$THEME_DIR'"
  else
    run "install ~/.themes/$name" bash -c "zstd -dc '$tarball' | tar -xf - -C '$THEME_DIR'"
  fi
done
for tarball in "$REPO"/assets/icons/*.tar.zst; do
  [[ -f "$tarball" ]] || continue
  name="$(basename "$tarball" .tar.zst)"
  if [[ -d "$ICON_DIR/$name" ]]; then
    run "replace ~/.local/share/icons/$name" bash -c "rm -rf '$ICON_DIR/$name' && zstd -dc '$tarball' | tar -xf - -C '$ICON_DIR'"
  else
    run "install ~/.local/share/icons/$name" bash -c "zstd -dc '$tarball' | tar -xf - -C '$ICON_DIR'"
  fi
done
# icon caches make the first login faster and are safe to regenerate
if (( ! DRY )); then
  for d in "$ICON_DIR"/MacTahoe-*; do [[ -d "$d" ]] && gtk-update-icon-cache -f -t "$d" >/dev/null 2>&1 || true; done
  ok "icon caches rebuilt"
fi

# -------------------------------------------------------------------- gtk ---
step "GTK 3 / GTK 4 configuration"
for v in 3.0 4.0; do
  src="$REPO/config/gtk-$v"
  [[ -d "$src" ]] || continue
  dst="$HOME/.config/gtk-$v"
  (( BACKUP )) && [[ -d "$dst" ]] && run "back up existing gtk-$v" cp -a "$dst" "$B/gtk-$v.pre-install" || true
  mkdir -p "$dst"
  run "sync ~/.config/gtk-$v" rsync -a --exclude '*.bak' "$src/" "$dst/"
done
# gtk.css / gtk-dark.css are symlinks to gtk-Dark.css inside the repo.  The
# captured link is absolute (it named the source machine's home), so rewrite it
# against *this* user's home instead of trusting whatever rsync carried over.
for v in 3.0 4.0; do
  f="$HOME/.config/gtk-$v/gtk.css"
  # a broken link means the capture named another machine's home; repair it
  # with a relative target so it survives any username
  if [[ -L "$f" ]] && [[ ! -e "$f" ]]; then
    run "repair gtk-$v/gtk.css -> gtk-Dark.css" ln -sfn "gtk-Dark.css" "$f"
  fi
done

# ------------------------------------------------------------- extensions ---
step "shell extensions"
if (( ! DRY )); then mkdir -p "$EXT_DIR"; fi
shopt -s nullglob
for d in "$REPO"/extensions/installed/*/; do
  uuid="$(basename "$d")"
  # lintel ships as a git checkout in ~/lintel on the source machine; install
  # it as a plain directory here so nothing outside this repo is required.
  if [[ -d "$EXT_DIR/$uuid" ]]; then
    run "update $uuid" rsync -a --delete \
        --exclude '.source-*' "$d" "$EXT_DIR/$uuid/"
  else
    run "install $uuid" cp -a "$d" "$EXT_DIR/$uuid"
  fi
  if compgen -G "$EXT_DIR/$uuid/schemas/*.xml" >/dev/null; then
    if (( DRY )); then
      printf '    %s[dry-run]%s compile schemas for %s\n' "$c_warn" "$c_off" "$uuid"
    elif glib-compile-schemas "$EXT_DIR/$uuid/schemas" >/dev/null 2>&1; then
      ok "  schemas compiled"
    else
      warn "  schema compile failed for $uuid"
    fi
  fi
done
shopt -u nullglob
# drop the source-metadata files that only the capture step writes
find "$EXT_DIR" -maxdepth 2 -name '.source-url' -o -maxdepth 2 -name '.source-commit' 2>/dev/null | xargs -r rm -f || true

# ------------------------------------------------------------------ dconf ---
step "desktop settings (dconf)"
INI="$REPO/dconf/desktop-theme.ini"
[[ -f "$INI" ]] || die "dconf/desktop-theme.ini missing"
# syntax check first: a malformed keyfile would leave a half-applied desktop
if (( ! DRY )); then
  # `dconf compile` takes a *directory* of keyfiles, so stage one.
  chkdir="$(mktemp -d)"; cp "$INI" "$chkdir/"
  if dconf compile "$chkdir/check.db" "$chkdir" >/dev/null 2>&1; then
    ok "keyfile parses ($(grep -c '=' "$INI") keys)"
  else
    rm -rf "$chkdir"; die "dconf/desktop-theme.ini is not a valid keyfile"
  fi
  rm -rf "$chkdir"
fi
run "load dconf/desktop-theme.ini" bash -c "dconf load / < '$INI'"

# wallpaper: the ini carries a placeholder, the real path is per-user
if (( WALLPAPER )) && [[ -f "$REPO/assets/wallpaper/macos-big-sur-daylight.jpg" ]]; then
  run "install wallpaper" cp -f "$REPO/assets/wallpaper/macos-big-sur-daylight.jpg" "$WALLPAPER_DEST"
  if (( ! DRY )); then
    gsettings set org.gnome.desktop.background picture-uri      "file://$WALLPAPER_DEST"
    gsettings set org.gnome.desktop.background picture-uri-dark "file://$WALLPAPER_DEST"
    gsettings set org.gnome.desktop.screensaver  picture-uri    "file://$WALLPAPER_DEST"
    ok "wallpaper set to $WALLPAPER_DEST"
  fi
fi

# only enable extensions that actually exist on this machine
if (( ! DRY )) && [[ -f "$REPO/extensions/extensions.txt" ]]; then
  present=()
  while read -r uuid; do
    [[ -n "$uuid" ]] && [[ -d "$EXT_DIR/$uuid" ]] && present+=("$uuid")
  done < "$REPO/extensions/extensions.txt"
  cur="$(dconf read /org/gnome/shell/enabled-extensions)"
  want="[$(printf "'%s', " "${present[@]}" | sed 's/, $//')]"
  if [[ "$cur" != "$want" ]]; then
    dconf write /org/gnome/shell/enabled-extensions "$want"
    ok "enabled-extensions set to ${#present[@]} installed extensions"
  else
    ok "enabled-extensions already correct (${#present[@]})"
  fi
fi

# ----------------------------------------------------------------- verify ---
step "verify"
if (( DRY )); then
  warn "dry-run: nothing was verified because nothing was changed"
else
  printf '    %-26s %s\n' "gtk-theme"      "$(gsettings get org.gnome.desktop.interface gtk-theme)"
  printf '    %-26s %s\n' "icon-theme"     "$(gsettings get org.gnome.desktop.interface icon-theme)"
  printf '    %-26s %s\n' "cursor-theme"   "$(gsettings get org.gnome.desktop.interface cursor-theme)"
  printf '    %-26s %s\n' "font-name"      "$(gsettings get org.gnome.desktop.interface font-name)"
  printf '    %-26s %s\n' "color-scheme"   "$(gsettings get org.gnome.desktop.interface color-scheme)"
  printf '    %-26s %s\n' "shell theme"    "$(dconf read /org/gnome/shell/extensions/user-theme/name)"
  printf '    %-26s %s\n' "button layout"  "$(gsettings get org.gnome.desktop.wm.preferences button-layout)"
  installed="$(ls -1 "$EXT_DIR" | wc -l)"
  active="$(gnome-extensions list --enabled 2>/dev/null | wc -l)"
  printf '    %-26s %s\n' "extensions on disk" "$installed"
  printf '    %-26s %s\n' "extensions enabled" "$active"
  for f in gtk-theme icon-theme cursor-theme; do
    case "$f" in
      gtk-theme)    want="WhiteSur-Dark";   got="$(gsettings get org.gnome.desktop.interface gtk-theme | tr -d "'")" ;;
      icon-theme)   want="MacTahoe-GlassDock";  got="$(gsettings get org.gnome.desktop.interface icon-theme | tr -d "'")" ;;
      cursor-theme) want="MacTahoe-light";  got="$(gsettings get org.gnome.desktop.interface cursor-theme | tr -d "'")" ;;
    esac
    [[ "$got" == "$want" ]] && ok "$f = $want" || warn "$f is '$got', expected '$want'"
  done
  if ! fc-match "JetBrainsMono Nerd Font" | grep -qi jetbrains; then
    warn "monospace font 'JetBrainsMono Nerd Font' is not installed (the apt package is 'JetBrains Mono') — either download the Nerd Font from ryanoasis/nerd-fonts into ~/.fonts or set: gsettings set org.gnome.desktop.interface monospace-font-name 'JetBrains Mono 11'"
  fi
fi

# ------------------------------------------------------------------- next ---
step "next step: log out and back in"
cat <<'EOF'
    Shell extensions and the shell theme are only loaded at login; nothing
    else needs a reboot.  Do not run `killall gnome-shell` on Wayland.

    Revert:   ./install.sh --uninstall      (restores the last backup)
    Re-sync:  ./scripts/capture.sh          (after changing your desktop)
EOF
