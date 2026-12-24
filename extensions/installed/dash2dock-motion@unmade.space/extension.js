// -*- mode: js; js-indent-level: 4; indent-tabs-mode: nil -*-
// This file is part of Dash2Dock Motion, a modified copy of Dash to Dock
// (https://github.com/micheleg/dash-to-dock) by Michele Gaio and
// contributors. Distributed under the GNU General Public License,
// version 2 or later.

import GLib from 'gi://GLib';
import Graphene from 'gi://Graphene';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DockManager} from './docking.js';
import * as Magnifier from './magnifier.js';
import {Extension} from './dependencies/shell/extensions/extension.js';

// We export this so it can be accessed by other extensions
export let dockManager;

const GEOMETRY_PROBE = '/home/dark/.hermes/profiles/debian/cache/scratch/dockgeom.json';

/**
 * Local fix for the dock glass overshooting its last icon while magnifying.
 *
 * Stock _stretchBackground() stretches the slab from the magnified strip plus
 * the padding the slab happened to have at rest, with no bound: when the strip
 * spreads under the pointer, that padding is carried along and the glass ends
 * up past the last icon. This override clamps the padding to a few pixels, so
 * the slab and the blur group follow the dock exactly and stop at its icons.
 *
 * It lives here because this file is the extension's entry point and is
 * re-imported on every enable(), while magnifier.js comes from the GJS module
 * cache. Remove installDockGlassFix() to return to stock behaviour.
 */
function installDockGlassFix() {
    const proto = Magnifier.DockMagnifier?.prototype;
    if (!proto || proto._stretchBackground?._clamped)
        return;

    // Record the strip elements once, to verify the geometry after a hover.
    const originalCollect = proto._collectElements;
    const collect = function () {
        const elements = originalCollect.call(this);
        this._probeElements = elements.map(el => ({
            p1: Math.round(el.p1), p2: Math.round(el.p2),
            s: Math.round(el.scale * 100) / 100,
        }));
        return elements;
    };
    collect._clamped = true;
    proto._collectElements = collect;

    const override = function (baseL, baseR, newL, newR) {
        const bg = this._dash._background;
        if (!bg.has_allocation())
            return;

        const horizontal = this._horizontal;
        const dashPos = this._dash.get_transformed_position();
        const dashP = horizontal ? dashPos[0] : dashPos[1];
        const bgP1 = dashP +
            (horizontal ? bg.allocation.x1 : bg.allocation.y1);
        const bgP2 = dashP +
            (horizontal ? bg.allocation.x2 : bg.allocation.y2);
        const MAX_PAD = 16;
        const clampPad = value => Math.min(Math.max(value, 0), MAX_PAD);
        const padL = clampPad(baseL - bgP1);
        const padR = clampPad(bgP2 - baseR);

        const baseSize = bgP2 - bgP1;
        if (baseSize <= 0)
            return;
        const scale = ((newR + padR) - (newL - padL)) / baseSize;

        if (!this._transformed.has(bg)) {
            bg.pivot_point = new Graphene.Point({x: 0, y: 0});
            const destroyId = bg.connect('destroy',
                () => this._transformed.delete(bg));
            this._transformed.set(bg, destroyId);
        }
        const translation = (newL - padL) - bgP1;

        if (!this._probeStarted && Math.abs(newR - baseR) > 1) {
            this._probeStarted = true;
            const dash = this._dash;
            const samples = [];
            const findGlass = () => {
                let found = null;
                for (const actor of Main.layoutManager.uiGroup.get_children()) {
                    if (actor.name !== 'liquid-glass-bg-actor')
                        continue;
                    const [gx, gy] = actor.get_transformed_position();
                    const [gw, gh] = actor.get_transformed_size();
                    if (!Number.isFinite(gx) || gw <= 1)
                        continue;
                    found = [Math.round(gx), Math.round(gy), Math.round(gw), Math.round(gh)];
                }
                return found;
            };
            const sample = index => {
                const bgActor = dash._background;
                const [sx, sy] = bgActor.get_transformed_position();
                const [sw, sh] = bgActor.get_transformed_size();
                let minX = Infinity, maxX = -Infinity;
                for (const child of dash._box.get_children()) {
                    if (!child.has_style_class_name?.('dash-item-container'))
                        continue;
                    const [cx] = child.get_transformed_position();
                    const [cw] = child.get_transformed_size();
                    let x1 = cx, x2 = cx + cw;
                    const icon = child.child;
                    if (icon) {
                        const [ix] = icon.get_transformed_position();
                        const [iw] = icon.get_transformed_size();
                        x1 = Math.min(x1, ix);
                        x2 = Math.max(x2, ix + iw);
                    }
                    minX = Math.min(minX, x1);
                    maxX = Math.max(maxX, x2);
                }
                samples.push({
                    i: index,
                    slab: [Math.round(sx), Math.round(sy), Math.round(sw), Math.round(sh)],
                    icons: [Math.round(minX), Math.round(maxX)],
                    glass: findGlass(),
                });
            };
            sample(0);
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                sample(samples.length);
                if (samples.length < 8)
                    return GLib.SOURCE_CONTINUE;
                try {
                    GLib.file_set_contents(GEOMETRY_PROBE, JSON.stringify({
                        baseL, baseR, newL, newR, rawPadL: baseL - bgP1,
                        rawPadR: bgP2 - baseR, padL, padR, scale, translation,
                        slabAlloc: [bg.allocation.x1, bg.allocation.x2],
                        samples,
                    }, null, 1));
                }
                catch (e) {
                    // probing must never break the dock
                }
                return GLib.SOURCE_REMOVE;
            });
        }

        if (horizontal) {
            bg.set_scale(scale, 1);
            bg.translation_x = translation;
        } else {
            bg.set_scale(1, scale);
            bg.translation_y = translation;
        }

        this._stretchBlurGroup(bgP1, scale, translation);
    };
    override._clamped = true;

    proto._stretchBackground = override;
}

export default class ContentDockExtension extends Extension.Extension {
    enable() {
        installDockGlassFix();
        dockManager = new DockManager(this);
    }

    disable() {
        dockManager?.destroy();
        dockManager = null;
    }
}
