"use strict";
// Stories: app look, navigation, ambient mode, captions, comments, Shorts and other screens.
import "./feed.js"; // runs first: the files keep their old order (tools/esm/convert.js)
import { expose } from "../env.js";
import { I, ART, AV, slid, V } from "../core.js";
import { AMB_ART, AMB_GLOW } from "../scenes/ambient.js";
import { SCN_HOLD, scen, scKey, device, rotate, devScale, scStretch, scSide, situation, later, at, fingerTo,
  tapF } from "./kit.js";
import { ytVersion, VE, entriesFor } from "./version.js";
import { flash7 } from "./fullscreen.js";
import { youColor, themeColor, themeInk } from "./misc.js";
import { scLive, LIVE_GLIDE_MS, LIVE_GLIDE_EASE, liveGlide } from "./section-order.js";
import { pageRows, bar7, cmt7, toast7 } from "../demos/more.js";
import { ico7, top7, row7, big7, item7, chip7, chips7, tgt7, swipeShort7, nav7, x7, check7, fingerOn, markGone,
  hidePage, feed7, search7, player7, chat7 } from "./kit-more.js";
import { watch7 } from "./playback.js";
import { sameVal } from "../list.js";

// ---------- other screens
hidePage("ads", "hide_fullscreen_ads", "Opening a video", player7(3) + row7(2, "Up next") + row7(4, "Up next") + `<div class="tgt7" style="position:absolute;inset:0;max-height:200px;background:#fff;color:#000;display:grid;place-items:center;font-size:7px;z-index:4"><div style="text-align:center"><b>Ad · 0:05</b><div style="font-size:6px">Install Pocket Planner</div></div></div>`, { hidden: "No full-screen ad before the video" });
hidePage("channel", "hide_channel_tab", "A channel page", top7("Fjord & Timber", ["search", "more"]) + `<div style="height:18px;border-radius:2px;background:${ART[3]}"></div><div style="display:flex;gap:5px;font-size:5.5px;white-space:nowrap;border-bottom:1px solid #333;padding-bottom:2px"><span style="flex:none">Home</span><span style="flex:none">Videos</span>${tgt7("<span>Shorts</span>", 1)}${tgt7("<span>Store</span>", 1)}</div>` + row7(2, "Building a tiny cabin"), { hidden: "Channel tabs you filtered are removed" });
scen("look", "disable_layout_updates", (box, on) => {
  situation("YouTube tests a new layout on you"); // no blue line (Max, Nov 20)
  box.innerHTML = device("port", pageRows(feed7(`<div class="ly7" style="display:grid;gap:5px;transition:opacity .3s">${big7(3, "Building a tiny cabin")}${row7(4, "Night train to Bodø")}</div>`)));
  const dev = box.querySelector(".dev"), ly = dev.querySelector(".ly7");
  toast7(dev, "Server: try layout B", "50%");
  at(1200, () => { dev.querySelector(".t7")?.remove(); if (on) { x7(dev, ly); later(() => { dev.querySelector(".x7")?.remove(); check7(dev, "Layout stays the same"); }, 600); } else { ly.style.opacity = 0; later(() => { ly.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:3px">${[3, 4, 5, 6].map(i => `<div style="height:22px;border-radius:3px;background:${ART[i]}"></div>`).join("")}</div>`; ly.style.opacity = 1; }, 300); } });
  return on ? "Server-side layout experiments are ignored" : "YouTube can switch your layout at any time (stock)";
});
scen("look", "fix_status_bar_layout", (box, on) => {
  situation("Opening a video");
  box.innerHTML = device("port", `<div style="position:absolute;left:0;right:0;top:0;height:8px;background:#000;font-size:5px;display:flex;justify-content:space-between;padding:0 4px;align-items:center;z-index:3"><span>9:41</span><span>5G ▮</span></div>` + `<div class="pv7" style="position:absolute;left:0;right:0;top:${on ? 8 : 0}px;height:52px;background:${ART[3]};transition:top .3s"></div><div style="position:absolute;left:5px;right:5px;top:66px;display:grid;gap:4px">${bar7(90)}${bar7(70)}</div>`);
  const dev = box.querySelector(".dev");
  toast7(dev, on ? "Video sits below the status bar" : "Status bar covers the video", "78%");
  return on ? "The status bar no longer overlaps the player" : "On some devices the status bar overlaps the top of the player (stock)";
});
// Morphe: "Morphe messages, such as the confirmation of a player button, are shown in the YouTube snackbar
// instead of a popup". Off is the popup (an Android toast), On is YouTube's own snackbar. The two sides
// used to be the other way round, and showed a YouTube message instead of a Morphe one (audit, Nov 24).
// Drawn from NativeSnackbarPatch: On runs the command a server response uses (AddToToastAction), so the
// message is YouTube's own snackbar: a bar the width of the screen less its margins, sliding up from the
// bottom and resting right on the navigation bar (Morphe removes the extra room YouTube left under it),
// shown for YouTube's fixed time, one message at a time. Off is Android's toast: a small pill with the app
// icon, floating well above the bottom, fading in and out. No lines (Max, Nov 25): the phones tell it.
// Show messages in YouTube snackbar (NativeSnackbarPatch): On, YouTube's own snackbar (AddToToastAction) rests
// right on the navigation bar; Off, Android's toast with the app's icon. Copying the link three times in a
// row (Max, Nov 25 14:35: loop it 3x, 10% faster). Each message comes in and goes with its own animation
// (WAAPI: the On side's transition used to start late and leave the bar half under the navigation bar).
const SNACK_LOOP = 2900, SNACK_N = 3; // one copy and its message, 10% quicker than the 3.2 s it was
scen("look", "native_snackbar", (box, on) => {
  box.innerHTML = device("port", watch7(`<span class="cl7" style="position:absolute;right:4px;top:4px;display:grid;place-items:center;width:11px;height:11px;border-radius:50%;background:rgba(0,0,0,.55)">${ico7("link", 7)}</span>`) + nav7());
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger");
  const msg = on
    ? `<div class="msg7" style="position:absolute;left:4px;right:4px;bottom:17px;z-index:3;padding:5px 6px;border-radius:4px;background:#f1f1f1;color:#0f0f0f;font-size:6.5px;line-height:1.2;box-shadow:0 2px 6px rgba(0,0,0,.4);opacity:0">Link copied to clipboard</div>`
    : `<div class="msg7" style="position:absolute;left:50%;bottom:34px;translate:-50% 0;z-index:3;width:max-content;max-width:86%;padding:3px 8px 3px 4px;border-radius:9px;background:#3a3a3a;color:#fff;font-size:6px;line-height:1.2;display:flex;gap:4px;align-items:center;box-shadow:0 2px 6px rgba(0,0,0,.4);opacity:0"><span style="width:8px;height:8px;border-radius:50%;background:#ff0033;flex:none;display:grid;place-items:center">${ico7("play", 5)}</span>Link copied to clipboard</div>`;
  const shown = on ? [{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }] : [{ opacity: 0 }, { opacity: 1 }];
  for (let r = 0; r < SNACK_N; r++) {
    const t = r * SNACK_LOOP;
    at(t + 220, () => fingerOn(dev, f, dev.querySelector(".cl7"))); at(t + 540, () => tapF(f));
    at(t + 765, () => {
      f.classList.remove("show"); dev.querySelector(".msg7")?.remove();
      dev.insertAdjacentHTML("beforeend", msg);
      dev.querySelector(".msg7").animate(shown, { duration: on ? 250 : 220, easing: "cubic-bezier(.2, .8, .3, 1)", fill: "forwards" });
    });
    // YouTube's snackbar and the toast both go after a short while: the bar slides back down, the toast fades
    at(t + 2500, () => { const m = dev.querySelector(".msg7"); if (m) m.animate([...shown].reverse(), { duration: 200, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" }); });
  }
  return "";
});
SCN_HOLD.morphe_native_snackbar = SNACK_LOOP * SNACK_N + 200; // all three messages, each with its going
hidePage("look", "override_youtube_music_buttons", "Tapping a YouTube Music link", feed7(big7(6, "Midnight Tapes · Neon Fjord")) + tgt7(`<div style="padding:3px;border-radius:4px;background:#1b1b1b;font-size:6px;display:flex;gap:3px;align-items:center">${ico7("music", 7, "#ff0033")}Opens your preferred music app</div>`), { invert: true, shown: "Music buttons open your preferred music app", hidden: "Music buttons open the stock YouTube Music (stock)" });
// Morphe's settings search (BaseSearchViewController): with the box empty it shows "Recent searches" and Clear history
hidePage("look", "settings_search_history", "", `<div style="display:flex;gap:4px;align-items:center">${ico7("back")}<div style="flex:1;min-width:0;height:11px;border-radius:6px;background:#272727;font-size:6.5px;line-height:11px;padding:0 5px;color:#888">Search settings</div></div>` + tgt7(`<div style="display:grid;gap:2px"><b style="font-size:6.5px;color:#aaa">Recent searches</b>${item7("clock", "speed")}${item7("clock", "captions")}<div style="font-size:6px;color:#3ea6ff">Clear history</div></div>`), { invert: true });
// Show Morphe setting icons: the icons beside the sections of Morphe's own settings screen (not YouTube's
// menus). Tap Morphe in YouTube's settings, the Morphe screen slides in with or without its icons.
scen("look", "show_menu_icons", (box, on) => {
  situation("Opening Morphe settings");
  const secs = [["dollar", "Ads"], ["home", "Feed"], ["layout", "General"], ["tv", "Player"], ["shorts", "Shorts"], ["timer", "SponsorBlock"], ["gesture", "Swipe controls"], ["speed", "Video"]];
  const row = ([i, t]) => `<div style="display:flex;gap:6px;align-items:center;height:11px;white-space:nowrap">${on ? ico7(i, 8) : ""}<span>${t}</span></div>`;
  box.innerHTML = device("port", pageRows(top7("Settings", ["search"]) + ["General", "Account", "Notifications", "Privacy"].map(t => `<div style="height:11px;display:flex;align-items:center">${t}</div>`).join("") + `<div class="mo7" style="height:11px;display:flex;align-items:center;gap:5px;font-weight:700">Morphe</div>`)
    + `<div class="ms7" style="position:absolute;inset:0;background:#0f0f0f;padding:6px;display:grid;grid-auto-rows:max-content;gap:5px;font-size:7px;color:#ddd;transform:translateX(100%);transition:transform .4s var(--ease)">${top7("Morphe", ["search"])}${secs.map(row).join("")}</div>`);
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"), mo = dev.querySelector(".mo7");
  at(150, () => { const k = devScale(dev), d = dev.getBoundingClientRect(), r = mo.getBoundingClientRect(); fingerTo(f, (r.left - d.left) / k + 14, (r.top - d.top + r.height / 2) / k); });
  at(450, () => tapF(f));
  at(550, () => { dev.querySelector(".ms7").style.transform = "none"; f.classList.remove("show"); }); // the finger leaves, so the list reads clearly
  return on ? "Each Morphe settings section has its icon" : "Morphe settings sections are text only";
});
scen("look", "spoof_app_version", (box, on) => {
  // the version YouTube really is (the preview's version), and the older one it is told; what comes back
  // is said in Morphe's own words for that choice ("21.11.48 - Restore old captions behavior")
  const ents = entriesFor("morphe_spoof_app_version_target"), cur = V("morphe_spoof_app_version_target");
  const ent = ents.find(e => sameVal(e.value, cur)) || ents[0] || { value: "19.01.34", label: "" };
  box.innerHTML = device("port", pageRows(top7("Settings", ["search"]) + `<div style="display:grid;gap:3px;font-size:6.5px"><div>About</div><div style="color:#aaa">App version YouTube sees</div><b class="v7 chg7" style="font-size:8px;transition:opacity .25s">${ytVersion}</b></div>` + feed7(big7(3, ""))));
  const dev = box.querySelector(".dev"), v = dev.querySelector(".v7");
  at(300, () => { if (!on) return; v.style.opacity = 0; later(() => { v.textContent = ent.value; v.style.opacity = 1; }, 260); });
  // (no message pill naming what the version brings back, Max, Nov 25: the version shown is the story)
  return "";
});
// Morphe: "Use the theme color for text and icons" (ThemeColorPatch.getForegroundColor): the text and icons
// YouTube draws in its own white (#F1F1F1, dark theme) or black (#0F0F0F, light theme) take the colour of the
// other theme instead, so the dark theme writes in your light theme's colour. Drawn with your colours: the
// dark theme unless it is App default (then nothing changes there, and the light theme is shown); when the
// other theme's colour is too close to the stock white / black to see, Light pink / Material You (Primary)
// stand in so the change can be seen.
// (Max, Nov 25: the look must follow the theme settings as Morphe's code does; it used to show a made-up teal.)
scen("look", "theme_color_change_foreground", (box, on) => {
  const dark = V("morphe_theme_color_dark") !== "APP_DEFAULT", bg = themeColor(dark), stock = dark ? "#f1f1f1" : "#0f0f0f";
  const near = (x, y) => [1, 3, 5].every(i => Math.abs(parseInt(x.substr(i, 2), 16) - parseInt(y.substr(i, 2), 16)) < 24);
  let ink = themeColor(!dark); if (near(ink, stock)) ink = dark ? "#fccff3" : youColor("MATERIAL_YOU_PRIMARY", true);
  const items = [["clock", "History"], ["plist", "Playlists"], ["dl", "Downloads"], ["gear", "Settings"]];
  box.innerHTML = device("port", pageRows(top7("You", ["cast", "search", "gear"]) + `<div style="display:grid;gap:3px">${items.map(([i, t]) => `<div class="fg7" style="display:flex;gap:5px;align-items:center;font-size:7px;color:${stock};fill:${stock};transition:color .4s,fill .4s">${I(i, "ico", 'style="width:9px;height:9px;fill:inherit;transition:fill .4s"')}<span>${t}</span></div>`).join("")}</div>`));
  const dev = box.querySelector(".dev"), pg = dev.querySelector(".pg7") || dev;
  dev.style.background = bg; pg.style.background = bg; pg.style.color = stock;
  dev.querySelectorAll(".pg7 > div:first-child svg").forEach(e => { e.style.transition = "fill .4s"; e.style.fill = stock; });
  at(300, () => { if (!on) return; dev.querySelectorAll(".fg7").forEach(e => { e.style.color = ink; e.style.fill = ink; }); pg.style.color = ink; dev.querySelectorAll(".pg7 > div:first-child svg").forEach(e => { e.style.fill = ink; }); });
  return "";
});
// Startup animation (Max, Nov 25: it did nothing): opening the app from the home screen, as Morphe plays it.
// Drawn from SplashAnimationPatch and Morphe's own animation file (custom-branding/raw/morphe_startup_animation
// .json, 42 frames at 60 fps): the Morphe mark's left pillar (#1E5AA8) and right pillar (#00AFAE) grow up from
// their feet with a small overshoot (frames 0-18 and 3-21), the wave (gradient #1E5AA8 to #00AFAE) rises 26 units
// into place (5-21), the mark grows from 33.3 to 37% (0-28) and a white sheen sweeps across it (23-39).
// - Color / Monochrome: YouTube's own one-second logo animation, in red or in the theme's foreground colour.
// - Morphe Color / Morphe Monochrome: the Morphe animation above, in its colours or in the foreground colour.
// - Glow / Morphe Glow 1 / Morphe Glow 2 (Rive, 21.30+ and 21.39+): the logo comes into focus out of a coloured
//   glow, for as long as Startup animation duration says (1200 ms by default); a tap skips it.
// - Disabled: Android's splash shows the plain icon for a moment and the app opens.
// The splash is drawn in the theme's background colour (Morphe's splash theme follows the theme colour).
const MORPHE_MARK = {
  wave: "M127 108C93 108 83 133 83 148L83 202C113 169 158 229 163 235C191 267 207 322 256 324C304 322 323 268 349 235C349 235 394 161 429 155C429 127 418 108 385 108C351 108 327 158 310 180C293 202 285 226 256 226C227 226 218 201 202 180C185 158 161 108 127 108Z",
  right: "M349 285L349 370C350 391 368 408 389 408C410 408 428 391 429 370L429 182C418 168 355 245 349 285Z",
  left: "M123 140C102 140 84 157 83 178L83 370C84 391 102 408 123 408C144 408 162 391 163 370L163 178C162 157 144 140 123 140Z",
};
let markN = 0;
function morpheMark(size, mono) {
  const id = "mm" + (++markN), fill = c => mono ? mono : c;
  return `<svg class="mark7" viewBox="83 108 346 300" style="width:${size}px;height:${size * 300 / 346}px;overflow:visible"><defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="83" y1="216" x2="429" y2="216"><stop offset="0" stop-color="${fill("#1e5aa8")}"/><stop offset="1" stop-color="${fill("#00afae")}"/></linearGradient>
    <clipPath id="${id}c"><path d="${MORPHE_MARK.wave}"/><path d="${MORPHE_MARK.left}"/><path d="${MORPHE_MARK.right}"/></clipPath></defs>
    <path class="pl7" d="${MORPHE_MARK.left}" fill="${fill("#1e5aa8")}" style="transform-origin:123px 408px"/><path class="pr7" d="${MORPHE_MARK.right}" fill="${fill("#00afae")}" style="transform-origin:389px 408px"/>
    <path class="wv7" d="${MORPHE_MARK.wave}" fill="url(#${id}g)"/><g clip-path="url(#${id}c)"><rect class="sh7" x="-32" y="-104" width="64" height="720" fill="#fff" fill-opacity=".55" transform="translate(0 0)" style="transform:translate(-120px,0) rotate(20deg);transform-box:view-box;transform-origin:0 256px"/></g></svg>`;
}
// YouTube's logo: the rounded red tile with its white play triangle (or the theme's foreground colour)
const ytLogo = (size, mono, bg) => `<svg class="ytl7" viewBox="0 0 28 20" style="width:${size}px;height:${size * 20 / 28}px"><rect width="28" height="20" rx="5.6" fill="${mono || "#ff0033"}"/><path d="M11.2 5.6v8.8l7.6-4.4z" fill="${mono ? bg : "#fff"}"/></svg>`;
const LOTTIE_EASE = "cubic-bezier(.2,.2,.1,1)", F60 = n => n * 1000 / 60;
function playMorpheMark(svg) {
  const o = (f0, f1) => ({ delay: F60(f0), duration: F60(f1 - f0), easing: LOTTIE_EASE, fill: "both" });
  svg.querySelector(".pl7").animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1.06)", offset: 12 / 18 }, { transform: "scaleY(1)" }], o(0, 18));
  svg.querySelector(".pr7").animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1.06)", offset: 12 / 18 }, { transform: "scaleY(1)" }], o(3, 21));
  svg.querySelector(".wv7").animate([{ transform: "translateY(26px)" }, { transform: "translateY(0)" }], o(5, 21));
  svg.animate([{ transform: "scale(.9)" }, { transform: "scale(1)" }], o(0, 28));
  svg.querySelector(".sh7").animate([{ transform: "translate(-40px,0) rotate(20deg)" }, { transform: "translate(560px,0) rotate(20deg)" }], { delay: F60(23), duration: F60(16), easing: "cubic-bezier(.45,0,.8,.2)", fill: "both" });
}
const SPLASH_RIVE = new Set(["RIVE_GLOW", "RIVE_GLOW_MORPHE", "RIVE_GLOW_MORPHE_2"]);
function splashStory(box, style, glowMs) {
  const bg = themeColor(true), ink = themeInk(true), mono = /BLACK_AND_WHITE|MONOCHROME/.test(style) ? ink : null;
  const morphe = /^MORPHE|^RIVE_GLOW_MORPHE/.test(style);
  const icon = `<span style="width:20px;height:20px;border-radius:6px;background:#0f1a2b;display:grid;place-items:center">${morpheMark(13)}</span>`;
  const apps = ["#3ddc84", "#4285f4", "#ea4335", "#fbbc04", "#a142f4", "#24c1e0", "#f6aea9"];
  box.innerHTML = device("port", `<div class="hs7" style="position:absolute;inset:0;background:linear-gradient(160deg,#22304f,#3b2a55 55%,#1b1e2b);display:grid;grid-template-columns:repeat(4,1fr);align-content:end;gap:9px 0;justify-items:center;padding:0 6px 26px">
      ${apps.map(c => `<span style="width:20px;height:20px;border-radius:6px;background:${c};opacity:.85"></span>`).join("")}<span class="ic7">${icon}</span></div>
    <div class="spl7" style="position:absolute;inset:0;background:${bg};display:grid;place-items:center;opacity:0;clip-path:circle(0 at 80% 84%)"></div>
    <div class="app7" style="position:absolute;inset:0;opacity:0">${pageRows(feed7(`${big7(2, "Night train to Bodø")}${big7(4, "Building a tiny cabin")}`)).replace("background:#0f0f0f", `background:${bg}`)}</div>`);
  const dev = box.querySelector(".dev"), f = dev.querySelector(".finger"), spl = dev.querySelector(".spl7"), app = dev.querySelector(".app7");
  const ic = dev.querySelector(".ic7"), W = dev.clientWidth, H = dev.clientHeight;
  const r = ic.getBoundingClientRect(), d = dev.getBoundingClientRect(), k = d.width / (dev.offsetWidth || 1);
  const ix = (r.left - d.left + r.width / 2) / k - dev.clientLeft, iy = (r.top - d.top + r.height / 2) / k - dev.clientTop;
  spl.style.clipPath = `circle(0 at ${ix}px ${iy}px)`;
  at(120, () => fingerTo(f, ix, iy));
  at(420, () => tapF(f));
  const T0 = 540, open = () => spl.animate([{ opacity: 0, clipPath: `circle(0 at ${ix}px ${iy}px)` }, { opacity: 1, clipPath: `circle(${Math.hypot(W, H)}px at ${ix}px ${iy}px)` }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" });
  // the splash lasts as long as the style plays, in real time (at() stretches a story to fill its round)
  const show = ms => later(() => app.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out", fill: "forwards" }), 260 + ms);
  at(T0, () => { f.classList.remove("show"); open(); });
  if (style === "DISABLED") { // Android's own splash: the plain icon, then the app
    at(T0, () => { spl.innerHTML = icon.replace("width:20px;height:20px", "width:26px;height:26px"); show(220); });
    return;
  }
  if (SPLASH_RIVE.has(style)) { // the logo comes into focus out of its glow, as long as the duration says
    const ms = Math.max(200, Number(glowMs) || 1200), logo = morphe ? morpheMark(34, mono) : ytLogo(34, mono, bg);
    const glow = morphe ? "radial-gradient(circle,rgba(30,90,168,.9),rgba(0,175,174,.55) 45%,transparent 70%)" : "radial-gradient(circle,rgba(255,0,51,.85),rgba(255,120,60,.5) 45%,transparent 70%)";
    at(T0, () => {
      spl.innerHTML = `<div style="position:relative;display:grid;place-items:center"><i class="gl7" style="position:absolute;width:80px;height:80px;border-radius:50%;background:${glow}"></i><div class="lg7" style="position:relative">${logo}</div></div>`;
      spl.querySelector(".gl7").animate([{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "scale(1.1)", offset: .45 }, { opacity: 0, transform: "scale(1.5)" }], { duration: ms, easing: "ease-out", fill: "both" });
      spl.querySelector(".lg7").animate([{ opacity: 0, filter: "blur(6px)", transform: "scale(1.25)" }, { opacity: 1, filter: "blur(0)", transform: "scale(1)", offset: .6 }, { opacity: 1, filter: "blur(0)", transform: "scale(1)" }], { duration: ms, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
      show(ms);
    });
    return;
  }
  if (morphe) { at(T0, () => { spl.innerHTML = morpheMark(34, mono); playMorpheMark(spl.querySelector("svg")); show(F60(42) + 120); }); return; }
  // YouTube's own logo animation (one second): the tile pops in, the triangle follows
  at(T0, () => {
    spl.innerHTML = ytLogo(34, mono, bg);
    const s = spl.querySelector("svg");
    s.animate([{ transform: "scale(0)" }, { transform: "scale(1.12)", offset: .45 }, { transform: "scale(.96)", offset: .7 }, { transform: "scale(1)" }], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
    s.querySelector("path").animate([{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(1)" }], { delay: 300, duration: 400, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" });
    s.querySelector("path").style.transformOrigin = "14px 10px";
    show(1000);
  });
}
scen("look", "splash_screen_style", (box, v) => { splashStory(box, String(v), V("morphe_splash_screen_duration")); return ""; });
scen("look", "splash_screen_duration", (box, v) => { const st = String(V("morphe_splash_screen_style")); splashStory(box, SPLASH_RIVE.has(st) ? st : "RIVE_GLOW_MORPHE", v); return ""; });
scen("look", "custom_filter", (box, on) => {
  situation("Your own custom filter");
  box.innerHTML = device("port", pageRows(feed7(big7(3, "Building a tiny cabin") + tgt7(`<div style="padding:3px;border-radius:3px;background:#1b1b1b;font-size:6px">Sponsored shelf you don't want</div>`) + row7(4, "Night train to Bodø"))));
  const dev = box.querySelector(".dev"), t = dev.querySelector(".tgt7");
  markGone([t], on);
  return on ? "Components matching your filter strings are removed" : "No custom filter (stock)";
});
// Morphe adds a Series page to History (series/HistoryUi, HistorySwitcher) with the series you follow
hidePage("look", "series_tracker", "", top7("History", ["search", "more"]) + `<div style="display:flex;gap:3px">${chip7("All", true)}${tgt7(chip7("Series"), 1)}</div>` + tgt7(`<div style="display:flex;gap:4px;align-items:center;padding:3px;border-radius:3px;background:#1b1b1b"><div style="width:22px;height:13px;border-radius:2px;background:${ART[3]};flex:none"></div><div style="flex:1;min-width:0;font-size:6px">Cabin build · 3 of 12${bar7(25, "#ff0033", 2)}</div></div>`) + row7(2, "Night train to Bodø") + row7(4, "Lo-fi beats"), { invert: true });
// Morphe: "Shows Subscriptions in the navigation bar, if YouTube moves it to a tab at the top of Home".
// The phone with the tabs has Subscriptions at the top of Home and none in the bar; the other has it in the bar.
scen("nav", "disable_toolbar_navigation_tabs", (box, on) => {
  situation("Where Subscriptions lives");
  const tabs = !on; // the setting disables the tabs: without it YouTube keeps Home / Subscriptions in the toolbar
  const tab = (t, hi) => `<span style="padding:0 0 1px;border-bottom:1px solid ${hi ? "#fff" : "transparent"};color:${hi ? "#fff" : "#aaa"}">${t}</span>`;
  const navBtn = (n, t, cls = "") => `<span class="${cls}" style="display:grid;justify-items:center;gap:1px;font-size:4.5px;color:#ddd">${ico7(n, 8)}${t}</span>`;
  box.innerHTML = device("port", pageRows(top7() + (tabs ? `<div class="new7" style="display:flex;gap:7px;font-size:6.5px">${tab("Home", 1)}${tab("Subscriptions")}</div>` : "") + chips7(["All", "Music", "Live", "Gaming"]) + big7(3, "Building a tiny cabin") + row7(4, "Night train to Bodø"))
    + nav7([navBtn("home", "Home"), navBtn("shorts", "Shorts"), ico7("plus", 9), ...(tabs ? [] : [navBtn("subs", "Subscriptions", "new7")]), navBtn("you", "You")]));
  return "";
});
hidePage("nav", "hide_toolbar_microphone_button", "The search bar", search7("", "").replace(ico7("mic"), tgt7(ico7("mic"), 1)) + `<div style="display:grid;gap:3px">${item7("clock", "cabin build")}${item7("clock", "lo-fi beats")}</div>`);
// A small watch page for the Ambient mode comparisons: the film's glow under the player (.amg7), or with
// enhanced: the whole page lit (.aml7). Same film and colours as the live preview (AMB_ART, AMB_GLOW).
const ambPage = (enh) => `<div class="pg7" style="position:absolute;inset:0;background:#0f0f0f;overflow:hidden">${enh ? `<div class="aml7" style="position:absolute;inset:-12px;background:${AMB_ART};background-size:100% 60%;background-repeat:no-repeat;filter:blur(6px) saturate(1.3);opacity:.8;transition:opacity .45s"></div>` : `<div class="amg7" style="position:absolute;left:-15%;right:-15%;top:30px;height:60px;background:${AMB_GLOW};filter:blur(5px);transition:opacity .45s"></div>`}<div class="apl7" style="position:relative;height:44px;background:${enh ? "transparent" : "#000"}"><div style="position:absolute;left:0;right:0;top:7px;bottom:7px;background:${AMB_ART}"></div></div><div class="acn7" style="position:relative;padding:5px 6px;display:grid;gap:4px;font-size:7px;color:#ddd"><b style="font-size:7px">Building a tiny cabin</b><div style="display:flex;gap:3px">${chip7("Like")}${chip7("Share")}${chip7("Save")}</div>${row7(2, "Up next · Night train")}${row7(4, "Up next · Lo-fi beats")}${row7(1, "Up next · Rain on a roof")}</div></div>`;
// Bypass Ambient mode restrictions: battery saver comes on. Stock turns the glow off to save power; on, it stays.
scen("ambient", "bypass_ambient_mode_restrictions", (box, on) => {
  situation("Battery saver turns on");
  box.innerHTML = device("port", ambPage(false));
  const dev = box.querySelector(".dev"), glow = dev.querySelector(".amg7");
  at(500, () => { dev.insertAdjacentHTML("beforeend", `<span class="badge7" style="right:3px;top:3px;z-index:3">${ico7("power", 6, "#ffcc00")} Battery saver</span>`); });
  at(900, () => { if (!on) glow.style.opacity = 0; toast7(dev, on ? "The glow stays on" : "The glow is switched off", "80%"); });
  return "";
});
// Dim while scrolling (Morphe AmbientLightController): a touch on the page below the player, or the page
// scrolling after it, dims the light to a quarter (DIMMED_STRENGTH 64 of 256) in 180 ms; while the page
// scrolls the player gets shorter and crops the video. When nothing has been touched for the Dim duration
// the light comes back over 1.6 s (RESTORE_DURATION_MS). Off: the light stays as it is. (Max, Nov 25: the
// story did not actually show scrolling; no sentences.)
SCN_HOLD.morphe_enhanced_ambient_mode_dim_while_scrolling = 3600;
scen("ambient", "enhanced_ambient_mode_dim_while_scrolling", (box, on) => {
  box.innerHTML = device("port", ambPage(true));
  const dev = box.querySelector(".dev"), lit = dev.querySelector(".aml7"), f = box.querySelector("#scFinger"), W = dev.clientWidth, H = dev.clientHeight;
  const pl = dev.querySelector(".apl7"), cn = dev.querySelector(".acn7"); pl.style.zIndex = 2; // the page scrolls under the player
  cn.insertAdjacentHTML("beforeend", row7(3, "Up next · Fjord drive") + row7(5, "Up next · Coffee jazz") + row7(0, "Up next · Cabin tour"));
  at(150, () => fingerTo(f, W * .55, H * .82));
  at(450, () => {
    f.classList.add("hold");
    if (on) { lit.style.transition = "opacity .18s linear"; lit.style.opacity = .2; } // the touch dims it
  });
  at(600, () => {
    // the finger pushes the page up: the rows scroll, the player gets shorter
    fingerTo(f, W * .55, H * .38, 750);
    // the rows that pass the player's bottom edge go out of sight there (clip-path follows the scroll)
    pl.style.transition = cn.style.transition = ["height", "transform", "clip-path"].map(x => `${x} ${750 * scStretch}ms cubic-bezier(.3,0,.3,1)`).join(",");
    cn.style.clipPath = "inset(0 0 0 0)"; void cn.offsetWidth;
    pl.style.height = "28px"; cn.style.transform = "translateY(-46px)"; cn.style.clipPath = "inset(46px 0 0 0)";
  });
  at(1350, () => { f.classList.remove("hold", "show"); cn.style.transition = ["transform", "clip-path"].map(x => `${x} ${500 * scStretch}ms cubic-bezier(.1,.6,.3,1)`).join(","); cn.style.transform = "translateY(-58px)"; cn.style.clipPath = "inset(58px 0 0 0)"; }); // a short fling after the lift
  at(2000, () => { if (on) { lit.style.transition = `opacity ${1600 * scStretch}ms ease`; lit.style.opacity = .8; } }); // nothing touched: the light comes back
  return "";
});
// The sample film of the two stories below (Max, Nov 28: "a good animation to change live with a sample video on
// repeat"): three shots with strong colours, a cut every AMB_CUT ms, over and over. The light follows them the way
// AmbientLightController blends each captured picture into the shown one: with Light smoothing at 0 a cut is taken
// over at once (SCENE_CUT_DIFFERENCE), otherwise keep = exp(-elapsed / smoothing), so about a third of a change is
// left after that many seconds. The film runs on one clock for every phone, and each phone's light is remembered
// between redraws, so moving the slider changes how the light follows without starting anything over.
const AMB_FILM = [["#ff8a3d", "#e2456f", "#3b2a7a"], ["#8fdcff", "#2f7fd0", "#10305c"], ["#d8e86b", "#3f9a4a", "#0f3b2e"]].map(sh => sh.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))));
const AMB_CUT = 1500, AMB_STEP = 33, AMB_T0 = performance.now(), ambLit = {};
const ambGrad = c => `linear-gradient(180deg,${c.map((x, i) => `rgb(${x.map(Math.round).join(",")}) ${[0, 45, 100][i]}%`).join(",")})`;
function ambFilm(dev, tenths) {
  const vid = dev.querySelector(".apl7 > div"), lit = dev.querySelector(".aml7"), tau = Math.max(0, Number(tenths) || 0) * 100;
  const st = ambLit[scKey + "|" + (scSide ? scSide.i : 0)] ??= { c: null, t: 0 };
  let shot = -1, drawn = "";
  vid.dataset.film7 = lit.dataset.film7 = ""; // a playing film and its light: their pictures change by themselves (animcheck)
  const tick = () => {
    if (!lit.isConnected) return;
    const now = performance.now(), n = Math.floor((now - AMB_T0) / AMB_CUT) % AMB_FILM.length, to = AMB_FILM[n];
    if (n !== shot) { shot = n; vid.style.background = `radial-gradient(circle at ${[72, 30, 55][n]}% 38%,rgba(255,255,255,.75) 0 7%,transparent 8%),${ambGrad(to)}`; }
    if (!st.c || !tau) st.c = to.map(x => x.slice());
    else if (now - st.t >= AMB_STEP) { const keep = Math.exp(-(now - st.t) / tau); st.c = st.c.map((x, i) => x.map((y, j) => to[i][j] + (y - to[i][j]) * keep)); }
    else return void requestAnimationFrame(tick);
    st.t = now;
    const g = ambGrad(st.c); if (g !== drawn) { drawn = g; lit.style.backgroundImage = g; }
    requestAnimationFrame(tick);
  };
  tick();
}
// Light smoothing: the film plays on repeat, the light takes this long to follow each cut. No sentences.
SCN_HOLD.morphe_enhanced_ambient_mode_smoothing = 9000; // one drawing a round: the film and the light run on their own clock
scen("ambient", "enhanced_ambient_mode_smoothing", (box, v) => {
  box.innerHTML = device("port", ambPage(true));
  ambFilm(box.querySelector(".dev"), v);
  return "";
});
// Dim duration (AmbientLightController.onInteraction): a touch on the page or a scroll dims the light to a quarter
// (DIMMED_STRENGTH 64 of 256) in 180 ms, and every further scroll starts the wait again; the light comes back, over
// 1.6 s (RESTORE_DURATION_MS), once nothing has been touched for this many seconds. With 0 only the scroll itself
// dims it (a touch does not) and it comes back 200 ms after the scroll ends (SCROLL_END_MS).
// One clear round a change (Max, Nov 30: turning the wheel set off no scroll, and the up-and-down loop that carried
// on through a change was confusing): every new value starts the round over on both phones at once. The finger
// scrolls the page up straight away, the light dims, waits its time and comes back; the page then fades back to
// its top and the round plays again. No sentences.
SCN_HOLD.morphe_enhanced_ambient_mode_dim_duration = 9000;
const ambDim = { t0: 0, key: "" };
scen("ambient", "enhanced_ambient_mode_dim_duration", (box, v, other) => {
  box.innerHTML = device("port", ambPage(true));
  const dev = box.querySelector(".dev"), lit = dev.querySelector(".aml7"), f = box.querySelector("#scFinger"), W = dev.clientWidth, H = dev.clientHeight;
  const pl = dev.querySelector(".apl7"), cn = dev.querySelector(".acn7"); pl.style.zIndex = 2; // the page scrolls under the player
  cn.insertAdjacentHTML("beforeend", row7(3, "Up next · Fjord drive") + row7(5, "Up next · Coffee jazz") + row7(0, "Up next · Cabin tour"));
  ambFilm(dev, VE("morphe_enhanced_ambient_mode_smoothing"));
  const sec = x => Math.max(0, Number(x) || 0), wait = x => Math.max(sec(x) * 1000, 200);
  // the round: the finger down at 200, the drag 350 to 1100, a short fling to 1600; then the longer of the two
  // waits, the light's return, a rest, and the page fading back to its top
  const END = 1600, C = END + wait(Math.max(sec(v), sec(other))) + 1600 + 900 + 600;
  const now = document.timeline.currentTime ?? performance.now(), key = [sec(v), sec(other)].sort((a, b) => a - b).join();
  if (ambDim.key !== key) { ambDim.key = key; ambDim.t0 = now; } // a new value: from the start (both phones drawn in this frame share it)
  const o = { duration: C, iterations: Infinity, delay: -((now - ambDim.t0) % C) }, at = t => Math.min(1, t / C);
  const run = (el, frames) => el.animate(frames, o);
  const ease = "cubic-bezier(.3,0,.3,1)", coast = "cubic-bezier(.1,.6,.3,1)", R0 = C - 600, R1 = C - 350, R2 = C - 100;
  // the page: up 46 px under the finger and 12 more on the fling; it fades out, goes back to its top and fades in
  const page = (px, t, op = 1, easing = "linear") => ({ offset: at(t), transform: `translateY(${px}px)`, clipPath: `inset(${-px}px 0 0 0)`, opacity: op, easing });
  run(cn, [page(0, 0), page(0, 350, 1, ease), page(-46, 1100, 1, coast), page(-58, END), page(-58, R0), page(-58, R1, 0), page(0, R1 + 1, 0), page(0, R2, 1), page(0, C)]);
  const tall = (px, t, easing = "linear") => ({ offset: at(t), height: px + "px", easing });
  run(pl, [tall(44, 0), tall(44, 350, ease), tall(28, 1100), tall(28, R1), tall(44, R2), tall(44, C)]);
  // the light: dimmed by the touch (by the scroll with 0), kept dim for the wait after the scroll's end, back in 1.6 s
  const R = .8, dim = sec(v) ? 200 : 350, back = END + wait(v), op = (x, t) => ({ offset: at(t), opacity: x });
  lit.style.transition = "none"; lit.dataset.wait7 = sec(v); // (the phones differ only in their timing: said in the markup too)
  run(lit, [op(R, 0), op(R, dim), op(R * .25, dim + 180), op(R * .25, back), op(R, back + 1600), op(R, C)]);
  // the finger: down near the bottom, up the page, then lifted
  const fy = [H * .82, H * .38], fing = (yy, x, t, easing = "linear") => ({ offset: at(t), translate: `${W * .55}px ${yy}px`, opacity: x, easing });
  f.classList.add("hold"); f.style.left = f.style.top = "0px"; f.style.transition = "none";
  run(f, [fing(fy[0], 0, 0), fing(fy[0], 1, 150), fing(fy[0], 1, 350, ease), fing(fy[1], 1, 1100), fing(fy[1], 0, 1220), fing(fy[1], 0, C)]);
  return "";
});
// Ambient mode in fullscreen (Max, Nov 28: check it against Morphe's code). AmbientModePatch.getFullScreenBackgroundColor:
// in fullscreen YouTube tints the player's background with the video's colours, and the patch forces it to plain
// black. The background only shows where the video does not fill the screen, so the light sits in the bars beside
// the video and nowhere else (the old drawing had a glow all around a small video). The bars take the share of the
// screen they have on a long phone. With Enhanced Ambient mode its light is what lights the bars, and the same
// switch turns it off in fullscreen (AmbientLightController.update, fullscreenOff). No sentences: the bars say it.
scen("ambient", "disable_fullscreen_ambient_mode", (box, on) => {
  const enh = !!VE("morphe_enhanced_ambient_mode"), op = enh ? Math.max(.1, slid("morphe_enhanced_ambient_mode_strength") / 100) * .9 : .8;
  const fade = "linear-gradient(90deg,rgba(0,0,0,.35),#000 10%,#000 90%,rgba(0,0,0,.35))";
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:#000"></div><div class="am7" style="position:absolute;inset:0;background:linear-gradient(180deg,#ff8a3d 0%,#e2456f 45%,#3b2a7a 100%);filter:blur(2px) saturate(1.3);opacity:${op.toFixed(2)};-webkit-mask-image:${fade};mask-image:${fade};transition:opacity .5s"></div><div class="fsv7" style="position:absolute;top:0;bottom:0;left:10%;right:10%;background:${AMB_ART}"></div>`); // the film of the live preview
  const dev = box.querySelector(".dev");
  at(300, () => { if (on) dev.querySelector(".am7").style.opacity = 0; });
  return "";
});
// Auto captions visibility (Max, Nov 23 PM): a video with auto-generated captions starts muted, then the
// sound comes on. The caption line shows in the part of the story the choice allows: always, never, only
// with sound, or only while muted.
// Morphe (AutoCaptionsPatch): two moments turn captions on by themselves: a video previewing muted in the
// feed, and a video starting with sound on the watch page. Each option picks which of the two may show
// them (Max, Nov 24: the old story played both on one video, as if unmuting were the trigger).
// "Always show" keeps YouTube's own (both); the CC button still works by hand in every case.
// Round 136 (Max: "the last two buttons I don't think it's what they do"), read again from AutoCaptionsPatch:
//   disableAutoCaptions: the caption track YouTube selects by itself when a video loads is kept only by
//     BOTH_ENABLED and WITH_VOLUME_ONLY ("Show when unmuted");
//   disableMuteAutoCaptions: YouTube's "captions when the phone's volume is at zero" feature stays on only
//     for BOTH_ENABLED and WITHOUT_VOLUME_ONLY ("Show when muted").
// So the two moments are one video: it starts with the volume up, then the phone's volume goes to zero.
// Two readouts under the video keep both answers on screen, so every option ends different.
// Round 137 (Max: hard to read): no small print. The two moments are two videos on one screen, each with a
// readout in the standard pill size (volume up / volume at zero) and its caption line drawn large or not at
// all; the second one lights up after the first, and both stay, so every option ends on its own picture.
SCN_HOLD.morphe_auto_captions_style = 2560; // 20% faster (Max, round 139)
scen("captions", "auto_captions_style", (box, v) => {
  situation("A video starts with sound, and with the phone's volume at zero");
  const show = muted => v === "BOTH_ENABLED" || (muted ? v === "WITHOUT_VOLUME_ONLY" : v === "WITH_VOLUME_ONLY");
  // one thing per spot: the volume readout top left; at the bottom either the caption line or a grey "Off"
  const vid = (id, art, muted, line) => `<div class="ac7" data-s="${id}" style="position:relative;min-height:0;border-radius:4px;background:${ART[art]};opacity:.3;transition:opacity .3s">
      <span class="badge7" style="left:3px;top:3px;display:inline-flex;flex-direction:row;align-items:center;gap:3px;white-space:nowrap">${ico7(muted ? "mute" : "vol", 6)}<span>${muted ? "Vol 0%" : "Vol 60%"}</span></span>
      <span class="cap7" style="position:absolute;left:50%;bottom:9px;translate:-50% 0;font-size:8.5px;line-height:1.35;font-weight:500;color:#fff;background:rgba(8,8,8,.85);padding:1px 5px;border-radius:2px;white-space:nowrap;opacity:0;transition:opacity .25s">${line}</span>
      <span class="badge7 cc7" style="left:50%;right:auto;top:auto;bottom:9px;translate:-50% 0;color:#aaa;opacity:0;transition:opacity .25s;display:inline-flex;flex-direction:row;align-items:center;gap:3px;white-space:nowrap">${ico7("cc", 6, "#aaa")}<span>Off</span></span></div>`;
  // the two videos share the phone's height, whatever size the phone is drawn at
  box.innerHTML = device("port", `<div class="pg7" style="position:absolute;inset:0;background:#0f0f0f;padding:6px;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:1fr 1fr;gap:5px;font-size:7px;color:#ddd">${vid("up", 3, false, "Hello again!") + vid("zero", 4, true, "Hello again!")}</div>`);
  const dev = box.querySelector(".dev");
  const play = (id, on) => { const e = dev.querySelector(`.ac7[data-s="${id}"]`); if (!e) return; e.style.opacity = 1; const c = e.querySelector(on ? ".cap7" : ".cc7"); c.style.opacity = 1; flash7(c); };
  at(60, () => play("up", show(false)));
  at(1120, () => play("zero", show(true)));
  return "";
});
scen("captions", "auto_translate_additional_languages", (box, on) => {
  situation("Auto-translate menu in captions");
  box.innerHTML = device("port", pageRows(player7(3) + `<div style="background:#212121;border-radius:5px;padding:4px;display:grid;gap:1.5px;font-size:8px;line-height:1.2"><b>Auto-translate</b>${["English", "German", "Spanish"].map(t => `<div>${t}</div>`).join("")}<div class="mo7" style="display:grid;gap:2px"></div></div>`));
  const dev = box.querySelector(".dev");
  at(700, () => { if (on) dev.querySelector(".mo7").innerHTML = ["Norwegian", "Icelandic", "Welsh", "Yoruba"].map(t => `<div style="color:#3ea6ff;animation:ghostin .3s">${t}</div>`).join(""); });
  return on ? "More languages in the auto-translate list" : "Only the default languages (stock)";
});
scen("captions", "fix_transcript", (box, on) => {
  situation("Opening the transcript");
  box.innerHTML = device("port", pageRows(player7(3) + `<b style="font-size:7px">Transcript</b><div class="tr7" style="display:grid;gap:3px;font-size:6px"></div>`));
  const dev = box.querySelector(".dev"), tr = dev.querySelector(".tr7");
  at(500, () => { tr.innerHTML = on ? ["0:00 Welcome back to the cabin", "0:04 Today: the roof", "0:09 First the beams"].map(t => `<div>${t}</div>`).join("") : `<div style="color:#aaa">Transcript unavailable</div>`; });
  return on ? "The transcript loads" : "The transcript fails to load on patched builds (stock)";
});
for (const [k, sit, html] of [
  ["hide_comments_live_chat_donators_bar", "Live chat", `<div style="display:flex;gap:3px">${[1, 3, 5].map(i => `<span style="padding:0 4px;border-radius:6px;background:${["#1e88e5", "#ffb300", "#e53935"][i % 3]};font-size:5.5px">€${i * 2}</span>`).join("")}</div>`],
  ["hide_comments_live_chat_scroll_to_bottom_button", "Scrolling up in live chat", `<div style="display:flex;justify-content:center"><span style="width:14px;height:14px;border-radius:50%;background:#3ea6ff;display:grid;place-items:center">${ico7("down", 9, "#000")}</span></div>`],
  ["hide_comments_live_chat_tooltips", "Live chat", `<div style="padding:3px 4px;border-radius:3px;background:#3ea6ff;color:#000;font-size:6px;line-height:1.25;width:max-content;max-width:100%">Subscribers-only chat</div>`],
  ["hide_comments_zero_state", "A video with no comments yet", `<div style="text-align:center;font-size:6px;color:#aaa;padding:6px">${ico7("comment", 12, "#aaa")}<div>No comments yet. Start the conversation</div></div>`]]) {
  const isChat = /live chat/i.test(sit);
  // a live chat ends in its input bar: the donators bar sits over the messages, the tooltip and the
  // scroll-to-bottom button over the input bar (Morphe: "tooltip popups shown near the chat input bar");
  // the empty state is the whole list, with no comment beside it
  const input = (t) => `<div style="display:flex;gap:3px;align-items:center"><div style="flex:1;min-width:0;height:10px;border-radius:5px;background:#272727;font-size:5.5px;line-height:10px;padding:0 4px;color:#aaa">${t}</div>${ico7("emoji", 7)}</div>`;
  const msgs = chat7([[1, "ola", "so pretty"], [2, "mia", "green!!"], [3, "ken", "😍"]]);
  hidePage("comments", k, sit, player7(5) + (isChat ? (/donators/.test(k) ? tgt7(html) + msgs : msgs + tgt7(html)) + input("Chat…")
    : top7("Comments", ["sort", "close"]) + tgt7(html) + (/zero_state/.test(k) ? input("Add a comment…") : cmt7(2, "Lovely build!"))));
}
// Comments section in Home feed (Max, Nov 28: refine from Morphe's code). CommentsFilter.isFiltered: the comments
// group (video_metadata_carousel, _comments, teaser_carousel_with_controller) inside a path that starts with
// video_lockup_with_attachment.e, the feed's video card that carries an attachment. So it is the comments teaser
// attached to a video's own card (its count, a top comment, the pager of the teaser carousel), and only that part
// goes: the video above it stays and the next video moves up. No blue line (redrawn).
hidePage("comments", "hide_comments_section_in_home_feed", "", feed7(`<div style="display:grid;gap:3px">${big7(3, "Building a tiny cabin")}${tgt7(`<div class="hfc7" style="padding:3px 4px;border-radius:4px;background:#1b1b1b;display:grid;gap:2px"><div style="display:flex;gap:3px;align-items:baseline;font-size:6px"><b>Comments</b><span style="color:#aaa">1.2K</span></div><div style="display:flex;gap:3px;align-items:center;font-size:6px;color:#ddd"><span style="width:8px;height:8px;border-radius:50%;background:${AV[2]};flex:none"></span><span style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Lovely build! That stove…</span></div><div style="display:flex;gap:2px;justify-content:center">${[1, 0, 0].map(o => `<i style="width:3px;height:3px;border-radius:50%;background:${o ? "#f1f1f1" : "#555"}"></i>`).join("")}</div></div>`)}</div>` + big7(4, "Night train to Bodø")));
scen("comments", "minimal_comments_button", (box, on) => {
  box.innerHTML = device("port", pageRows(player7(3) + `<b style="font-size:7px">Building a tiny cabin</b><div class="cb7${on ? " new7" : ""}" style="transition:all .3s;overflow:hidden;border-radius:5px;background:#272727;padding:${on ? "2px 6px" : "4px"};font-size:6px;${on ? "width:max-content" : ""}">${on ? `${ico7("comment", 7)} 341` : `<b>Comments 341</b>${cmt7(2, "Lovely build!")}`}</div>${row7(2, "Up next")}`));
  return on ? "A small comments button instead of the preview card" : "A large comments card with a preview (stock)";
});
scen("comments", "sanitize_comments_highlighted_search_links", (box, on) => {
  situation("A comment with a highlighted word");
  box.innerHTML = device("port", pageRows(top7("Comments", ["sort", "close"]) + cmt7(2, `Which <span class="hl7 chg7" style="color:#3ea6ff;white-space:nowrap">${I("search", "ico", 'style="width:6px;height:6px;fill:#3ea6ff;display:inline-block;vertical-align:-1px;margin-right:1px"')}wood stove</span> is that?`) + cmt7(3, "Subscribed for part 2")));
  const dev = box.querySelector(".dev");
  at(700, () => { if (!on) return; const h = dev.querySelector(".hl7"); h.innerHTML = "wood stove"; h.style.color = "inherit"; });
  return on ? "Words in comments are plain text, not search links" : "YouTube turns some words into search links (stock)";
});
scen("shorts", "disable_shorts_resuming_on_startup", (box, on) => {
  box.innerHTML = device("port", `<div style="position:absolute;inset:0;display:grid;place-items:center;background:#000"><div style="width:24px;height:17px;border-radius:5px;background:#ff0033;display:grid;place-items:center">${ico7("play", 10)}</div></div>`);
  const dev = box.querySelector(".dev");
  at(700, () => { dev.innerHTML = on ? pageRows(feed7(big7(3, "Building a tiny cabin") + row7(4, "Night train to Bodø"))) + nav7() : `<div style="position:absolute;inset:0;background:${ART[5]}"></div><div style="position:absolute;right:4px;bottom:20px;display:grid;gap:4px">${ico7("like", 10)}${ico7("comment", 10)}${ico7("share", 10)}</div>` + nav7(); });
  return ""; // no lines (Max, Nov 25): the phones show where the app opens
});
for (const [k, where, page] of [
  ["hide_shorts_channel", "A channel page", top7("Fjord & Timber", ["search", "more"]) + `<div style="display:flex;gap:6px;font-size:6px"><span>Videos</span><span>Live</span></div>`],
  ["hide_shorts_history", "History", top7("History", ["search", "more"])],
  ["hide_shorts_search", "Search results", search7("cabin", "")],
  ["hide_shorts_subscriptions", "Subscriptions", top7("Subscriptions", ["search"])]])
  hidePage("shorts", k, where, page + row7(2, "Building a tiny cabin") + tgt7(`<div><div style="display:flex;gap:3px;align-items:center;font-size:6.5px">${ico7("shorts", 8, "#ff0033")}<b>Shorts</b></div><div style="display:flex;gap:3px;margin-top:2px">${[5, 6, 7].map(i => `<div style="width:18px;height:30px;border-radius:2px;background:${ART[i]}"></div>`).join("")}</div></div>`) + row7(4, "Night train to Bodø"));
// ShortsFilter.hideShortsNotification: a push notification that opens a Short never shows (phone's shade)
// Android's notification shade: each notification one compact card (app line, one-line title and text, its
// thumbnail), so both sit well above the half phone's fade (Max, Nov 29: still too hidden in the App view)
hidePage("shorts", "hide_shorts_notifications", "", `<div style="position:absolute;inset:0;background:#1a1d24;padding:7px 5px;display:grid;gap:3px;grid-template-columns:minmax(0,1fr);align-content:start;font-size:6px"><div style="display:flex;justify-content:space-between;font-size:6px;color:#aaa"><span>9:41</span><span>Sun, Nov 29</span></div>${[["Fjord & Timber uploaded", "Night train to Bodø", 4, 0], ["New Short from Fjord & Timber", "Roof day!", 5, 1]].map(([t, x, i, sh]) => { const n = `<div style="display:flex;gap:4px;align-items:center;padding:3px 4px;border-radius:6px;background:#2a2e38"><span style="width:9px;height:9px;border-radius:50%;background:#ff0033;display:grid;place-items:center;flex:none">${ico7("play", 5)}</span><div style="flex:1;min-width:0;line-height:1.25"><div style="font-size:5px;color:#aaa">YouTube · now</div><b style="display:block">${t}</b><div style="color:#ccc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${x}</div></div><div style="width:${sh ? 9 : 16}px;height:${sh ? 15 : 10}px;border-radius:2px;background:${ART[i]};flex:none"></div></div>`; return sh ? tgt7(n) : n; }).join("")}</div>`, { raw: true });
// ShortsFilter: the Shorts shelf inside a video's description panel (EngagementPanel.isDescription), not a Short's caption
hidePage("shorts", "hide_shorts_video_description", "", player7(3) + `<div style="display:grid;gap:3px;background:#1b1b1b;border-radius:4px;padding:4px;font-size:6px"><b style="font-size:6.5px">Description</b><div style="color:#ccc">Roof day! Part 4 of the cabin build.</div>` + tgt7(`<div><div style="display:flex;gap:3px;align-items:center">${ico7("shorts", 8, "#ff0033")}<b>Shorts</b></div><div style="display:flex;gap:3px;margin-top:2px">${[5, 6, 7].map(i => `<div style="width:16px;height:27px;border-radius:2px;background:${ART[i]};flex:none"></div>`).join("")}</div></div>`) + `<div style="color:#aaa">Chapters</div></div>`);
hidePage("shorts", "hide_shorts_live_preview", "Shorts feed", `<div style="position:absolute;inset:0;background:${ART[5]}"></div>` + `<div class="tgt7" style="position:absolute;left:5px;top:10px;padding:2px 4px;border-radius:3px;background:#cc0000;font-size:6px">LIVE · Northern lights</div>`, { raw: true });
hidePage("shorts", "hide_shorts_search_suggestions", "A Short", `<div style="position:absolute;inset:0;background:${ART[5]}"></div><div style="position:absolute;left:5px;right:22px;bottom:8px;display:grid;gap:3px;justify-items:start;font-size:6px"><div class="tgt7" style="padding:2px 5px;border-radius:7px;background:rgba(0,0,0,.6);display:flex;gap:3px;align-items:center">${ico7("search", 7)}Search “cabin roof”</div><div style="display:flex;gap:3px;align-items:center"><span style="width:9px;height:9px;border-radius:50%;background:${AV[5 % AV.length]}"></span><b>@tinykitchen</b></div><div>Tiny pancakes for a tiny breakfast</div></div>`, { raw: true }); // a suggested action: the pill above the channel (ShortsFilter), not a bar at the top
// ShortsAutoplayPatch: the setting decides only while the Short plays in a picture-in-picture window; at its end
// On plays the next Short, Off plays the same one again (repeat)
scen("shorts", "shorts_autoplay_background", (box, on) => {
  // Max, Nov 29 17:11 ("incomplete and unclear"): a home screen with the Short in its picture-in-picture
  // window, big enough to read; each Short plays to its end twice. On, the next Short slides up in the window
  // with its own name; Off, the same Short starts again under a loop mark
  // the home screen (Max, Nov 30: "poor, redesign it"): wallpaper, status bar, clock widget, app tiles with their
  // glyphs, a search bar and a dock, the Short's window floating over the tiles at the right
  const tile = (n, c) => `<i style="width:12px;height:12px;border-radius:4px;background:${c};display:grid;place-items:center;box-shadow:0 1px 2px rgba(0,0,0,.35)">${ico7(n, 7)}</i>`;
  const grid = [["phone7", "#34a853"], ["chat", "#1a73e8"], ["image", "#ea4335"], ["music", "#f29900"], ["clock", "#5f6368"], ["gear", "#80868b"], ["search", "#9334e6"], ["bookmark", "#00897b"]].map(([n, c]) => tile(n, c)).join("");
  const dock = [["phone7", "#34a853"], ["chat", "#1a73e8"], ["image", "#ea4335"], ["play", "#ff0033"]].map(([n, c]) => tile(n, c)).join("");
  const sh = (a, ch, t) => `<div class="pv8" style="position:absolute;inset:0;background:${ART[a]}"><div style="position:absolute;left:4px;right:4px;bottom:6px;font-size:5.5px;line-height:1.25;text-shadow:0 1px 2px #000"><b style="display:block">${ch}</b>${t}</div></div>`;
  box.innerHTML = device("port", `<div style="position:absolute;inset:0;background:radial-gradient(circle at 20% 15%,#6d5bd0 0,transparent 45%),radial-gradient(circle at 85% 70%,#1f8a9e 0,transparent 50%),linear-gradient(170deg,#2a2f6b,#121628 70%)"></div>`
    + `<div style="position:absolute;left:6px;right:6px;top:3px;display:flex;justify-content:space-between;align-items:center;font-size:5px;color:#fff"><span>9:41</span><span style="display:flex;gap:2px;align-items:center">${ico7("wifi", 6)}<i style="width:8px;height:4px;border:1px solid #fff;border-radius:1px;box-sizing:border-box;background:linear-gradient(90deg,#fff 70%,transparent 70%)"></i></span></div>`
    + `<div style="position:absolute;left:8px;top:14px;color:#fff;line-height:1"><div style="font-size:19px;font-weight:300;letter-spacing:-.5px">9:41</div><div style="font-size:5.5px;opacity:.85;margin-top:2px">Mon, Nov 30 · 4°</div></div>`
    + `<div style="position:absolute;left:8px;right:8px;top:48px;display:grid;grid-template-columns:repeat(4,12px);justify-content:space-between;row-gap:8px">${grid}</div>`
    + `<div style="position:absolute;left:8px;right:8px;bottom:30px;height:11px;border-radius:6px;background:rgba(255,255,255,.88);display:flex;align-items:center;gap:3px;padding:0 4px;box-sizing:border-box">${ico7("search", 6, "#5f6368")}<i style="flex:1"></i>${ico7("mic", 6, "#5f6368")}</div>`
    + `<div style="position:absolute;left:5px;right:5px;bottom:6px;height:18px;border-radius:7px;background:rgba(255,255,255,.14);display:flex;justify-content:space-around;align-items:center">${dock}</div>`
    + `<div class="pip7" style="position:absolute;right:6px;top:56px;width:46%;aspect-ratio:9/15;border-radius:6px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.7);background:#000;z-index:2">${sh(5, "@fjordtimber", "Tiny cabin tour")}<i class="pb7" style="position:absolute;left:0;bottom:0;height:2px;width:0;background:#ff0033;z-index:2"></i></div>`);
  const dev = box.querySelector(".dev"), pip = dev.querySelector(".pip7"), pb = dev.querySelector(".pb7");
  // the first Short is mostly played already, so its end comes soon after the phones appear
  const PLAY = 1300, run = (from = 0) => { pb.style.transition = "none"; pb.style.width = from + "%"; void pb.offsetWidth; pb.style.transition = `width ${Math.round(PLAY * (1 - from / 100) * scStretch)}ms linear`; pb.style.width = "100%"; };
  const next = [[6, "@railnorth", "Night train to Bodø"], [2, "@fjordtimber", "Roof day!"]];
  const end = n => {
    if (on) {
      const cur = pip.querySelector(".pv8"); cur.insertAdjacentHTML("afterend", sh(...next[n])); const nx = cur.nextElementSibling, d = Math.round(350 * scStretch);
      nx.style.transform = "translateY(100%)"; void nx.offsetWidth; [cur, nx].forEach(e => { e.style.transition = `transform ${d}ms var(--ease)`; });
      cur.style.transform = "translateY(-100%)"; nx.style.transform = "none"; later(() => cur.remove(), d + 50);
    } else {
      pip.insertAdjacentHTML("beforeend", `<span class="lp7" style="position:absolute;inset:0;margin:auto;width:20px;height:20px;border-radius:50%;background:rgba(0,0,0,.6);display:grid;place-items:center;z-index:3;transition:opacity .3s">${ico7("loop", 12)}</span>`);
      const lp = pip.querySelector(".lp7:last-of-type"); later(() => { lp.style.opacity = "0"; later(() => lp.remove(), 350); }, Math.round(600 * scStretch));
    }
    run();
  };
  at(0, () => run(70)); at(PLAY * .3 + 100, () => end(0)); at(PLAY * 1.3 + 250, () => end(1));
  return "";
});
scen("shorts", "shorts_disable_background_playback", (box, on) => {
  situation("Leaving the app during a Short", true);
  box.innerHTML = device("port", `<div style="position:absolute;inset:0;background:${ART[5]}"></div>`);
  const dev = box.querySelector(".dev");
  at(600, () => { dev.innerHTML = `<div style="position:absolute;inset:0;background:#222;display:grid;place-items:center;font-size:6.5px;color:#aaa">Home screen</div><div class="toastin" style="top:6px">${on ? `${ico7("pause", 7)} Short paused` : `${ico7("music", 7)} Short keeps playing`}</div>`; });
  return on ? "Shorts stop when you leave the app" : "Shorts keep playing in the background like videos (patched default)";
});
scen("shorts", "shorts_remember_playback_speed", (box, on) => {
  situation("Changing speed on a Short, then swiping"); // no blue line (Max, Nov 20)
  // the whole story: the Short plays at 1×, you set 1.5× on it (both phones), then swipe. The next
  // Short brings its own readout: still 1.5× when remembered, back to 1× when not.
  const sp = (t, cls = "") => `<div class="sp7 toastin ${cls}" style="top:8px">${t}</div>`;
  box.innerHTML = device("port", `<div class="sv7" style="position:absolute;inset:0;background:${ART[5]};transition:transform .4s var(--ease)">${sp("1×", "chg7")}</div>`);
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"); const W = dev.clientWidth, H = dev.clientHeight;
  at(400, () => { fingerTo(f, W * .5, 13); tapF(f); });
  at(700, () => { dev.querySelector(".sp7").textContent = "1.5×"; });
  at(880, () => f.classList.remove("show"));
  at(1700, () => fingerTo(f, W * .5, H * .7)); at(1900, () => { fingerTo(f, W * .5, H * .25, 400); swipeShort7(dev, ART[6], 400, sp(on ? "1.5×" : "1×")); });
  at(2400, () => { f.classList.remove("show"); flash7([...dev.querySelectorAll(".sp7")].pop()); });
  return on ? "The next Short keeps your speed" : "Every Short starts at normal speed (stock)";
});
scen("shorts", "skip_live_shorts", (box, on) => {
  box.innerHTML = device("port", `<div class="sv7" style="position:absolute;inset:0;background:${ART[5]};transition:transform .4s var(--ease)"></div>`);
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"); const W = dev.clientWidth, H = dev.clientHeight;
  // the LIVE badge is part of the live Short: it slides in with it
  const live = `<span style="position:absolute;left:5px;top:8px;background:#cc0000;font-size:6px;padding:0 3px;border-radius:2px">LIVE</span>`;
  // Morphe (SkipLiveShortsPatch) shows nothing when it skips: the live Short comes in on both phones, and On it
  // moves on to the next Short by itself a moment later (second pass, Nov 29: the "skipped" toast was invented)
  at(400, () => fingerTo(f, W * .5, H * .7)); at(600, () => { fingerTo(f, W * .5, H * .25, 400); swipeShort7(dev, ART[0], 400, live); });
  at(1100, () => f.classList.remove("show"));
  // the automatic move is twice as fast as the finger's swipe (Max, Nov 29)
  if (on) at(1500, () => swipeShort7(dev, ART[6], 200, ""));
  return "";
});
// Morphe (QuickActionsMarginPatch): the quick actions container under the fullscreen seekbar gets a top
// margin of this many dp (Math.round(dp * density) px; 0 leaves YouTube's own). The row stays at the bottom
// of the screen, so the space opens above it: the seekbar and time go up. True to scale: the drawn phone is
// a landscape phone 412 dp tall (Realme GT 8 Pro), so a dp is its height / 412 px (Max, Nov 25: match the
// scale). The dp label sits on the row's line, right of the buttons, so it never crosses the seekbar.
// a phone's inner height, measured once per phone size: reading it from a phone just drawn laid the whole
// page out again at every value of a slider (Max, Nov 25: the wheel lagged)
const DEV_INNER = {};
const devInnerH = dev => DEV_INNER[dev.style.height + "/" + dev.className] ??= dev.clientHeight;
scen("watch", "quick_actions_top_margin", (box, v) => {
  // no blue or white lines (Max, Nov 25): the drawing and the dp labels say it
  const m = Number(v) || 0, live = scLive;
  const qa = ["like", "dislike", "comment", "save", "share", "plist"].map(n => `<span style="flex:none;display:grid;place-items:center;width:15px;height:10px;border-radius:5px;background:rgba(255,255,255,.16)">${ico7(n, 6, "#fff")}</span>`).join("");
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div><div style="position:absolute;inset:0;background:linear-gradient(transparent 45%,rgba(0,0,0,.55))"></div>
    <div class="up7" style="position:absolute;left:8px;right:8px;bottom:19px"><b style="display:block;font-size:5.5px;margin-bottom:2px">21:40 / 41:05</b><div style="height:2px;border-radius:1px;background:rgba(255,255,255,.35)"><div style="width:52%;height:100%;background:#f00;border-radius:1px"></div></div></div>
    <div class="gap7" style="position:absolute;right:4px;bottom:19px;width:2px;height:0;border:solid #ffd21f;border-width:1px 0;background:linear-gradient(#ffd21f,#ffd21f) center/1px 100% no-repeat;box-sizing:border-box;opacity:0"></div>
    <div style="position:absolute;left:8px;right:8px;bottom:4px;display:flex;gap:3px">${qa}</div>`);
  const dev = box.querySelector(".dev"), up = dev.querySelector(".up7"), gap = dev.querySelector(".gap7");
  const k = devInnerH(dev) / 412, px = dp => dp * k;
  // the space at a size in dp, with the yellow measure beside it (only while there is a space)
  const set = dp => { up.style.translate = `0 -${px(dp)}px`; gap.style.height = px(dp) + "px"; gap.style.opacity = dp > .5 ? 1 : 0; };
  const label = () => { if (m) dev.insertAdjacentHTML("beforeend", `<b class="new7" style="position:absolute;right:4px;bottom:5px;font-size:5px;line-height:8px;color:#ffd21f">${m} dp</b>`); };
  // while the slider moves the space follows the finger, gliding on from where it is drawn right now (the
  // 24 dp example when the drag starts at the default); otherwise it opens on its side as you watch
  const g = liveGlide("morphe_quick_actions_top_margin", m);
  if (live) {
    set(m); label();
    if (g && Math.abs(g[0] - m) > .05) {
      const o = { duration: LIVE_GLIDE_MS, easing: LIVE_GLIDE_EASE };
      up.animate([{ translate: `0 -${px(g[0])}px` }, { translate: `0 -${px(m)}px` }], o);
      gap.animate([{ height: px(g[0]) + "px", opacity: g[0] > .5 ? 1 : 0 }, { height: px(m) + "px", opacity: m ? 1 : 0 }], o);
    }
  } else if (m) at(350, () => {
    const o = { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" };
    set(m); label();
    up.animate([{ translate: "0 0" }, { translate: `0 -${px(m)}px` }], o);
    gap.animate([{ height: "0px", opacity: 0 }, { height: px(m) + "px", opacity: 1 }], o);
  });
  return "";
});
scen("fullscreen", "swipe_ignore_when_locked", (box, on) => {
  situation("Swiping while the screen is locked"); // no blue line (Max, Nov 20)
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div><div class="toastin" style="top:6px">${ico7("lock", 9)} Locked</div>`);
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"); const W = dev.clientWidth, H = dev.clientHeight;
  at(300, () => fingerTo(f, W * .82, H * .7)); at(500, () => fingerTo(f, W * .82, H * .3, 500));
  at(1100, () => { f.classList.remove("show"); if (on) { toast7(dev, "Ignored while locked", "50%"); } else dev.insertAdjacentHTML("beforeend", `<div class="toastin" style="top:40%">${ico7("vol", 11)} 80%</div>`); });
  return on ? "Swipe gestures do nothing while locked" : "Swipes still change volume when locked (stock)";
});
scen("fullscreen", "swipe_lowest_value_enable_auto_brightness", (box, on) => {
  situation("Swiping brightness all the way down");
  box.innerHTML = device("land", `<div class="br7" style="position:absolute;inset:0;background:${ART[3]};transition:filter .6s"></div>`);
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"); const W = dev.clientWidth, H = dev.clientHeight;
  at(300, () => fingerTo(f, W * .18, H * .3)); at(500, () => { fingerTo(f, W * .18, H * .85, 700); dev.querySelector(".br7").style.filter = "brightness(.35)"; });
  at(1300, () => { f.classList.remove("show"); dev.insertAdjacentHTML("beforeend", `<div class="toastin" style="top:40%">${ico7("bright", 8)} ${on ? "Auto" : "0%"}</div>`); if (on) dev.querySelector(".br7").style.filter = "brightness(.8)"; });
  return on ? "Below the lowest level, brightness switches to automatic" : "It stays at the lowest level (stock)";
});
scen("fullscreen", "swipe_save_and_restore_brightness", (box, on) => {
  situation("Leaving fullscreen after dimming the video"); // no blue line (Max, Nov 20)
  box.innerHTML = device("land", `<div class="br7" style="position:absolute;inset:0;background:${ART[3]};filter:brightness(.45)"></div>`);
  const dev = box.querySelector(".dev");
  at(600, () => { rotate(dev, "port"); dev.innerHTML = pageRows(player7(3) + row7(2, "") + row7(4, "")); dev.querySelector(".pg7").style.filter = on ? "none" : "brightness(.45)"; toast7(dev, on ? "Bright again" : "Still dimmed", "72%"); }); // short words, no row titles: these turned phones are small and the pill covered them
  return on ? "Brightness goes back to your system level outside fullscreen" : "The swipe brightness stays everywhere (stock)";
});
// Exports, and window access to this file's names as when it was a classic script (the checks and the
// console use them, web/js/env.js). Generated by tools/esm/convert.js.
expose({ SNACK_LOOP: () => SNACK_LOOP, SNACK_N: () => SNACK_N, MORPHE_MARK: () => MORPHE_MARK, markN: () => markN,
  morpheMark: () => morpheMark, ytLogo: () => ytLogo, LOTTIE_EASE: () => LOTTIE_EASE, F60: () => F60,
  playMorpheMark: () => playMorpheMark, SPLASH_RIVE: () => SPLASH_RIVE, splashStory: () => splashStory,
  ambPage: () => ambPage, AMB_FILM: () => AMB_FILM, AMB_CUT: () => AMB_CUT, AMB_STEP: () => AMB_STEP,
  AMB_T0: () => AMB_T0, ambLit: () => ambLit, ambGrad: () => ambGrad, ambFilm: () => ambFilm, ambDim: () => ambDim,
  DEV_INNER: () => DEV_INNER, devInnerH: () => devInnerH },
  { markN: v => (markN = v), morpheMark: v => (morpheMark = v), playMorpheMark: v => (playMorpheMark = v),
  splashStory: v => (splashStory = v), ambFilm: v => (ambFilm = v) });
