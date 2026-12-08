import React, { createContext, useContext, useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { MOUSE, TOUCH, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/*
 * Shared camera rig for the games (D-24, GAME-3): an angled view you can turn all the way round
 * (left-drag empty ground, or right-drag), move (right-drag, Shift+drag, two fingers) and zoom
 * (wheel, pinch). The target is clamped to `bounds` so the view never gets lost. Q/E turn 90
 * degrees, R resets, + and - zoom. Renders on demand: controls and tweens call invalidate, so an
 * idle scene costs nothing. The on-screen pill (CameraPill) talks to the rig through `apiRef`.
 */

export const DEFAULT_LIMITS = {
    minDistance: 9, maxDistance: 22, minPolar: 0.55, maxPolar: 1.15, panPad: 3,
};

/** A pointer that moved more than this many pixels between down and click was a camera drag, not a tool click. */
export const CLICK_SLOP = 4;
export const isCameraDrag = (e) => (e?.delta || 0) > CLICK_SLOP;

/** Camera start position for a target, distance, polar and azimuth angle. */
export const camPosition = (target, r, pol = 0.95, az = Math.PI / 4) => [
    target[0] + r * Math.sin(pol) * Math.sin(az),
    target[1] + r * Math.cos(pol),
    target[2] + r * Math.sin(pol) * Math.cos(az),
];

/** The rig's api ref, handed to scene children inside the canvas (the pill is plain DOM, outside it). */
export const RigApiContext = createContext(null);
export const useRigApi = () => useContext(RigApiContext);

const reducedMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const ease = (t) => 1 - (1 - t) ** 3;
const typing = (el) => !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);

/**
 * target: [x,y,z]. homePos: where Reset returns the camera to. bounds: { minX, maxX, minZ, maxZ } the target may move within (default: target +- panPad).
 * keys: set resetKey false when the page uses R for something else.
 */
export const CameraRig = ({ target, homePos, limits, bounds, enabled = true, resetKey = true }) => {
    const { camera, gl, invalidate } = useThree();
    const apiRef = useRigApi();
    const L = { ...DEFAULT_LIMITS, ...limits };
    const home = useRef(null);
    const resetKeyRef = useRef(resetKey);
    resetKeyRef.current = resetKey;
    const bx0 = bounds ? bounds.minX : target[0] - L.panPad;
    const bx1 = bounds ? bounds.maxX : target[0] + L.panPad;
    const bz0 = bounds ? bounds.minZ : target[2] - L.panPad;
    const bz1 = bounds ? bounds.maxZ : target[2] + L.panPad;

    useEffect(() => {
        const c = new OrbitControls(camera, gl.domElement);
        c.target.set(...target);
        c.enablePan = true;
        c.screenSpacePanning = false; // pan along the ground, not up into the sky
        c.panSpeed = 0.9;
        c.enableDamping = false;
        c.enabled = enabled;
        c.minDistance = L.minDistance;
        c.maxDistance = L.maxDistance;
        c.minPolarAngle = L.minPolar;
        c.maxPolarAngle = L.maxPolar;
        c.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }; // Shift+left also pans (built in)
        c.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN };
        c.update();
        home.current = { pos: homePos ? new Vector3(...homePos) : camera.position.clone(), target: new Vector3(...target) };

        const clamp = () => {
            const t = c.target;
            const nx = Math.min(bx1, Math.max(bx0, t.x));
            const nz = Math.min(bz1, Math.max(bz0, t.z));
            if (nx !== t.x || nz !== t.z) { camera.position.x += nx - t.x; camera.position.z += nz - t.z; t.x = nx; t.z = nz; }
        };
        clamp();
        c.update();
        const onChange = () => { clamp(); invalidate(); };
        c.addEventListener('change', onChange);

        // Eased tweens: each frame calls fn(eased 0..1); invalidate only while one is running.
        let raf = 0;
        const animate = (fn, ms = 280) => {
            cancelAnimationFrame(raf);
            if (reducedMotion()) { fn(1); c.update(); invalidate(); return; }
            const t0 = performance.now();
            const step = (now) => {
                const k = Math.min(1, (now - t0) / ms);
                fn(ease(k));
                c.update();
                invalidate();
                if (k < 1) raf = requestAnimationFrame(step);
            };
            raf = requestAnimationFrame(step);
        };
        const rotateBy = (angle) => {
            let prev = 0;
            animate((e) => {
                const d = (e - prev) * angle;
                prev = e;
                const off = camera.position.clone().sub(c.target);
                const x = off.x * Math.cos(d) + off.z * Math.sin(d);
                const z = -off.x * Math.sin(d) + off.z * Math.cos(d);
                camera.position.set(c.target.x + x, camera.position.y, c.target.z + z);
            });
        };
        const zoomBy = (factor) => {
            const off = camera.position.clone().sub(c.target);
            const from = off.length();
            const to = Math.min(L.maxDistance, Math.max(L.minDistance, from * factor));
            animate((e) => { camera.position.copy(c.target).add(off.clone().setLength(from + (to - from) * e)); }, 180);
        };
        const reset = () => {
            const p0 = camera.position.clone();
            const t0 = c.target.clone();
            animate((e) => {
                c.target.lerpVectors(t0, home.current.target, e);
                camera.position.lerpVectors(p0, home.current.pos, e);
            }, 380);
        };
        if (apiRef) apiRef.current = { rotate: rotateBy, zoom: zoomBy, reset };

        const onKey = (e) => {
            if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || typing(document.activeElement)) return;
            if (!c.enabled) return;
            const k = e.key;
            if (k === 'q' || k === 'Q') rotateBy(Math.PI / 2);
            else if (k === 'e' || k === 'E') rotateBy(-Math.PI / 2);
            else if ((k === 'r' || k === 'R') && resetKeyRef.current) reset();
            else if (k === '+' || k === '=') zoomBy(0.8);
            else if (k === '-' || k === '_') zoomBy(1.25);
        };
        window.addEventListener('keydown', onKey);
        // Right-drag pans, so the browser menu must stay out of the way.
        const noMenu = (e) => e.preventDefault();
        gl.domElement.addEventListener('contextmenu', noMenu);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('keydown', onKey);
            gl.domElement.removeEventListener('contextmenu', noMenu);
            c.removeEventListener('change', onChange);
            if (apiRef) apiRef.current = null;
            c.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera, gl, invalidate, target, homePos, enabled, apiRef, bx0, bx1, bz0, bz1, L.minDistance, L.maxDistance, L.minPolar, L.maxPolar]);
    return null;
};
