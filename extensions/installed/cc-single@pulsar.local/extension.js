// Single Control Center
//
// GNOME's Quick Settings button is a box of status glyphs (brightness, volume,
// network, battery, …). With macos-control-centre in the picture the popup that
// button opens is the macOS Control Center panel, so the bar ends up with a row
// of glyphs in front of it instead of one Control Center icon.
//
// This extension hides GNOME's own glyphs inside that button, keeps the button
// itself mapped as the popup's anchor, and puts a single Control Center glyph
// next to it. Clicking the glyph opens the very same Quick Settings menu.
//
// Nothing here changes the popup or the bar's other indicators: only GNOME's
// own SystemIndicators are hidden (third-party ones, added with
// QuickSettings.addExternalIndicator(), are left untouched), and the glyph
// drawing matches the one Lintel used so the bar keeps its look.

import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const ROLE = 'cc-single';

// GNOME Shell 50: the SystemIndicators GNOME itself parents inside
// `quickSettings._indicators`. Anything else in that box belongs to another
// extension and is left alone.
const NATIVE_FIELDS = [
    '_remoteAccess', '_camera', '_volumeInput', '_location',
    '_brightness', '_thunderbolt', '_nightLight', '_network', '_darkMode',
    '_doNotDisturb', '_backlight', '_bluetooth', '_rfkill', '_autoRotate',
    '_volumeOutput', '_unsafeMode', '_powerProfiles', '_system',
    '_backgroundApps',
];

// Control Center glyph: a capsule switch over a solid switch (16×16 grid).
const TRACK_WIDTH = 12.4;
const TRACK_HEIGHT = 5.6;
const TRACK_GAP = 1.2;
const STROKE = 1.1;
const KNOB_WIDTH = 4.6;
const KNOB_HEIGHT = 2.8;

function makeIcon() {
    const icon = new St.DrawingArea({
        style_class: 'system-status-icon cc-single-icon',
        width: 16,
        height: 16,
        reactive: false,
    });

    icon.connect('repaint', area => {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        const color = area.get_theme_node().get_foreground_color();
        const scale = Math.min(width, height) / 16;
        const offsetX = (width - 16 * scale) / 2;
        const offsetY = (height - 16 * scale) / 2;

        const px = v => offsetX + v * scale;
        const py = v => offsetY + v * scale;

        const capsule = (x, y, w, h) => {
            const r = h / 2;
            cr.newSubPath();
            cr.arc(px(x + r), py(y + r), r * scale, Math.PI / 2, Math.PI * 1.5);
            cr.arc(px(x + w - r), py(y + r), r * scale, Math.PI * 1.5, Math.PI / 2);
            cr.closePath();
        };

        const trackX = (16 - TRACK_WIDTH) / 2;
        const upperY = (16 - (2 * TRACK_HEIGHT + TRACK_GAP)) / 2;
        const lowerY = upperY + TRACK_HEIGHT + TRACK_GAP;
        const knobInset = (TRACK_HEIGHT - KNOB_HEIGHT) / 2;
        const knobY = trackY => trackY + knobInset;

        cr.setSourceColor(color);
        cr.setLineWidth(STROKE * scale);

        // Upper switch: outline plus a solid knob at the leading edge.
        capsule(trackX + STROKE / 2, upperY + STROKE / 2,
            TRACK_WIDTH - STROKE, TRACK_HEIGHT - STROKE);
        cr.stroke();
        capsule(trackX + knobInset, knobY(upperY), KNOB_WIDTH, KNOB_HEIGHT);
        cr.fill();

        // Lower switch: solid, knob knocked out so the bar shows through it.
        cr.setFillRule(Cairo.FillRule.EVEN_ODD);
        capsule(trackX, lowerY, TRACK_WIDTH, TRACK_HEIGHT);
        capsule(trackX + TRACK_WIDTH - knobInset - KNOB_WIDTH, knobY(lowerY),
            KNOB_WIDTH, KNOB_HEIGHT);
        cr.fill();

        cr.$dispose();
    });

    return icon;
}

const CCButton = GObject.registerClass(
class CCButton extends PanelMenu.Button {
    _init() {
        // dontCreateMenu: the button opens GNOME's Quick Settings menu, so it
        // must not own a popup of its own (that would swallow the click).
        super._init(0.0, 'Control Center', true);
        this.add_style_class_name('cc-single-button');
        this.add_child(makeIcon());

        const gesture = new Clutter.ClickGesture();
        gesture.set_recognize_on_press(true);
        gesture.connect('recognize', () => this.toggleQuickSettings());
        this.add_action(gesture);
        this._ccGesture = gesture;

        // GNOME's PopupMenuManager closes the open menu on the same press that
        // reaches this glyph, so the gesture then sees isOpen === false and
        // re-opens it: the panel closes, flickers back and disappears. Remember
        // when it closed and ignore a toggle that arrives right after.
        this._ccClosedAt = 0;
        const menu = Main.panel.statusArea.quickSettings?.menu;
        if (menu) {
            this._menuStateId = menu.connect('open-state-changed', (_m, open) => {
                if (!open)
                    this._ccClosedAt = GLib.get_monotonic_time();
            });
        }
    }

    /**
     * Open (or close) the Quick Settings menu anchored to this glyph. Its own
     * source actor is GNOME's button, which is a bare anchor once the glyphs
     * are stripped, so the boxpointer is pointed at us while it is open and the
     * original anchor is put back when it closes.
     */
    toggleQuickSettings() {
        const menu = Main.panel.statusArea.quickSettings?.menu;
        if (!menu)
            return;

        if (menu.isOpen) {
            menu.close();
            return;
        }

        // The press that closes the menu also reaches this handler (see _init);
        // re-opening here is what made the panel flicker after a close.
        if (this._ccClosedAt &&
            GLib.get_monotonic_time() - this._ccClosedAt < 700000)
            return;

        const bp = menu._boxPointer;
        const prevSource = menu.sourceActor;
        const prevBpSource = bp?._sourceActor;

        try {
            menu.sourceActor = this;
            if (bp) {
                bp._sourceActor = this;
                if (bp.setPosition)
                    bp.setPosition(this, 0.5);
            }
            menu.open();
        } catch (e) {
            logError(e, 'cc-single: open Quick Settings');
            menu.sourceActor = prevSource;
            if (bp)
                bp._sourceActor = prevBpSource;
            return;
        }

        const id = menu.connect('open-state-changed', (_m, open) => {
            if (open)
                return;
            menu.sourceActor = prevSource;
            if (bp)
                bp._sourceActor = prevBpSource;
            menu.disconnect(id);
        });
    }

    destroy() {
        this._ccGesture?.set_enabled(false);
        this._ccGesture = null;
        if (this._menuStateId) {
            try {
                Main.panel.statusArea.quickSettings?.menu
                    ?.disconnect(this._menuStateId);
            } catch (_e) {
                // Menu already gone.
            }
            this._menuStateId = 0;
        }
        super.destroy();
    }
});

export default class SingleControlCenter extends Extension {
    enable() {
        this._hidden = new Map();
        this._stripNativeIndicators();

        this._button = new CCButton();
        Main.panel.addToStatusArea(ROLE, this._button, 0, 'right');

        // addToStatusArea() inserts at the requested position; move the glyph to
        // the far right so it sits where the Control Center used to be.
        const container = this._button.container;
        const parent = container?.get_parent();
        if (parent) {
            parent.remove_child(container);
            parent.add_child(container);
        }

        // A panel button carries 12px of -natural-hpadding per side from the
        // theme, which reads as a leftover "hidden button" next to the glyph.
        // The bar's inset is those St properties, not `padding`.
        this._button.set_style('-natural-hpadding: 3px; -minimum-hpadding: 3px;');

        // GNOME's own button is only the popup's anchor now (the boxpointer is
        // retargeted to the glyph when it opens), so keep it out of the bar: it
        // would otherwise be an invisible click target beside the glyph.
        this._hideQuickSettingsButton();
    }

    _hideQuickSettingsButton() {
        const container = Main.panel.statusArea.quickSettings?.container;
        if (!container)
            return;
        this._qsContainer = container;
        // GNOME hides it while indicators are still being set up and re-shows it
        // when the panel layout is re-applied, so hide and keep hidden.
        if (!this._qsGuardId) {
            this._qsGuardId = container.connect('notify::visible', () => {
                if (container.visible)
                    container.visible = false;
            });
        }
        container.visible = false;
    }

    disable() {
        if (this._boxId) {
            this._box?.disconnect(this._boxId);
            this._boxId = 0;
        }
        this._box = null;

        if (this._qsGuardId && this._qsContainer) {
            try {
                this._qsContainer.disconnect(this._qsGuardId);
            } catch (_e) {
                // Actor already gone.
            }
            this._qsGuardId = 0;
            try {
                this._qsContainer.visible = true;
            } catch (_e) {
                // Ditto.
            }
        }
        this._qsContainer = null;

        for (const [actor, id] of this._hidden ?? []) {
            try {
                actor.disconnect(id);
            } catch (_e) {
                // Actor already gone; its handlers went with it.
            }
            try {
                actor.visible = true;
            } catch (_e) {
                // Ditto.
            }
        }
        this._hidden = null;

        if (this._button) {
            this._button.destroy();
            this._button = null;
        }
    }

    _stripNativeIndicators() {
        const qs = Main.panel.statusArea.quickSettings;
        const box = qs?._indicators;
        if (!box)
            return;

        this._box = box;
        this._qs = qs;

        for (const field of NATIVE_FIELDS) {
            const indicator = qs[field];
            if (indicator)
                this._hide(indicator);
        }

        // _setupIndicators() is async and extensions enable at any time, so the
        // box may still be filling up.
        this._boxId = box.connect('child-added', (_b, child) => {
            if (NATIVE_FIELDS.some(field => this._qs?.[field] === child))
                this._hide(child);
        });
    }

    /**
     * SystemIndicator re-derives its own `visible` from its icons, so hide and
     * keep hidden rather than hide once.
     */
    _hide(actor) {
        if (!this._hidden || this._hidden.has(actor))
            return;
        const id = actor.connect('notify::visible', () => {
            if (actor.visible)
                actor.visible = false;
        });
        this._hidden.set(actor, id);
        actor.visible = false;
    }
}
