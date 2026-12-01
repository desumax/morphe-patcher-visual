"use strict";
// Stories: the navigation bar (glass bar).
import "./shorts.js"; // runs first: the files keep their old order (tools/esm/convert.js)
import { $ } from "../dom.js";
import { ART, def, PREF, slid, V } from "../core.js";
import { navBar, setNavBar } from "../scenes/nav.js";
import { SCN_HOLD, scen, device, devScale, situation, at, fingerTo, tapF } from "./kit.js";
import { nav7 } from "./kit-more.js";

// ------------------------------------------------------------------ navigation: glass bar
// Drawn from YouTubeGlassNavigationBar, GlassNavigationBarLayout and GlassCapsuleDrawable (dark style):
// a capsule 12 dp from the screen edges and 10 dp above the bottom; height = Glass navigation bar size %
// of the bar's 52 dp (never less than the buttons need); corners 0.3 x the height, 0.5 (round ends) with
// Round glass navigation bar; fill = the app background lifted 14% toward white at alpha 0.5 x opacity/50
// (Glass opacity 20 = a clear glass); a light rim on top; a soft pill behind the selected tab. Maximum
// width and Button spacing (same size dialog) shape the width: each button is its content plus the
// spacing, at least 48 dp, all within the most width; buttons that don't fit are cut.
// (The match used to look for an older opening tag of the bar, so glass changed nothing in the preview.)
{
  const base = navBar;
  let measure = null;
  const textW = t => { measure = measure || document.createElement("canvas").getContext("2d"); measure.font = "10px Roboto, sans-serif"; return measure.measureText(t).width; };
  setNavBar(function (plain) {
    const html = base(plain);
    if (!V("morphe_navigation_bar_glass") || V("morphe_hide_navigation_bar")) return html;
    const num = (k, d) => { const key = "morphe_navigation_bar_glass_" + k, v = V(key); return PREF[key] ? slid(key) : v === "" || v == null || !isFinite(Number(v)) ? d : Number(v); };
    const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
    const bar = tpl.content.firstElementChild; if (!bar) return html;
    // the buttons drawn (a hidden one is drawn collapsed: "off") and the content of the widest: icon and label
    // (GlassNavigationBarLayout.measureButtons)
    const tabs = [...bar.children].filter(e => e.classList.contains("ntab") && !e.classList.contains("off"));
    const labelOf = e => { const l = e.querySelector('[data-k="morphe_hide_navigation_button_labels"]'); return l && !l.classList.contains("off") ? l.textContent.trim() : ""; };
    const labels = tabs.map(labelOf), anyLabel = labels.some(Boolean);
    const content = Math.ceil(Math.max(24, ...labels.map(t => t ? textW(t) : 0))), contentH = anyLabel ? 38 : 24;
    // getButtonsLayout: the most width is the screen less 12 dp each side, times Maximum width; a button is its
    // content plus Button spacing (at least 48 dp, content + 8 dp to fit); buttons that don't fit are hidden from the end
    const W = ($("stage") && $("stage").clientWidth) || 360, maxW = Math.max(0, (W - 24) * num("width", 100) / 100);
    const minBtn = Math.max(48, content + 8), shown = Math.max(1, Math.min(tabs.length || 1, Math.floor(maxW / minBtn)));
    const bw = Math.floor(Math.min(Math.max(48, content + num("button_spacing", 48)), maxW / shown));
    tabs.slice(shown).forEach(e => e.classList.add("gcut"));
    if (tabs[0]) tabs[0].classList.add("gsel"); // the selected button (Home) has the indicator
    // getCapsuleHeight: Glass navigation bar size % of the bar's 52 dp, never less than the content + 4 dp each side
    const minH = contentH + 8, h = Math.max(minH, Math.round(Math.max(52, minH) * num("height", 100) / 100));
    const r = (V("morphe_navigation_bar_glass_round") ? .5 : .3) * h;
    // GlassCapsuleDrawable, dark style: fill = the app background lifted 14% toward white at 0.5 x opacity/50, a soft
    // white sheen at the top, a rim lit from outside (top 30%, ends 50%, bottom 6%) with a dark line inside it,
    // a faint shadow; the app's own blurred background shows through (translucent bar, Android 14+)
    const alpha = Math.min(1, .5 * num("opacity", 20) / 50);
    bar.classList.add("glassnav");
    bar.setAttribute("style", `--gr:${r}px;--gbw:${bw}px;width:${shown * bw}px;height:${h}px;border-radius:${r}px;background:linear-gradient(rgba(255,255,255,.10), rgba(255,255,255,0) 55%) rgba(49,49,49,${alpha.toFixed(3)});backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);border:1.5px solid rgba(255,255,255,.12);border-top-color:rgba(255,255,255,.3);border-bottom-color:rgba(255,255,255,.06);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.35),inset 1px 0 0 rgba(255,255,255,.2),inset -1px 0 0 rgba(255,255,255,.2),0 2px 10px rgba(0,0,0,.1)`);
    return bar.outerHTML;
  });
}
def("nav", "style", "navigation_bar_glass navigation_bar_glass_opacity navigation_bar_glass_height navigation_bar_glass_round navigation_bar_glass_width navigation_bar_glass_button_spacing");
scen("nav", "disable_auto_hide_navigation_bar", (box, on) => {
  situation("Scrolling the home feed");
  box.innerHTML = device("port", `<div class="feedscroll" style="position:absolute;left:0;right:0;top:0;transition:transform 1s var(--ease)">${[0, 1, 2, 3, 4].map(i => `<div style="height:46px;margin:6px;background:${ART[i]};border-radius:4px"></div>`).join("")}</div>${nav7().replace('<div style="', '<div class="nb" style="transition:transform .35s var(--ease);')}`); // the bar shows its tab icons (Max, Nov 20)
  at(300, () => { box.querySelector(".feedscroll").style.transform = "translateY(-90px)"; if (!on) box.querySelector(".nb").style.transform = "translateY(100%)"; });
  return on ? "The navigation bar stays while scrolling" : "The navigation bar slides away while scrolling";
});
// NavigationBarPatch.useAnimatedNavigationButtons turns on YouTube's own flag 45680008 ("animated navigation
// tabs"; summary: animates transitions when switching between tabs). Morphe draws nothing itself: On, YouTube
// plays its tab switch, the tapped icon springs into its filled form with a soft ring and the new page eases
// in; Off, the icon and page swap on the spot. Max (Nov 29): the two sides looked the same, so both changes
// are drawn big enough to see (icon pop, ring, page slide) and Off swaps in a single frame.
scen("nav", "navigation_bar_animations", (box, on) => {
  const feed = [0, 1, 2].map(i => `<div style="height:38px;margin:5px;background:${ART[i]};border-radius:4px"></div>`).join("");
  box.innerHTML = device("port", `<div class="pg" style="position:absolute;inset:0 0 16px 0;background:#0f0f0f;overflow:hidden">${feed}</div>`
    + `<div class="pg2" style="position:absolute;inset:0 0 16px 0;background:${ART[5]};opacity:0"></div>` + nav7());
  const dev = box.querySelector(".dev"), f = box.querySelector("#scFinger"), pg2 = box.querySelector(".pg2"); const W = dev.clientWidth, H = dev.clientHeight;
  const bar = [...dev.querySelectorAll("div")].find(d => d.style.height === "16px" && d.style.bottom === "0px"), icons = bar ? [...bar.children] : [], home = icons[0], sh = icons[1];
  if (home) home.style.opacity = 1; if (sh) sh.style.opacity = .55;
  at(150, () => fingerTo(f, W * .3, H - 8)); at(400, () => tapF(f));
  at(450, () => {
    if (!sh) return;
    if (!on) { pg2.style.opacity = 1; home.style.opacity = .55; sh.style.opacity = 1; return; }
    pg2.style.transform = "translateY(14px)"; void pg2.offsetWidth;
    pg2.style.transition = "opacity .32s var(--ease), transform .38s var(--spring)"; pg2.style.opacity = 1; pg2.style.transform = "none";
    home.style.transition = "opacity .25s"; home.style.opacity = .55;
    const r = sh.getBoundingClientRect(), d = dev.getBoundingClientRect(), k = devScale(dev);
    dev.insertAdjacentHTML("beforeend", `<i class="nr7" style="position:absolute;left:${(r.left + r.width / 2 - d.left) / k - 9}px;top:${(r.top + r.height / 2 - d.top) / k - 9}px;width:18px;height:18px;border-radius:50%;background:#ffffff40;scale:.2;opacity:1;transition:scale .4s var(--ease),opacity .4s"></i>`);
    const ring = dev.querySelector(".nr7"); void ring.offsetWidth; ring.style.scale = "1.4"; ring.style.opacity = "0";
    sh.animate([{ transform: "scale(.6)", opacity: .55 }, { transform: "scale(1.5) rotate(-10deg)", opacity: 1, offset: .45 }, { transform: "scale(1)", opacity: 1 }], { duration: 420, easing: "ease-out", fill: "forwards" });
  });
  return "";
});
// four plays per loop instead of two (Max, Nov 25): a body under SC_TOTAL / (4 x 1.45), the story itself
// ends by 1250 ms, so each play is slowed only to fit its slot (stretch 1.3)
SCN_HOLD.morphe_navigation_bar_animations = 1800;
