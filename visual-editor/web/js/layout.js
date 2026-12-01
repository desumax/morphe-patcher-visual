"use strict";
// Theme colours, tablet layout, devices and UI scale.
import "./press.js"; // runs first: the files keep their old order (tools/esm/convert.js)
import { expose } from "./env.js";
import { $ } from "./dom.js";
import { I, state, LS, store } from "./core.js";
import { themeColor } from "./stories/misc.js";
import { renderBar, fitOpts, GLIDE_STYLES, glideStyle, setGlideStyle, openDialog, closeDialog,
  barStays } from "./list.js";
import { snack } from "./interactions.js";

// ------------------------------------------------------------------ theme and tablet layout
// UI design (Max, Nov 23): "yt" = Original (YouTube's own settings look), "m3" = Morphe (Morphe Manager's
// Material 3), "glass" = Glass (Liquid Glass, design 1: the Morphe layout as clear glass over a colourful backdrop).
let theme = "yt";
function setTheme(v) { return (theme = v); } // set from another file
const UI_DESIGNS = [["yt", "Original"], ["m3", "Morphe"], ["glass", "Glass"]];
function applyTheme() {
  if (theme === "glass" && glassUnsupported()) theme = "m3"; // saved from a device where it ran, or pretended
  const ph = $("phone");
  ph.classList.toggle("theme-yt", theme === "yt"); ph.classList.toggle("theme-m3", theme !== "yt"); ph.classList.toggle("theme-glass", theme === "glass");
  if (theme === "glass") glassTierApply(); else { ph.removeAttribute("data-gt"); liquidSync(); }
  applyAppColors();
}
// Glass adapts to the device, after ntvien/liquid-glass's device tiers: the same design is drawn with as
// much real glass as the device can afford, so it never stutters. Only small, still things bend what is
// behind them; nothing large is sampled while the list scrolls (see the Glass notes in index.html).
//   2 Full:  the lens on the top bar, tabs, dialogs, menu and snackbar, and on up to LENS_CAP chosen
//            thumbs in the list. Chromium with SVG backdrop filters, on 8 cores, or 6 cores and 6 GB.
//   1 Light: the lens on the top bar, tabs, dialogs, menu and snackbar only.
//   0 Flat:  no backdrop-filter at all (the same paint): no backdrop-filter support, reduced transparency
//            asked for, or a low-end device (2 GB or 2 cores or fewer).
// While glass is on, frames are timed during scrolls and menu/dialog openings (glassSample); a device
// that keeps falling behind over a longer measurement drops a tier for good (Max, Nov 25: a drop that
// expired after a week meant a weak phone lagged again every week). Only a new System WebView (it may draw
// glass faster) measures again.
let glassTier = null, glassCap = null;
// the preview's own page can force a level, to see each one on any computer (Max, Nov 23 PM); the app never does
let glassForced = null; try { const f = localStorage.getItem(LS + "-glassforce"); if (f !== null && /^[012]$/.test(f)) glassForced = +f; else if (f === "x" || f === "w") glassForced = f; } catch { /* storage unavailable */ }
const GLASS_CAP_KEY = LS + "-glasscap", GLASS_WIN_KEY = LS + "-glasswin";
const webViewMajor = () => (/\bChrome\/(\d+)/.exec(navigator.userAgent) || [])[1] || "";
// a flagship never gets the slow warning, and starts at Full (Max, Nov 23 evening: a Snapdragon 8 Gen 5
// was warned; WebViews often don't say how much memory there is, so unknown memory counts as enough)
function glassHighEnd() { const c = navigator.hardwareConcurrency || 0, m = navigator.deviceMemory || 8; return c >= 8 && m >= 4; }
function glassTierDetect() {
  const sup = q => { try { return CSS.supports(q); } catch { return false; } };
  const mq = q => { try { return matchMedia(q).matches; } catch { return false; } };
  if (!(sup("backdrop-filter: blur(1px)") || sup("-webkit-backdrop-filter: blur(1px)"))) return 0;
  if (mq("(prefers-reduced-transparency: reduce)") || glassLowEnd()) return 0;
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  const chromium = !!(window.chrome || /\bChrome\/\d/.test(navigator.userAgent));
  if (chromium && lensOK && (glassHighEnd() || (mem >= 6 && cores >= 6)) && !mq("(prefers-reduced-motion: reduce)")) return 2;
  return 1;
}
function glassTierApply() {
  if (glassCap === null) {
    glassCap = 2;
    try {
      localStorage.removeItem(LS + "-glass"); // the old, permanent cap: one slow moment kept a phone down for good
      const c = JSON.parse(localStorage.getItem(GLASS_CAP_KEY) || "null");
      if (c && c.cap >= 0 && c.cap <= 2 && c.wv === webViewMajor()) glassCap = c.cap;
      else { localStorage.removeItem(GLASS_CAP_KEY); localStorage.removeItem(GLASS_WIN_KEY); }
    } catch { /* storage unavailable */ }
  }
  if (typeof glassForced === "number") glassTier = glassForced;
  else if (glassTier === null) glassTier = Math.min(glassForced === "w" ? 0 : glassTierDetect(), glassCap);
  $("phone").dataset.gt = glassTier;
  glassArtPlace(); lensR = new WeakMap(); liquidSoon();
}
const GLASS_TIER_NAMES = ["Flat glass", "Light glass", "Full glass"];
// Glass where it can't run (Max, Nov 23): no backdrop-filter at all, or an Android older than
// GLASS_MIN_ANDROID. Its button in UI design is greyed out; tapping it says why (a message, not a choice).
// The preview's Glass level menu can pretend the device is one of these ("Unsupported" there).
const GLASS_MIN_ANDROID = 10;
function glassUnsupported() {
  if (glassForced === "x") return true;
  const sup = q => { try { return CSS.supports(q); } catch { return false; } };
  if (!(sup("backdrop-filter: blur(1px)") || sup("-webkit-backdrop-filter: blur(1px)"))) return true;
  const a = /Android (\d+)/.exec(navigator.userAgent);
  return !!a && +a[1] < GLASS_MIN_ANDROID;
}
const uiOff = () => glassUnsupported() ? ["glass"] : [];
// a greyed-out choice: says why and is not picked (true)
function uiNo(id) { if (id !== "glass" || !glassUnsupported()) return false; snack("Unsupported on this Android version"); return true; }
// picking a UI design, from the screen menu or the tutorial
function uiPick(id) {
  if (uiNo(id)) return false;
  theme = id; applyTheme(); renderBar(); store.save(); glassSample();
  if (theme === "glass" && glassLowEnd()) setTimeout(glassSlowWarn, 450); // after the thumb has moved
  return true;
}
// A device that is too weak for glass: found by detection (2 GB or 2 cores), or by frames that stay slow
// even in Flat glass on a device that isn't high-end (glassJudge). A popup says so, in the dialog look of
// the rest (Max, Nov 23). Dropping a tier is quiet: it only means less real glass.
const GLASS_SLOW_MSG = "Your device is not powerful enough for this glass design, please switch to alternatives for best performance!";
function glassLowEnd() { if (glassForced === "w") return true; const m = navigator.deviceMemory || 4, c = navigator.hardwareConcurrency || 4; return m <= 2 || c <= 2; }
function glassSlowWarn() {
  if (theme !== "glass" || typeof openDialog !== "function") return;
  if ($("dlg").classList.contains("open")) { setTimeout(glassSlowWarn, 1500); return; } // after the dialog that is open now
  openDialog(`<div class="di">${I("warning")}</div><h2 id="dlgTitle">Glass design</h2>
    <p>${GLASS_SLOW_MSG}</p>
    <div class="acts"><button class="dbtn primary" id="dOk">OK</button></div>`);
  $("dOk").onclick = closeDialog;
}
// ---------- the backdrop ----------
// The darker original glows (index.html --g-bg-img), drawn at the phone's own size in px: the phone paints
// them from its top left corner; whatever hides the list paints the same glows shifted by its own place
// (--g-art-x/-top here; --g-art-y adds the top bar in index.html), so the copies meet without a seam.
// Where el sits inside anc (its padding box), in layout px: offsets ignore transforms, so a box that is
// scaling or sliding (a screen growing from its card, the page coming in, a screen switch) is measured where
// it will rest. Scrolled boxes on the way count their scroll. null when anc is not around el.
function layoutPos(el, anc) {
  const abs = e => { let x = 0, y = 0; for (; e; ) { x += e.offsetLeft; y += e.offsetTop; const p = e.offsetParent; if (p) { x += p.clientLeft - p.scrollLeft; y += p.clientTop - p.scrollTop; } e = p; } return { x, y }; };
  if (!el || !anc || !anc.contains(el)) return null;
  const a = abs(el), b = abs(anc); return { x: a.x - b.x - anc.clientLeft, y: a.y - b.y - anc.clientTop };
}
// Places are taken from the layout (layoutPos), not from the screen: measured while the screen was still
// growing out of its menu card (scaled to 46%, off to one side) the preview's copy was put 210 px to the
// side and stayed there until the next resize, a hard-edged green block behind the tabs (Max, Nov 26,
// SponsorBlock). A layout place is the same whatever moves or scales on the way.
function glassArtPlace() {
  const ph = $("phone"), app = $("app"), st = $("stick"); if (!ph || !app || theme !== "glass") return;
  ph.style.setProperty("--g-art-w", ph.clientWidth + "px"); ph.style.setProperty("--g-art-h", ph.clientHeight + "px");
  const a = layoutPos(app, ph); if (a) ph.style.setProperty("--g-art-top", Math.round(a.y) + "px");
  const p = st && st.offsetWidth && layoutPos(st, ph); if (p) ph.style.setProperty("--g-art-x", Math.round(p.x) + "px");
}
if (window.ResizeObserver) { const ro = new ResizeObserver(() => glassArtPlace()); ro.observe($("phone")); ro.observe($("stick")); }
// ---------- Liquid Glass lens (Max, Nov 23: glass design 1) ----------
// Clear glass that bends what is behind it at its edges, with no frost: the web port of ntvien/liquid-glass's
// AGSL lens. For each surface size a displacement map is baked once in a canvas: inside a band B from the
// rounded edge, every point is pushed inward along the edge normal by (1 - sqrt(1 - u²)) × A, u = 1 - depth/B.
// The map feeds feDisplacementMap through backdrop-filter: url(#…), then a saturation lift. No recipe uses the
// colour fringe (chroma) any more: on a dialog it took three more displacement passes, three channel picks
// and two composites over one of the largest surfaces, every frame the preview moved under it, for a hairline
// of colour. Maps are cached by size, corner and recipe (see lensFilter). The recipes are the lab's. What bends:
//   2 Full:  top bar, tabs, dialogs, menu, snackbar, and up to LENS_CAP chosen thumbs on the screen;
//   1 Light: top bar, tabs, dialogs, menu, snackbar;
//   0 Flat:  nothing.
// Cards and tracks never bend: they scroll, and each would be sampled again on every frame of a scroll
// (that is what made Full glass slow on a flagship). Only what is on screen gets a lens.
// GLASS_K: how strong the glass reads, the same share as --g-k in glass.css (Max, Nov 24 evening: 30% less):
// each lens bends GLASS_K as far, lifts colour GLASS_K as much and blurs GLASS_K as wide as its recipe says.
const GLASS_K = .7;
const LENS = Object.fromEntries(Object.entries({
  chrome: { band: 16, amount: 26, sat: 1.6, blur: 2.5 }, menu: { band: 20, amount: 30, sat: 1.6, blur: 6 },
  dlg: { band: 20, amount: 30, sat: 1.6, blur: 6 },
  ctl: { band: 8, amount: 12, sat: 1.5 }, thumb: { band: 9, amount: 14, sat: 1.8 },
}).map(([r, L]) => [r, { ...L, amount: L.amount * GLASS_K, sat: +(1 + (L.sat - 1) * GLASS_K).toFixed(3), ...(L.blur ? { blur: L.blur * GLASS_K } : {}) }]));
const LENS_ROLES = [
  { sel: ".appbar > .iconbtn, .secpill, .seg, .snack", L: "chrome", tier: 1 },
  { sel: ".dlg", L: "dlg", tier: 1 },
  { sel: "html:not(.inapp) #picker", L: "menu", tier: 1 },
  { sel: ".tab7:not([aria-selected=\"true\"])", L: "ctl", tier: 1 },
  { sel: ".tab7[aria-selected=\"true\"]", L: "thumb", tier: 1 },
  { sel: ".seg3.th > .seg3-th, .ctl .opt[aria-pressed=\"true\"]", L: "thumb", tier: 2, cap: true },
  // (toggles, wheels and every gliding choice bend only while they move: the motion lens, lensCopyOf/lensInstance)
];
const LENS_CAP = 12; // (per screen in reading order, wherever they are scrolled: a screen has 12 at most)
const lensOK = (() => { try { return CSS.supports("backdrop-filter", "url(#x)") || CSS.supports("-webkit-backdrop-filter", "url(#x)"); } catch { return false; } })();
// maps by size and recipe, oldest first; at most LENS_KEEP, so resizing or many dialog sizes can't grow the
// page without end (a map an element still wears is never dropped)
const lensMaps = new Map(), LENS_KEEP = 24; let lensN = 0, lensR = new WeakMap(); // corner radius per element, read once
const lensCv = document.createElement("canvas"); // one canvas, reused for every map
function lensSd(px, py, hw, hh, r) { const qx = Math.abs(px) - hw + r, qy = Math.abs(py) - hh + r; return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r; }
function lensFilter(w, h, r, L) {
  w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); r = Math.min(r, w / 2, h / 2);
  const key = [w, h, Math.round(r), L.band, L.amount, L.chroma || 0, L.blur || 0, L.sat].join();
  if (lensMaps.has(key)) { const id = lensMaps.get(key); lensMaps.delete(key); lensMaps.set(key, id); return id; } // now the newest
  const cv = lensCv; cv.width = w; cv.height = h; const cx = cv.getContext("2d"), im = cx.createImageData(w, h), D = im.data;
  const hw = w / 2, hh = h / 2, gr = Math.min(r * 1.5, hw, hh), B = L.band, A = L.amount, S = 2 * (A + 1);
  for (let i = 0; i < w * h; i++) { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = 128; D[i * 4 + 3] = 255; }
  // only the band at the edge moves: rows and columns deeper than B are skipped
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= B && x < w - B && y >= B && y < h - B && x >= r && x < w - r) { x = w - Math.max(B, r) - 1; continue; }
    const px = x + .5 - hw, py = y + .5 - hh, dep = -lensSd(px, py, hw, hh, r); if (dep >= B || dep <= -1) continue;
    const u = 1 - Math.max(0, dep) / B, d = (1 - Math.sqrt(Math.max(0, 1 - u * u))) * A, e = .5;
    let gx = lensSd(px + e, py, hw, hh, gr) - lensSd(px - e, py, hw, hh, gr), gy = lensSd(px, py + e, hw, hh, gr) - lensSd(px, py - e, hw, hh, gr); const l = Math.hypot(gx, gy) || 1;
    const ox = Math.max(-x, Math.min(w - 1 - x, -gx / l * d)), oy = Math.max(-y, Math.min(h - 1 - y, -gy / l * d)), i = (y * w + x) * 4;
    D[i] = Math.round((.5 + ox / S) * 255); D[i + 1] = Math.round((.5 + oy / S) * 255);
  }
  cx.putImageData(im, 0, 0);
  const id = "lens" + (lensN++), src = L.blur ? "b" : "SourceGraphic", ca = L.chroma || 0;
  let body = `<feImage href="${cv.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>` + (L.blur ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${L.blur}" result="b"/>` : "");
  if (!ca) body += `<feDisplacementMap in="${src}" in2="m" scale="${S}" xChannelSelector="R" yChannelSelector="G" result="d"/>`;
  else {
    const ch = ["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0", "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0", "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"];
    [1, 1 + ca, 1 + 2 * ca].forEach((k, i) => { body += `<feDisplacementMap in="${src}" in2="m" scale="${S * k}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" values="${ch[i]}" result="c${i}"/>`; });
    body += `<feComposite in="c0" in2="c1" operator="arithmetic" k2="1" k3="1" result="c01"/><feComposite in="c01" in2="c2" operator="arithmetic" k2="1" k3="1" result="d"/>`;
  }
  body += `<feColorMatrix in="d" type="saturate" values="${L.sat}"/>`;
  let defs = $("lensDefs"); if (!defs) { document.body.insertAdjacentHTML("beforeend", '<svg id="lensDefs" width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true" focusable="false"><defs></defs></svg>'); defs = $("lensDefs"); }
  defs.firstChild.insertAdjacentHTML("beforeend", `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${body}</filter>`);
  lensMaps.set(key, id);
  if (lensMaps.size > LENS_KEEP) {
    const worn = new Set([...lensOn].map(e => (/#(lens\d+)/.exec(e.style.backdropFilter || e.style.getPropertyValue("--lens7")) || [])[1]));
    for (const [k, v] of lensMaps) { if (lensMaps.size <= LENS_KEEP) break; if (v === id || worn.has(v)) continue; lensMaps.delete(k); document.getElementById(v)?.remove(); }
  }
  return id;
}
// ---- Motion lens (Max, Nov 29 PM: the toggles' edges looked jagged and the words doubled, tabs never bent, and
// a resting wheel number was hard to read). What we learned (kube.io, Aave "Building Glass for the Web", Skia's
// SkDisplacementMapImageFilter): Skia samples the displacement map nearest-neighbour, so a map drawn at CSS
// pixels and stretched to a 3x screen shows every map pixel as a stair step. So:
//  - the map is drawn at device pixels (lensMap: devicePixelRatio, capped at 3) with a smooth rim falloff and
//    a light blur, and placed at CSS size by feImage, so no map pixel is ever larger than a screen pixel;
//  - one text-only copy of the whole control (lensCopyOf) is bent and the control's own text is hidden under
//    it while it bends, so a word is never drawn twice (the old copy sat over the real words);
//  - the bend follows the speed: the filter's scale rises with the motion and falls to 0 as it settles, so
//    nothing is bent at rest and the copy goes away (the control's own text, identical, takes over).
const LENS_DPR = () => Math.min(3, Math.max(1, Math.round((window.devicePixelRatio || 1) * 2) / 2));
const lensMapCache = new Map();
function lensMap(w, h, r, L) {
  const D = LENS_DPR(); w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); r = Math.min(r, w / 2, h / 2);
  const key = [w, h, Math.round(r), L.band, L.amount, D].join(); if (lensMapCache.has(key)) return lensMapCache.get(key);
  const W = Math.round(w * D), H = Math.round(h * D), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const cx = cv.getContext("2d"), im = cx.createImageData(W, H), P = im.data;
  const hw = w / 2, hh = h / 2, gr = Math.min(r * 1.5, hw, hh), B = L.band, A = L.amount, S = 2 * (A + 1);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const i = (Y * W + X) * 4; P[i] = P[i + 1] = P[i + 2] = 128; P[i + 3] = 255;
    const px = (X + .5) / D - hw, py = (Y + .5) / D - hh, dep = -lensSd(px, py, hw, hh, r); if (dep >= B || dep <= -1) continue;
    // a soft swell, not a step: 0 deep inside, strongest a little in from the rim, back to 0 at the rim itself, so
    // the bent words meet the unbent ones without a seam (a map that was strongest at the rim cut a hard, ragged edge)
    const u = 1 - Math.max(0, dep) / B, bell = Math.sin(Math.PI * Math.min(1, u * 1.08)) ** 2, d = bell * A, e = .5;
    const gx = lensSd(px + e, py, hw, hh, gr) - lensSd(px - e, py, hw, hh, gr), gy = lensSd(px, py + e, hw, hh, gr) - lensSd(px, py - e, hw, hh, gr), l = Math.hypot(gx, gy) || 1;
    P[i] = Math.round((.5 - gx / l * d / S) * 255); P[i + 1] = Math.round((.5 - gy / l * d / S) * 255);
  }
  cx.putImageData(im, 0, 0);
  const out = document.createElement("canvas"); out.width = W; out.height = H; const ox = out.getContext("2d");
  ox.fillStyle = "rgb(128,128,128)"; ox.fillRect(0, 0, W, H); ox.filter = `blur(${(D * .6).toFixed(1)}px)`; ox.drawImage(cv, 0, 0);
  const m = { href: out.toDataURL(), S, w, h, W }; lensMapCache.set(key, m); if (lensMapCache.size > 16) lensMapCache.delete(lensMapCache.keys().next().value);
  return m;
}
// one filter for one bending element: neutral everywhere (feFlood), the lens map where the glass is (feImage, moved
// by place()), the bend scaled by set(); remove() takes it away
let lensInstN = 0;
function lensInstance(el, map) {
  let defs = $("lensDefs"); if (!defs) { document.body.insertAdjacentHTML("beforeend", '<svg id="lensDefs" width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true" focusable="false"><defs></defs></svg>'); defs = $("lensDefs"); }
  const id = "lensm" + (lensInstN++), W = el.offsetWidth + 40, H = el.offsetHeight + 40;
  defs.firstChild.insertAdjacentHTML("beforeend", `<filter id="${id}" x="-20" y="-20" width="${W}" height="${H}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-color="rgb(128,128,128)" result="n"/><feImage href="${map.href}" x="0" y="0" width="${map.w}" height="${map.h}" preserveAspectRatio="none" result="i"/><feComposite in="i" in2="n" operator="over" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>`);
  const f = document.getElementById(id), img = f.querySelector("feImage"), disp = f.querySelector("feDisplacementMap");
  el.style.filter = `url(#${id})`;
  return { id, S: map.S, place(x, y) { img.setAttribute("x", x.toFixed(2)); img.setAttribute("y", y.toFixed(2)); }, set(k) { disp.setAttribute("scale", (map.S * Math.max(0, k)).toFixed(2)); }, remove() { el.style.filter = ""; f.remove(); } };
}
// lenses that bend only in motion run from Light glass up (a phone that quietly dropped a level keeps them)
const LENS_MOTION = { band: 9, amount: 4.5 }; // the motion lens: a band of 9 px at the glass edge, words moved by at most 4.5 px (1.5 times the first, Max, Nov 30: "more intense"; twice melted the words)
const LENS_WHEEL = { band: 8, amount: 3 }; // the wheel keeps the first strength: its band is small and a stronger bend made the numbers unreadable
const motionLensOK = () => theme === "glass" && +($("phone").dataset.gt || 0) >= 1;
// Tabs and option pills: a deeper lens than toggles (Max, Nov 30, picked version 1 "Deeper" of five: a band of
// 12 px, words moved by at most 6 px); toggles and the wheel keep theirs.
const LENS_PILL = { band: 12, amount: 6 };
const lensFor = box => box.matches(".tabs7, .ctl.optgrid") ? LENS_PILL : LENS_MOTION;
// A text-only copy of a control laid exactly over it (its sibling, same classes, so every rule still matches), with
// every fill, border and shadow cleared: only words and icons. The control's own words are hidden (.lensing) while
// the copy bends them.
function lensCopyOf(box) {
  const c = box.cloneNode(true); c.removeAttribute("id"); c.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
  c.querySelectorAll("glide-layer, .glayer").forEach(e => e.remove());
  c.classList.add("lenscopy"); c.classList.remove("gliding", "glanding"); c.setAttribute("aria-hidden", "true"); c.inert = true;
  box.after(c);
  const k = box.getBoundingClientRect().width / (box.offsetWidth || 1) || 1, b = box.getBoundingClientRect(), r = c.getBoundingClientRect();
  c.style.left = (c.offsetLeft + (b.left - r.left) / k) + "px"; c.style.top = (c.offsetTop + (b.top - r.top) / k) + "px";
  c.style.width = box.offsetWidth + "px"; c.style.height = box.offsetHeight + "px";
  c.scrollLeft = box.scrollLeft; c.scrollTop = box.scrollTop; // a scrolled tab row: the copy shows the same part
  // the words' colours keep easing in the control (a tab's label turning dark as the white arrives); the copy takes
  // them from there every frame (lensTint), so it never shows a colour the control doesn't
  const own = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const src = [...box.querySelectorAll("*")].filter(e => !e.closest("glide-layer")), dst = [...c.querySelectorAll("*")];
  c._tint = src.length === dst.length ? src.map((e, i) => [e, dst[i]]).filter(([e]) => own(e)) : [];
  if (own(box)) c._tint.push([box, c]);
  return c;
}
function lensTint(c) {
  for (const [e, d] of c._tint || []) { const col = getComputedStyle(e).color; if (d.style.color !== col) d.style.color = col; }
  // a tapped tab scrolls its row into view while the fill glides: the copy follows the row every frame
  const box = c.previousElementSibling; if (box && (c.scrollLeft !== box.scrollLeft || c.scrollTop !== box.scrollTop)) { c.scrollLeft = box.scrollLeft; c.scrollTop = box.scrollTop; }
  // and the row itself: the tabs sit under the preview, which grows or shrinks to the new screen's height while
  // the fill glides (Max, Nov 30: Fullscreen to Player menu left the copy of the row standing over the preview)
  if (box) { const b = box.getBoundingClientRect(), r = c.getBoundingClientRect(), k = b.width / (box.offsetWidth || 1) || 1;
    if (Math.abs(b.left - r.left) > .25 || Math.abs(b.top - r.top) > .25) { c.style.left = (parseFloat(c.style.left) + (b.left - r.left) / k) + "px"; c.style.top = (parseFloat(c.style.top) + (b.top - r.top) / k) + "px"; } }
}
// the control's items (tabs, pills, a toggle's two words) and their twins in the copy, with their places in the
// control's own coordinates (those of the glide), for lensOver to mark the ones under the glass each frame
function lensItems(box, copy) {
  const own = e => e.tagName !== "GLIDE-LAYER" && !e.classList.contains("glayer"), a = [...box.children].filter(own), b = [...copy.children];
  if (a.length !== b.length) return [];
  const br = box.getBoundingClientRect(), k = br.width / (box.offsetWidth || 1) || 1;
  return a.map((el, i) => { const r = el.getBoundingClientRect(); return { el, twin: b[i], x: (r.left - br.left) / k + box.scrollLeft, y: (r.top - br.top) / k + box.scrollTop, w: r.width / k, h: r.height / k, on: false }; });
}
function lensOver(items, x, y, w, h) {
  for (const q of items) {
    const on = q.x < x + w && q.x + q.w > x && q.y < y + h && q.y + q.h > y;
    if (on !== q.on) { q.on = on; q.el.classList.toggle("lensin", on); q.twin.classList.toggle("lensin", on); }
  }
}
let lensOn = new Set(), lensRaf = 0;
function lensClear(e) { e.style.backdropFilter = ""; e.style.webkitBackdropFilter = ""; e.style.removeProperty("--lens7"); }
function liquidSync(t, menuToo) {
  lensRaf = 0;
  const ph = $("phone"), tier = theme === "glass" ? +(ph.dataset.gt || 0) : 0;
  if (!tier) { lensOn.forEach(lensClear); lensOn = new Set(); return; }
  const want = [], seen = new Set(), keep = new Set(), barAway = $("app").classList.contains("barhidden");
  // the top bar slid away while scrolling keeps its glass: taking it off and baking it again on every hide
  // and show was work in the middle of a swipe, and the bar came back without its glass for a moment
  // The menu and a screen changing places in the app (the menu behind a Back swipe, the frames that hand
  // over after Back, a card's screen growing out of the menu): the menu's glass stays as it is until that is
  // over. Under the swipe the menu stands to one side, so a thumb near that edge counted as off the screen,
  // lost its lens and got it back when the menu took over, as the tapped card began to grow: a lens put on
  // while the menu's layer changed cost the phone a frame of the toggle's words and thumb (Max's phone,
  // Nov 28). menuToo: the one deal before the swipe moves the menu (app-post.js morpheBackStart); it deals
  // the menu only and leaves the screen's glass as it is: with the menu's thumbs counted first, the screen's
  // last thumbs lost their lenses to LENS_CAP as its layer was made, and the chips of its bottom card were
  // drawn blank for a frame or two at the start of every Back swipe (the phone, same evening).
  const handing = !menuToo && document.documentElement.matches(".peekback, .peekreset, .cardgrow"), menu = $("picker");
  // Which parts wear a lens never depends on where they are scrolled or slid to (Max, Nov 30: text and
  // controls flashed while scrolling the main menu, search results and other pages). It used to: parts were
  // dealt by whether they were in view, again 120 ms after every scroll and with each bar hide or show, and on
  // the phone a lens put on or taken off drops that part's words and thumb for a frame, right where you
  // look. Out of view a lens costs nothing (it is not drawn), so the deal now changes only when the parts
  // themselves do (redraws, choices, dialogs, the menu and the design opening or closing).
  // reads first, then writes (one layout)
  for (let i = LENS_ROLES.length - 1; i >= 0; i--) { // later roles win
    const R = LENS_ROLES[i]; if (tier < R.tier || !lensOK) continue; // backdrop lenses only where they draw
    let n = 0;
    ph.querySelectorAll(R.sel).forEach(e => {
      if (seen.has(e) || (R.cap && n >= LENS_CAP)) return; seen.add(e);
      // (the bar's parts keep their glass while the bar slides away and back: dealt as it came back, still
      // faded, they lost it and got it again 420 ms later, a flash of the bar's icons after each scroll up)
      if (lensOn.has(e) && e.closest(".appbar") && (barAway || e.checkVisibility && !e.checkVisibility({ checkOpacity: true, opacityProperty: true }))) { keep.add(e); return; }
      if (menuToo ? !menu.contains(e) : handing && menu.contains(e)) { if (lensOn.has(e)) keep.add(e); return; }
      const b = e.getBoundingClientRect(); if (b.width < 4 || b.height < 4) return;
      if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) return; // a closed menu or dialog
      n++;
      const m = R.of ? e.querySelector(R.of) : e; if (!m) return;
      let r = lensR.get(m); if (r === undefined) { r = parseFloat(getComputedStyle(m).borderTopLeftRadius) || 0; lensR.set(m, r); }
      want.push([e, m.offsetWidth || b.width, m.offsetHeight || b.height, r, LENS[R.L + (tier === 2 && LENS[R.L + "Full"] ? "Full" : "")], R.prop]);
    });
  }
  const next = new Set(keep);
  want.forEach(([e, w, h, r, L, prop]) => { const v = `url(#${lensFilter(w, h, r, L)})`; if (prop) { if (e.style.getPropertyValue(prop) !== v) e.style.setProperty(prop, v); } else if (e.style.backdropFilter !== v) { e.style.backdropFilter = v; e.style.webkitBackdropFilter = v; } next.add(e); });
  lensOn.forEach(e => { if (!next.has(e)) lensClear(e); }); lensOn = next;
}
function liquidSoon() { if (!lensRaf && theme === "glass") lensRaf = requestAnimationFrame(() => requestAnimationFrame(liquidSync)); }
// what can change which glass is on screen asks for one sync on the next frames: choices and redraws in the
// list and the tabs, the top bar, and dialogs, the menu and the snackbar opening. The live preview is left
// out on purpose: its animations change the page many times a second and never hold glass.
{
  const mo = new MutationObserver(liquidSoon), A = ["aria-pressed", "aria-selected", "aria-checked", "data-at"];
  ["list", "tabs", "pickGrid"].forEach(id => { const e = $(id); if (e) mo.observe(e, { childList: true, subtree: true, attributes: true, attributeFilter: A }); });
  const bar = document.querySelector(".appbar"); if (bar) mo.observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: A });
  // again once it has faded in or out; only for a class that really changed (the top bar's code wrote the
  // same classes on #app at every frame of a scroll in search, and each write dealt the glass again)
  const mc = new MutationObserver(l => { if (!l.some(m => m.oldValue !== m.target.getAttribute("class"))) return; liquidSoon(); setTimeout(liquidSoon, 420); });
  ["dlg", "picker", "snack", "app"].forEach(id => { const e = $(id); if (e) mc.observe(e, { attributes: true, attributeFilter: ["class"], attributeOldValue: true }); });
  mo.observe($("phone"), { attributes: true, attributeFilter: ["data-gt", "class"] });
  addEventListener("resize", liquidSoon);
}
// Frame watch (rebuilt Nov 23 evening, after a Snapdragon 8 Gen 5 was told it was too slow): 90 frames
// while the list or the menu scrolls, or a menu or dialog opens, leaving out the first frames (the first
// paint of a new layer is always slow) and gaps from a hidden page. A window is slow when its median frame
// takes over 22 ms (most frames under 45 fps), whatever the display's rate: a device held at a steady 30 fps
// is slow, though it never shows a fast frame to compare with (it used to pass that way).
// The verdict takes the last GLASS_WINDOWS windows at the current level, kept across visits, so one busy
// moment never decides it: when GLASS_SLOW_OF of them were slow the level drops one step, quietly and for
// good (until the System WebView changes). Only Flat still being slow, on a device that isn't high-end, shows
// the warning (glass itself costs nothing in Flat, but the device can't keep up with this look).
const GLASS_WINDOWS = 8, GLASS_SLOW_OF = 6;
let glassWatch = null;
function glassSample(ev) {
  if (ev && ev.type === "scroll") { if (ev.target !== $("scroller") && ev.target !== $("picker")) return; } // the preview's own motion isn't a scroll of the list
  else setTimeout(liquidSoon, 40); // a menu or dialog opening: its glass gets its lens once it shows (a scroll never deals the
  // glass again: liquidSync's choice does not depend on where things are scrolled)
  if (theme !== "glass" || glassWatch || typeof glassForced === "number" || document.hidden) return;
  const dts = []; let last = 0, skip = 8;
  glassWatch = requestAnimationFrame(function f(t) {
    if (document.hidden) { glassWatch = null; return; }
    if (last && --skip < 0) { const dt = t - last; if (dt < 200) dts.push(dt); }
    last = t;
    if (dts.length < 90) { glassWatch = requestAnimationFrame(f); return; }
    glassWatch = null; glassJudge(dts);
  });
}
function glassJudge(dts) {
  dts.sort((a, b) => a - b);
  let w = { tier: glassTier, r: [] }; try { const o = JSON.parse(localStorage.getItem(GLASS_WIN_KEY) || "null"); if (o && o.tier === glassTier && Array.isArray(o.r)) w = o; } catch { /* storage unavailable */ }
  w.r = [...w.r, dts[dts.length >> 1] > 22 ? 1 : 0].slice(-GLASS_WINDOWS);
  const slow = w.r.length >= GLASS_WINDOWS && w.r.reduce((a, b) => a + b, 0) >= GLASS_SLOW_OF;
  try { localStorage.setItem(GLASS_WIN_KEY, JSON.stringify(slow ? { tier: glassTier - 1, r: [] } : w)); } catch { /* storage unavailable */ }
  if (!slow || theme !== "glass") return;
  if (glassTier > 0) {
    glassTier--; glassCap = glassTier;
    try { localStorage.setItem(GLASS_CAP_KEY, JSON.stringify({ cap: glassCap, wv: webViewMajor(), t: Date.now() })); } catch { /* storage unavailable */ }
    $("phone").dataset.gt = glassTier;
    if (typeof renderBar === "function" && $("picker").classList.contains("open")) renderBar();
  } else if (!glassHighEnd()) glassSlowWarn();
}
document.addEventListener("scroll", glassSample, { capture: true, passive: true });
function setGlassForce(v) {
  glassForced = v === "" || v === null ? null : v === "x" || v === "w" ? v : +v; glassTier = null;
  if (glassForced === "x" && theme === "glass") theme = "m3"; // pretending glass can't run here: it can't stay on
  try { if (glassForced === null) localStorage.removeItem(LS + "-glassforce"); else localStorage.setItem(LS + "-glassforce", String(glassForced)); } catch { /* storage unavailable */ }
  applyTheme(); renderBar();
}
// Morphe's theme patch (Pure black / AMOLED, Material You, Catppuccin, custom) changes YouTube's background,
// and Morphe's own settings take the same colour (ThemeColorPatch hands it to Morphe), so the preview and
// the editor follow it in every design (Max, Nov 25): Original takes it as YouTube does (page, sheets and
// raised surfaces), Glass as the ground under its glows. Morphe keeps Morphe Manager's colours (Nov 28).
// (The light theme's colour shows in the App look preview; the editor itself is drawn in the dark theme.)
function appBg() { return themeColor(true, k => state[k]); }
function lift(hex, amt) { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.min(255, Math.round(v + (255 - v) * amt))); return "#" + c.map(v => v.toString(16).padStart(2, "0")).join(""); }
const APP_VARS = ["--m-bg", "--m-surface", "--m-c", "--m-c-high", "--m-c-highest", "--g-bg"];
function applyAppColors() {
  const ph = $("phone"), bg = appBg();
  ph.style.setProperty("--app-bg", bg);
  APP_VARS.forEach(v => ph.style.removeProperty(v));
  // Morphe (Max, Nov 28: "match exactly what the manager uses") keeps Morphe Manager's own dark scheme
  // (base.css :root, Manager's ui/theme/Color.kt) whatever colour the app's theme gives YouTube
  if (theme === "m3") return;
  ph.style.setProperty("--m-bg", bg); ph.style.setProperty("--m-surface", bg);
  if (theme === "glass") { ph.style.setProperty("--g-bg", bg); return; }
  const [c, hi, top] = theme === "yt" ? [0, .13, .22] : [.016, .055, .1];
  ph.style.setProperty("--m-c", lift(bg, c)); ph.style.setProperty("--m-c-high", lift(bg, hi)); ph.style.setProperty("--m-c-highest", lift(bg, top));
}
// Portrait tablet: the preview sits on top and the settings fill two columns below it, on every tab.
// (This used to be limited to tabs with a 16:9 player, so Playback, Player menu, Home and the others
// fell back to one narrow column beside the preview. Every preview is at most ~420px tall, so all fit.)
function applyLayout() {
  const ed = document.querySelector(".editor"); if (!ed) return;
  const st = ed.clientWidth >= 600 && ed.clientHeight >= ed.clientWidth * 0.95;
  $("content").classList.toggle("stacked", st);
  fitOpts(); // column widths change with the layout, so the pills are fitted again
}
window.addEventListener("resize", applyLayout);

// ------------------------------------------------------------------ devices and UI scale
const DEVICES = [
  { id: "phone", label: "Phone", w: 400, h: 820 },
  { id: "land", label: "Phone landscape", w: 860, h: 420 },
  { id: "tablet", label: "Tablet", w: 820, h: 1100 },
  { id: "desktop", label: "Desktop", w: 1180, h: 760, desktop: true },
];
let device_ = "phone", uiScale = 100;
function setDevice_(v) { return (device_ = v); } // set from another file
function applyDevice() {
  const d = DEVICES.find(x => x.id === device_);
  const ph = $("phone");
  ph.style.width = d.w + "px"; ph.style.height = d.h + "px"; ph.classList.toggle("desktop", !!d.desktop);
  $("app").style.zoom = uiScale / 100;
  const avail = Math.min(window.innerWidth - 40, d.w), availH = window.innerHeight - 40;
  const s = Math.min(1, avail / d.w, Math.max(.45, availH / d.h));
  ph.style.transform = s < 1 ? `scale(${s})` : "";
  $("devwrap").style.width = d.w * s + "px"; $("devwrap").style.height = d.h * s + "px";
  applyLayout(); if (barStays()) $("app").classList.remove("barhidden");
  $("devBtns").innerHTML = DEVICES.map(x => `<button class="btn" data-dev="${x.id}" aria-pressed="${x.id === device_}">${x.label}</button>`).join("");
}
$("devBtns").addEventListener("click", e => { const b = e.target.closest("[data-dev]"); if (!b) return; device_ = b.dataset.dev; applyDevice(); store.save(); });
{ const gs = $("glideStyle"); if (gs) { gs.innerHTML = GLIDE_STYLES.map(([v, t]) => `<option value="${v}">${t}</option>`).join(""); gs.value = glideStyle; gs.addEventListener("change", e => setGlideStyle(e.target.value)); } }
{ const gf = $("glassForce"); if (gf) { gf.value = glassForced === null ? "" : String(glassForced); gf.addEventListener("change", e => setGlassForce(e.target.value)); } }
$("uiScale").addEventListener("input", e => { uiScale = Number(e.target.value); $("uiScaleOut").textContent = uiScale + "%"; applyDevice(); });
window.addEventListener("resize", () => { if (window.innerWidth > 860) applyDevice(); else { $("phone").style.transform = ""; $("devwrap").style.width = ""; $("devwrap").style.height = ""; $("phone").style.width = ""; $("phone").style.height = ""; } });
// Exports, and window access to this file's names as when it was a classic script (the checks and the
// console use them, web/js/env.js). Generated by tools/esm/convert.js.
export { theme, setTheme, UI_DESIGNS, applyTheme, glassTier, glassForced, GLASS_TIER_NAMES, uiOff, uiNo, uiPick,
  lensMap, lensInstance, LENS_WHEEL, motionLensOK, lensFor, lensCopyOf, lensTint, lensItems, lensOver, liquidSync,
  glassSample, applyAppColors, applyLayout, DEVICES, device_, setDevice_, applyDevice };
expose({ theme: () => theme, setTheme: () => setTheme, UI_DESIGNS: () => UI_DESIGNS, applyTheme: () => applyTheme,
  glassTier: () => glassTier, glassCap: () => glassCap, glassForced: () => glassForced,
  GLASS_CAP_KEY: () => GLASS_CAP_KEY, GLASS_WIN_KEY: () => GLASS_WIN_KEY, webViewMajor: () => webViewMajor,
  glassHighEnd: () => glassHighEnd, glassTierDetect: () => glassTierDetect, glassTierApply: () => glassTierApply,
  GLASS_TIER_NAMES: () => GLASS_TIER_NAMES, GLASS_MIN_ANDROID: () => GLASS_MIN_ANDROID,
  glassUnsupported: () => glassUnsupported, uiOff: () => uiOff, uiNo: () => uiNo, uiPick: () => uiPick,
  GLASS_SLOW_MSG: () => GLASS_SLOW_MSG, glassLowEnd: () => glassLowEnd, glassSlowWarn: () => glassSlowWarn,
  layoutPos: () => layoutPos, glassArtPlace: () => glassArtPlace, GLASS_K: () => GLASS_K, LENS: () => LENS,
  LENS_ROLES: () => LENS_ROLES, LENS_CAP: () => LENS_CAP, lensOK: () => lensOK, lensMaps: () => lensMaps,
  LENS_KEEP: () => LENS_KEEP, lensN: () => lensN, lensR: () => lensR, lensCv: () => lensCv, lensSd: () => lensSd,
  lensFilter: () => lensFilter, LENS_DPR: () => LENS_DPR, lensMapCache: () => lensMapCache, lensMap: () => lensMap,
  lensInstN: () => lensInstN, lensInstance: () => lensInstance, LENS_MOTION: () => LENS_MOTION,
  LENS_WHEEL: () => LENS_WHEEL, motionLensOK: () => motionLensOK, LENS_PILL: () => LENS_PILL, lensFor: () => lensFor,
  lensCopyOf: () => lensCopyOf, lensTint: () => lensTint, lensItems: () => lensItems, lensOver: () => lensOver,
  lensOn: () => lensOn, lensRaf: () => lensRaf, lensClear: () => lensClear, liquidSync: () => liquidSync,
  liquidSoon: () => liquidSoon, GLASS_WINDOWS: () => GLASS_WINDOWS, GLASS_SLOW_OF: () => GLASS_SLOW_OF,
  glassWatch: () => glassWatch, glassSample: () => glassSample, glassJudge: () => glassJudge,
  setGlassForce: () => setGlassForce, appBg: () => appBg, lift: () => lift, APP_VARS: () => APP_VARS,
  applyAppColors: () => applyAppColors, applyLayout: () => applyLayout, DEVICES: () => DEVICES, device_: () => device_,
  uiScale: () => uiScale, setDevice_: () => setDevice_, applyDevice: () => applyDevice },
  { theme: v => (theme = v), setTheme: v => (setTheme = v), applyTheme: v => (applyTheme = v),
  glassTier: v => (glassTier = v), glassCap: v => (glassCap = v), glassForced: v => (glassForced = v),
  glassHighEnd: v => (glassHighEnd = v), glassTierDetect: v => (glassTierDetect = v),
  glassTierApply: v => (glassTierApply = v), glassUnsupported: v => (glassUnsupported = v), uiNo: v => (uiNo = v),
  uiPick: v => (uiPick = v), glassLowEnd: v => (glassLowEnd = v), glassSlowWarn: v => (glassSlowWarn = v),
  layoutPos: v => (layoutPos = v), glassArtPlace: v => (glassArtPlace = v), lensN: v => (lensN = v),
  lensR: v => (lensR = v), lensSd: v => (lensSd = v), lensFilter: v => (lensFilter = v), lensMap: v => (lensMap = v),
  lensInstN: v => (lensInstN = v), lensInstance: v => (lensInstance = v), lensCopyOf: v => (lensCopyOf = v),
  lensTint: v => (lensTint = v), lensItems: v => (lensItems = v), lensOver: v => (lensOver = v),
  lensOn: v => (lensOn = v), lensRaf: v => (lensRaf = v), lensClear: v => (lensClear = v),
  liquidSync: v => (liquidSync = v), liquidSoon: v => (liquidSoon = v), glassWatch: v => (glassWatch = v),
  glassSample: v => (glassSample = v), glassJudge: v => (glassJudge = v), setGlassForce: v => (setGlassForce = v),
  appBg: v => (appBg = v), lift: v => (lift = v), applyAppColors: v => (applyAppColors = v),
  applyLayout: v => (applyLayout = v), device_: v => (device_ = v), uiScale: v => (uiScale = v),
  setDevice_: v => (setDevice_ = v), applyDevice: v => (applyDevice = v) });
