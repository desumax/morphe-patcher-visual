#!/usr/bin/env node
// Regression checks: one per bug Max reported, so a fixed bug that comes back fails here before it
// reaches the phone (Max, Nov 24: "every reported bug gets a regression check"). The animation and
// layout rules live in tools/animcheck (probe.js); these are the behaviours a frame check can't see:
// scrolling, menus, gestures, dialogs, search. Each check names the report it guards.
//
//   node tools/regress/regress.js            all checks, web preview and App view build
//   node tools/regress/regress.js --only bar  checks whose name contains "bar"
//
// Exits 1 when a check fails. Adding a check: write it so it fails on the code that had the bug and
// passes on the fix (try both), give it the date and the words of the report.
"use strict";
const { chromium } = require("playwright");
const { routeFonts } = require("../fonts.js");
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");

const VE = path.resolve(__dirname, "..", "..");
const ONLY = (() => { const i = process.argv.indexOf("--only"); return i > 0 ? process.argv[i + 1] : ""; })();
// --shard i/n: this process runs every n-th check from the i-th (1-based), so tools/run-parallel.js can
// spread the checks over several processes
const [SHARD, SHARDS] = (() => { const i = process.argv.indexOf("--shard"); return (i > 0 ? process.argv[i + 1] : "1/1").split("/").map(Number); })();

// ---- the site: web/ plus the App view build, as the preview is published --------------------------
function buildSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "regress-"));
  fs.cpSync(path.join(VE, "web"), dir, { recursive: true });
  const av = dir + ".av";
  cp.execFileSync("python3", [path.join(VE, "app", "build_app_view.py"), av], { stdio: "ignore" });
  fs.copyFileSync(path.join(av, "appview.html"), path.join(dir, "appview.html"));
  fs.cpSync(path.join(av, "app"), path.join(dir, "app"), { recursive: true });
  return dir;
}
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
function serve(dir) {
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split("?")[0]), f = path.join(dir, u === "/" ? "index.html" : u);
      fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "Content-Type": (types[path.extname(f)] || "application/octet-stream") + "; charset=utf-8" }); r.end(d); });
    });
    srv.listen(0, () => res(srv));
  });
}
let BASE = "", browser = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function open(page = "index.html", opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 412, height: 896 }, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const p = await ctx.newPage(); const errors = []; p.on("pageerror", e => errors.push(e.message));
  await routeFonts(p);
  await p.addInitScript(() => { try { localStorage.setItem("morphe-visual-editor-v1-tutorial", "1"); } catch (e) { /* none */ } });
  await p.goto(BASE + page); await sleep(page === "appview.html" ? 2500 : 1500);
  const f = page === "appview.html" ? p.frames().find(x => /app\/index/.test(x.url())) : p.mainFrame();
  return { ctx, p, f, errors };
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

// ---- the checks -------------------------------------------------------------------------------------
const CHECKS = [
  {
    name: "top-bar-returns-at-top",
    report: "Nov 24: after Show on Mute button the top bar stayed hidden at the top of the list",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { setPicker(false); goToSetting("morphe_mute_video_button"); }); await sleep(900);
      await p.mouse.move(206, 600);
      for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 120); await sleep(40); }
      await p.evaluate(() => document.querySelector('[data-row="morphe_mute_video_button"]').scrollIntoView({ block: "center" })); await sleep(400);
      for (let i = 0; i < 3; i++) { await p.mouse.wheel(0, 60); await sleep(40); } await sleep(400);
      ok(await p.evaluate(() => $("app").classList.contains("barhidden")), "setup: the bar did not hide while scrolling down");
      const xy = await p.evaluate(() => { const r = document.querySelector('[data-row="morphe_mute_video_button"]'); const b = [...r.querySelectorAll("button, span, b")].find(x => x.textContent.trim() === "Show") || r.querySelector(".lt7"); const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; });
      await p.mouse.click(xy[0], xy[1]); await sleep(150);
      for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, -400); await sleep(16); }
      await sleep(1500);
      const [hid, top] = await p.evaluate(() => [$("app").classList.contains("barhidden"), $("scroller").scrollTop]);
      ok(top < 8, `setup: the list did not reach its top (${top})`);
      ok(!hid, "the top bar is still hidden at the top of the list");
      await ctx.close();
    },
  },
  {
    name: "card-opens-without-old-screen",
    report: "Nov 24: Player, back, App flashed the Player preview's frame before App (every card)",
    async run() {
      const { f, ctx } = await open("appview.html", { viewport: { width: 900, height: 1000 } });
      const openCard = async t => {
        await f.evaluate(() => { window.__fr = []; const t0 = performance.now(); const step = () => { const st = $("stage"); window.__fr.push([document.documentElement.classList.contains("menupage"), st.dataset.sec || "", st.classList.contains("swap-out")]); if (performance.now() - t0 < 400) requestAnimationFrame(step); }; requestAnimationFrame(step); });
        await f.locator("#pickGrid .pick", { hasText: t }).first().click(); await sleep(600);
        return f.evaluate(() => window.__fr);
      };
      await openCard("Player");
      await f.evaluate(() => $("btnBack").click()); await sleep(500);
      const fr = await openCard("App");
      const shown = fr.filter(x => !x[0]);
      ok(shown.length, "setup: the App screen never showed");
      const first = shown[0][1], last = shown[shown.length - 1][1];
      ok(first === last && !shown.some(x => x[2]), `the previous screen showed first (${first}, sliding out) before ${last}`);
      await ctx.close();
    },
  },
  {
    name: "back-swipe-cancel-clean",
    report: "Nov 24: a back swipe started then cancelled flashed the screen, and a see-through menu faded over it",
    async run() {
      const { f, ctx } = await open("appview.html", { viewport: { width: 900, height: 1000 } });
      await f.locator("#pickGrid .pick", { hasText: "Player" }).first().click(); await sleep(800);
      const fr = await f.evaluate(async () => {
        morpheBackStart(0, 0);
        for (let x = 0; x <= 120; x += 10) { morpheBackProgress(x / 400, x); await new Promise(r => requestAnimationFrame(r)); }
        const out = [], t0 = performance.now(); morpheBackCancel();
        await new Promise(res => { const step = () => { const pk = $("picker"), cs = getComputedStyle(pk); out.push([+cs.zIndex, +cs.opacity, document.querySelector(".editor").getBoundingClientRect().left, document.documentElement.classList.contains("peekback")]); if (performance.now() - t0 < 900) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
        return out;
      });
      ok(!fr.some(x => x[2] < -.5), `the screen sprang past its place (${Math.min(...fr.map(x => x[2])).toFixed(1)}px), showing the menu at the other edge`);
      ok(!fr.some(x => !x[3] && x[1] > .01), "the menu was still visible over the screen after the swipe was cancelled");
      await ctx.close();
    },
  },
  {
    name: "popup-grows-from-button",
    report: "Nov 24: popups spawned from the top in the web view, then were too slow (350 ms open, 200 ms close)",
    async run() {
      const { p, ctx } = await open("index.html", { touch: true });
      await p.evaluate(() => { setPicker(false); goToSetting("morphe_pref_import_export"); }); await sleep(1500);
      const b = await p.evaluate(() => { const r = document.querySelector("[data-act]").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await p.touchscreen.tap(b[0], b[1]); await sleep(20);
      // where the popup is drawn at the start of its animation (paused at 0)
      const a = await p.evaluate(() => { const an = $("dlgBox").getAnimations()[0]; if (!an) return null; an.pause(); an.currentTime = 0; const r = $("dlgBox").getBoundingClientRect(), ms = an.effect.getTiming().duration; an.play(); return { ms, from: [r.x + r.width / 2, r.y + r.height / 2] }; });
      ok(a && a.from, "the popup did not animate from the tapped button");
      ok(Math.hypot(a.from[0] - b[0], a.from[1] - b[1]) < 30, `the popup starts ${Math.round(Math.hypot(a.from[0] - b[0], a.from[1] - b[1]))}px away from the tapped button`);
      ok(a.ms <= 360, `opening takes ${a.ms} ms (asked: 350)`);
      await sleep(500); await p.evaluate(() => closeDialog());
      const c = await p.evaluate(() => $("dlgBox").getAnimations().map(x => x.effect.getTiming().duration)[0]);
      ok(c && c <= 210, `closing takes ${c} ms (asked: 200)`);
      await ctx.close();
    },
  },
  {
    name: "app-view-action-pill",
    report: "Nov 24: Import / Export's Open pill was unstyled in the App view, and Open only said to update the patch",
    async run() {
      const { f, ctx } = await open("appview.html", { viewport: { width: 900, height: 1000 } });
      await f.locator("#pickGrid .pick", { hasText: "App" }).first().click(); await sleep(800);
      await f.evaluate(() => goToSetting("morphe_pref_import_export")); await sleep(1500);
      const s = await f.evaluate(() => { const b = document.querySelector("[data-act]"), c = getComputedStyle(b); return [c.display, c.borderRadius, c.height]; });
      ok(/flex/.test(s[0]) && parseFloat(s[1]) > 100 && parseFloat(s[2]) <= 40, `the Open pill is not styled (${s.join(", ")})`);
      await f.evaluate(() => document.querySelector("[data-act]").click()); await sleep(700);
      ok(await f.evaluate(() => $("dlg").classList.contains("open") && !!$("iexText")), "Open did not show the Import / Export dialog");
      await ctx.close();
    },
  },
  {
    name: "glide-end-no-pop",
    report: "Nov 24: at the end of a tab glide the tab's own fill popped in (grey, then white) and labels flashed",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { theme = "glass"; applyTheme(); setPicker(false); renderAll(); }); await sleep(800);
      // a phone's pace. The original slip (a finished animation's event ran before the frame's rAF, so the
      // tab's transitions came back too early) depended on frame timing and does not show in headless
      // frames: this guards the end state (nothing changes once the glide is over), not that exact race.
      const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      const r = await p.evaluate(async () => {
        const tabs = document.querySelectorAll("#tabs .tab7"); tabs[1].click();
        const box = $("tabs"), out = [];
        await new Promise(res => { const t0 = performance.now(); const step = () => { const s = box.querySelector('[aria-selected="true"]'); out.push([box.classList.contains("gliding"), getComputedStyle(s).backgroundColor, getComputedStyle(s.querySelector(".tx") || s).color]); if (performance.now() - t0 < 1400) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
        return out;
      });
      const after = r.slice(r.findIndex((x, i) => i && !x[0] && r[i - 1][0]));
      ok(after.length > 2, "setup: the glide never ended");
      const fin = r[r.length - 1];
      const bad = after.filter(x => x[1] !== fin[1] || x[2] !== fin[2]);
      ok(!bad.length, `after the glide the tab still changed for ${bad.length} frame(s) (${bad[0] && bad[0][1]} / ${bad[0] && bad[0][2]})`);
      await ctx.close();
    },
  },
  {
    name: "glass-rim-travels",
    report: "Nov 24: a glass toggle's travelling pill lost its reflective edge until the glide ended",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { theme = "glass"; applyTheme(); setPicker(false); renderAll(); }); await sleep(800);
      const r = await p.evaluate(() => { document.querySelectorAll("#tabs .tab7")[1].click(); const l = document.querySelector("#tabs .glayer"); if (!l) return "no layer"; const id = (/url\("?#([^")]+)/.exec(l.style.filter) || [])[1]; if (!id) return "not goo"; const fl = document.getElementById(id); return fl && fl.querySelector("feMorphology, feOffset") ? "" : "the moving colour has no rim"; });
      ok(r === "" || r === "not goo", r);
      await ctx.close();
    },
  },
  {
    name: "search-gesture-words",
    report: "Nov 24: 'Pull up to fullscreen' and 'Slide down to fullscreen' found nothing",
    async run() {
      const { p, ctx } = await open();
      for (const q of ["pull up to fullscreen", "slide down to fullscreen", "pinch to zoom"]) {
        // the editor's own search: the results it draws for these words
        const n = await p.evaluate(q => { query = q; renderSearch(); const l = $("list"), n = l.querySelectorAll("[data-res], [data-row], [data-open]").length; return l.querySelector(".shint") && !n ? 0 : n; }, q).catch(() => -1);
        ok(n > 0, `search for "${q}" finds nothing${n < 0 ? " (search helpers changed: update this check)" : ""}`);
      }
      await ctx.close();
    },
  },
  {
    name: "rubber-band-half",
    report: "Nov 24: reduce the bounce at the list ends by 50%",
    async run() {
      const { p, ctx } = await open("index.html", { touch: true });
      await p.evaluate(() => { setPicker(false); $("scroller").scrollTop = 0; }); await sleep(400);
      const cdp = await ctx.newCDPSession(p); let mx = 0;
      const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y }] });
      await tp("touchStart", 500);
      for (let y = 500; y <= 800; y += 15) { await tp("touchMove", y); await sleep(16); mx = Math.max(mx, await p.evaluate(() => parseFloat(($("content").style.translate || "0 0").split(" ")[1]) || 0)); }
      await tp("touchEnd", 800);
      ok(mx > 10, "setup: pulling past the top did not stretch the list");
      ok(mx < 80, `a 300px pull stretches ${mx.toFixed(0)}px (half of the earlier 136 is about 68)`);
      await ctx.close();
    },
  },
  {
    name: "menu-cards-compact",
    report: "Nov 24: with Group screens into tabs off, the menu cards took two or more lines with empty space",
    async run() {
      const { f, ctx } = await open("appview.html", { viewport: { width: 900, height: 1000 } });
      const r = await f.evaluate(() => { grouped = false; renderBar(); setPicker(true); paintPicker(); const cs = [...document.querySelectorAll("#pickGrid .pg.pvis .pick")]; return { h: Math.max(...cs.map(c => c.offsetHeight)), order: cs.map(c => c.dataset.sec), want: SECTIONS.map(x => x.id) }; }); /* every screen, Miscellaneous too, in one grid (Nov 30) */
      ok(r.h <= 86, `a screen card is ${r.h}px tall`); /* one line of title: 80 before the titles grew 20% (Nov 30) */
      ok(r.order.join() === r.want.join(), "the cards are not in Morphe's order");
      await ctx.close();
    },
  },
  {
    name: "comparison-layout-settles-first",
    report: "Nov 24 (second report): Play next in queue type opened with its labels beside the phones while it waited for a choice, and on top once one was picked; the waiting outline was a whole phone beside a half phone",
    async run() {
      const { p, ctx } = await open();
      // the Home tab: a tall preview, where the wrong shape shows (a short one can make labels beside right)
      await p.evaluate(() => { setPicker(false); quickSection("feed"); }); await sleep(400);
      const keys = await p.evaluate(() => Object.keys(SCN).filter(k => PREF[k]));
      const bad = [];
      for (const k of keys) {
        await p.evaluate(k => { stopScenario(); pairMemo = null; playScenario(k); }, k); await sleep(260);
        const r = await p.evaluate(() => {
          const g = document.querySelector("#canvas .scbox .duo7.gen"); if (!g || !g.dataset.lay) return null;
          // the layout a pair with these contents gets (fitDev's rule), against the one it is drawn in
          g._measured = null; const m = measurePair(g), f = wh => wh ? fitScale(wh[0], wh[1]) : 0;
          const S = { side: f(m.sideWH), row: f(m.rowWH), column: f(m.colWH), top: f(m.topWH) };
          let best = S.side >= Math.max(S.row, S.column) * 1.04 ? "side" : S.row >= S.column || scTurns ? "row" : "column";
          if (S.top >= S[best] * 1.06) best = "top";
          const a = g.querySelector(".ask7"), side = g.querySelector(".dl7 > .side");
          return { lay: g.dataset.lay, best, gain: S[best] / (S[g.dataset.lay] || 1), ask: a ? [a.offsetHeight, side.offsetHeight] : null };
        });
        if (!r) continue;
        if (r.lay !== r.best && r.gain > 1.07) bad.push(`${k}: drawn ${r.lay}, ${r.best} is ${((r.gain - 1) * 100).toFixed(0)}% larger`);
        if (r.ask && Math.abs(r.ask[0] - r.ask[1]) > 1) bad.push(`${k}: waiting outline ${r.ask[0]}px tall beside a ${r.ask[1]}px phone`);
      }
      await p.evaluate(() => stopScenario());
      ok(keys.length > 100, `setup: only ${keys.length} comparisons found`);
      ok(!bad.length, `${bad.length} comparison(s) start in the wrong shape:\n       ` + bad.slice(0, 12).join("\n       "));
      await ctx.close();
    },
  },
  {
    name: "scroll-less-sensitive",
    report: "Nov 24 evening: make the scrolling 20% less sensitive (a drag moves the list 80% of the finger's way, a fling goes on and stops, a drag taps nothing)",
    async run() {
      const { p, ctx } = await open("index.html", { touch: true });
      await p.evaluate(() => { setPicker(false); $("scroller").scrollTop = 600; window.__clicks = 0; document.addEventListener("click", () => window.__clicks++, true); }); await sleep(400);
      const cdp = await ctx.newCDPSession(p);
      const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y }] });
      const s0 = await p.evaluate(() => $("scroller").scrollTop);
      await tp("touchStart", 700);
      for (let y = 700; y >= 400; y -= 10) { await tp("touchMove", y); await sleep(16); }
      await sleep(120); // stand still: no fling
      await tp("touchEnd", 400); await sleep(300);
      const moved = await p.evaluate(() => $("scroller").scrollTop) - s0;
      ok(Math.abs(moved - 300 * .8 + 8 * .8) < 12, `a 300px drag moved the list ${moved.toFixed(0)}px (80% is about 234)`);
      ok(await p.evaluate(() => window.__clicks) === 0, "the drag tapped what was under the finger");
      // a quick flick goes on after the finger lifts, then stops
      const f0 = await p.evaluate(() => $("scroller").scrollTop);
      await tp("touchStart", 700);
      for (let y = 700; y >= 460; y -= 40) { await tp("touchMove", y); await sleep(8); }
      await tp("touchEnd", 460);
      const f1 = await p.evaluate(() => $("scroller").scrollTop); await sleep(1500);
      const f2 = await p.evaluate(() => $("scroller").scrollTop); await sleep(300);
      const f3 = await p.evaluate(() => $("scroller").scrollTop);
      ok(f2 - f1 > 100, `the fling carried the list only ${(f2 - f1).toFixed(0)}px after the finger lifted`);
      ok(Math.abs(f3 - f2) < 1, "the fling had not stopped after 1.5 s");
      await ctx.close();
    },
  },
  {
    name: "fling-never-jumps-to-the-top",
    report: "Nov 30 (Max, phone; found on the PC emulator): scrolling search results, toggles and other pages flashed: a fling's first frame came with a frame time just before the fling began, its position was not a number, and the list showed its top for one frame",
    async run() {
      for (const page of ["index.html", "app/index.html"]) {
        const { p, ctx } = await open(page, { viewport: { width: 412, height: 915 }, touch: true });
        await p.evaluate(() => { setPicker(false); $("scroller").scrollTop = 900;
          // frame times as the phone gives them: the start of the frame, before the touch that started the fling
          const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => raf(t => cb(t - 30)); }); await sleep(400);
        const cdp = await ctx.newCDPSession(p);
        const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y }] });
        const runs = [];
        for (let k = 0; k < 3; k++) {
          await p.evaluate(() => { $("scroller").scrollTop = 300; }); await sleep(300);
          await p.evaluate(() => { const sc = $("scroller"); window.__min = Infinity; window.__on = true; const f = () => { if (!window.__on) return; window.__min = Math.min(window.__min, sc.scrollTop); requestAnimationFrame(f); }; f(); });
          const f0 = await p.evaluate(() => $("scroller").scrollTop);
          await tp("touchStart", 700); for (let y = 700; y >= 460; y -= 40) { await tp("touchMove", y); await sleep(8); } await tp("touchEnd", 460); await sleep(900);
          const r = await p.evaluate(() => { window.__on = false; return { min: window.__min, end: $("scroller").scrollTop }; });
          runs.push({ f0: Math.round(f0), min: Math.round(r.min), end: Math.round(r.end) });
        }
        ok(runs.every(r => r.end > r.f0 + 100), `${page}: setup: the flings did not carry the list: ${JSON.stringify(runs)}`);
        ok(runs.every(r => r.min >= r.f0 - 2), `${page}: a fling put the list at its top for a frame: ${JSON.stringify(runs)}`);
        await ctx.close();
      }
    },
  },
  {
    name: "search-results-show-titles-as-written",
    report: "Nov 30 (seen on the PC emulator): a search result's title showed \"Help &amp;amp; feedback\" instead of \"Help & feedback\" (marking the typed words went into the escaped text)",
    async run() {
      const { p, ctx } = await open();
      const bad = [];
      for (const q of ["hide m", "help amp", "p", "a", "hide & m"]) {
        await p.evaluate(q => { setSearch(true); const e = $("q"); e.value = q; e.dispatchEvent(new Event("input", { bubbles: true })); }, q); await sleep(500);
        bad.push(...await p.evaluate(q => [...document.querySelectorAll("#list .sres .ttl")].map(t => { const k = t.closest(".sres").dataset.res, want = title(k), got = t.textContent.trim();
          return got === want ? null : `"${q}": "${got}" (title "${want}")`; }).filter(Boolean), q));
      }
      ok(!bad.length, `${bad.length} result titles were not shown as written: ${bad.slice(0, 4).join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "ghost-leaves-no-line",
    report: "Nov 24: going from a hidden part's setting (Create new segment button, hidden) to another (Use compact Skip button), the part narrowed away and left a red dashed line before it went (every hidden part)",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_sb_create_new_segment", other = "morphe_sb_compact_skip_button";
      await p.evaluate(k => { setPicker(false); goToSetting(k); }, k); await sleep(900);
      // hide it (whichever value does), then select it: it shows as a ghost
      const ok1 = await p.evaluate(async k => {
        const els = () => [...document.querySelectorAll(`#stage [data-k="${k}"]`)];
        for (const v of [false, true]) { setPref(k, v); commit(); await new Promise(r => setTimeout(r, 400)); if (els().some(e => e.classList.contains("off"))) break; }
        select(k, "list"); await new Promise(r => setTimeout(r, 600));
        return els().some(e => e.classList.contains("ghost"));
      }, k);
      ok(ok1, "setup: the hidden part did not show as a ghost");
      await p.evaluate(o => select(o, "list"), other);
      const seen = [];
      for (const t of [160, 260, 360]) {
        await sleep(t === 160 ? 160 : 100);
        seen.push(await p.evaluate(k => [...document.querySelectorAll(`#stage [data-k="${k}"].leaving`)].map(e => {
          const a = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 0; const v = m[1].split(",").map(Number); return v.length > 3 ? v[3] : 1; };
          const cs = getComputedStyle(e), b = getComputedStyle(e, "::before");
          return Math.max(cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) ? a(cs.outlineColor) * parseFloat(cs.opacity) : 0, b.outlineStyle !== "none" && parseFloat(b.outlineWidth) ? a(b.outlineColor) * parseFloat(cs.opacity) : 0);
        }), k));
      }
      ok(seen.some(x => x.length), "setup: the part did not fold away");
      const worst = Math.max(0, ...seen.flat());
      ok(worst < .05, `the folding part's dashed ring is still drawn (strength ${worst.toFixed(2)})`);
      await ctx.close();
    },
  },
  {
    name: "app-menu-search-and-marks",
    report: "Nov 24: closing search opened from the menu went into the last card's screen; on first open a card was already marked as selected",
    async run() {
      const { f, ctx } = await open("appview.html", { viewport: { width: 900, height: 1000 } });
      ok(await f.evaluate(() => document.documentElement.classList.contains("menupage")), "setup: the app did not open on the menu");
      ok(await f.evaluate(() => !document.querySelector('#pickGrid [aria-current="true"]')), "a card is marked as selected on first open");
      await f.evaluate(() => $("btnSearch").click()); await sleep(400);
      await f.evaluate(() => $("qClose").click()); await sleep(400);
      ok(await f.evaluate(() => document.documentElement.classList.contains("menupage")), "closing search did not go back to the menu");
      // after a card was opened and left, that card is the marked one
      await f.evaluate(() => document.querySelector("#pickGrid [data-group], #pickGrid [data-sec]").click()); await sleep(500);
      await f.evaluate(() => $("btnBack").click()); await sleep(500);
      ok(await f.evaluate(() => !!document.querySelector('#pickGrid [aria-current="true"]')), "the card just used is not marked");
      await ctx.close();
    },
  },
  {
    name: "app-menu-fills-screen",
    report: "Nov 24: with screens grouped, the menu was a little longer than a 6.8 inch screen; it should fill any screen without scrolling; Reset order moved into the top bar",
    async run() {
      for (const [w, h] of [[360, 640], [384, 760], [412, 860], [412, 915], [480, 1000]]) {
        const { p, ctx } = await open("app/index.html", { viewport: { width: w, height: h } });
        await p.evaluate(() => { grouped = true; renderBar(); }); await sleep(300);
        const r = await p.evaluate(() => {
          const pk = $("picker"), last = [...$("pickGrid").children].pop(), cut = [...document.querySelectorAll("#pickGrid .gc-t, #pickGrid .gc-tabs span")].filter(e => e.scrollWidth > e.clientWidth + 1).length;
          const bar = document.querySelector(".appbar .barord");
          return { over: pk.scrollHeight - pk.clientHeight, gap: pk.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom, hint: /Hold a screen to move it/.test($("pickGrid").textContent), bar: !!bar && bar.offsetWidth > 0, cut };
        });
        ok(r.over <= 1, `${w}x${h}: the menu scrolls by ${r.over}px`);
        ok(r.gap < 30, `${w}x${h}: ${Math.round(r.gap)}px left empty under the menu`);
        ok(!r.hint && r.bar, `${w}x${h}: Reset order is not in the top bar (or the hint line is back)`);
        await ctx.close();
      }
    },
  },
  {
    name: "web-menu-like-app",
    report: "Nov 24: Reset order and the menu fit had changed only in App view, not in the web view",
    async run() {
      for (const [w, h] of [[1280, 900], [412, 860]]) {
        const { p, ctx } = await open("index.html", { viewport: { width: w, height: h } });
        await p.evaluate(() => { grouped = true; renderBar(); setPicker(true); }); await sleep(600);
        const r = await p.evaluate(() => { const pk = $("picker"), b = $("barOrd"); return { over: pk.scrollHeight - pk.clientHeight, bar: !!b && b.offsetWidth > 0, row: !!document.querySelector("#pickGrid .ordrow"), marked: !!document.querySelector('#pickGrid [aria-current="true"]') }; });
        ok(r.over <= 1, `${w}x${h}: the web menu scrolls by ${r.over}px`);
        ok(r.bar && !r.row, `${w}x${h}: Reset order is not in the top bar of the web view`);
        ok(!r.marked, `${w}x${h}: a card is marked before any was opened`);
        await p.evaluate(() => $("btnSearch").click()); await sleep(300);
        await p.evaluate(() => $("qClose").click()); await sleep(300);
        ok(await p.evaluate(() => pickerOpen), `${w}x${h}: closing search did not go back to the menu`);
        await ctx.close();
      }
    },
  },
  {
    name: "ryd-off-shows-its-part",
    report: "Nov 24: Return YouTube Dislike off left a small green square instead of the red outline and the dislike count",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_ryd_enabled";
      const r = await p.evaluate(async k => { setPicker(false); quickSection("watch"); await new Promise(r => setTimeout(r, 500)); setPref(k, false); commit(); renderStage(); select(k, "list"); await new Promise(r => setTimeout(r, 900));
        const e = document.querySelector(`#stage [data-k="${k}"]`); if (!e) return null; const b = e.getBoundingClientRect(); return { ghost: e.classList.contains("ghost"), w: b.width, text: e.textContent.trim() }; }, k);
      ok(r, "the dislike count is not in the preview at all");
      ok(r.ghost && r.text && r.w > 12, `off, the dislike count is not drawn as a hidden part (ghost ${r.ghost}, "${r.text}", ${Math.round(r.w)}px wide)`);
      await ctx.close();
    },
  },
  {
    name: "preview-scrolls-to-where-a-setting-acts",
    report: "Nov 24: scrolled down on the video page, Video action bar layout (and its options) and Like and Subscribe glow didn't bring the preview to the action bar; Nov 25: it should go to the very top",
    async run() {
      const { p, ctx } = await open();
      for (const k of ["morphe_video_action_bar_layout", "morphe_disable_like_subscribe_glow"]) {
        const r = await p.evaluate(async k => {
          setPicker(false); quickSection("watch"); await new Promise(r => setTimeout(r, 500));
          const sc = document.querySelector("#stage .inner-scroll"); sc.scrollTop = sc.scrollHeight; await new Promise(r => setTimeout(r, 200));
          select(k, "list"); await new Promise(r => setTimeout(r, 1300));
          return sc.scrollTop;
        }, k);
        ok(r < 2, `${k}: the video page is ${Math.round(r)}px down instead of at its top (Nov 25: scroll to the very top)`);
      }
      await ctx.close();
    },
  },
  {
    name: "fitted-ghost-pulses-only-its-part",
    report: "Nov 24: 'Create a Short' button hidden and selected: the whole line glowed instead of the button (the outline was right)",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_hide_comments_create_a_short_button";
      const r = await p.evaluate(async k => { setPicker(false); quickSection("comments"); await new Promise(r => setTimeout(r, 500)); setPref(k, true); commit(); renderStage(); select(k, "list"); await new Promise(r => setTimeout(r, 1600));
        const e = document.querySelector(`#stage [data-k="${k}"]`); return { fit: e.classList.contains("fit"), ghost: e.classList.contains("ghost"), anim: getComputedStyle(e).animationName }; }, k);
      ok(r.ghost && r.fit, "setup: the hidden button is not a fitted ghost");
      ok(r.anim !== "ghostpulse", "the whole line pulses (the pulse belongs on the button's ring)");
      await ctx.close();
    },
  },
  {
    name: "story-lines-as-asked",
    report: "Nov 24: Search comments: no On sentence, Off says Not searchable; Minimal comments button and Sanitize highlighted search links: no white sentences",
    async run() {
      const { p, ctx } = await open();
      const lines = k => p.evaluate(async k => { setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 500)); select(k, "list"); await new Promise(r => setTimeout(r, 1500));
        return [...document.querySelectorAll("#canvas .dl7")].map(c => [...c.querySelectorAll(".sf7")].map(e => e.offsetHeight ? e.textContent.trim() : "").join("")); }, k);
      const sc = await lines("morphe_search_comments");
      ok(sc[0] === "Not searchable" && !sc[1], `Search comments lines: ${JSON.stringify(sc)}`);
      for (const k of ["morphe_minimal_comments_button", "morphe_sanitize_comments_highlighted_search_links"]) { const l = await lines(k); ok(l.length === 2 && l.every(x => !x), `${k} still has white lines: ${JSON.stringify(l)}`); }
      await ctx.close();
    },
  },
  {
    name: "flying-comment-settings-no-whole-flash",
    report: "Nov 24: every setting under Niconico comments flashed the whole preview; ten of them get their own animation instead",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_niconico_comments", true); commit(); quickSection("danmaku"); await new Promise(r => setTimeout(r, 600));
        const out = [];
        for (const x of ["max_refresh_rate", "font_size", "portrait_font_size", "opacity"]) {
          const k = "morphe_niconico_comments_" + x; select(k, "list"); await new Promise(r => setTimeout(r, 450));
          const s = $("stage").getBoundingClientRect();
          if ([...document.querySelectorAll("#stage .flash")].some(e => { const b = e.getBoundingClientRect(); return b.width * b.height > s.width * s.height * .6; }) || document.querySelector(".stagebox.changed")) out.push(x);
        }
        const own = ["ended_premieres", "hide_crowded", "live_premieres", "live_streams", "max_length", "pip", "portrait", "separate_portrait", "timed_comments", "timed_comments_with_replay"].filter(x => !SCN["morphe_niconico_comments_" + x]);
        return { out, own };
      });
      ok(!r.out.length, `the whole preview flashes for: ${r.out.join(", ")}`);
      ok(!r.own.length, `no animation of its own: ${r.own.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "portrait-settings-under-their-parent",
    report: "Nov 24: Display area / Comment font size / Travel duration in portrait appeared above Separate settings for portrait, which also had no lock pill",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_niconico_comments", true); setPref("morphe_niconico_comments_separate_portrait", false); commit(); quickSection("danmaku"); await new Promise(r => setTimeout(r, 700));
        const row = k => document.querySelector(`#list [data-row="morphe_niconico_comments_${k}"]`);
        const lock = !!row("separate_portrait")?.querySelector(".kidbtn.kidoff");
        toggle("morphe_niconico_comments_separate_portrait"); await new Promise(r => setTimeout(r, 900));
        const rows = [...document.querySelectorAll("#list [data-row]")].filter(e => e.offsetParent).map(e => e.dataset.row);
        const at = x => rows.indexOf("morphe_niconico_comments_" + x);
        return { lock, below: ["portrait_display_area", "portrait_font_size", "portrait_travel_duration"].every(x => at(x) > at("separate_portrait")) };
      });
      ok(r.lock, "Separate settings for portrait has no lock pill while its settings are hidden");
      ok(r.below, "the portrait settings are not below Separate settings for portrait");
      await ctx.close();
    },
  },
  {
    name: "disable-choice-last-and-grey",
    report: "Nov 24: SponsorBlock: Disable sat first in Hook / Greetings (last elsewhere) and showed dark green when chosen instead of grey",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); quickSection("sponsorblock"); await new Promise(r => setTimeout(r, 600));
        const bad = [];
        document.querySelectorAll("#list .ctl").forEach(c => { const o = [...c.querySelectorAll(".opt")]; const i = o.findIndex(e => /^disable$/i.test(e.textContent.trim())); if (i >= 0 && i !== o.length - 1) bad.push(c.closest("[data-row]")?.dataset.row); });
        const k = Object.keys(PREF).find(k => /^morphe_sb_.*(hook|greeting|intro)/i.test(k) && entriesFor(k).some(e => /^disable$/i.test(e.label)));
        let grey = null;
        if (k) { const v = entriesFor(k).find(e => /^disable$/i.test(e.label)).value; setPref(k, v); commit(); renderList(); await new Promise(r => setTimeout(r, 300));
          const b = [...document.querySelectorAll(`#list [data-row="${k}"] .opt`)].find(e => /^disable$/i.test(e.textContent.trim()));
          grey = b && b.classList.contains("offw") && !/\(4[34], 9[02], 5[02]\)/.test(getComputedStyle(b).backgroundColor) ? true : getComputedStyle(b).backgroundColor; }
        return { bad, k, grey };
      });
      ok(!r.bad.length, `Disable is not the last choice in: ${r.bad.join(", ")}`);
      ok(r.k && r.grey === true, `a chosen Disable is not grey (${r.k}: ${r.grey})`);
      await ctx.close();
    },
  },
  {
    name: "ryd-and-alert-settings-do-something",
    report: "Nov 25: Estimated likes, Feed thumbnail like position / count / percentage and Connection error alerts did nothing",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_ryd_enabled", true); setPref("morphe_sb_enabled", true); commit();
        const bad = [];
        for (const k of ["morphe_ryd_estimated_like", "morphe_ryd_feed_counts_position", "morphe_ryd_feed_like_count", "morphe_ryd_feed_like_ratio", "morphe_ryd_toast_on_connection_error", "morphe_sb_toast_on_connection_error"]) {
          quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 400));
          if (k === "morphe_ryd_feed_counts_position") { const b = state[k]; setPref(k, "MIDDLE_RIGHT"); afterChange(k, b); } else select(k, "list");
          await new Promise(r => setTimeout(r, 1800));
          const devs = [...document.querySelectorAll("#canvas.show .dev")];
          if (devs.length !== 2 || devs[0].innerHTML === devs[1].innerHTML) bad.push(k);
          select("morphe_ryd_enabled", "list"); await new Promise(r => setTimeout(r, 300));
        }
        return bad;
      });
      ok(!r.length, `no difference drawn for: ${r.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "slider-comparison-follows-slider",
    report: "Nov 25: adjusting the Quick actions top margin slider did not change its animation live; its white and blue lines go",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_quick_actions_top_margin";
        setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 500)); select(k, "list"); await new Promise(r => setTimeout(r, 1200));
        const sl = document.querySelector(`#list input[type="range"][data-set="${k}"]`); if (!sl) return { err: "no slider" };
        for (const v of [6, 10, 14]) { sl.value = v; sl.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 120)); }
        await new Promise(r => setTimeout(r, 200));
        const labels = [...document.querySelectorAll("#canvas .dl7 > span")].map(e => e.textContent.trim());
        const lines = [...document.querySelectorAll("#canvas .sf7, #canvas .sit")].filter(e => e.offsetHeight && e.textContent.trim()).map(e => e.textContent.trim());
        return { labels, lines };
      });
      ok(!r.err, r.err);
      ok(r.labels.includes("14 dp"), `the comparison still shows ${JSON.stringify(r.labels)} after the slider moved to 14`);
      ok(!r.lines.length, `white or blue lines remain: ${JSON.stringify(r.lines)}`);
      await ctx.close();
    },
  },
  {
    name: "comments-stories-as-asked",
    report: "Nov 25: Search comments should find 2 comments and be 10% faster; Comments carousel filter: no blue line, and show it takes carousel pages out",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_hide_comments_carousel", true); commit();
        const go = async (k, ms) => { quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 500)); select(k, "list"); await new Promise(r => setTimeout(r, ms)); };
        await go("morphe_search_comments", 3300);
        const found = document.querySelectorAll("#canvas .dev")[1]?.querySelectorAll(".cl7 .cm7").length;
        const hold = SCN_HOLD.morphe_search_comments;
        await go("morphe_hide_comments_carousel", 400);
        const sit = document.querySelector("#canvas .sit")?.textContent.trim() || "";
        await new Promise(r => setTimeout(r, 1500));
        const moved = [...document.querySelectorAll("#canvas .crt7")].map(t => t.style.transform);
        return { found, hold, sit, moved };
      });
      ok(r.found === 2, `Search comments finds ${r.found} comments, not 2`);
      ok(r.hold <= 3100, `Search comments still runs ${r.hold} ms (was 3400, 10% faster is 3060)`);
      ok(!r.sit, `Comments carousel filter still has the blue line "${r.sit}"`);
      ok(r.moved.length === 2 && r.moved.every(t => /translateX\(-\d/.test(t)), `the carousel never swipes to another page: ${JSON.stringify(r.moved)}`);
      await ctx.close();
    },
  },
  {
    name: "flying-comment-stories-as-asked",
    report: "Nov 25: flying comment stories keep their blue lines, ignore the Display area slider, the portrait sliders do nothing, Separate settings for portrait turns too slowly",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_niconico_comments", true); setPref("morphe_niconico_comments_display_area", 40); commit(); quickSection("danmaku"); await new Promise(r => setTimeout(r, 600));
        const blue = [], area = [], low = [];
        for (const x of ["live_streams", "live_premieres", "ended_premieres", "hide_crowded", "max_length", "pip", "portrait", "separate_portrait", "timed_comments_with_replay"]) {
          const k = "morphe_niconico_comments_" + x; select(k, "list"); await new Promise(r => setTimeout(r, 1200));
          if (document.querySelector("#canvas .sit")?.textContent.trim()) blue.push(x);
          const a = document.querySelector("#canvas .dev .na7"), h = a && a.parentElement.clientHeight ? a.clientHeight / a.parentElement.clientHeight : 1;
          if (Math.abs(h - .4) > .05) area.push(`${x} ${Math.round(h * 100)}%`);
          if (/live|premieres/.test(x)) { const d = document.querySelectorAll("#canvas .dev")[0], t = d.querySelector(".toastin, .toast7"); if (t) { const b = t.getBoundingClientRect(), q = d.getBoundingClientRect(); if ((b.top + b.height / 2 - q.top) / q.height < .65) low.push(x); } }
        }
        const portrait = ["portrait_font_size", "portrait_travel_duration", "portrait_display_area"].filter(x => !SCN["morphe_niconico_comments_" + x]);
        select("morphe_niconico_comments_separate_portrait", "list"); let turnMs = 0;
        for (let i = 0; i < 40 && !turnMs; i++) { await new Promise(r => setTimeout(r, 60)); for (const d of document.querySelectorAll("#canvas .dev")) for (const a of d.getAnimations()) if (a.id === "turn") turnMs = a.effect.getTiming().duration; }
        return { blue, area, low, portrait, turnMs };
      });
      ok(!r.blue.length, `blue lines remain on: ${r.blue.join(", ")}`);
      ok(!r.area.length, `comments ignore Display area 40%: ${r.area.join(", ")}`);
      ok(!r.low.length, `the message sits too high on: ${r.low.join(", ")}`);
      ok(!r.portrait.length, `no animation for: ${r.portrait.join(", ")}`);
      ok(r.turnMs && r.turnMs <= 400, `Separate settings for portrait turns in ${r.turnMs} ms (500 before, 20% faster is 400)`);
      await ctx.close();
    },
  },
  {
    name: "ryd-stories-no-lines-no-stray-flash",
    report: "Nov 25: Estimated likes and the feed like stories had white and blue sentences; selecting Feed thumbnail like count / percentage / position flashed the dislike count in the preview",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_ryd_enabled", true); commit();
        const lines = [], flash = [];
        for (const k of ["morphe_ryd_estimated_like", "morphe_ryd_feed_like_count", "morphe_ryd_feed_like_ratio", "morphe_ryd_feed_counts_position"]) {
          quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 400)); select(k, "list"); await new Promise(r => setTimeout(r, 250));
          if (k !== "morphe_ryd_estimated_like" && document.querySelector('#stage .flash[data-k="morphe_ryd_enabled"], #stage [data-k="morphe_ryd_enabled"] .flash')) flash.push(k);
          await new Promise(r => setTimeout(r, 1600));
          const t = [...document.querySelectorAll("#canvas .sit, #canvas .sf7")].filter(e => e.offsetHeight && e.textContent.trim()).map(e => e.textContent.trim());
          if (t.length) lines.push(`${k}: ${t.join(" / ")}`);
        }
        return { lines, flash };
      });
      ok(!r.lines.length, `stories still have sentences: ${r.lines.join("; ")}`);
      ok(!r.flash.length, `selecting these flashes the dislike count: ${r.flash.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "margin-slider-glides-from-example",
    report: "Nov 25: dragging Quick actions top margin from 0 cut from the 24 dp example to the new value (the animation clipped at the start)",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_quick_actions_top_margin";
      await p.evaluate(async k => { setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 500)); select(k, "list"); await new Promise(r => setTimeout(r, 2000)); }, k);
      const gap = () => p.evaluate(() => document.querySelectorAll("#canvas .gap7")[1]?.getBoundingClientRect().height ?? -1);
      const g0 = await gap();
      await p.evaluate(k => { const t = document.querySelector(`#list input[type=range][data-set="${k}"]`); t.value = 4; t.dispatchEvent(new Event("input", { bubbles: true })); }, k);
      // sampled through the glide (a busy machine may show its first frame late): some frame lies between
      const seen = []; for (let i = 0; i < 12; i++) { await p.waitForTimeout(25); seen.push(await gap()); }
      await p.waitForTimeout(300); const end = await gap(), mid = seen.find(v => v > end + 1 && v < g0 - 1);
      ok(g0 > end + 3, `the example side doesn't start wider than 4 dp (${g0} vs ${end})`);
      ok(mid !== undefined, `the first slider step cuts instead of gliding: ${g0} → ${seen.map(v => v.toFixed(1)).join(" ")} → ${end}`);
      await ctx.close();
    },
  },
  {
    name: "button-families-in-two-columns",
    report: "Nov 25: Fullscreen's Action bar sub-settings: titled Action bar buttons, the word button dropped from each, title and toggle two to a line",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); quickSection("fullscreen"); await new Promise(r => setTimeout(r, 900));
        const par = document.querySelector('#list [data-row="morphe_hide_quick_actions"] .ttl')?.textContent.trim();
        const kin = document.querySelector('#list [data-kids-of="morphe_hide_quick_actions"] .kin');
        const rows = kin ? [...kin.querySelectorAll(":scope > .row:not(.hide)")] : [];
        const titles = rows.map(x => x.querySelector(".ttl").textContent.trim());
        const tops = rows.slice(0, 2).map(x => Math.round(x.getBoundingClientRect().top)), lefts = rows.slice(0, 2).map(x => Math.round(x.getBoundingClientRect().left));
        return { par, duo: !!kin?.classList.contains("duo2"), titles, tops, lefts };
      });
      ok(/^Action bar buttons/.test(r.par || ""), `the parent reads "${r.par}"`);
      ok(r.duo && r.tops[0] === r.tops[1] && r.lefts[1] > r.lefts[0], `sub-settings aren't two to a line: ${JSON.stringify(r)}`);
      ok(r.titles.length > 4 && r.titles.every(t => !/button/i.test(t)) && r.titles.includes("Live chat"), `titles: ${r.titles.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "carousel-filter-names-as-toggles",
    report: "Nov 25: Comments carousel filter asked to type names; every name Morphe lists is a toggle now, the value stays Morphe's newline list",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_hide_comments_carousel_filter_strings";
      await p.evaluate(async k => { setPicker(false); setPref("morphe_hide_comments_carousel", true); setPref(k, "my own"); commit(); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 900)); }, k);
      const names = await p.evaluate(k => [...document.querySelectorAll(`#list [data-lst="${k}"] [data-lch]`)].map(x => x.dataset.lch), k);
      const typing = await p.evaluate(k => !!document.querySelector(`#list [data-lin="${k}"]`), k);
      ok(!typing, "the card still has a field to type into");
      ok(["Ask", "Community", "Hype", "Listen", "my own"].every(n => names.includes(n)), `toggles: ${names.join(", ")}`);
      if (names.includes("Hype")) { await p.locator(`#list [data-lst="${k}"] [data-lch="Hype"]`).click(); await p.waitForTimeout(400); }
      const v = await p.evaluate(k => V(k), k);
      ok(v === "Hype\nmy own", `after Hide on Hype the value is ${JSON.stringify(v)}`);
      await ctx.close();
    },
  },
  {
    name: "area-boxes-group-by-location",
    report: "Nov 25: Player → Controls had 19 button cards; split by area (Top, Middle, Bottom) with the plain switches boxed two to a line, cards with sub-settings after their area's box, the same for Shorts, Comments, Player menu, Description, Channel, Seekbar",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false);
        const bad = [], out = {};
        // every key in the tables is one of Morphe's (a typo or a renamed key would silently drop out)
        for (const [tab, spec] of Object.entries(AREAS)) for (const [, ks] of spec) ks.forEach(x => { if (!PREF["morphe_" + x]) bad.push(`${tab}: morphe_${x} is not in Morphe's settings`); });
        for (const tab of Object.keys(AREAS)) {
          quickSection(tab); renderList(); await new Promise(r => setTimeout(r, 500));
          const m = MEMBERS[tab], want = [...m.live, ...m.misc].filter(k => !PARENT_OF[k]);
          const seen = [...document.querySelectorAll("#list .row[data-row]")].filter(r => !r.closest(".kids")).map(r => r.dataset.row);
          want.forEach(k => { const n = seen.filter(x => x === k).length; if (n !== 1) bad.push(`${tab}: ${k} is listed ${n} times`); });
          const boxes = [...document.querySelectorAll("#list .shared[data-area]")];
          boxes.forEach(b => {
            const spec = AREAS[tab].find(([n]) => n === b.dataset.area);
            [...b.querySelectorAll(":scope > .kin > .row")].forEach(r => {
              const k = r.dataset.row;
              if (!spec || !spec[1].includes(k.replace(/^morphe_/, ""))) bad.push(`${tab}: ${k} is in ${b.dataset.area} but not in its table`);
              if (PREF[k].type !== "boolean" || KIDS[k]) bad.push(`${tab}: ${k} (not a plain switch) is in a box`);
              const sum = r.querySelector(".sum"); if (sum && sum.offsetHeight) bad.push(`${tab}: ${k} shows its description in a box`);
              if (/\bbutton$/i.test(r.querySelector(".ttl").textContent.trim())) bad.push(`${tab}: ${k} still says button`);
            });
          });
          out[tab] = boxes.map(b => b.dataset.area);
        }
        // Player: the three areas in order, a card with sub-settings right after its area's box
        quickSection("player"); renderList(); await new Promise(r => setTimeout(r, 500));
        const seq = [...document.querySelectorAll("#list .shared[data-area], #list .unit")].map(e => e.dataset.area || e.querySelector(".row").dataset.row);
        return { bad, out, seq, cast: document.querySelector('#list [data-area="Top area"] [data-row="morphe_hide_cast_button"] .ttl')?.textContent.trim() };
      });
      ok(!r.bad.length, r.bad.slice(0, 8).join("; "));
      ok(JSON.stringify(r.out.player) === '["Top area","Middle area","Bottom area"]', `Player boxes: ${r.out.player}`);
      ok(r.cast === "Cast", `Cast button reads "${r.cast}" in the Top area box`);
      const at = x => r.seq.indexOf(x);
      // (Nov 25, 12:49: Player controls background comes after the three area boxes)
      ok(at("Middle area") < at("Bottom area") && at("Bottom area") < at("morphe_copy_video_link_button") && at("Bottom area") < at("morphe_hide_player_control_buttons_background"), `order: ${r.seq.join(", ")}`);
      ok(r.out.shorts.includes("Right side") && r.out.comments.includes("Comment box") && r.out.seekbar.includes("Haptics"), JSON.stringify(r.out));
      ok(!errors.length, errors.join("; "));
      await ctx.close();
    },
  },
  {
    name: "area-box-rows-still-work",
    report: "Nov 25: the area boxes must not break what a card does: its toggle, the preview tap that selects it, the hidden part's collapse, Morphe's value",
    async run() {
      const { p, ctx, errors } = await open();
      await p.evaluate(async () => { setPicker(false); quickSection("player"); renderList(); await new Promise(r => setTimeout(r, 600)); });
      // the Hide half of Cast's toggle, in the Top area box
      await p.locator('#list [data-area="Top area"] [data-row="morphe_hide_cast_button"] .lt7 > span').first().click(); await p.waitForTimeout(500);
      const v1 = await p.evaluate(() => ({ v: V("morphe_hide_cast_button"), shown: shown("morphe_hide_cast_button") }));
      ok(v1.v === true && v1.shown === false, `Hide on Cast in its box: ${JSON.stringify(v1)}`);
      // tapping Captions in the preview selects its row inside the box
      await p.evaluate(() => { const e = document.querySelector('#stage [data-k="morphe_hide_captions_button"]'); e.scrollIntoView({ block: "center" }); });
      await p.locator('#stage [data-k="morphe_hide_captions_button"]').first().click(); await p.waitForTimeout(700);
      const sel = await p.evaluate(() => ({ selected, rowSel: !!document.querySelector('#list [data-area="Top area"] [data-row="morphe_hide_captions_button"].sel') }));
      ok(sel.selected === "morphe_hide_captions_button" && sel.rowSel, `preview tap: ${JSON.stringify(sel)}`);
      // the switches design: the box's switch flips Morphe's boolean
      await p.evaluate(async () => { design = "toggles"; renderBar(); renderList(); await new Promise(r => setTimeout(r, 400)); });
      await p.locator('#list [data-area="Bottom area"] [data-sw="morphe_mute_video_button"]').click(); await p.waitForTimeout(500);
      const v2 = await p.evaluate(() => V("morphe_mute_video_button"));
      ok(v2 === true, `Mute's switch in the Bottom area box: ${v2}`);
      ok(!errors.length, errors.join("; "));
      await ctx.close();
    },
  },
  {
    name: "long-toggle-titles-fade-and-slide",
    report: "Nov 25: Comments carousel filter cut \"Community\" beside its toggle; a title that doesn't fit fades out with an ellipsis, and pressing its toggle slides it right to left",
    async run() {
      const { p, ctx } = await open("index.html", { viewport: { width: 290, height: 740 }, touch: true });
      const k = "morphe_hide_comments_carousel_filter_strings";
      // (packCols, Nov 30, now gives Community its room: columns kept equal here so the name is still too long)
      await p.evaluate(async k => { packCols = () => {}; setPicker(false); setPref("morphe_hide_comments_carousel", true); commit(); quickSection(sectionOf(k)); renderList(); await new Promise(r => setTimeout(r, 900)); document.querySelector(`#list [data-lst="${k}"]`).scrollIntoView({ block: "center" }); await new Promise(r => setTimeout(r, 300)); }, k);
      const name = `#list [data-lst="${k}"] .lchc:has([data-lch="Community"]) .lchn`;
      const st = await p.evaluate(sel => { const e = document.querySelector(sel); return e && { ovf: e.classList.contains("ovf"), over: e.scrollWidth - e.clientWidth }; }, name);
      ok(st && st.over > 1 && st.ovf, `Community at 290 px: ${JSON.stringify(st)}`);
      await p.evaluate(sel => { window.__slid = []; const o = Element.prototype.animate; Element.prototype.animate = function (k, t) { if (Array.isArray(k) && k.some(f => "textIndent" in f)) window.__slid.push(this.textContent); return o.call(this, k, t); }; }, name);
      await p.locator(`#list [data-lst="${k}"] .lchc:has([data-lch="Community"]) [data-lch]`).tap(); await p.waitForTimeout(600); // a real touch, scrolled into view
      const slid = await p.evaluate(() => window.__slid);
      ok(slid.includes("Community"), `pressing its toggle doesn't slide the title (slid: ${slid.join(", ")})`);
      await ctx.close();
    },
  },
  {
    name: "estimated-likes-label-has-room",
    report: "Nov 25: Estimated likes: \"Hidden by owner\" was clipped",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_ryd_enabled", true); commit(); quickSection(sectionOf("morphe_ryd_estimated_like")); await new Promise(r => setTimeout(r, 500));
        select("morphe_ryd_estimated_like", "list"); await new Promise(r => setTimeout(r, 1500));
        return [...document.querySelectorAll("#canvas .lkc7")].map(l => l.closest('div[style*="background:#272727"]')).map(pl => {
          let c = pl.parentElement; while (c && getComputedStyle(c).overflow === "visible") c = c.parentElement;
          const a = pl.getBoundingClientRect(), z = c.getBoundingClientRect(), l = pl.querySelector(".lkc7"), sp = l.parentElement.parentElement.getBoundingClientRect(), lr = l.getBoundingClientRect();
          return { text: l.textContent, room: z.right - a.right, gap: sp.right - lr.right, shrinks: [...pl.children].some(x => getComputedStyle(x).flexShrink !== "0") };
        });
      });
      ok(r.length === 2, `like pills: ${JSON.stringify(r)}`);
      // nothing in the pill may shrink (a squeezed label ran into the divider), and the pill fits with room to spare
      r.forEach(x => ok(x.room >= 8 && x.gap >= 3 && !x.shrinks, `"${x.text}" has no room: ${JSON.stringify(x)}`));
      await ctx.close();
    },
  },
  {
    name: "feed-like-position-flashes-only-the-badge",
    report: "Nov 25: changing Feed thumbnail like position flashed the duration, the title and the views badge",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_ryd_feed_counts_position";
      const r = await p.evaluate(async k => {
        setPicker(false); setPref("morphe_ryd_enabled", true); commit(); quickSection(sectionOf(k)); renderList(); await new Promise(r => setTimeout(r, 500));
        select(k, "list"); await new Promise(r => setTimeout(r, 1800));
        const before = V(k); setPref(k, "MIDDLE_RIGHT"); commit(); playScenario(k, before); await new Promise(r => setTimeout(r, 900));
        const hit = new Set();
        for (const a of document.getAnimations()) { const t = a.effect?.target; if (!t || !t.closest || !t.closest("#canvas")) continue; if (a.effect.getKeyframes().some(f => "boxShadow" in f && "scale" in f)) hit.add(t); }
        return [...hit].filter(t => !t.closest(".fb7")).map(t => (t.textContent || t.className.baseVal || t.tagName).trim().slice(0, 20));
      }, k);
      ok(!r.length, `unrelated parts flash: ${r.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "every-popup-grows-from-its-button",
    report: "Nov 25: the Reset dialog's popup grows out of its button; the screen menu and the preview's tray of buttons that are off did not",
    async run() {
      const { p, ctx } = await open();
      const centre = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, sel);
      const pill = await centre("#secPill");
      // the first frame, measured in the same task as the tap (a busy machine let the spring run on before a later read)
      const tapNow = (btn, sel) => p.evaluate(([btn, sel]) => { const b = document.querySelector(btn); b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); b.click(); const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, [btn, sel]);
      const m0 = await tapNow("#secPill", "#picker"); await p.waitForTimeout(500); const m1 = await centre("#picker");
      ok(m0 && Math.hypot(m0.x - pill.x, m0.y - pill.y) < 60 && m0.w < m1.w * .5, `the screen menu doesn't start at its button: ${JSON.stringify({ pill, m0, m1 })}`);
      await p.evaluate(() => setPicker(false)); await p.waitForTimeout(400);
      await p.evaluate(async () => { quickSection("player"); await new Promise(r => setTimeout(r, 600)); });
      const tp = await centre("#stage [data-tray]");
      const t0 = await tapNow("#stage [data-tray]", "#stage .tray"); await p.waitForTimeout(500); const t1 = await centre("#stage .tray");
      ok(t0 && Math.hypot(t0.x - tp.x, t0.y - tp.y) < 60 && t0.w < t1.w * .6, `the tray doesn't start at its pill: ${JSON.stringify({ tp, t0, t1 })}`);
      await p.click("#stage [data-tray]"); await p.waitForTimeout(80);
      const c0 = await centre("#stage .tray");
      ok(c0 && c0.w < t1.w, `the tray doesn't shrink back into its pill: ${JSON.stringify(c0)}`);
      await ctx.close();
    },
  },
  {
    name: "tab-fill-passes-over-pressed-tab",
    report: "Nov 25 (phone): the tapped tab's grey was drawn over the moving white fill until it landed",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(async () => { setPicker(false); quickSection("player"); await new Promise(r => setTimeout(r, 700)); });
      const tab = '#tabs .tab7[data-tab="flyout"]';
      await p.evaluate(sel => document.querySelector(sel).scrollIntoView({ inline: "center" }), tab); await p.waitForTimeout(400);
      const b = await p.locator(tab).boundingBox();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(250); await p.mouse.up();
      await p.waitForTimeout(40);
      // a phone keeps the press (:active scale, glass brightness) on the tab for a moment after the tap, while
      // the fill already moves; here the press is put back by hand, as the phone has it
      const r = await p.evaluate(sel => { const t = document.querySelector(sel); t.style.transform = "scale(.96)"; t.style.filter = "brightness(1.18)"; const cs = getComputedStyle(t); return { gliding: t.parentElement.classList.contains("gliding"), transform: cs.transform, filter: cs.filter }; }, tab);
      ok(r.gliding, `no glide ran: ${JSON.stringify(r)}`);
      ok(r.transform === "none" && (r.filter === "none" || !r.filter), `the tapped tab paints over the fill: ${JSON.stringify(r)}`);
      await ctx.close();
    },
  },
  {
    name: "flash-glow-never-clipped",
    report: "Nov 25: hiding and showing a Navigation bar button began with a green glow cut off at its top and bottom",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(async () => { setPicker(false); quickSection("nav"); await new Promise(r => setTimeout(r, 700)); });
      for (const k of ["morphe_hide_home_button", "morphe_hide_subscriptions_button"]) {
        await p.locator(`#list [data-row="${k}"]`).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
        // switch the setting and read the first frames of the flash: every flashing part's glow (2 px around it)
        // must fit in the boxes that clip it, or be drawn on the ring layer instead
        await p.evaluate(() => {
          window.__glow = [];
          const tick = n => {
            const layer = $("ringLayer");
            for (const e of document.querySelectorAll("#stage .c.flash:not(.flat)")) {
              const q = e.getBoundingClientRect(); if (q.width < 2 || q.height < 2) continue;
              let t = -1e9, b = 1e9, l = -1e9, rr = 1e9;
              for (let a = e; a && a !== $("stage").parentElement; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const c = a.getBoundingClientRect(); t = Math.max(t, c.top); b = Math.min(b, c.bottom); l = Math.max(l, c.left); rr = Math.min(rr, c.right); } }
              const cut = q.top - 2 < t - .5 || q.bottom + 2 > b + .5 || q.left - 2 < l - .5 || q.right + 2 > rr + .5;
              const own = getComputedStyle(e, "::after").display !== "none";
              __glow.push({ n, k: e.dataset.k, cut, own, layer: !!layer.querySelector("i.flash") });
            }
            if (n < 30) requestAnimationFrame(() => tick(n + 1));
          };
          requestAnimationFrame(() => tick(0));
        });
        await p.locator(`#list [data-row="${k}"] .lt7, #list [data-row="${k}"] .sw`).first().click();
        await p.waitForTimeout(700);
        const seen = await p.evaluate(() => __glow);
        const r = seen.filter(g => g.cut && (g.own || !g.layer)).map(g => `frame ${g.n} ${g.k}: ${g.own ? "own glow cut off" : "no glow on the ring layer"}`);
        ok(seen.length, `${k}: no flash seen`);
        ok(!r.length, `${k}: ${r.join("; ")}`);
        await p.waitForTimeout(700);
      }
      await ctx.close();
    },
  },
  {
    name: "caret-hidden-under-preview",
    report: "Nov 25: with the cursor in a text field, scrolling it up under the preview drew the blinking cursor over the preview",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(async () => { setPicker(false); quickSection("nav"); await new Promise(r => setTimeout(r, 700)); });
      // a text field in the list: focus it in view, then scroll it up under the pinned preview
      const r = await p.evaluate(async () => {
        const f = [...document.querySelectorAll("#list input[type=text], #list input:not([type]), #list input[type=number], #list textarea")].find(x => x.offsetParent);
        if (!f) return { none: true };
        const sc = $("scroller"); f.scrollIntoView({ block: "end" }); await new Promise(r => setTimeout(r, 200)); f.focus({ preventScroll: true });
        await new Promise(r => setTimeout(r, 100));
        const shown = getComputedStyle(f).caretColor;
        const st = $("stick").getBoundingClientRect(), fr = f.getBoundingClientRect();
        sc.scrollTop += fr.top - st.bottom + 30; // the field's top now under the preview
        sc.dispatchEvent(new Event("scroll")); await new Promise(r => setTimeout(r, 100));
        const under = f.getBoundingClientRect().top < $("stick").getBoundingClientRect().bottom;
        return { shown, under, hidden: getComputedStyle(f).caretColor };
      });
      ok(!r.none, "no text field on the Navigation screen");
      ok(r.under, `the field didn't reach the preview: ${JSON.stringify(r)}`);
      ok(r.shown !== "rgba(0, 0, 0, 0)" && r.hidden === "rgba(0, 0, 0, 0)", `the caret stays drawn under the preview: ${JSON.stringify(r)}`);
      await ctx.close();
    },
  },
  {
    name: "buttons-without-labels-in-preview",
    report: "Nov 25: Navigation buttons without labels did nothing in the preview, with or without the Glass navigation bar",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(async () => { setPicker(false); quickSection("nav"); await new Promise(r => setTimeout(r, 700)); });
      const tap = async k => { const t = p.locator(`#list [data-row="${k}"] .lt7, #list [data-row="${k}"] .sw`).first(); await t.scrollIntoViewIfNeeded(); await t.click(); await p.waitForTimeout(700); };
      const labels = () => p.evaluate(() => [...document.querySelectorAll('#stage .navbar [data-k="morphe_hide_navigation_button_labels"]')].filter(e => e.offsetHeight).length);
      const K = "morphe_disable_icon_only_navigation_buttons", G = "morphe_navigation_bar_glass";
      const steps = [];
      steps.push(["start", await labels()]);
      await tap(K); steps.push(["icon only", await labels()]);
      await tap(G); steps.push(["icon only, glass", await labels()]);
      await tap(K); steps.push(["labels, glass", await labels()]);
      await tap(K); steps.push(["icon only, glass again", await labels()]);
      await tap(G); steps.push(["icon only, glass off", await labels()]);
      await tap(K); steps.push(["labels, glass off", await labels()]);
      const want = [true, false, false, true, false, false, true];
      ok(steps.every(([, n], i) => (n > 0) === want[i]), `labels drawn: ${JSON.stringify(steps)}`);
      await ctx.close();
    },
  },
  {
    name: "tour-steps-one-by-one",
    report: "Nov 25: the animation tour reset to random numbers and didn't cycle through the animations in order",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { setPicker(false); document.getElementById("devTourBtn").click(); });
      const seen = [];
      for (let n = 0; n < 24; n++) {
        await p.click("#devTour .dt-go[data-d=\"1\"]"); await p.waitForTimeout(n % 3 ? 150 : 900); // quick taps and settled ones
        seen.push(await p.evaluate(() => document.querySelector("#devTour .dt-n").textContent.split(" / ")[0] | 0));
      }
      ok(seen.every((x, i) => x === i + 1), `tour numbers: ${seen.join(",")}`);
      await ctx.close();
    },
  },
  {
    name: "value-wheel-turns-and-types",
    report: "Nov 25: number settings (Glass navigation bar size) get a turning wheel; a tap on its middle opens a field on top of the keyboard and the top bar hides so the preview stays in view",
    async run() {
      const { p, ctx } = await open();
      const K = "morphe_navigation_bar_glass_height";
      await p.evaluate(async () => { setPicker(false); quickSection("nav"); setPref("morphe_navigation_bar_glass", true); renderAll(); await new Promise(r => setTimeout(r, 700)); });
      const w = p.locator(`#list .wheel[data-wheel="${K}"]`); ok(await w.count(), "no wheel for Glass navigation bar size");
      // in the free part of the screen, below the pinned preview
      await p.evaluate(k => { const el = document.querySelector(`#list .wheel[data-wheel="${k}"]`), sc = $("scroller"); sc.scrollTop += el.getBoundingClientRect().bottom - innerHeight + 120; }, K); await p.waitForTimeout(400);
      const bb = await w.boundingBox(), y = bb.y + bb.height / 2, v0 = await p.evaluate(k => state[k], K);
      // an upward drag (the mouse here; a finger on the phone) turns it to larger values (Nov 25 14:35: upright)
      const x = bb.x + bb.width / 2; let yy = bb.y + bb.height * .8; await p.mouse.move(x, yy); await p.mouse.down();
      for (let i = 0; i < 6; i++) { yy -= 6; await p.mouse.move(x, yy); await p.waitForTimeout(16); }
      await p.mouse.up(); await p.waitForTimeout(1200);
      const v1 = await p.evaluate(k => state[k], K);
      ok(v1 > v0, `dragging the wheel up didn't raise the value: ${v0} -> ${v1}`);
      const bb2 = await w.boundingBox(); // (the top bar may have moved the list meanwhile)
      await p.mouse.click(bb2.x + bb2.width / 2, bb2.y + bb2.height / 2); await p.waitForTimeout(600);
      const r = await p.evaluate(() => ({ pill: !!document.querySelector(".vpill"), focus: document.activeElement.className, bar: $("app").classList.contains("barhidden") }));
      ok(r.pill && r.focus === "vpin" && r.bar, `tapping the middle value: ${JSON.stringify(r)}`);
      await p.keyboard.press("Control+A"); await p.keyboard.type("120"); await p.waitForTimeout(150);
      const live = await p.evaluate(k => state[k], K);
      await p.keyboard.press("Enter"); await p.waitForTimeout(500);
      const end = await p.evaluate(k => ({ v: state[k], pill: !!document.querySelector(".vpill"), pos: document.querySelector(`.wheel[data-wheel="${k}"]`).dataset.pos }), K);
      ok(live === 120 && end.v === 120 && !end.pill, `typing 120: live ${live}, after Enter ${JSON.stringify(end)}`);
      await ctx.close();
    },
  },
  {
    name: "value-wheel-upright-beside-the-title",
    report: "Nov 25 (14:35): the value wheel made every number setting's card taller; it should stand upright at the right side, almost the card's height, and turn slower for a smaller range (0-50 half as fast as 0-100)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); quickSection("nav"); setPref("morphe_navigation_bar_glass", true); renderAll(); await new Promise(r => setTimeout(r, 700));
        const out = [];
        for (const w of document.querySelectorAll("#list .wheel")) {
          const row = w.closest(".row"), ttl = row.querySelector(".ttl"), ctl = w.closest(".ctl");
          const h = row.offsetHeight; ctl.style.display = "none"; const bare = row.offsetHeight; ctl.style.display = "";
          const wb = w.getBoundingClientRect(), tb = ttl.getBoundingClientRect();
          out.push({ k: w.dataset.wheel, beside: wb.left >= tb.right - 1 && wb.top < tb.bottom, taller: h - bare, fill: +(wb.height / h).toFixed(2), upright: wb.height > wb.width });
        }
        return { out, ratio: wheelPx({ n: 50 }) / wheelPx({ n: 100 }) };
      });
      ok(r.out.length >= 2, `no wheels in Navigation: ${JSON.stringify(r)}`);
      for (const w of r.out) ok(w.beside && w.upright && w.taller <= 1 && w.fill >= .7, `${w.k}: ${JSON.stringify(w)}`);
      ok(Math.abs(r.ratio - 2) < .01, `a 0-50 wheel isn't half as fast as a 0-100 one (${r.ratio})`);
      await ctx.close();
    },
  },
  {
    name: "disable-new-design-pill-fits",
    report: "Nov 25 (14:35): the 'Disable new design' pill in the main menu had empty space at its right side; it should be a slightly faded red",
    async run() {
      for (const th of ["yt", "glass"]) {
        const { p, ctx } = await open("app/index.html");
        const r = await p.evaluate(async th => {
          theme = th; applyTheme(); setPicker(true); await new Promise(r => setTimeout(r, 500));
          const b = document.querySelector("[data-editor-off]"), bb = b.getBoundingClientRect(), cs = getComputedStyle(b);
          const words = [...b.querySelectorAll(".ofl")].map(s => { const rg = document.createRange(); rg.selectNodeContents(s); return rg.getBoundingClientRect().right; });
          const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(cs.color);
          return { gap: Math.round(bb.right - Math.max(...words) - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth)), rgb: m ? m.slice(1).map(Number) : null };
        }, th);
        ok(r.gap <= 2, `${th}: ${r.gap}px of empty space at the pill's right`);
        ok(r.rgb && r.rgb[0] > r.rgb[1] + 40 && r.rgb[0] > r.rgb[2] + 40, `${th}: the pill isn't red: ${r.rgb}`);
        await ctx.close();
      }
    },
  },
  {
    name: "menu-settings-design-rows-nov30",
    report: "Nov 30 (10:26): Disable new design to the top bar as one line 'Disable redesign'; Group screens into tabs without its description and with the Off/On toggle; UI design and Settings design alike and together; the Settings design sample opens with the change, growing from the toggle, not after a delay; Miscellaneous not set apart under 'No preview · standard settings'; card titles 20% larger",
    async run() {
      for (const page of ["app/index.html", "index.html"]) {
        const { p, ctx } = await open(page);
        const r = await p.evaluate(async () => {
          const W = ms => new Promise(r => setTimeout(r, ms)), out = {};
          setPicker(true); await W(700);
          const off = document.querySelector("#barOff"), bk = $("btnBack");
          const shown = [...document.querySelector(".appbar").children].filter(x => x.offsetWidth);
          out.offNext = shown[shown.indexOf(bk) + 1] === off;
          out.offText = off ? off.textContent.trim() : "";
          out.offLines = off ? (() => { const rg = document.createRange(); rg.selectNodeContents(off.querySelector(".ofl")); return rg.getClientRects().length; })() : 0;
          out.offInMenu = !!document.querySelector("#pickGrid [data-editor-off]");
          const bar = document.querySelector(".appbar").getBoundingClientRect();
          out.barFits = shown.every(x => { const q = x.getBoundingClientRect(); return q.right <= bar.right + 1 && q.left >= bar.left - 1; });
          out.rows = [...document.querySelectorAll("#pickGrid .themerow .tt")].map(t => t.firstChild.textContent.trim());
          const tog = document.querySelector("#pickGrid [data-group-toggle]");
          out.togDesc = !!tog.querySelector("small"); out.togLt7 = !!tog.querySelector(".lt7") && !tog.querySelector(".sw");
          const ui = document.querySelector("#pickGrid [data-ui]").closest(".themerow"), de = document.querySelector("#pickGrid [data-design]").closest(".themerow");
          out.sameLook = ui.className === de.className && ui.nextElementSibling === de;
          const tx = parseFloat(getComputedStyle($("app")).getPropertyValue("--tx")) || 1;
          out.gct = parseFloat(getComputedStyle(document.querySelector("#pickGrid .gc-t")).fontSize) / tx;
          // the sample: open in the same click, growing out of the picked option
          const cur = design, pick = LIST_DESIGNS.map(d => d[0]).find(d => d !== cur);
          const b = document.querySelector(`#pickGrid [data-design="${pick}"]`), br = b.getBoundingClientRect();
          b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: br.x + 5, clientY: br.y + 5 })); b.click();
          out.dlgNow = $("dlg").classList.contains("open");
          await W(40); const q = $("dlgBox").getBoundingClientRect();
          out.fromBtn = Math.abs((q.top + q.bottom) / 2 - (br.top + br.bottom) / 2) < 140;
          await W(900); closeDialog && closeDialog(); await W(500);
          // ungrouped: every screen in one grid, no "No preview" heading
          if (tog.getAttribute("aria-checked") === "true") document.querySelector("#pickGrid [data-group-toggle]").click(); await W(700);
          out.plain = !!document.querySelector("#pickGrid .plaincard") || /No preview/.test($("pickGrid").textContent);
          out.misc = [...document.querySelectorAll("#pickGrid .pg.pvis > .pick .pt")].some(t => /Miscellaneous/.test(t.textContent));
          out.pt = parseFloat(getComputedStyle(document.querySelector("#pickGrid .pick .pt")).fontSize) / tx;
          out.ptWant = document.documentElement.classList.contains("inapp") ? 17.4 : 16.8;
          return out;
        });
        ok(r.offNext && r.offText === "Disable redesign" && r.offLines === 1 && !r.offInMenu, `${page}: Disable redesign isn't one line right of the back arrow (${JSON.stringify([r.offNext, r.offText, r.offLines, r.offInMenu])})`);
        ok(r.barFits, `${page}: the menu's top bar runs past the phone`);
        ok(JSON.stringify(r.rows) === JSON.stringify(["UI design", "Settings design", "Group screens into tabs"]), `${page}: rows ${r.rows}`);
        ok(!r.togDesc && r.togLt7, `${page}: Group screens into tabs has a description or not the Off/On toggle`);
        ok(r.sameLook, `${page}: UI design and Settings design aren't alike and together`);
        ok(Math.abs(r.gct - 18) < .2, `${page}: group card title ${r.gct}px, not 18px`);
        ok(r.dlgNow && r.fromBtn, `${page}: the Settings design sample didn't open at once from the toggle (${r.dlgNow}, ${r.fromBtn})`);
        ok(!r.plain && r.misc, `${page}: Miscellaneous set apart under a "No preview" heading`);
        ok(Math.abs(r.pt - r.ptWant) < .2, `${page}: screen card title ${r.pt}px, not ${r.ptWant}px`);
        await ctx.close();
      }
    },
  },
  {
    name: "menu-fits-and-orders-nov30-1216",
    report: "Nov 30 (12:16): 'Seekbar & Gestures' cut in the grouped menu (now Seekbar&Gestures, tab lines the largest size that fits); the menu must fit one page with no scrolling on common phone sizes; Settings design toggle not the size of UI design; Group screens into tabs toggle 1.5x longer; ungrouped menu not in Morphe's order (Miscellaneous first); Miscellaneous split over two lines in App view; the top bar's screen icon sat in a round pill that looked pressable",
    async run() {
      // common phone screens (CSS px): small, 6.1-6.7 inch, large
      for (const [w, h] of [[360, 640], [360, 740], [393, 852], [412, 896], [412, 915], [430, 932], [480, 1040]]) {
        const { p, ctx } = await open("app/index.html", { viewport: { width: w, height: h } });
        await p.evaluate(() => { grouped = true; renderBar(); }); await sleep(500);
        const r = await p.evaluate(() => {
          const pk = $("picker"), pr = pk.getBoundingClientRect();
          const els = [...document.querySelectorAll("#pickGrid .gc-t, #pickGrid .gc-tabs span, #pickGrid .themerow .tt, #pickGrid .seg3 button")].filter(e => e.offsetWidth);
          return { over: pk.scrollHeight - pk.clientHeight, cut: els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()),
            below: els.filter(e => e.getBoundingClientRect().bottom > pr.bottom + 1).map(e => e.textContent.trim()),
            seek: [...document.querySelectorAll("#pickGrid .gc-tabs span")].some(e => e.textContent.trim() === "Seekbar&Gestures") };
        });
        ok(r.over <= 1, `${w}x${h}: the menu scrolls by ${r.over}px`);
        ok(!r.cut.length && !r.below.length, `${w}x${h}: cut or below the screen: ${r.cut.concat(r.below)}`);
        ok(r.seek, `${w}x${h}: no Seekbar&Gestures tab line`);
        await ctx.close();
      }
      for (const page of ["app/index.html", "index.html"]) {
        const { p, ctx } = await open(page);
        const r = await p.evaluate(async () => {
          const W = ms => new Promise(r => setTimeout(r, ms)), out = {};
          setPicker(true); await W(700);
          const seg = [...document.querySelectorAll("#pickGrid .themerow.uirow .seg3")].map(e => [e.offsetWidth, e.offsetHeight]);
          out.seg = seg; out.segSame = seg.length === 2 && Math.abs(seg[0][0] - seg[1][0]) <= 1 && Math.abs(seg[0][1] - seg[1][1]) <= 1;
          const lt = document.querySelector("#pickGrid [data-group-toggle] .lt7"); out.lt7 = lt ? lt.offsetWidth : 0;
          const tog = document.querySelector("#pickGrid [data-group-toggle]");
          if (tog.getAttribute("aria-checked") === "true") tog.click(); await W(700);
          out.order = [...document.querySelectorAll("#pickGrid .pg.pvis > .pick")].map(b => b.dataset.sec);
          // no word broken over two lines (two words on two lines are fine)
          out.split = [];
          document.querySelectorAll("#pickGrid .pick .pt, #pickGrid .themerow .tt").forEach(t => {
            const tn = [...t.childNodes].find(n => n.nodeType === 3); if (!tn) return;
            const re = /\S+/g; let m; while ((m = re.exec(tn.data))) { const rg = document.createRange(); rg.setStart(tn, m.index); rg.setEnd(tn, m.index + m[0].length); const tops = new Set([...rg.getClientRects()].map(q => Math.round(q.top))); if (tops.size > 1) out.split.push(m[0]); }
          });
          setPicker(false); await W(900);
          const sp = $("secPill"), cs = getComputedStyle(sp);
          out.pill = [cs.backgroundColor, cs.boxShadow, sp.offsetWidth > 0];
          out.inapp = document.documentElement.classList.contains("inapp");
          return out;
        });
        ok(r.segSame, `${page}: UI design and Settings design toggles differ in size ${JSON.stringify(r.seg)}`);
        ok(r.lt7 >= 100, `${page}: Group screens into tabs toggle ${r.lt7}px, not about 1.5x its old 72px`);
        const want = ["ads", "dearrow", "feed", "channel", "explore", "look", "nav", "snackbar", "misc", "endscreen", "behaviour", "watch", "ambient", "captions", "comments", "flyout", "miniplayer", "danmaku", "player", "description", "seekbar", "shorts", "sponsorblock", "fullscreen", "playback"];
        const got = r.order.filter(x => want.includes(x)), exp = want.filter(x => r.order.includes(x));
        ok(got.length > 15 && JSON.stringify(got) === JSON.stringify(exp), `${page}: ungrouped menu not in Morphe's order: ${r.order}`);
        ok(!r.split.length, `${page}: words split over two lines: ${r.split}`);
        if (r.inapp) ok(r.pill[2] && /rgba\(0, 0, 0, 0\)|transparent/.test(r.pill[0]) && r.pill[1] === "none", `${page}: the screen icon still sits in a pill (${r.pill})`);
        await ctx.close();
      }
    },
  },
  {
    name: "lists-and-menu-nov30-1259",
    report: "Nov 30 (12:59): Volume steps read only 'Default' (Morphe shows the phone's levels, 'Default (160)'); Seekbar&Gestures broken in the web menu with grouping off (its mark on a line of its own, the card overrun); glass tabs and option pills use version 1 Deeper; Custom filter's add field jumped sideways when an entry was added; Comments carousel filter's Reset not centred under its toggle; Community cut in the two-column toggles although the left column had room",
    async run() {
      // Volume steps, both views, with Morphe's own catalogue label
      for (const page of ["app/index.html", "index.html"]) {
        const { p, ctx } = await open(page);
        const r = await p.evaluate(async () => {
          const W = ms => new Promise(r => setTimeout(r, ms)), out = {}; setPicker(false); await W(300);
          setPref("morphe_swipe_left_zone", "VOLUME"); renderList(); goToSetting("morphe_swipe_volume_steps"); await W(1500);
          out.vol = [...document.querySelectorAll('#list [data-row="morphe_swipe_volume_steps"] .opt')].filter(e => e.offsetWidth).map(e => e.textContent.trim());
          out.lens = [lensFor(document.querySelector("#tabs") || document.createElement("div")), !!document.getElementById("pillLens")];
          // Comments carousel filter: Reset centred under the toggle
          setPref("morphe_hide_comments_carousel", true); renderList(); goToSetting("morphe_hide_comments_carousel"); await W(1500);
          const sr = [...document.querySelectorAll(".sreset")].find(t => t.offsetWidth);
          if (sr) { const a = sr.querySelector(".resetbtn").getBoundingClientRect(), g = sr.parentElement.querySelector(".lt7, .sw").getBoundingClientRect(); out.rc = Math.abs((a.left + a.right) / 2 - (g.left + g.right) / 2); }
          // Custom filter: the add field keeps its place across, only moves down
          setPref("morphe_custom_filter", true); listSet("morphe_custom_filter_strings", ["video_action_bar", "shorts_shelf"]); renderList(); goToSetting("morphe_custom_filter_strings"); await W(1500);
          const f0 = document.querySelector('[data-lst="morphe_custom_filter_strings"] .ladd').getBoundingClientRect();
          listAdd("morphe_custom_filter_strings", "comments_entry_point"); await W(1200);
          const f1 = document.querySelector('[data-lst="morphe_custom_filter_strings"] .ladd').getBoundingClientRect();
          out.field = [Math.round(f0.left), Math.round(f1.left), f1.top >= f0.top];
          // the menu with screens not grouped: no card overrun, a title's last word keeps its mark
          grouped = false; renderBar(); setPicker(true); await W(1000);
          out.over = [...document.querySelectorAll("#pickGrid .pick:not(.gcard)")].filter(c => c.offsetWidth && c.scrollWidth > c.clientWidth + 1).map(c => c.textContent.slice(0, 20));
          out.split = [...document.querySelectorAll("#pickGrid .pick .pt .wmark")].filter(w => w.getClientRects().length > 1).map(w => w.textContent);
          out.marks = document.querySelectorAll("#pickGrid .pick .pt .wmark").length;
          return out;
        });
        ok(r.vol[0] === "Default (160)", `${page}: Volume steps first option reads ${JSON.stringify(r.vol[0])}, not "Default (160)"`);
        ok(r.lens[0] && r.lens[0].band === 12 && r.lens[0].amount === 6 && !r.lens[1], `${page}: tabs don't use the Deeper lens only (${JSON.stringify(r.lens)})`);
        ok(r.rc !== undefined && r.rc < 1.5, `${page}: Reset is ${r.rc}px off its toggle's centre`);
        ok(Math.abs(r.field[0] - r.field[1]) < 1.5 && r.field[2], `${page}: Custom filter's add field moved sideways ${JSON.stringify(r.field)}`);
        ok(!r.over.length, `${page}: menu cards overrun: ${r.over}`);
        ok(!r.split.length, `${page}: a mark broke from its word: ${r.split}`);
        await ctx.close();
      }
      // two-column toggles: a short left column gives the right one room (narrow phone)
      const { p, ctx } = await open("app/index.html", { viewport: { width: 360, height: 900 } });
      const r = await p.evaluate(async () => {
        const W = ms => new Promise(r => setTimeout(r, ms)); setPicker(false); await W(300);
        setPref("morphe_hide_comments_carousel", true); renderList(); goToSetting("morphe_hide_comments_carousel"); await W(1800);
        const g = document.querySelector(".ctl.lch2"); g.scrollIntoView({ block: "center" }); await W(300);
        return [...g.querySelectorAll(".lchn")].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent);
      });
      ok(!r.length, `360 px: Comments carousel filter names cut: ${r}`);
      await ctx.close();
    },
  },
  {
    name: "list-cards-nov30-1112",
    report: "Nov 30 (11:12): Comments carousel filter kept a description line about typing that no longer applies; Downloads sat apart from the Library / You bottom menu filter's toggles; Volume steps read 'Device default (160)' with narrow number pills",
    async run() {
      const { p, ctx } = await open("app/index.html");
      const r = await p.evaluate(async () => {
        const W = ms => new Promise(r => setTimeout(r, ms)), out = {}; setPicker(false); await W(300);
        out.sum = summaryFor("morphe_hide_comments_carousel");
        setPref("morphe_hide_account_menu", true); renderList(); goToSetting("morphe_hide_account_menu_filter_strings"); await W(1500);
        const box = document.querySelector('[data-lst="morphe_hide_account_menu_filter_strings"]');
        out.cells = box ? [...box.querySelectorAll(".lchc .lchn")].map(e => e.textContent) : [];
        out.dlRow = !!document.querySelector('#list [data-row="morphe_hide_account_menu_downloads"]');
        const b = box && box.querySelector('[data-sw="morphe_hide_account_menu_downloads"]'); const was = V("morphe_hide_account_menu_downloads");
        if (b) { b.click(); await W(600); } out.dlFlip = V("morphe_hide_account_menu_downloads") !== was; out.sel = selected;
        PREF.morphe_swipe_volume_steps.entries[0].label = "Device default (160)";
        setPref("morphe_swipe_left_zone", "VOLUME"); setPref("morphe_swipe_right_zone", "VOLUME"); renderList(); goToSetting("morphe_swipe_volume_steps"); await W(1500);
        const o = [...document.querySelectorAll('#list [data-row="morphe_swipe_volume_steps"] .opt')].filter(e => e.offsetWidth);
        out.vol = o.map(e => [e.textContent.trim(), e.offsetWidth]);
        return out;
      });
      ok(!/Enter a keyword/.test(r.sum) && /Hiding all items/.test(r.sum) && !/^\s*\u2022/.test(r.sum), `Comments carousel filter description: ${JSON.stringify(r.sum)}`);
      ok(r.cells[1] === "Downloads" && !r.dlRow, `Downloads is not among the menu filter's toggles in its place: ${r.cells.slice(0, 3)} (own row: ${r.dlRow})`);
      ok(r.dlFlip && r.sel === "morphe_hide_account_menu_filter_strings", `the Downloads toggle didn't switch Hide Downloads from the filter's card (${r.dlFlip}, ${r.sel})`);
      const nums = r.vol.slice(1).map(x => x[1]);
      ok(r.vol[0] && r.vol[0][0] === "Default (160)", `Volume steps' first pill reads ${r.vol[0] && r.vol[0][0]}`);
      ok(nums.length === 6 && Math.max(...nums) - Math.min(...nums) <= 1 && r.vol[0][1] < nums[0] * 3, `Volume steps' number pills aren't given the room: ${JSON.stringify(r.vol)}`);
      await ctx.close();
    },
  },
  {
    name: "ambient-light-blur-and-dim-duration-nov30",
    report: "Nov 30 (11:12): Light blur in Ambient mode didn't follow Morphe's light (the whole picture blurred top to bottom); Dim duration set off no scroll when the wheel turned, and its loop carried on through a change",
    async run() {
      const { p, ctx } = await open("app/index.html");
      const r = await p.evaluate(async () => {
        const W = ms => new Promise(r => setTimeout(r, ms)), out = {}; setPicker(false); await W(300);
        setPref("morphe_enhanced_ambient_mode", true);
        const near = b => { setPref("morphe_enhanced_ambient_mode_blur", b); quickSection("ambient"); renderStage(); const e = document.querySelector("#stage .amb-near"), f = document.querySelector("#stage .amb-soft"); return e && f ? [parseFloat(/blur\(([\d.]+)px/.exec(e.style.filter)[1]), parseFloat(/blur\(([\d.]+)px/.exec(f.style.filter)[1])] : null; };
        out.b0 = near(0); out.b100 = near(100);
        renderList(); goToSetting("morphe_enhanced_ambient_mode_dim_duration"); await W(1500);
        const row = document.querySelector('[data-row="morphe_enhanced_ambient_mode_dim_duration"]'); row.click(); await W(2500);
        const y = () => { const c = document.querySelector("#canvas .acn7"); return c ? new DOMMatrix(getComputedStyle(c).transform).f : null; };
        const wh = row.querySelector(".wheel"), w = wheelOf(wh), cur = (V("morphe_enhanced_ambient_mode_dim_duration") - w.min) / w.step;
        wheelSet(wh, cur + 3, false); await W(80); out.y0 = y(); await W(1500); out.y1 = y(); wheelSet(wh, cur + 3, true);
        return out;
      });
      ok(r.b0 && Math.abs(r.b0[0] - 360 / 32) < .2 && Math.abs(r.b0[1] - 36) < .2, `Light blur 0: next to the film W/32, far W/10 (${r.b0})`);
      ok(r.b100 && Math.abs(r.b100[0] - 360 / 32 * 4) < .2, `Light blur 100: next to the film four times W/32 (${r.b100})`);
      ok(r.y0 !== null && Math.abs(r.y0) < 1 && r.y1 < -40, `a turn of the Dim duration wheel doesn't start one scroll (page at ${r.y0} then ${r.y1})`);
      await ctx.close();
    },
  },
  {
    name: "list-editor-entries-move-nov30",
    report: "Nov 30 (11:12): Custom filter, adding words and using the entry box had no animation",
    async run() {
      const { p, ctx } = await open("app/index.html");
      const r = await p.evaluate(async () => {
        const W = ms => new Promise(r => setTimeout(r, ms)), out = {}, K = "morphe_custom_filter_strings"; setPicker(false); await W(300);
        if (PREF.morphe_custom_filter) setPref("morphe_custom_filter", true); setPref(K, "^video_lockup"); renderList(); goToSetting(K); await W(1500);
        let box = document.querySelector(`[data-lst="${K}"]`), inp = box.querySelector(".lin"); const w0 = inp.offsetWidth;
        inp.focus(); inp.value = "channel_bar"; inp.dispatchEvent(new Event("input", { bubbles: true })); await W(600);
        out.grow = inp.offsetWidth > w0 + 20 && box.querySelector(".ladd").classList.contains("has");
        inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await W(20);
        box = document.querySelector(`[data-lst="${K}"]`); const c = box.querySelector('.lchip[data-t="channel_bar"]');
        out.addMoves = !!c && c.getAnimations().length > 0; await W(700);
        box.querySelector(".lin").value = "channel_bar"; box.querySelector(".lin").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await W(20);
        out.nope = box.querySelector(".ladd").getAnimations().some(a => a.effect && a.effect.getKeyframes().some(k => /translateX/.test(k.transform || ""))); await W(700);
        box.querySelector('.lchip[data-t="^video_lockup"] .lx').click(); await W(20);
        out.ghost = !!document.querySelector(`[data-lst="${K}"] .lghost`); await W(500); out.gone = !document.querySelector(`[data-lst="${K}"] .lghost`);
        return out;
      });
      ok(r.grow, "the entry field doesn't widen or light up while typed in");
      ok(r.addMoves, "a new entry doesn't grow out of the field");
      ok(r.nope, "a repeated entry doesn't shake the field");
      ok(r.ghost && r.gone, `a removed entry doesn't shrink away (${r.ghost}, ${r.gone})`);
      await ctx.close();
    },
  },
  {
    name: "landscape-popups-and-menu-fit",
    report: "Nov 25 (landscape): the card menu was poorly laid out, popups were cut off at the top and bottom, and card lists cut off their longest line",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 915, height: 412 } });
      const menu = await p.evaluate(() => { const pg = document.querySelector("#pickGrid .pg.pgroups"); return { cols: getComputedStyle(pg).gridTemplateColumns.split(" ").length, cut: [...document.querySelectorAll(".gc-tabs span, .gc-t")].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent) }; });
      ok(menu.cols === 3 && !menu.cut.length, `landscape menu: ${JSON.stringify(menu)}`);
      // a tall popup: the box that previews a setting from another screen, and a list dialog
      const r = await p.evaluate(async () => {
        const out = [];
        for (const open of [() => borrowPopup("morphe_hide_shorts_button", "morphe_hide_navigation_bar"), () => restartDialog && openDialog(`<h2 id="dlgTitle">T</h2>${"<p>line</p>".repeat(30)}<div class="acts"><button class="dbtn" data-x>OK</button></div>`)]) {
          open(); await new Promise(r => setTimeout(r, 700));
          const b = $("dlgBox").getBoundingClientRect(), app = $("app").getBoundingClientRect();
          out.push({ top: Math.round(b.top - app.top), bottom: Math.round(app.bottom - b.bottom) });
          closeDialog(); await new Promise(r => setTimeout(r, 400));
        }
        return out;
      });
      ok(r.every(x => x.top >= 0 && x.bottom >= 0), `popups run past the screen: ${JSON.stringify(r)}`);
      await ctx.close();
    },
  },
  {
    name: "menu-card-lists-never-cut",
    report: "Nov 25: the Player card cut off \"Seekbar & ge…\" and Watch page \"Flying comm…\" in the main menu",
    async run() {
      for (const vp of [{ width: 360, height: 740 }, { width: 384, height: 832 }, { width: 412, height: 915 }]) {
        const { p, ctx } = await open("app/index.html", { viewport: vp });
        await p.waitForTimeout(800);
        const cut = await p.evaluate(() => [...document.querySelectorAll(".gc-tabs span, .gc-t")].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent));
        ok(!cut.length, `${vp.width}x${vp.height}: cut off ${cut.join(", ")}`);
        await ctx.close();
      }
      // the web view (Max, 14:35: "doesn't happen in web view"): the menu opened from its button grows with
      // a scale, and the fit measured the words mid-growth
      for (const vp of [{ width: 1280, height: 900 }, { width: 412, height: 860 }]) {
        const { p, ctx } = await open("index.html", { viewport: vp });
        await p.evaluate(() => { grouped = true; renderBar(); setPicker(false); }); await p.waitForTimeout(400);
        await p.evaluate(() => { $("pickGrid").style.removeProperty("--gz"); $("secPill").click(); }); await p.waitForTimeout(900);
        const cut = await p.evaluate(() => [...document.querySelectorAll("#pickGrid .gc-tabs span, #pickGrid .gc-t")].filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent));
        ok(!cut.length, `web ${vp.width}x${vp.height}: cut off ${cut.join(", ")}`);
        await ctx.close();
      }
    },
  },
  {
    name: "area-order-as-asked-nov25",
    report: "Nov 25 (12:49): Player controls background after the three area boxes; 'New posts' with the suggested actions (bottom), copied without \"button\"; Player menu without top/bottom boxes",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const out = {};
        setPicker(false); quickSection("player"); await new Promise(r => setTimeout(r, 600));
        const bgRow = document.querySelector('#list [data-row="morphe_hide_player_control_buttons_background"]'), box = document.querySelector('#list [data-area="Bottom area"]');
        out.bg = bgRow ? 1 : -1; out.bottom = box ? 0 : -1; if (bgRow && box) out.bg = box.compareDocumentPosition(bgRow) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -2;
        quickSection("shorts"); await new Promise(r => setTimeout(r, 600));
        const np = document.querySelector('#list [data-row="morphe_hide_shorts_new_posts_button"]');
        out.npBox = np && np.closest("[data-area]")?.dataset.area; out.npTitle = np && np.querySelector(".ttl").textContent;
        quickSection("flyout"); await new Promise(r => setTimeout(r, 600));
        out.flyout = [...document.querySelectorAll("#list [data-area]")].map(e => e.dataset.area);
        return out;
      });
      ok(r.bottom >= 0 && r.bg > r.bottom, `Player controls background not after the Bottom area box: ${JSON.stringify(r)}`);
      ok(r.npBox === "Bottom area" && !/button/i.test(r.npTitle || "x button"), `'New posts': ${JSON.stringify(r)}`);
      ok(!r.flyout.some(a => /Top of|Bottom of/.test(a)), `Player menu boxes: ${JSON.stringify(r.flyout)}`);
      await ctx.close();
    },
  },
  {
    name: "shorts-icon-style-draws-its-icons",
    report: "Nov 25 (12:49): 'Shorts icon style' did nothing in the preview",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const out = {};
        setPicker(false); quickSection("shorts"); await new Promise(r => setTimeout(r, 500));
        for (const st of ["AUTO", "FLUENT", "PHOSPHOR"]) {
          setPref("morphe_shorts_icon_style", st); commit(); renderStage(); await new Promise(r => setTimeout(r, 100));
          const like = document.querySelector('#stage [data-k="morphe_hide_shorts_like_button"] svg');
          out[st] = like ? like.outerHTML : "";
        }
        return out;
      });
      ok(r.AUTO && r.FLUENT && r.PHOSPHOR, `no like button: ${JSON.stringify(r).slice(0, 200)}`);
      ok(r.FLUENT !== r.AUTO && r.PHOSPHOR !== r.AUTO && r.FLUENT !== r.PHOSPHOR, "the like icon is the same in every Shorts icon style");
      await ctx.close();
    },
  },
  {
    name: "shorts-menu-opens-once",
    report: "Nov 25 (12:49): Audio track, Captions and Playback speed in the Shorts menu restarted the menu's opening animation; Download in Shorts menu was a different drawing",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const out = { slides: [], download: null };
        setPref("morphe_download_mode", "EXTERNAL"); commit();
        setPicker(false); quickSection("shorts"); await new Promise(r => setTimeout(r, 500));
        for (const k of ["morphe_hide_shorts_flyout_captions", "morphe_shorts_playback_speed_flyout_button", "morphe_hide_shorts_flyout_audio_track", "morphe_shorts_download_flyout_button"]) {
          select(k, "list"); await new Promise(r => setTimeout(r, 40));
          out.slides.push(document.getAnimations().filter(a => a.animationName === "sheetup" && a.effect?.target?.closest?.("#stage")).length);
          await new Promise(r => setTimeout(r, 400));
        }
        out.download = !!document.querySelector('#stage [data-k="morphe_shorts_download_flyout_button"]');
        return out;
      });
      ok(r.slides[0] === 1, `the Shorts menu did not slide up when it opened: ${JSON.stringify(r)}`);
      ok(r.slides.slice(1).every(n => n === 0), `the Shorts menu slid up again while open: ${JSON.stringify(r)}`);
      ok(r.download, "Download in Shorts menu is not in the Shorts menu");
      await ctx.close();
    },
  },
  {
    name: "about-is-not-a-shorts-setting",
    report: "Nov 25 (12:49): 'About' was listed in Shorts and did nothing (Morphe's About row sits above every screen)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); quickSection("shorts"); await new Promise(r => setTimeout(r, 500));
        return { row: !!document.querySelector('#list [data-row="morphe_settings_screen_00_about"]'), anywhere: Object.keys(MEMBERS).filter(s => [...MEMBERS[s].live, ...MEMBERS[s].misc].includes("morphe_settings_screen_00_about")) };
      });
      ok(!r.row && !r.anywhere.length, `About is listed: ${JSON.stringify(r)}`);
      await ctx.close();
    },
  },
  {
    name: "back-swipe-shows-menu-once",
    report: "Nov 25 (14:35, severe, recurring): a Back swipe from the right in Navigation showed the menu, then the menu popped in again; sometimes a ghost popup, sometimes the menu's text resized",
    async run() {
      const { p, ctx, errors } = await open("app/index.html", { touch: true });
      for (const sec of ["nav", "player", "misc"]) {
        const r = await p.evaluate(async sec => {
          const wait = ms => new Promise(r => setTimeout(r, ms));
          setPicker(false); quickSection(sec); await wait(700);
          // the system's Back swipe starts as a press on whatever is under the finger at the right edge, then takes it over
          const btn = [...document.querySelectorAll("#list button")].filter(b => b.getBoundingClientRect().right > innerWidth - 80 && b.getBoundingClientRect().top > 300)[0] || $("btnSearch");
          const bb = btn.getBoundingClientRect(), at = { bubbles: true, clientX: bb.right - 4, clientY: bb.top + 4, pointerId: 7, pointerType: "touch" };
          btn.dispatchEvent(new PointerEvent("pointerdown", at)); btn.dispatchEvent(new PointerEvent("pointercancel", at));
          const zoom = () => $("pickGrid").style.getPropertyValue("--gz") + "/" + $("pickGrid").style.getPropertyValue("--gch");
          morpheBackStart(1, innerWidth - 4); await wait(30);
          for (let x = innerWidth - 20; x > 120; x -= 30) { morpheBackProgress(0, x); await wait(16); }
          const during = zoom();
          const seen = new Set(document.getAnimations());
          morpheBack(); await wait(900);
          const pops = document.getAnimations().filter(a => !seen.has(a) && a.effect?.target?.closest?.("#picker") && JSON.stringify(a.effect.getKeyframes()).includes("scale")).length;
          // animations that started and ended in the 900 ms: count by watching instead
          return { menupage: document.documentElement.classList.contains("menupage"), during, after: zoom(), pops, popKind: $("picker")._pop ? "running" : "none" };
        }, sec);
        // pops that ran and finished: popFrom leaves _pop set while running; sample it right after the swipe ends too
        ok(r.menupage, `${sec}: the Back swipe did not end on the menu`);
        ok(r.during === r.after, `${sec}: the menu's text resized after the swipe (${r.during} → ${r.after})`);
        ok(!r.pops && r.popKind === "none", `${sec}: the menu popped in again after the swipe`);
      }
      // and the same with the pop caught while it runs
      const again = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        setPicker(false); quickSection("nav"); await wait(700);
        const btn = [...document.querySelectorAll("#list button")].filter(b => b.getBoundingClientRect().right > innerWidth - 80)[0];
        const bb = btn.getBoundingClientRect(), at = { bubbles: true, clientX: bb.right - 4, clientY: bb.top + 4, pointerId: 8, pointerType: "touch" };
        btn.dispatchEvent(new PointerEvent("pointerdown", at)); btn.dispatchEvent(new PointerEvent("pointercancel", at));
        let popped = false; const orig = Element.prototype.animate;
        Element.prototype.animate = function (k, o) { if (this.id === "picker") popped = true; return orig.call(this, k, o); };
        morpheBackStart(1, innerWidth - 4); for (let x = innerWidth - 20; x > 120; x -= 30) { morpheBackProgress(0, x); await wait(16); }
        morpheBack(); await wait(800); Element.prototype.animate = orig;
        return popped;
      });
      ok(!again, "the menu grew from a button after the Back swipe (a second pop-in)");
      ok(!errors.length, errors.join("; "));
      await ctx.close();
    },
  },
  {
    name: "leaving-fades-out-first",
    report: "Nov 25 (14:35): leaving the redesign for YouTube's settings was abrupt; the window turned white the moment Back was triggered, then animated",
    async run() {
      const { p, ctx } = await open("app/index.html", { touch: true });
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const out = {}; let closedAt = null, t0 = 0;
        window.MorpheApp = Object.assign(window.MorpheApp || {}, { close() { closedAt = { t: performance.now() - t0, o: +getComputedStyle($("app")).opacity }; } });
        // a Back swipe on the menu page: the editor follows the finger, smaller with round corners
        morpheBackStart(1, innerWidth - 4); for (let x = innerWidth - 20; x > 200; x -= 30) { morpheBackProgress(0, x); await wait(16); }
        const m = getComputedStyle($("app")); out.peek = { t: m.transform, r: m.borderRadius };
        t0 = performance.now(); morpheBack(); await wait(500);
        out.closed = closedAt;
        return out;
      });
      ok(/matrix/.test(r.peek.t) && parseFloat(r.peek.r) > 4, `the editor did not follow a Back swipe on the menu page: ${JSON.stringify(r.peek)}`);
      ok(r.closed && r.closed.t > 120 && r.closed.o < .2, `the editor closed before it faded out: ${JSON.stringify(r.closed)}`);
      await ctx.close();
    },
  },
  {
    name: "menu-card-grows-into-screen",
    report: "Nov 25 (14:35): a menu card opens its screen with a pop-in from the card (morph); the menu from the Back arrow is 50% less bouncy",
    async run() {
      const { p, ctx } = await open("app/index.html", { touch: true });
      await p.waitForTimeout(500);
      const gid = await p.evaluate(() => groupOf("nav").id);
      const card = await p.$(`#pickGrid [data-group="${gid}"]`); await card.tap(); await p.waitForTimeout(40);
      const r = await p.evaluate(() => { const e = document.querySelector(".editor"), a = e.getAnimations().find(x => !x.animationName && !x.transitionProperty); return a ? { kf: JSON.stringify(a.effect.getKeyframes()[0]) + (a._clip ? JSON.stringify(a._clip.effect.getKeyframes()[0]) : ""), dur: a.effect.getTiming().duration } : null; });
      ok(r && /scale/.test(r.kf) && /border-?[Rr]adius|inset\(.*round/.test(r.kf), `the screen did not grow from its card: ${JSON.stringify(r)}`);
      await p.waitForTimeout(800);
      const easing = await p.evaluate(async () => { let e = null; const orig = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (this.id === "picker") e = o && o.easing; return orig.call(this, k, o); }; $("btnBack").click(); await new Promise(r => setTimeout(r, 50)); Element.prototype.animate = orig; return e; });
      const peak = easing && Math.max(...(easing.match(/[\d.]+/g) || []).map(Number));
      ok(easing && peak > 1.01 && peak < 1.03, `the menu from the Back arrow overshoots ${peak} (the spring peaks at 1.054; half is about 1.027): ${String(easing).slice(0, 60)}`);
      await ctx.close();
    },
  },
  {
    name: "code-values-never-chips",
    report: "Nov 25 (14:35, regression in 0.1.14): 'Edit video effects' in Miscellaneous showed hundreds of removable pills with garbled code text",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(() => {
        const out = {};
        const code = '[\n  {"effect": "blur", "radius": 4},\n  {"effect": "tint", "color": "#ff0000"}\n]';
        const js = Array.from({ length: 200 }, (_, i) => `const fx${i} = applyEffect(frame, ${i});`).join("\n");
        for (const [k, v] of [["morphe_video_effects_filter", code], ["morphe_video_effects_script", js]]) {
          PREF[k] = { key: k, title: "Edit video effects", type: "string", widget: "TextPreference", default: v, parents: [] }; setPref(k, v);
          const html = controlFor(k, "");
          out[k] = { chips: (html.match(/class="lchip"/g) || []).length, field: /type="text"/.test(html) };
          delete PREF[k];
        }
        // a real word list keeps its chips
        out.words = (controlFor("morphe_custom_playback_speeds", "").match(/class="lchip"/g) || []).length;
        return out;
      });
      for (const k of ["morphe_video_effects_filter", "morphe_video_effects_script"]) ok(!r[k].chips && r[k].field, `${k}: ${JSON.stringify(r[k])}`);
      ok(r.words > 2, `Custom playback speeds lost its chips (${r.words})`);
      await ctx.close();
    },
  },
  {
    name: "top-bar-follows-only-the-finger",
    report: "Nov 25 (14:35): in Miscellaneous on the phone, a swipe made the top bar appear and then disappear, again on each swipe and sometimes at the top",
    async run() {
      const { p, ctx } = await open("app/index.html", { touch: true });
      await p.evaluate(async () => { setPicker(false); quickSection("misc"); await new Promise(r => setTimeout(r, 900)); });
      const cdp = await ctx.newCDPSession(p);
      const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y }] });
      let y = 700; await tp("touchStart", y); for (let i = 0; i < 14; i++) { y -= 20; await tp("touchMove", y); await sleep(16); } await tp("touchEnd", y); await sleep(700);
      const r = await p.evaluate(async () => {
        const app = $("app"), sc = $("scroller"), out = { hidden: app.classList.contains("barhidden") };
        // the page moving the list by itself (a card above changing height): no finger, no bar change
        const flips = []; const mo = new MutationObserver(() => flips.push(app.classList.contains("barhidden"))); mo.observe(app, { attributes: true, attributeFilter: ["class"] });
        for (const d of [-60, -40, 50, -70]) { sc.scrollTop += d; await new Promise(r => setTimeout(r, 120)); }
        mo.disconnect(); out.flips = flips.filter((v, i, a) => i === 0 || v !== a[i - 1]).length; out.after = app.classList.contains("barhidden");
        return out;
      });
      ok(r.hidden, "a swipe down the list did not hide the top bar");
      ok(r.after && !r.flips, `the top bar flipped when the list moved by itself: ${JSON.stringify(r)}`);
      await ctx.close();
    },
  },
  {
    name: "areas-as-asked-nov25-pm",
    report: "Nov 25 (14:35): Player controls background straight after the three area boxes (asked twice); Player menu's hide switches two to a line in a box; Shorts menu toggles in the order the preview's sheet shows them",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = () => new Promise(r => setTimeout(r, 600)), out = {};
        const seq = () => [...document.querySelectorAll("#list .group > *, #list > :not(.group)")].map(e => e.dataset.area ? "@" + e.dataset.area : (e.querySelector("[data-row]") || e).dataset.row || "");
        setPicker(false); quickSection("player"); await wait();
        const s1 = seq(); out.afterBottom = s1[s1.indexOf("@Bottom area") + 1];
        quickSection("flyout"); await wait();
        out.flyBox = [...document.querySelectorAll('#list [data-area="YouTube\'s entries"] [data-row]')].map(x => x.dataset.row);
        quickSection("shorts"); await wait();
        out.shortsMenu = [...document.querySelectorAll('#list [data-area="Shorts menu"] [data-row]')].map(x => x.dataset.row.replace("morphe_", ""));
        return out;
      });
      ok(r.afterBottom === "morphe_hide_player_control_buttons_background", `after the Bottom area box comes ${r.afterBottom}`);
      ok(r.flyBox.length >= 8 && r.flyBox.includes("morphe_hide_player_flyout_speed"), `Player menu hide switches aren't boxed: ${r.flyBox.join(", ")}`);
      ok(JSON.stringify(r.shortsMenu) === JSON.stringify(["shorts_playback_speed_flyout_button", "shorts_download_flyout_button", "hide_shorts_flyout_captions", "hide_shorts_flyout_audio_track"]), `Shorts menu order: ${r.shortsMenu.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "snackbar-story-three-times-unclipped",
    report: "Nov 25 (14:35): Show messages in YouTube snackbar: loop it 3 times, 10% faster, and the right column's snackbar was clipped / broken (it hung half under the navigation bar)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_native_snackbar";
        setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 600)); select(k, "list");
        const devs = () => [...document.querySelectorAll("#canvas .dev")];
        const seen = [0, 0], was = [false, false], bad = [];
        for (let t = 0; t < 9200; t += 100) {
          await new Promise(r => setTimeout(r, 100));
          devs().forEach((d, i) => {
            const m = d.querySelector(".msg7"), vis = !!m && +getComputedStyle(m).opacity > .9;
            if (vis && !was[i]) seen[i]++;
            was[i] = vis;
            if (vis) {
              const mb = m.getBoundingClientRect(), db = d.getBoundingClientRect(), nav = [...d.children].find(c => c !== m && c.getBoundingClientRect().bottom >= db.bottom - 8 && c.getBoundingClientRect().height < db.height / 4);
              if (mb.bottom > db.bottom - 1 || (nav && mb.bottom > nav.getBoundingClientRect().top + 1) || m.scrollWidth > m.clientWidth + 1) bad.push(`${i ? "On" : "Off"} at ${t}ms`);
            }
          });
        }
        return { seen, bad: [...new Set(bad)].slice(0, 4), hold: SCN_HOLD[k] };
      });
      ok(r.seen[0] === 3 && r.seen[1] === 3, `messages shown ${r.seen.join(" / ")} times (3 each)`);
      ok(!r.bad.length, `the message is clipped or under the navigation bar: ${r.bad.join(", ")}`);
      ok(r.hold <= 9000, `three loops take ${r.hold} ms (10% faster than 3 x 3.2 s)`);
      await ctx.close();
    },
  },
  {
    name: "pills-keep-their-side",
    report: "Nov 25 (14:35): Copy timestamp by default (severe): the black pill with the link and the time switched sides, left to right, as the story looped; fix it and make sure no story does this",
    async run() {
      const { p, ctx } = await open();
      // every story, its steps run in order without waiting: a message pill that one side shows while the
      // other shows a second pill, and later the other way round, has swapped sides
      const r = await p.evaluate(() => {
        let cur = null; const real = window.startCollected, bad = [];
        window.startCollected = list => { cur = list; };
        const texts = () => [...document.querySelectorAll("#canvas .dev")].slice(0, 2).map(d => [...d.querySelectorAll(".toastin")].filter(e => e.style.opacity !== "0").map(e => e.textContent.trim()).join("|"));
        let n = 0;
        try {
          for (const k of Object.keys(SCN)) {
            cur = null; try { setPicker(false); select(k, "list"); } catch (e) { continue; }
            if (!cur) continue; n++;
            const pairs = new Set();
            for (const [, f, side] of cur.slice().sort((a, b) => a[0] - b[0])) {
              const was = scSide; scSide = side; try { f(); } catch (e) {} finally { scSide = was; }
              const [a, c] = texts();
              if (a && c && a !== c) { if (pairs.has(c + "\n" + a)) bad.push(`${k.replace("morphe_", "")}: "${a}" / "${c}"`); pairs.add(a + "\n" + c); }
            }
          }
        } finally { window.startCollected = real; }
        return { n, bad: [...new Set(bad)].slice(0, 6) };
      });
      ok(r.n > 100, `stories run: ${r.n}`);
      ok(!r.bad.length, `pills that change sides: ${r.bad.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "time-clear-of-the-seekbar",
    report: "Nov 25 (14:35): Copy timestamp by default: the timestamp still overlapped the seekbar (it wasn't the black pill)",
    async run() {
      const { p, ctx } = await open();
      // every story with a mini seekbar: a time like 3:12 / 18:42 never touches the bar, at any step
      const r = await p.evaluate(() => {
        let cur = null; const real = window.startCollected, bad = []; let n = 0;
        window.startCollected = list => { cur = list; };
        const look = k => document.querySelectorAll("#canvas .dev").forEach(d => {
          const bar = d.querySelector(".msk"); if (!bar) return; const b = bar.getBoundingClientRect();
          [...d.querySelectorAll("*")].filter(e => !e.children.length && /\d:\d\d\s*\/\s*\d/.test(e.textContent)).forEach(e => {
            const t = e.getBoundingClientRect(); n++;
            if (t.width && t.bottom > b.top - 1 && t.top < b.bottom + 1 && t.right > b.left && t.left < b.right) bad.push(`${k.replace("morphe_", "")} (${Math.round(t.bottom - b.top)}px into the bar)`);
          });
        });
        try {
          for (const k of Object.keys(SCN)) {
            cur = null; try { setPicker(false); select(k, "list"); } catch (e) { continue; }
            if (!cur) continue; look(k);
            for (const [, f, side] of cur.slice().sort((a, b) => a[0] - b[0])) { const was = scSide; scSide = side; try { f(); } catch (e) {} finally { scSide = was; } look(k); }
          }
        } finally { window.startCollected = real; }
        return { n, bad: [...new Set(bad)].slice(0, 6) };
      });
      ok(r.n > 0, `time labels found: ${r.n}`);
      ok(!r.bad.length, `times on the seekbar: ${r.bad.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "setting-never-hides-itself",
    report: "Nov 25 (15:17): Navigation bar style broke and disappeared when Opaque was chosen (Opaque makes the glass bar unavailable, and the style row sat in the glass bar's card)",
    async run() {
      const { p, ctx } = await open();
      // every switch and every option of every setting with a parent: picking a value never hides the row
      // it was picked on
      const r = await p.evaluate(() => {
        const bad = []; let n = 0;
        for (const k of Object.keys(PARENT_OF)) {
          const pr = PREF[k]; if (!pr) continue;
          const vals = pr.type === "boolean" ? [true, false] : (pr.entries || []).map(e => e.value);
          if (!vals.length) continue;
          const was = state[k];
          for (const v of vals) {
            setPref(k, v === undefined ? was : v);
            if (!kidVisible(k)) continue; // hidden for another reason before the pick
            for (const w of vals) { if (w === v) continue; setPref(k, w); n++; if (!kidVisible(k)) bad.push(`${k.replace("morphe_", "")} = ${w}`); setPref(k, v); }
          }
          setPref(k, was);
        }
        return { n, bad: [...new Set(bad)].slice(0, 8) };
      });
      ok(r.n > 100, `picks tried: ${r.n}`);
      ok(!r.bad.length, `rows that hide themselves: ${r.bad.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "stories-as-asked-nov25-1517",
    report: "Nov 25 (15:17): Navigation bar animations loops 4 times; Narrow navigation buttons, Long press to reorder playlist videos, Search within channel without white sentences; Search within channel half-faded with Morphe's channel search icon; Open Shorts with reviewed; Subscribed channels bar shows 4 icons like Subscribed channel names; Dim while scrolling actually scrolls",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const go = async k => { setPicker(false); quickSection(sectionOf(k)); await wait(400); select(k, "list"); };
        const words = () => [...document.querySelectorAll("#canvas .sit, #canvas .sf7")].filter(e => e.offsetHeight && e.textContent.trim()).map(e => e.textContent.trim());
        const out = { lines: [], runs: 0, tapped: false, icon: false, crop: false, avatars: [], scrolled: false, dimOn: 1, dimOff: 0 };
        for (const k of ["morphe_narrow_navigation_buttons", "morphe_playlist_long_press_drag", "morphe_channel_search", "morphe_shorts_player_type", "morphe_enhanced_ambient_mode_dim_while_scrolling"]) {
          await go(k);
          const seen = new Set();
          for (let t = 0; t < 2600; t += 130) {
            await wait(130); words().forEach(w => seen.add(w));
            const devs = [...document.querySelectorAll("#canvas .dev")];
            if (k === "morphe_channel_search") { if (devs.some(d => d.innerHTML.includes("M3,11a8,8"))) out.icon = true; if (devs.length && devs.every(d => d.classList.contains("crop7"))) out.crop = true; }
            if (k === "morphe_enhanced_ambient_mode_dim_while_scrolling") devs.forEach((d, i) => {
              const c = d.querySelector(".acn7"), l = d.querySelector(".aml7"); if (!c || !l) return;
              if (new DOMMatrix(getComputedStyle(c).transform).m42 < -20) out.scrolled = true;
              const o = +getComputedStyle(l).opacity; if (i) out.dimOn = Math.min(out.dimOn, o); else out.dimOff = Math.max(out.dimOff, o);
            });
          }
          if (seen.size) out.lines.push(`${k.replace("morphe_", "")}: ${[...seen].join(" / ")}`);
        }
        const nk = "morphe_navigation_bar_animations"; const L = SCN_HOLD[nk] || SC_HOLD; out.runs = Math.floor(SC_TOTAL / (L * 1.45));
        await go(nk);
        for (let t = 0; t < 1500 && !out.tapped; t += 40) { await wait(40); if (document.querySelector("#canvas .tap, #scFinger.tap")) out.tapped = true; }
        for (const k of ["morphe_hide_subscribed_channels_bar", "morphe_hide_subscribed_channels_bar_names"]) {
          await go(k); await wait(300);
          const d = document.querySelector("#canvas .dev");
          out.avatars.push(d ? [...d.querySelectorAll('span[style*="border-radius:50%"]')].filter(e => e.style.width === "13px").length : -1);
        }
        return out;
      });
      ok(!r.lines.length, `stories still have sentences: ${r.lines.join("; ")}`);
      ok(r.runs >= 4, `Navigation bar animations plays ${r.runs} times per loop (4)`);
      ok(r.tapped, "Navigation bar animations: the finger never taps the tab");
      ok(r.icon, "Search within channel does not draw Morphe's channel search icon");
      ok(r.crop, "Search within channel phones are not half phones");
      ok(r.avatars[0] === 4 && r.avatars[1] === 4, `subscribed channels bar icons ${r.avatars.join(" / ")} (4 / 4)`);
      ok(r.scrolled, "Dim while scrolling: the page never scrolls");
      ok(r.dimOn < .4 && r.dimOff > .6, `Dim while scrolling: light on ${r.dimOn.toFixed(2)} (dims), off ${r.dimOff.toFixed(2)} (stays)`);
      await ctx.close();
    },
  },
  {
    name: "nav-style-own-card-opaque-hides-nothing",
    report: "Nov 25 (16:12): with Navigation bar style on Opaque, Narrow navigation buttons and Glass navigation bar hid; Navigation bar style should be its own card above Glass navigation bar",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_navigation_bar_style";
        setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 500)); select(k, "list"); await new Promise(r => setTimeout(r, 500));
        document.querySelector(`[data-set="${k}"][data-val="OPAQUE"]`).click(); await new Promise(r => setTimeout(r, 1200));
        const row = x => document.querySelector(`#list .row[data-k="${x}"]`);
        const vis = x => { const e = row(x); return !!e && !e.classList.contains("hide") && e.offsetHeight > 0; };
        const top = x => row(x) ? row(x).getBoundingClientRect().top : NaN;
        return { parent: DIRECT_PARENT[k] || "", glass: vis("morphe_navigation_bar_glass"), narrow: vis("morphe_narrow_navigation_buttons"), style: vis(k), above: top(k) < top("morphe_navigation_bar_glass") };
      });
      ok(r.parent !== "morphe_navigation_bar_glass", "Navigation bar style is still inside the Glass navigation bar card");
      ok(r.style && r.glass && r.narrow, `with Opaque: style ${r.style}, glass ${r.glass}, narrow ${r.narrow} (all shown)`);
      ok(r.above, "Navigation bar style is not above Glass navigation bar");
      await ctx.close();
    },
  },
  {
    name: "channel-search-off-leaves-the-channel",
    report: "Nov 25 (16:12): Search within channel: the Off animation was not correct (YouTube's results showed inside the channel page)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_channel_search";
        setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 400)); select(k, "list");
        await new Promise(r => setTimeout(r, 2900));
        const off = document.querySelector("#canvas .dev");
        return { banner: !!off && [...off.querySelectorAll("b")].some(b => /Fjord/.test(b.textContent) && +getComputedStyle(b.closest("div")).opacity > .5), results: !!off && !!off.querySelector(".res7") };
      });
      ok(r.results, "the Off phone never shows YouTube's results page");
      ok(!r.banner, "the Off phone still shows the channel page under the results");
      await ctx.close();
    },
  },
  {
    name: "playlist-drag-finger-on-the-row",
    report: "Nov 25 (16:12): Long press to reorder playlist videos: on the On side the finger was not on the row it dragged",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_playlist_long_press_drag";
        setPicker(false); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 400)); select(k, "list");
        const worst = [];
        for (let t = 0; t < 2600; t += 60) {
          await new Promise(r => setTimeout(r, 60));
          const d = document.querySelectorAll("#canvas .dev")[1]; if (!d) continue;
          const f = d.parentElement.querySelector("#scFinger.hold, .finger.hold") || document.querySelectorAll("#canvas #scFinger")[1];
          const row = d.querySelector(".pi7"); if (!f || !row || !f.classList.contains("hold") || row.style.background !== "rgb(51, 51, 51)") continue;
          const fr = f.getBoundingClientRect(), rr = row.getBoundingClientRect(), z = d.getBoundingClientRect().width / d.clientWidth;
          const tip = fr.top; // the finger box is 0 x 0 at the touch point
          worst.push(Math.abs(tip - (rr.top + rr.height / 2)) / z);
        }
        return { n: worst.length, max: worst.length ? Math.max(...worst) : 0 };
      });
      ok(r.n > 3, `drag frames seen: ${r.n}`);
      ok(r.max < 9, `the finger is ${r.max.toFixed(1)} px off the dragged row`);
      await ctx.close();
    },
  },
  {
    name: "entering-is-leaving-reversed",
    report: "Nov 26: leaving the redesign is smooth, make it 15% faster; entering was clunky with a hitch: make it the same animation in reverse, equally smooth",
    async run() {
      const ctx = await browser.newContext({ viewport: { width: 412, height: 896 }, hasTouch: true, isMobile: true });
      const p = await ctx.newPage();
      await routeFonts(p);
      await p.addInitScript(() => {
        try { localStorage.setItem("morphe-visual-editor-v1-tutorial", "1"); } catch (e) { /* none */ }
        window.__anims = []; const real = Element.prototype.animate;
        Element.prototype.animate = function (kf, o) { if (this.id === "app") window.__anims.push({ kf: JSON.parse(JSON.stringify(kf)), d: typeof o === "number" ? o : o && o.duration, e: o && o.easing }); return real.call(this, kf, o); };
      });
      await p.goto(BASE + "app/index.html"); await sleep(1500);
      const r = await p.evaluate(async () => {
        const enter = window.__anims[0] || null;
        window.MorpheApp = Object.assign(window.MorpheApp || {}, { close() {} });
        morpheBack(); await new Promise(r => setTimeout(r, 400));
        return { enter, leave: window.__anims[window.__anims.length - 1] || null, n: window.__anims.length };
      });
      ok(r.enter && r.leave && r.n >= 2, `entering or leaving did not animate the editor: ${JSON.stringify(r)}`);
      const a = r.enter.kf, b = r.leave.kf, last = b[b.length - 1];
      ok(a[0].opacity === 0 && /scale\(\.9\)|scale\(0\.9\)/.test(a[0].transform) && a[0].borderRadius === last.borderRadius, `entering does not start where leaving ends: ${JSON.stringify(a[0])} vs ${JSON.stringify(last)}`);
      ok(+a[a.length - 1].opacity === 1 && /scale\(1\)/.test(a[a.length - 1].transform), `entering does not end on the editor: ${JSON.stringify(a[a.length - 1])}`);
      ok(r.leave.d === 170 && r.enter.d === r.leave.d, `durations: leave ${r.leave.d} ms (170, 15% faster than 200), enter ${r.enter.d} ms (the same)`);
      ok(r.enter.e === "cubic-bezier(0, 0, .6, 1)" && r.leave.e === "cubic-bezier(.4, 0, 1, 1)", `curves are not mirrored: enter ${r.enter.e}, leave ${r.leave.e}`);
      await ctx.close();
    },
  },
  {
    name: "menu-card-opens-without-a-flash",
    report: "Nov 26: every card on the main menu animates open and then pops/flashes",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      for (const g of ["g_playback", "g_feed"]) {
        if (!(await p.evaluate(() => pickerOpen))) { await p.evaluate(() => setPicker(true)); await sleep(800); }
        const xy = await p.evaluate(g => { const r = document.querySelector(`#pickGrid [data-group="${g}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, g);
        await p.evaluate(() => { const ed = document.querySelector(".editor"), pk = $("picker"), out = window.__cg = [], t0 = performance.now();
          const f = () => { if (performance.now() - t0 > 1200) return; const es = getComputedStyle(ed), m = /matrix\(([\d.]+)/.exec(es.transform);
            out.push({ grow: document.documentElement.classList.contains("cardgrow"), op: +es.opacity, sc: m ? +m[1] : 1, pk: +getComputedStyle(pk).opacity, open: pk.classList.contains("open") }); requestAnimationFrame(f); };
          requestAnimationFrame(f); });
        await p.touchscreen.tap(xy[0], xy[1]); await sleep(1300);
        const fr = await p.evaluate(() => window.__cg), i = fr.findIndex(x => x.grow && x.op > .05);
        ok(i >= 0, `${g}: the screen did not grow out of its card`);
        ok(fr[i].sc < .6, `${g}: the first frame of the growth already shows the screen at ${Math.round(fr[i].sc * 100)}% of its size (it jumped past the card)`);
        const after = fr.slice(i).filter(x => !x.grow && !x.open);
        ok(after.length, `${g}: the growth never ended`);
        const flash = after.find(x => x.pk > .02);
        ok(!flash, `${g}: once the screen had grown, the menu showed over it again (opacity ${flash && flash.pk.toFixed(2)}) and faded out`);
      }
      await ctx.close();
    },
  },
  {
    name: "menu-is-put-away-once-the-growing-screen-covers-it",
    report: "Nov 29 (Max's phone, recorded): a card tapped within ~0.6 s of a Back showed the whole main menu for one frame near the end of its growth",
    // The phone's frame came from the WebView drawing the screen without its clip's new mask (not ready yet),
    // which a headless browser never does. What is checked is the cure: late in the growth the menu under the
    // screen is no longer drawn, so nothing can show through; early on it still shows around the card.
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      for (const c of [{ g: "g_browse", back: false }, { g: "g_feed", back: true }]) {
        if (!(await p.evaluate(() => pickerOpen))) { await p.evaluate(() => setPicker(true)); await sleep(800); }
        if (c.back) { await p.evaluate(() => { quickSection("misc"); setPicker(false); }); await sleep(900); }
        const xy = await p.evaluate(g => { const r = document.querySelector(`#pickGrid [data-group="${g}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, c.g);
        await p.evaluate(() => { const ed = document.querySelector(".editor"), pk = $("picker"), out = window.__pa = [], t0 = performance.now();
          const f = () => { if (performance.now() - t0 > 1500) return; const a = ed._grow, ps = getComputedStyle(pk);
            out.push({ grow: document.documentElement.classList.contains("cardgrow"), t: a && a.playState === "running" ? a.currentTime : null, shown: ps.visibility !== "hidden" && +ps.opacity > .02 }); requestAnimationFrame(f); };
          requestAnimationFrame(f); });
        if (c.back) { await p.evaluate(() => { morpheBackStart(2, 0); morpheBack(); }); await sleep(150); }
        await p.touchscreen.tap(xy[0], xy[1]); await sleep(1500);
        const fr = (await p.evaluate(() => window.__pa)).filter(x => x.grow && x.t != null);
        ok(fr.length > 3, `${c.g}${c.back ? " after a Back" : ""}: the screen did not grow out of its card`);
        const early = fr.filter(x => x.t < 100), late = fr.filter(x => x.t > .75 * 380);
        ok(early.length && early.every(x => x.shown), `${c.g}${c.back ? " after a Back" : ""}: the menu was not shown around the card as the growth began`);
        ok(late.length && late.every(x => !x.shown), `${c.g}${c.back ? " after a Back" : ""}: the menu was still drawn under the screen late in its growth (it shows through when the phone draws a frame without the screen)`);
      }
      await ctx.close();
    },
  },
  {
    name: "quick-tab-taps-land-on-the-last-tab-without-flipping",
    report: "Nov 30 (Max, phone): switching between Fullscreen and Seekbar & gestures, fast or slow, back and forth, the tabs' labels and sizes flipped between them",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { quickSection("fullscreen"); setPicker(false); }); await sleep(1500);
      const tapSeq = async (ids, gap) => {
        await p.evaluate(() => { const out = window.__ts = [], t0 = performance.now(); const f = () => { if (performance.now() - t0 > 2200) return; const s = document.querySelector('#tabs [aria-selected="true"]'); const id = s && s.dataset.tab; if (out[out.length - 1] !== id) out.push(id); requestAnimationFrame(f); }; requestAnimationFrame(f); });
        for (const id of ids) { const xy = await p.evaluate(id => { const r = document.querySelector(`#tabs [data-tab="${id}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id); await p.touchscreen.tap(xy[0], xy[1]); await sleep(gap); }
        await sleep(2300 - gap * ids.length);
        return p.evaluate(() => ({ seq: window.__ts, section }));
      };
      // there and back within the old screen's slide-out: the second tap counts, and nothing flips afterwards
      let r = await tapSeq(["seekbar", "fullscreen"], 60);
      ok(r.section === "fullscreen" && r.seq[r.seq.length - 1] === "fullscreen", `Seekbar then Fullscreen 60 ms apart ended on ${r.section} (tabs: ${r.seq.join(" > ")})`);
      ok(r.seq.length <= 3, `Seekbar then Fullscreen 60 ms apart: the tabs flipped ${r.seq.join(" > ")}`);
      // three tabs in a row: the selection only moves forward
      r = await tapSeq(["seekbar", "flyout", "fullscreen"], 70);
      ok(r.section === "fullscreen", `three quick taps ended on ${r.section}`);
      ok(r.seq.join(">") === "fullscreen>seekbar>flyout>fullscreen", `three quick taps: the tabs went ${r.seq.join(" > ")} (a queued switch re-marked its own tab)`);
      await ctx.close();
    },
  },
  {
    name: "moving-tab-labels-stay-on-the-tab-row",
    report: "Nov 30 (Max, phone): Fullscreen to Player menu resizes the preview, and the whole tab row's text lingered and was clipped over the preview for a moment",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => uiPick("glass")); await sleep(1200);
      await p.evaluate(() => { if ($("phone").dataset.gt !== "2") { glassForced = 2; glassTierApply(); } quickSection("fullscreen"); setPicker(false); }); await sleep(1500);
      for (const id of ["flyout", "fullscreen"]) {
        await p.evaluate(() => { const out = window.__lc = { n: 0, off: 0, h: [] }, t0 = performance.now();
          // read after the frame's other callbacks, as the frame is drawn (the copy is placed in one of them)
          const look = () => { const c = document.querySelector(".tabs7.lenscopy"), b = $("tabs").getBoundingClientRect(); out.h.push(Math.round(document.querySelector(".stagebox").getBoundingClientRect().height));
            if (c) { const r = c.getBoundingClientRect(); out.n++; out.off = Math.max(out.off, Math.abs(r.top - b.top), Math.abs(r.left - b.left)); } };
          const f = () => { if (performance.now() - t0 > 900) return; setTimeout(look, 0); requestAnimationFrame(f); }; requestAnimationFrame(f); });
        const xy = await p.evaluate(id => { const r = document.querySelector(`#tabs [data-tab="${id}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id);
        await p.touchscreen.tap(xy[0], xy[1]); await sleep(1100);
        const r = await p.evaluate(() => window.__lc);
        ok(new Set(r.h).size > 2, `setup: the preview did not change size going to ${id}`);
        ok(r.n > 0, `setup: no moving copy of the tab labels going to ${id} (glass motion lens)`);
        ok(r.off < 1.5, `going to ${id}: the moving copy of the tab labels stood ${r.off.toFixed(1)}px away from the tab row (over the preview)`);
      }
      await ctx.close();
    },
  },
  {
    name: "tab-labels-stay-on-one-line-while-the-fill-glides",
    report: "Nov 30 (Max, phone): going from Miniplayer to Player menu, Player menu showed on two lines inside its pill during the glide, one line again at its end; also Flying comments, not Ambient mode",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      for (const ui of ["glass", "m3"]) {
        await p.evaluate(u => { uiPick(u); setPicker(false); }, ui); await sleep(1200);
        // every tab label of every screen: its dark copies (list.js inkPrep) are one line, as wide as the label
        const bad = [];
        for (const g of await p.evaluate(() => GROUPS.map(g => g.tabs.map(t => t[0])))) {
          await p.evaluate(id => quickSection(id), g[0]); await sleep(700);
          bad.push(...await p.evaluate(() => { const box = $("tabs"), out = [];
            if (!inkPrep(box, [[{ x: 0, w: 0, h: 0 }], [{ x: 0, w: 0, h: 0 }]], { x: -1e4, w: 1 })) return ["no dark copies were made"];
            box.querySelectorAll(":scope > .tab7 > .ol > .tx:not(.inkc)").forEach(tx => { const R = tx.getBoundingClientRect();
              tx.parentNode.querySelectorAll(".inkc").forEach(c => { const r = c.getBoundingClientRect();
                if (r.height > R.height + 1 || r.width < R.width - .5) out.push(`${tx.textContent}: label ${R.width.toFixed(2)}x${R.height.toFixed(1)}, copy ${r.width.toFixed(2)}x${r.height.toFixed(1)}`); }); });
            inkClear(box); return [...new Set(out)]; }));
        }
        ok(!bad.length, `${ui}: dark copies of tab labels broke onto two lines: ${bad.slice(0, 6).join("; ")}`);
        // and the reported glide itself, Miniplayer to Player menu, frame by frame
        await p.evaluate(() => quickSection("miniplayer")); await sleep(900);
        await p.evaluate(() => { const box = $("tabs"), out = window.__wrap = []; window.__wrapOn = true;
          const f = () => { if (!window.__wrapOn) return; box.querySelectorAll(".inkc").forEach(c => { const tx = c.parentNode.querySelector(".tx:not(.inkc)"); if (c.getBoundingClientRect().height > tx.getBoundingClientRect().height + 1) out.push(tx.textContent); }); requestAnimationFrame(f); };
          requestAnimationFrame(f); });
        const xy = await p.evaluate(() => { const r = document.querySelector('#tabs [data-tab="flyout"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
        await p.touchscreen.tap(xy[0], xy[1]); await sleep(900);
        const w = await p.evaluate(() => { window.__wrapOn = false; return [...new Set(window.__wrap)]; });
        ok(!w.length, `${ui}: Miniplayer to Player menu: labels on two lines during the glide: ${w.join(", ")}`);
      }
      await ctx.close();
    },
  },
  {
    name: "new-tab-label-is-dark-when-its-fill-lands",
    report: "Nov 30 (Max, phone): switching tabs quickly, the tapped tab's text stayed white and popped to black at the end of the transition; the phone recording: labels white on the white fill at 60 to 350 ms between taps",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      for (const ui of ["glass", "m3"]) {
        await p.evaluate(u => { uiPick(u); quickSection("fullscreen"); setPicker(false); }, ui); await sleep(1500);
        // every frame: each label's darkness against how much of it the moving fill covers
        await p.evaluate(() => { const box = $("tabs"), out = window.__ink = [];
          const lum = c => { const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(c); return m ? (0.3 * m[1] + 0.59 * m[2] + 0.11 * m[3]) / 255 : 0; };
          // (read after the frame's own callbacks, as it is painted: inkFollow sets the colours in a frame callback too)
          const f = () => setTimeout(g, 0), g = () => { if (!window.__inkOn) return;
            if (box.classList.contains("gliding")) {
              // the moving fill and the landing copy that takes over from it
              const blobs = [...box.querySelectorAll(".glayer > i")].filter(i => box._glide && (i.parentNode === box._glide.layer || i.parentNode === box._glide.settle)).map(i => ({ r: i.getBoundingClientRect(), o: +getComputedStyle(i).opacity * +getComputedStyle(i.parentNode).opacity })).filter(b => b.r.width > 1);
              box.querySelectorAll(":scope > .tab7 > .ol > .tx:not(.inkc)").forEach(tx => { const R = tx.getBoundingClientRect();
                // what is seen over the label's middle part: the label, and the dark copy's strip there at its strength (list.js inkPrep)
                const cs = [...tx.parentNode.querySelectorAll(".inkc")], n = Math.max(1, cs.length), m = Math.floor(n / 2), c = cs[m];
                const r = cs.length ? { left: R.left + R.width * m / n, right: R.left + R.width * (m + 1) / n, width: R.width / n } : R;
                const cov = r.width ? Math.min(1, blobs.reduce((k, b) => k + Math.max(0, Math.min(b.r.right, r.right) - Math.max(b.r.left, r.left)) / r.width * b.o, 0)) : 0;
                const op = c ? +getComputedStyle(c).opacity : 0, l = lum(getComputedStyle(tx).color) * (1 - op) + (c ? lum(getComputedStyle(c).color) * op : 0);
                out.push({ tab: tx.closest(".tab7").dataset.tab, cov, l }); });
            }
            requestAnimationFrame(f); };
          window.__inkOn = true; requestAnimationFrame(f); });
        const tap = async id => { const xy = await p.evaluate(id => { const r = document.querySelector(`#tabs [data-tab="${id}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id); await p.touchscreen.tap(xy[0], xy[1]); };
        for (const gap of [60, 120, 200, 350]) for (const [x, y] of [["seekbar", "flyout"], ["fullscreen", "seekbar"]]) { await tap(x); await sleep(gap); await tap(y); await sleep(700); }
        const fr = await p.evaluate(() => { window.__inkOn = false; return window.__ink; });
        const ink = Math.min(...fr.map(x => x.l)), plain = Math.max(...fr.map(x => x.l));
        const bad = fr.filter(x => x.cov > .85 && x.l > ink + .6 * (plain - ink) || x.cov < .15 && x.l < ink + .4 * (plain - ink));
        ok(fr.length > 20, `${ui}: no glide frames were seen (${fr.length})`);
        ok(!bad.length, `${ui}: ${bad.length} label frames had the wrong colour for the fill under them, e.g. ${JSON.stringify(bad.slice(0, 4))}`);
      }
      await ctx.close();
    },
  },
  {
    name: "top-bar-leaves-with-the-screen-on-back",
    report: "Nov 30: the top bar animates with the right timing when a card opens, but not when leaving the card back to the main menu",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { if (pickerOpen) setPicker(false); }); await sleep(900);
      // a swipe Back: the screen's bar parts fade with the slide, not after it
      const r = await p.evaluate(async () => {
        const parts = () => [...document.querySelectorAll(".appbar .secpill, .appbar #btnReset, .appbar .seg")].filter(x => x.offsetWidth);
        const f = () => new Promise(r => requestAnimationFrame(r));
        const before = parts().map(x => +getComputedStyle(x).opacity);
        const sx = () => $("btnSearch").getBoundingClientRect().left, x0 = sx();
        morpheBackStart(0, 0); const ops = [], xs = [];
        for (let i = 1; i <= 8; i++) { morpheBackProgress(i / 16, i * 20); await f(); await f(); ops.push(parts().map((x, j) => +getComputedStyle(x).opacity / before[j]).reduce((a, b) => Math.max(a, b))); xs.push(sx() - x0); }
        morpheBackCancel(); await new Promise(r => setTimeout(r, 600));
        return { n: parts().length, ops, xs, before, after: parts().map((x, j) => +getComputedStyle(x).opacity / before[j]).reduce((a, b) => Math.min(a, b)) };
      });
      ok(r.n > 0, "no bar parts on the screen");
      ok(r.ops.every(v => v <= 1.01), `a bar part grew brighter than its own look during the slide (a greyed Reset lit up): ${JSON.stringify(r.ops)}`);
      ok(r.ops[r.ops.length - 1] < .5 && r.ops[0] > r.ops[r.ops.length - 1], `the bar did not fade with the slide: ${JSON.stringify(r.ops)}`);
      ok(r.after > .99, `cancelled Back left the bar faded: ${JSON.stringify(r)}`);
      ok(r.xs[r.xs.length - 1] > 4 && r.xs[0] < r.xs[r.xs.length - 1], `search did not move toward its menu place with the slide: ${JSON.stringify(r.xs)}`);
      // the whole Back slide: the menu's bar, once it takes over, is where the slide left it (no jump)
      const j = await p.evaluate(async () => {
        const f = () => new Promise(r => requestAnimationFrame(r)), sx = () => $("btnSearch").getBoundingClientRect().left, out = [];
        morpheBackStart(0, 0); for (let i = 1; i <= 4; i++) { morpheBackProgress(i / 10, i * 30); await f(); }
        morpheBack(); for (let i = 0; i < 40; i++) { await f(); out.push(sx()); }
        return out;
      });
      const steps = j.slice(1).map((x, i) => Math.abs(x - j[i])), end = j[j.length - 1];
      ok(Math.max(...steps) < 90 && Math.abs(end - j[j.length - 2]) < 1, `search jumped ${Math.max(...steps).toFixed(1)} px in one frame on Back: ${j.map(x => x.toFixed(0))}`);
      await p.evaluate(() => { const c = document.querySelector('#pickGrid [data-group]'); c && c.click(); }); await sleep(1200);
      // the Back arrow: the screen stays drawn under the menu growing out of the arrow, no empty frame
      const a = await p.evaluate(async () => {
        const ed = document.querySelector(".editor"), out = [], ops = [], xs = [], pill = $("secPill"), x0 = $("btnSearch").getBoundingClientRect().left, rb = +getComputedStyle($("btnReset")).opacity;
        $("btnBack").click();
        for (let i = 0; i < 12; i++) { await new Promise(r => requestAnimationFrame(r)); out.push(getComputedStyle(ed).visibility); ops.push(Math.min(...[pill, $("btnReset"), document.querySelector(".appbar .seg")].map(e => e.offsetWidth ? +getComputedStyle(e).opacity / (e.id === "btnReset" ? Math.max(.01, rb) : 1) : 0))); xs.push($("btnSearch").getBoundingClientRect().left - x0); }
        await new Promise(r => setTimeout(r, 700));
        return { out, ops, xs, end: getComputedStyle(ed).visibility, open: pickerOpen };
      });
      ok(a.open, "the arrow did not open the menu");
      ok(a.out.slice(0, 3).every(v => v === "visible"), `the screen vanished before the menu grew over it: ${a.out}`);
      ok(a.end === "hidden", `the screen stayed drawn under the open menu: ${a.end}`);
      ok(a.ops.some(v => v > .05 && v < .95), `the arrow: the screen's bar parts (icon, Reset, Original/Morphe) went in one step: ${a.ops.map(v => v.toFixed(2))}`);
      const ax = a.xs.slice(1).map((x, i) => Math.abs(x - a.xs[i]));
      ok(Math.max(...ax, Math.abs(a.xs[0])) < 90, `the arrow: search jumped to its menu place: ${a.xs.map(x => x.toFixed(0))}`);
      await ctx.close();
    },
  },
  {
    name: "back-swipe-on-the-app-card-starts-without-restyling-the-page",
    report: "Nov 30: the Back gesture on the App card hitches at its very start (also when swiping slowly); other cards are fine",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { if (!pickerOpen) setPicker(true); }); await sleep(900);
      await p.evaluate(() => document.querySelector('#pickGrid [data-group="g_app"]').click()); await sleep(1400);
      const r = await p.evaluate(async () => {
        const f = () => new Promise(r => requestAnimationFrame(r)), root = document.documentElement, sr = $("btnSearch"), o = $("barOrd"), bar = document.querySelector(".appbar");
        // where the menu itself puts search and the Reset order (measured once, with the swipe not running)
        const had = ["menupage", "pickopen"].map(c => root.classList.contains(c));
        root.classList.add("menupage", "pickopen"); const b = bar.getBoundingClientRect(), off = $("barOff"), want = { s: sr.getBoundingClientRect().left, o: o.getBoundingClientRect(), f: off.getBoundingClientRect(), b };
        root.classList.toggle("menupage", had[0]); root.classList.toggle("pickopen", had[1]); void root.offsetWidth;
        // (peekback, the one class every card's Back has always set, is allowed; trying the menu's layout on the
        // page, html.menupage and pickopen, also hid and showed the whole screen, which then painted again)
        const mo = new MutationObserver(() => {}); mo.observe(root, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
        morpheBackStart(0, 0); const cls = v => new Set((v || "").split(/\s+/).filter(Boolean)), atStart = [];
        mo.takeRecords().forEach((m, i, l) => { const a = cls(m.oldValue), b = cls(i + 1 < l.length ? l[i + 1].oldValue : root.className);
          [...a].filter(c => !b.has(c)).concat([...b].filter(c => !a.has(c))).filter(c => c !== "peekback").forEach(c => atStart.push(c)); }); morpheBackProgress(1, 9999); await f(); await f();
        const got = { s: sr.getBoundingClientRect().left, o: o.getBoundingClientRect(), f: off.getBoundingClientRect(), fo: +getComputedStyle(off).opacity };
        morpheBackCancel(); await new Promise(r => setTimeout(r, 600)); mo.disconnect();
        return { atStart, ds: got.s - want.s, dox: got.o.left - want.o.left, doy: (got.o.top + got.o.height / 2) - (want.o.top + want.o.height / 2), ow: want.o.width,
          dfx: got.f.left - want.f.left, dfy: (got.f.top + got.f.height / 2) - (want.f.top + want.f.height / 2), fw: want.f.width, fo: got.fo };
      });
      ok(r.atStart.length === 0, `Back's first frame changed the page's own classes, which restyles every row of a long screen (the hitch): ${r.atStart.join(", ")}`);
      ok(r.ow > 0, "the Reset order is not in the menu's bar");
      ok(Math.abs(r.ds) < 1.5, `at the end of the swipe search is ${r.ds.toFixed(1)} px off its place in the menu`);
      ok(Math.abs(r.dox) < 1.5 && Math.abs(r.doy) < 1.5, `at the end of the swipe the Reset order is ${r.dox.toFixed(1)}, ${r.doy.toFixed(1)} px off its place in the menu`);
      /* Disable redesign moved into the menu's bar (Nov 30): it fades in at its place there with the swipe */
      ok(r.fw > 0 && r.fo > .9 && Math.abs(r.dfx) < 1.5 && Math.abs(r.dfy) < 1.5, `at the end of the swipe Disable redesign is ${r.dfx.toFixed(1)}, ${r.dfy.toFixed(1)} px off its place in the menu (opacity ${r.fo})`);
      await ctx.close();
    },
  },
  {
    name: "scrolling-the-long-main-menu-keeps-its-glass",
    report: "Nov 30 (Max, phone): scrolling the main page with Group screens into tabs off flashes text and controls, like the flash fixed before (a lens put on or taken off drops a toggle's words and thumb for a frame)",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { uiPick("glass"); setGlassForce(2); }); await sleep(900);
      await p.evaluate(() => { if (!pickerOpen) setPicker(true); }); await sleep(900);
      await p.evaluate(() => { const t = document.querySelector("#pickGrid [data-group-toggle]"); if (t.getAttribute("aria-checked") === "true") t.click(); }); await sleep(1200);
      await p.evaluate(() => { if (!pickerOpen) setPicker(true); $("picker").scrollTop = 0; }); await sleep(1000);
      const r = await p.evaluate(async () => {
        const pk = $("picker"), f = () => new Promise(r => requestAnimationFrame(r)), seen = [];
        const key = () => [...lensOn].filter(e => pk.contains(e)).map(e => e.className).sort().join(",");
        const room = pk.scrollHeight - pk.clientHeight; let prev = key(); const first = prev;
        let on = true; (async () => { while (on) { const k = key(); if (k !== prev) { seen.push(`at ${Math.round(pk.scrollTop)}: [${k}]`); prev = k; } await f(); } })();
        for (const [a, b] of [[0, room], [room, 0], [0, room / 2], [room / 2, 0]]) { for (let i = 1; i <= 20; i++) { pk.scrollTop = a + (b - a) * i / 20; await f(); } await new Promise(r => setTimeout(r, 600)); }
        on = false; return { room, first, seen, gt: $("phone").dataset.gt, grouped: document.querySelector("#pickGrid [data-group-toggle]").getAttribute("aria-checked") };
      });
      ok(r.gt === "2" && r.grouped === "false", `setup: ${JSON.stringify(r)}`);
      ok(r.room > 100, `setup: the menu does not scroll (${r.room})`);
      ok(!r.seen.length, `the menu's glass changed as it scrolled (each change drops a toggle's words and thumb for a frame on the phone): ${r.seen.join("; ")}`);
      ok(r.first.length > 0, "the menu's toggles have no glass at all");
      await ctx.close();
    },
  },
  {
    name: "scrolling-any-page-never-changes-the-glass",
    report: "Nov 30 (Max, phone): scrolling search results flashes text again, and the same text and control flash shows on other pages of the redesign: a lens put on or taken off as parts scroll in or out, or as the top bar slides back, drops their words for a frame",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { uiPick("glass"); setGlassForce(2); }); await sleep(900);
      const scroll = () => p.evaluate(async () => {
        const sc = $("scroller"), f = () => new Promise(r => requestAnimationFrame(r)), seen = [];
        const ids = new WeakMap(); let nid = 0; const id = e => { if (!ids.has(e)) ids.set(e, ++nid); return ids.get(e); };
        const name = e => String(e.className || e.tagName).split(" ")[0] + "#" + id(e) + ":" + (e.firstChild && e.firstChild.textContent || "").replace(/\s+/g, " ").trim().slice(0, 12);
        const key = () => [...lensOn].map(name).sort().join("|");
        const room = sc.scrollHeight - sc.clientHeight; let prev = key(), on = true, deals = 0;
        const real = liquidSync; window.liquidSync = (...a) => { deals++; return real(...a); };
        (async () => { while (on) { const k = key(); if (k !== prev) { seen.push(`[${prev}] -> [${k}] at ${Math.round(sc.scrollTop)}`); prev = k; } await f(); } })();
        // down and back up again, the top bar sliding away and back (barFollow follows the scroll events)
        for (const [a, c] of [[0, room], [room, 0]]) { for (let i = 1; i <= 30; i++) { sc.scrollTop = a + (c - a) * i / 30; await f(); } await new Promise(r => setTimeout(r, 700)); }
        on = false; window.liquidSync = real; return { room, seen, deals };
      });
      const bad = [];
      await p.evaluate(() => setSearch(true)); await sleep(600);
      await p.evaluate(() => { const q = $("q"); q.value = "button"; q.dispatchEvent(new Event("input", { bubbles: true })); q.blur(); }); await sleep(1200);
      const s = await scroll();
      if (s.room < 1000) bad.push(`setup: search results do not scroll (${s.room})`);
      if (s.deals > 2) bad.push(`search results: the glass was dealt ${s.deals} times during one scroll (a class written at every frame)`);
      if (s.seen.length) bad.push(`search results: ${s.seen[0]}`);
      await p.evaluate(() => setSearch(false)); await sleep(800);
      for (const id of await p.evaluate(() => GROUPS.flatMap(g => g.tabs.map(t => t[0])))) {
        await p.evaluate(id => { setPicker(false); quickSection(id); }, id); await sleep(800);
        await p.waitForFunction(() => !document.querySelector(".gliding, .inkc")); await sleep(600); // the tab change itself is over
        const r = await scroll(); if (r.seen.length) bad.push(`${id}: ${r.seen[0]}`);
      }
      ok(!bad.length, `the glass changed while scrolling (${bad.length} pages): ${bad.slice(0, 5).join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "main-menu-has-no-title-and-no-rule-under-its-bar",
    report: "Nov 30: remove the light grey line between the main menu's top bar and the cards (it lingered when the top two cards opened), and the Visual settings title",
    async run() {
      for (const theme of ["glass", "m3"]) {
        const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
        await p.evaluate(t => uiPick(t), theme); await sleep(1200);
        await p.evaluate(() => { if (!pickerOpen) setPicker(true); }); await sleep(900);
        const r = await p.evaluate(() => { const pk = $("picker"), cs = getComputedStyle(pk), t = document.querySelector(".menutitle");
          return { shadow: cs.boxShadow, border: cs.borderBottomWidth, title: t ? t.textContent.trim() : "" }; });
        ok(r.title === "", `${theme}: the main menu still has the title "${r.title}"`);
        ok((r.shadow === "none" || !/inset/.test(r.shadow)) && parseFloat(r.border || 0) === 0, `${theme}: a rule is still drawn under the main menu's bar: ${JSON.stringify(r)}`);
        await ctx.close();
      }
    },
  },
  {
    name: "growing-preview-stays-inside-its-frame",
    report: "Nov 30: switching from Fullscreen to Player menu, the text of the tab row lingered and clipped over the live preview (the phone: the preview's text was drawn through the tab row for about 80 ms)",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      const pairs = [["fullscreen", "flyout"], ["flyout", "fullscreen"], ["player", "flyout"], ["flyout", "player"]];
      let grew = 0;
      for (const [a, b] of pairs) {
        await p.evaluate(a => { quickSection(a); setPicker(false); }, a); await sleep(1300);
        const r = await p.evaluate(async b => {
          const box = document.querySelector(".stagebox"), tabs = $("tabs"), h0 = box.offsetHeight, out = { hits: [], h0, frames: 0 };
          tabs.querySelector(`[data-tab="${b}"]`).click();
          const t0 = performance.now();
          while (performance.now() - t0 < 700) {
            await new Promise(r => requestAnimationFrame(r));
            if (!box.getAnimations().length) continue; out.frames++;
            // (the preview's own parts take no touches, so this is measured, not hit-tested)
            const bx = box.getBoundingClientRect(), tr = tabs.getBoundingClientRect(), cut = /clip|hidden/.test(getComputedStyle(box).overflow);
            const over = Math.max(...[$("stage"), $("canvas")].map(e => e.getBoundingClientRect().bottom)) - bx.bottom;
            if (over > 1 && bx.bottom + over > tr.top && !cut) out.hits.push(Math.round(over));
          }
          out.h1 = box.offsetHeight; return out;
        }, b);
        if (r.h1 > r.h0 + 2 && r.frames) grew++;
        ok(!r.hits.length, `${a} to ${b}: the preview was drawn over the tab row in ${r.hits.length} frame(s) while its frame grew (${r.h0} to ${r.h1} px)`);
      }
      ok(grew > 0, "no switch grew the preview, nothing was checked");
      await ctx.close();
    },
  },
  {
    name: "glass-backdrop-stays-behind-the-preview",
    report: "Nov 26: opening SponsorBlock showed a hard-edged green block behind the tabs, gone after Behaviour and back",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => uiPick("glass")); await sleep(1200);
      for (const g of ["g_playback", "g_feed", "g_player"]) {
        if (!(await p.evaluate(() => pickerOpen))) { await p.evaluate(() => setPicker(true)); await sleep(800); }
        const xy = await p.evaluate(g => { const r = document.querySelector(`#pickGrid [data-group="${g}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, g);
        await p.touchscreen.tap(xy[0], xy[1]); await sleep(1000);
        const r = await p.evaluate(() => { const ph = $("phone"), pr = ph.getBoundingClientRect(), k = pr.width / ph.offsetWidth;
          return { got: getComputedStyle(ph).getPropertyValue("--g-art-x").trim(), want: Math.round(($("stick").getBoundingClientRect().left - pr.left) / k - ph.clientLeft) }; });
        ok(Math.abs(parseFloat(r.got) - r.want) <= 1, `${g}: the preview's copy of the glass backdrop is placed for ${r.got}, but the preview sits at ${r.want}px`);
      }
      await ctx.close();
    },
  },
  {
    name: "top-bar-and-list-follow-only-the-finger",
    report: "Nov 25/26: scrolling down or up hid and showed the top bar on one swipe; the list stuttered and text doubled up",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { quickSection("sponsorblock"); setPicker(false); }); await sleep(1500);
      await p.evaluate(() => { $("scroller").scrollTop = 600; }); await sleep(300);
      const cdp = await ctx.newCDPSession(p);
      const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 300, y }] });
      // a swipe down; halfway, a card above the screen grows and the page keeps what you read in place (as
      // scroll anchoring does: the card's growth is added to the scroll position in the same frame)
      await p.evaluate(() => { const sc = $("scroller"), top = sc.getBoundingClientRect().top + sc.clientHeight / 2;
        const ref = [...document.querySelectorAll("#list [data-row]")].find(r => r.getBoundingClientRect().top > top);
        const out = window.__sw = { shows: 0, back: 0, ref, last: ref.getBoundingClientRect().top, hid: $("app").classList.contains("barhidden") };
        const f = () => { const y = ref.getBoundingClientRect().top, h = $("app").classList.contains("barhidden"); if (y > out.last + 2) out.back = Math.max(out.back, y - out.last); if (out.hid && !h) out.shows++; out.last = y; out.hid = h; if (!out.stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
      await tp("touchStart", 800);
      for (let i = 1; i <= 24; i++) {
        await tp("touchMove", 800 - i * 12); await sleep(16);
        if (i === 12) await p.evaluate(() => { const sc = $("scroller"), st = sc.getBoundingClientRect().top + $("stick").offsetHeight;
          const above = [...document.querySelectorAll("#list [data-row]")].filter(r => r.getBoundingClientRect().bottom < st - 20).pop(); above.style.paddingBottom = "90px"; sc.scrollTop += 90; });
      }
      await sleep(60); const s = await p.evaluate(() => { window.__sw.stop = true; const o = window.__sw; return { shows: o.shows, back: o.back, hid: $("app").classList.contains("barhidden") }; });
      await tp("touchEnd"); await sleep(600);
      ok(s.hid, "setup: the top bar did not hide on the swipe down");
      ok(!s.shows, "the top bar came back during a swipe down (the page's own adjustment read as scrolling up)");
      ok(s.back < 3, `the list jumped back ${Math.round(s.back)}px under the finger during a swipe down`);
      // a finger that rolls back a little as it lifts: the list does not fling back the other way
      await tp("touchStart", 800); for (let i = 1; i <= 15; i++) { await tp("touchMove", 800 - i * 18); await sleep(16); }
      await sleep(90); const y0 = await p.evaluate(() => $("scroller").scrollTop);
      for (let i = 1; i <= 4; i++) { await tp("touchMove", 530 + i * 3); await sleep(8); }
      const y1 = await p.evaluate(() => $("scroller").scrollTop); await tp("touchEnd"); await sleep(700);
      const y2 = await p.evaluate(() => $("scroller").scrollTop);
      ok(y1 - y2 < 2, `after a finger rolled back ${Math.round(y0 - y1)}px as it lifted, the list flung back another ${Math.round(y1 - y2)}px`);
      await ctx.close();
    },
  },
  {
    name: "hiding-the-top-bar-restyles-little",
    report: "Nov 26: stutters while scrolling; every top bar hide or show restyled the whole page (~650 elements) mid-swipe",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => uiPick("glass")); await sleep(1000);
      await p.evaluate(() => { quickSection("sponsorblock"); setPicker(false); }); await sleep(1500);
      const cdp = await ctx.newCDPSession(p), ev = []; cdp.on("Tracing.dataCollected", d => ev.push(...d.value));
      const done = new Promise(r => cdp.once("Tracing.tracingComplete", r));
      await cdp.send("Tracing.start", { categories: "devtools.timeline", transferMode: "ReportEvents" });
      await p.evaluate(() => { for (let i = 0; i < 4; i++) { void document.body.offsetHeight; $("app").classList.toggle("barhidden"); getComputedStyle($("list")).color; void document.body.offsetHeight; } });
      await cdp.send("Tracing.end"); await done;
      const n = Math.max(0, ...ev.filter(e => e.name === "UpdateLayoutTree").map(e => (e.args && e.args.elementCount) || 0));
      ok(n < 200, `hiding or showing the top bar restyled ${n} elements`);
      await ctx.close();
    },
  },
  {
    name: "swipe-start-shows-no-hold-flash",
    report: "Nov 26: ghost text flashing while scrolling (a swipe that began slowly popped a quarter of the hold, and of a hidden part in the preview, into view)",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { quickSection("sponsorblock"); setPicker(false); }); await sleep(1500);
      const xy = await p.evaluate(() => { const r = document.querySelector('#list [data-row="morphe_sb_compact_skip_button"]'); r.scrollIntoView({ block: "center" }); const q = r.getBoundingClientRect(); return [q.x + q.width * .3, q.y + q.height / 2]; });
      await sleep(300);
      // how far the hold has run in the first frame it shows
      await p.evaluate(() => { const r = document.querySelector('#list [data-row="morphe_sb_compact_skip_button"]');
        new MutationObserver((ms, o) => { if (!r.classList.contains("pressing")) return; o.disconnect();
          requestAnimationFrame(() => { const a = r.getAnimations({ subtree: true }).find(x => x.animationName === "bar"); window.__hold = a ? a.effect.getComputedTiming().progress : -1; }); }).observe(r, { attributes: true, attributeFilter: ["class"] }); });
      const cdp = await ctx.newCDPSession(p);
      const tp = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: xy[0], y }] });
      await tp("touchStart", xy[1]); await sleep(250);
      const pr = await p.evaluate(() => window.__hold);
      await tp("touchEnd"); await sleep(300);
      ok(pr !== undefined && pr >= 0, "setup: holding still did not show the hold");
      ok(pr < .12, `the hold line shows already ${Math.round(pr * 100)}% of the way in on its first frame (it pops in when a swipe begins slowly)`);
      await ctx.close();
    },
  },
  {
    name: "menu-card-grows-from-its-own-edges",
    report: "Nov 26 evening: the top two cards began their pop-in at the top edge of the main menu instead of the card's own top edge",
    async run() {
      for (const grouped of [true, false]) {
        const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
        if (!grouped) { await p.evaluate(() => { grouped = false; renderBar(); }); await sleep(600); }
        const n = await p.evaluate(() => document.querySelectorAll("#pickGrid .pick").length), bad = [];
        for (let i = 0; i < n; i += grouped ? 1 : 3) {
          if (!(await p.evaluate(() => pickerOpen))) { await p.evaluate(() => setPicker(true)); await sleep(800); }
          const c = await p.evaluate(i => { const e = document.querySelectorAll("#pickGrid .pick")[i]; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: [r.left, r.top, r.right, r.bottom], name: (e.dataset.group || e.dataset.sec) }; }, i);
          if (c.r[1] < 60 || c.r[3] > 900) continue; // (scrolled under the bar: not tappable as it is)
          await p.touchscreen.tap(c.x, c.y); await sleep(20);
          // the growth's first frame (it waits there for the new screen to be drawn)
          const g = await p.evaluate(() => { const ed = document.querySelector(".editor"), a = ed.getAnimations().find(x => x === ed._grow); if (!a) return null;
            // (the card's shape is cut on the content, #scroller, by the growth's twin animation a._clip)
            const cl = a._clip; a.pause(); a.currentTime = 0; if (cl) { cl.pause(); cl.currentTime = 0; }
            const b = ed.getBoundingClientRect(), k = b.height / ed.offsetHeight, cs = cl ? getComputedStyle($("scroller")).clipPath : getComputedStyle(ed).clipPath;
            const v = ((/inset\(([^)]*?)(?: round|\))/.exec(cs) || [])[1] || "0").trim().split(/\s+/).map(parseFloat), q = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
            a.play(); if (cl) cl.play(); return [b.left + q[3] * k, b.top + q[0] * k, b.right - q[1] * k, b.bottom - q[2] * k]; });
          await sleep(900);
          if (!g) { bad.push(`${c.name}: no growth`); continue; }
          const off = Math.max(...g.map((v, j) => Math.abs(v - c.r[j])));
          if (off > 3) bad.push(`${c.name}: starts ${Math.round(off)}px off the card (top ${Math.round(g[1])} vs ${Math.round(c.r[1])}, bottom ${Math.round(g[3])} vs ${Math.round(c.r[3])})`);
        }
        await ctx.close();
        ok(!bad.length, (grouped ? "grouped menu: " : "plain menu: ") + bad.join("; "));
      }
    },
  },
  {
    name: "drag-and-drop-settles-in-a-corner",
    report: "Nov 28: Drag and drop's animation doesn't actually snap to a corner, as the description says",
    async run() {
      const { p, ctx } = await open("index.html");
      await p.evaluate(() => { setPicker(false); goToSetting("morphe_miniplayer_disable_drag_and_drop"); }); await sleep(2900);
      const r = await p.evaluate(() => [...document.querySelectorAll("#canvas .dev")].map(d => { const m = d.querySelector(".mp2"); if (!m) return null; const k = d.getBoundingClientRect().width / d.clientWidth, a = d.getBoundingClientRect(), b = m.getBoundingClientRect();
        return { l: (b.left - a.left) / k - d.clientLeft, t: (b.top - a.top) / k - d.clientTop, r: (a.right - b.right) / k - d.clientLeft, b: (a.bottom - b.bottom) / k - d.clientTop }; }));
      ok(r.length === 2 && r.every(Boolean), `setup: expected two phones with a miniplayer, got ${JSON.stringify(r)}`);
      const corner = q => Math.min(q.l, q.r) <= 12 && Math.min(q.t, q.b) <= 12, home = q => q.r <= 12 && q.b <= 40;
      ok(r.some(q => corner(q) && !home(q)), `no phone shows the miniplayer let go in a corner of the screen: ${r.map(q => `left ${Math.round(q.l)} top ${Math.round(q.t)}`).join(" / ")}`);
      ok(r.some(home), "the phone with drag and drop off should keep the miniplayer in its corner");
      await ctx.close();
    },
  },
  {
    name: "prevents-descriptions-read-as-allows",
    report: "Nov 28: remove the \"Off\" tag from Drag and drop and Horizontal drag gesture",
    async run() {
      const { p, ctx } = await open("index.html");
      const r = await p.evaluate(() => { design = "clean"; return ["morphe_miniplayer_disable_drag_and_drop", "morphe_miniplayer_disable_horizontal_drag", "morphe_disable_notification_media_seekbar"].map(k => [k, summaryFor(k)]); });
      for (const [k, t] of r) ok(/^Allows /.test(t) && !/^Off:/.test(t), `${k}: the description reads "${t}"`);
      await ctx.close();
    },
  },
  {
    name: "morphe-design-uses-manager-colours",
    report: "Nov 28: the Morphe design's colours should match exactly what Morphe Manager uses",
    async run() {
      for (const page of ["app/index.html", "index.html"]) {
        const { p, ctx } = await open(page);
        await p.evaluate(() => { uiPick("m3"); setPicker(false); quickSection("miniplayer"); }); await sleep(1200);
        const c = await p.evaluate(() => { const g = (sel, pr) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[pr] : "none"; };
          return { bar: g(".appbar", "backgroundColor"), card: g("#list .group > .row", "backgroundColor"), edge: g("#list .group > .row", "boxShadow"), title: g("#list .row .ttl", "color"), sum: g("#list .row .sum", "color"), primary: getComputedStyle($("phone")).getPropertyValue("--m-primary").trim() }; });
        const want = { bar: "rgb(26, 28, 30)", card: "rgb(37, 42, 48)", title: "rgb(227, 226, 230)", sum: "rgb(195, 198, 207)" };
        for (const [k, v] of Object.entries(want)) ok(c[k] === v, `${page}: ${k} is ${c[k]}, Manager draws ${v}`);
        ok(/rgb\(91, 94, 101\)/.test(c.edge), `${page}: cards have no Manager edge (${c.edge})`);
        ok(/^#a4c9ff$/i.test(c.primary), `${page}: primary is ${c.primary}`);
        await ctx.close();
      }
    },
  },
  {
    name: "outlines-follow-the-parts-shape",
    report: "Nov 28: Action bar: the green outline doesn't curve to the element, rounded elements get a rounded-square outline; for all UI elements",
    async run() {
      const { p, ctx } = await open();
      // the ring's corner radius against the shape it surrounds: half the height for a pill or a round button
      const ring = k => p.evaluate(async k => {
        setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 900));
        const e = document.querySelector(`#stage [data-k="${k}"]`); if (!e) return null;
        const fit = e.classList.contains("fit"), st = getComputedStyle(e, fit ? "::before" : null), r = e.getBoundingClientRect();
        const h = fit ? r.height - parseFloat(e.style.getPropertyValue("--ft")) - parseFloat(e.style.getPropertyValue("--fb")) : r.height;
        const w = fit ? r.width - parseFloat(e.style.getPropertyValue("--fl")) - parseFloat(e.style.getPropertyValue("--fr")) : r.width;
        return { rad: parseFloat(st.borderTopLeftRadius), half: Math.min(w, h) / 2, glow: getComputedStyle(e, "::after").borderTopLeftRadius };
      }, k);
      const want = { morphe_hide_channel_bar: "the channel pill", morphe_hide_channel_profile_subscribe_button: "the Subscribe pill", morphe_hide_like_dislike_button: "the Like and Dislike pill", morphe_hide_cast_button: "the round Cast button", morphe_hide_autoplay_button: "the Autoplay switch" };
      const bad = [];
      for (const [k, what] of Object.entries(want)) {
        const r = await ring(k);
        if (!r) { bad.push(`${k}: not in the preview`); continue; }
        if (r.rad < r.half * .85) bad.push(`${what} (${k}): ring corners ${r.rad}px on a ${(r.half * 2).toFixed(0)}px tall shape`);
      }
      ok(!bad.length, "the outline doesn't follow the part's shape:\n       " + bad.join("\n       "));
      await ctx.close();
    },
  },
  {
    name: "hidden-parent-locks-what-it-contains",
    report: "Nov 28: Action bar > Subscribe button does not work when Channel and Subscribe button is hidden; Join button appears as if it were in the Action bar; Channel bar being hidden just hides the profile picture",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_hide_channel_profile_subscribe_button"); await new Promise(r => setTimeout(r, 700));
        const out = {};
        setPref("morphe_hide_channel_profile_button", true); commit();
        out.subLocked = !parentsOk("morphe_hide_channel_profile_subscribe_button");
        setPref("morphe_hide_channel_profile_button", false); setPref("morphe_hide_channel_bar", true); commit();
        out.profLocked = !parentsOk("morphe_hide_channel_profile_button");
        // Hide channel bar removes the whole channel element: avatar, name and Subscribe
        const sub = document.querySelector('#stage [data-k="morphe_hide_channel_profile_subscribe_button"]');
        out.subShown = !!(sub && sub.getClientRects().length);
        setPref("morphe_hide_channel_bar", false); setPref("morphe_hide_join_membership_button", false); commit();
        const join = document.querySelector('#stage [data-k="morphe_hide_join_membership_button"]');
        out.joinInChannel = !!(join && join.closest('[data-k="morphe_hide_channel_profile_button"]') && join.closest('[data-k="morphe_hide_channel_profile_subscribe_button"]'));
        return out;
      });
      ok(r.subLocked, "Subscribe button is not locked while Channel and Subscribe button is hidden");
      ok(r.profLocked, "Channel and Subscribe button is not locked while Channel bar is hidden");
      ok(!r.subShown, "Hide channel bar left the Subscribe button (and name) in the preview");
      ok(r.joinInChannel, "the Join button is not part of the channel element next to Subscribe");
      await ctx.close();
    },
  },
  {
    name: "feed-like-badge-fits-its-thumbnail",
    report: "Nov 28: Feed thumbnail like position: black pill 10% smaller, elements centred in it, a larger YouTube window so the pill's place reads clearly",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_ryd_feed_counts_position"); await new Promise(r => setTimeout(r, 1600));
        const b = document.querySelector("#canvas .fb7"); if (!b) return null;
        const th = b.closest(".th7"), dev = b.closest(".dev"), q = b.getBoundingClientRect(), t = th.getBoundingClientRect(), d = dev.getBoundingClientRect();
        const dur = [...th.querySelectorAll(":scope > span")].find(s => /12:04/.test(s.textContent)).getBoundingClientRect();
        const row = b.firstElementChild.getBoundingClientRect(), k = d.width / dev.offsetWidth;
        return { fs: parseFloat(getComputedStyle(b).fontSize), ratio: t.width / t.height, full: (t.width / k) / dev.clientWidth, over: q.right - dur.left, side: Math.abs((row.left - q.left) - (q.right - row.right)) / k };
      });
      ok(r, "no like badge drawn");
      ok(r.fs <= 4.55, `the badge text is ${r.fs}px (10% smaller than 5px is 4.5px)`);
      ok(r.ratio > 1.7 && r.full > .99, `the thumbnail is ${r.ratio.toFixed(2)}:1 and ${(r.full * 100).toFixed(0)}% of the screen wide`);
      ok(r.over < 0, `the badge runs ${r.over.toFixed(1)}px into the duration badge`);
      ok(r.side < .6, `the badge's contents are ${r.side.toFixed(1)}px off its middle`);
      await ctx.close();
    },
  },
  {
    name: "story-hands-sized-per-story",
    report: "Nov 28: Rolling number animations: finger icon 20% smaller; Open system share sheet: finger icon 10% smaller",
    async run() {
      const { p, ctx } = await open();
      const size = k => p.evaluate(async k => { setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 700)); const d = document.querySelector("#canvas .dev"); return d ? [parseFloat(d.style.getPropertyValue("--fz7")), ...DEV_SIZE[d.classList.contains("land") ? "land" : "port"]] : null; }, k);
      for (const [k, f] of [["morphe_disable_rolling_number_animations", .8], ["morphe_open_system_share_sheet", .9]]) {
        const s = await size(k); ok(s, `${k}: no phone`);
        const base = Math.min(40, Math.min(s[1], s[2]) * .3);
        ok(Math.abs(s[0] - base * f) < .2, `${k}: hand ${s[0]}px, want ${(base * f).toFixed(1)}px (${f * 100}% of ${base.toFixed(1)}px)`);
      }
      await ctx.close();
    },
  },
  {
    name: "discretion-dialog-tap-lands-on-its-button",
    report: "Nov 28: Remove viewer discretion dialog: the area to press is faded, and the finger spawns at the wrong part instead of pressing I understand",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        stopScenario(); setPicker(false); goToSetting("morphe_remove_viewer_discretion_dialog");
        const t0 = performance.now(); let hit = null;
        while (performance.now() - t0 < 4000 && !hit) {
          await new Promise(r => requestAnimationFrame(r));
          const f = document.querySelector("#canvas .dev #scFinger.tap");
          if (f) { const dev = f.closest(".dev"), b = dev.querySelector(".ok7").getBoundingClientRect(), q = f.getBoundingClientRect(), d = dev.getBoundingClientRect(), k = d.width / dev.offsetWidth, band = devBand(dev);
            hit = { inside: q.left >= b.left - 1 && q.left <= b.right + 1 && q.top >= b.top - 1 && q.top <= b.bottom + 1, below: (b.bottom - d.top) / k - band[1] }; }
        }
        return hit;
      });
      ok(r, "the hand never tapped");
      ok(r.inside, "the hand tapped outside the I understand button");
      ok(r.below <= 0, `the I understand button reaches ${r.below.toFixed(0)}px into the faded cut`);
      await ctx.close();
    },
  },
  {
    name: "comparisons-keep-their-place-as-the-preview-resizes",
    report: "Nov 28: Remove viewer discretion dialog: on the second loop the preview moves up when it should stay put; may happen everywhere, bug pass",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { setPicker(false); quickSection("watch"); }); await new Promise(r => setTimeout(r, 400));
      const keys = await p.evaluate(() => Object.keys(SCN).filter(k => PREF[k]));
      const bad = [];
      for (const k of keys) {
        const r = await p.evaluate(async k => {
          stopScenario(); pairMemo = null; playScenario(k); await new Promise(r => setTimeout(r, 120));
          const top = () => { const d = document.querySelector("#canvas .scbox"); return d ? d.getBoundingClientRect().top : null; };
          if (scTurns) return null; // a story that turns a phone stays in the middle (its turn sweeps past both ends) and is laid out again mid-story anyway
          const c = $("canvas"), a = top();
          // the preview area still opening (or closing) while a round is on screen: the canvas grows
          c.style.bottom = "-60px"; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          const b = top(); c.style.bottom = ""; return a === null ? null : b - a;
        }, k);
        if (r !== null && Math.abs(r) > 1) bad.push(`${k}: moved ${r.toFixed(0)}px`);
      }
      await p.evaluate(() => stopScenario());
      ok(keys.length > 100, `setup: only ${keys.length} comparisons found`);
      ok(!bad.length, `${bad.length} comparison(s) move when the preview's height changes:\n       ` + bad.slice(0, 12).join("\n       "));
      await ctx.close();
    },
  },
  {
    name: "wheel-flashes-only-on-first-press",
    report: "Nov 28: at the end of the wheel animation the UI element flashes green every time; for sliders the flash must happen only on the first press or a press on the setting's card, not after every adjustment",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_caption_scale", wait = ms => new Promise(r => setTimeout(r, ms));
        setPicker(false); goToSetting(k); await wait(1800);
        let n = 0; const mo = new MutationObserver(ms => ms.forEach(m => { if (m.target.classList && m.target.classList.contains("flash") && !(m.oldValue || "").includes("flash")) n++; }));
        mo.observe(document.getElementById("app"), { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
        const wh = () => document.querySelector(`#list .wheel[data-wheel="${k}"]`);
        const press = el => { const b = el.getBoundingClientRect(), o = { bubbles: true, pointerId: 7, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, button: 0, isPrimary: true, pointerType: "touch" }; el.dispatchEvent(new PointerEvent("pointerdown", o)); el.dispatchEvent(new PointerEvent("pointercancel", o)); };
        const out = {};
        // a turn that comes to rest, then a second press on the same wheel
        wheelGlide(wh(), Number(wh().dataset.pos) + 2); await wait(1200);
        press(wh()); await wait(700);
        out.adjust = n;
        // pressing the wheel of a setting that is not selected yet: its first press flashes
        setPicker(false); goToSetting("morphe_hide_captions_button"); await wait(1800); n = 0;
        setPicker(false); quickSection("captions"); await wait(600);
        const w2 = wh(); if (w2) { w2.scrollIntoView({ block: "center" }); await wait(300); press(w2); await wait(900); }
        out.first = w2 ? n : -1; mo.disconnect();
        return out;
      });
      ok(r.adjust === 0, `the preview flashed ${r.adjust} time(s) after the wheel came to rest or was pressed again`);
      ok(r.first !== -1, "setup: the wheel was not in the list");
      ok(r.first > 0, "the first press on the wheel did not flash its part");
      await ctx.close();
    },
  },
  {
    name: "wheel-fills-its-card-height",
    report: "Nov 28 (14:15): revert the 20% shorter wheels; a wheel runs the full height of its card again",
    async run() {
      const { p, ctx } = await open();
      const m = k => p.evaluate(async k => { setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 700)); const w = document.querySelector(`#list .wheel[data-wheel="${k}"]`); if (!w) return null; return [w.getBoundingClientRect().height, w.parentElement.getBoundingClientRect().height]; }, k);
      for (const k of ["morphe_caption_scale", "morphe_enhanced_ambient_mode_dim_duration"]) {
        const r = await m(k); ok(r, `setup: ${k} wheel not found`);
        ok(Math.abs(r[0] - r[1]) < 1.5, `${k}: the wheel is ${r[0].toFixed(0)}px in a ${r[1].toFixed(0)}px control (it should fill it)`);
      }
      await ctx.close();
    },
  },
  {
    name: "wheel-fling-overshoots-a-little",
    report: "Nov 28: make the wheel overshoot slightly more than it does from flings",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const k = "morphe_enhanced_ambient_mode_blur", wait = ms => new Promise(r => setTimeout(r, ms));
        setPicker(false); goToSetting(k); await wait(900);
        const el = document.querySelector(`#list .wheel[data-wheel="${k}"]`); if (!el) return null;
        if (el.classList.contains("off")) { el.classList.remove("off"); }
        const b = el.getBoundingClientRect(), x = b.left + b.width / 2; let y = b.top + b.height / 2;
        const ev = (t, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 9, clientX: x, clientY: y, button: 0, isPrimary: true, pointerType: "touch" }));
        ev("pointerdown", y); for (let i = 0; i < 6; i++) { await new Promise(r => requestAnimationFrame(r)); y -= 14; ev("pointermove", y); } ev("pointerup", y);
        const p0 = Number(el.dataset.pos), seen = []; const t0 = performance.now();
        while (performance.now() - t0 < 1400) { await new Promise(r => requestAnimationFrame(r)); seen.push(Number(el.dataset.pos)); }
        const to = seen[seen.length - 1], dir = Math.sign(to - p0) || 1;
        return { over: Math.max(...seen.map(v => (v - to) * dir)), moved: Math.abs(to - p0) };
      });
      ok(r, "setup: wheel not found");
      ok(r.moved >= 1, `setup: the fling moved the wheel only ${r.moved.toFixed(2)} values`);
      ok(r.over > .1, `the fling overshot by only ${r.over.toFixed(2)} of a value`);
      ok(r.over < .5, `the fling overshot by ${r.over.toFixed(2)}: it would tick on to the next value`);
      await ctx.close();
    },
  },
  {
    name: "light-strength-is-the-lights-opacity",
    report: "Nov 28: Light strength doesn't appear to do anything (AmbientLightController: the light's paint alpha is the strength)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_enhanced_ambient_mode_strength"); await new Promise(r => setTimeout(r, 600));
        const at = v => { setPrefs({ morphe_enhanced_ambient_mode: true, morphe_enhanced_ambient_mode_strength: v }); const d = document.createElement("div"); d.innerHTML = SCENES.ambient(); const l = d.querySelector('[data-k="morphe_enhanced_ambient_mode"] > div'); return l ? Number(l.style.opacity) : null; };
        return [at(10), at(100)];
      });
      ok(r[0] != null, "setup: light layer not found");
      ok(Math.abs(r[0] - .1) < .01 && Math.abs(r[1] - 1) < .01, `the light's opacity is ${r[0]} at 10% and ${r[1]} at 100% (Morphe: 0.1 and 1)`);
      await ctx.close();
    },
  },
  {
    name: "player-overlay-opacity-dims-the-video-not-the-buttons",
    report: "Nov 28 correctness pass: Player overlay opacity is the dark scrim (CustomPlayerOverlayOpacityPatch), Control buttons background opacity the round backgrounds behind the buttons (HidePlayerOverlayButtonsPatch)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_player_overlay_opacity"); await new Promise(r => setTimeout(r, 600));
        const alpha = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return 0; const a = m[1].split(",").map(Number); return a.length > 3 ? a[3] : 1; };
        const at = v => { setPrefs(v); renderStage(); const st = document.getElementById("stage"), ctrls = st.querySelector(".ctrls"), btn = st.querySelector('.ctrls [data-k="morphe_hide_cast_button"] .pbtn'), scrim = st.querySelector(".pscrim");
          return { ctrls: ctrls ? Number(getComputedStyle(ctrls).opacity) : null, btn: btn ? alpha(getComputedStyle(btn).backgroundColor) : null, scrim: scrim ? alpha(getComputedStyle(scrim).backgroundColor) : null }; };
        return { clear: at({ morphe_player_overlay_opacity: 0, morphe_player_control_buttons_background_opacity: 90, morphe_hide_player_control_buttons_background: false }),
          full: at({ morphe_player_overlay_opacity: 100, morphe_player_control_buttons_background_opacity: 90 }),
          hidden: at({ morphe_hide_player_control_buttons_background: true }) };
      });
      ok(r.clear.ctrls === 1, `the buttons fade to ${r.clear.ctrls} at overlay opacity 0 (Morphe keeps them, only the scrim goes)`);
      ok(r.clear.scrim != null && r.clear.scrim < .01 && r.full.scrim > .3, `the scrim is ${r.clear.scrim} at 0% and ${r.full.scrim} at 100%`);
      ok(r.clear.btn != null && Math.abs(r.clear.btn - .9) < .02, `a control button's round background is ${r.clear.btn} at 90% (Morphe: 0.9)`);
      ok(r.hidden.btn != null && r.hidden.btn < .01, `with the backgrounds hidden a button still has ${r.hidden.btn}`);
      await ctx.close();
    },
  },
  {
    name: "sliders-move-over-morphes-range",
    report: "Nov 28 correctness pass: the wheels and previews used guessed ranges (caption size up to 300%, Morphe stops at 150%); SeekBarConfig ranges and clampToRange are the truth",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
        for (const k of ["morphe_caption_scale", "morphe_enhanced_ambient_mode_strength", "morphe_niconico_comments_font_size", "morphe_swipe_speed_zone_height"]) {
          setPicker(false); goToSetting(k); await wait(500);
          const w = document.querySelector(`#list .wheel[data-wheel="${k}"]`); out[k] = w ? [+w.dataset.min, +w.dataset.max, +w.dataset.step] : null;
        }
        setPrefs({ morphe_caption_scale: 300 }); const d = document.createElement("div"); d.innerHTML = SCENES.captions();
        out.capPx = parseFloat(d.querySelector("#capLine").style.fontSize);
        return out;
      });
      const want = { morphe_caption_scale: [30, 150, 5], morphe_enhanced_ambient_mode_strength: [10, 100, 5], morphe_niconico_comments_font_size: [12, 40, 1], morphe_swipe_speed_zone_height: [5, 75, 1] };
      for (const k in want) ok(r[k] && r[k].join() === want[k].join(), `${k} wheel runs ${r[k]} (Morphe: ${want[k]})`);
      ok(Math.abs(r.capPx - 21) < .2, `a caption size of 300% draws ${r.capPx}px captions (Morphe clamps to 150%: 21px)`);
      await ctx.close();
    },
  },
  {
    name: "material-you-themes-colour-new-content-indicators",
    report: "Nov 28 correctness pass: Material You (Pure black) looked the same as Pure black; Morphe colours the new content dot and the notification count from the Material You palette (ThemeColorPatch.getIndicatorColor)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_theme_color_dark"); await new Promise(r => setTimeout(r, 600));
        const at = v => { setPrefs({ morphe_theme_color_dark: v }); const d = document.createElement("div"); d.innerHTML = SCENES.look(); const n = d.querySelector(".ncount7"); const d2 = document.createElement("div"); d2.innerHTML = SCENES.nav(); const dot = d2.querySelector('[data-k="morphe_hide_navigation_new_content_dot"] > span');
          return [n ? n.style.background : null, dot ? dot.style.background : null]; };
        return { black: at("PURE_BLACK"), you: at("MATERIAL_YOU_PURE_BLACK") };
      });
      ok(r.black[0] && r.you[0], "setup: no notification count on the bell");
      ok(r.black[0] !== r.you[0], `the count is ${r.you[0]} with Material You (Pure black), the same as Pure black`);
      ok(r.black[1] && r.black[1] !== r.you[1], `the Subscriptions dot is ${r.you[1]} with Material You (Pure black) and ${r.black[1]} with Pure black`);
      await ctx.close();
    },
  },
  {
    name: "story-pills-stay-off-dialogs-and-sheets",
    report: "Nov 28 (14:35): Remove viewer discretion dialog, the black pill overlaps the dialog in the animation; the same rule for every story that opens a dialog or a sheet",
    async run() {
      const { p, ctx } = await open();
      const keys = await p.evaluate(() => Object.keys(SCN).filter(k => inVersion(k) && /sheet7\(|dlg7/.test(String(SCN[k]))));
      ok(keys.includes("morphe_remove_viewer_discretion_dialog"), "setup: the discretion story was not found");
      const bad = [];
      for (const k of keys) {
        const r = await p.evaluate(async k => {
          setPicker(false); goToSetting(k); const out = new Set(), t0 = performance.now();
          const box = e => e.getBoundingClientRect(), op = e => { let o = 1; for (let x = e; x && !x.classList.contains("dev"); x = x.parentElement) o *= parseFloat(getComputedStyle(x).opacity); return o; };
          while (performance.now() - t0 < 3600) {
            await new Promise(r => setTimeout(r, 60));
            for (const dev of document.querySelectorAll("#canvas .dev")) {
              const panels = [...dev.querySelectorAll(".dlg7, .sh7")].filter(e => op(e) > .6).map(box);
              for (const t of dev.querySelectorAll(".toastin")) {
                if (op(t) < .6 || t.getAnimations().some(a => a.playState === "running")) continue;
                const a = box(t);
                for (const b of panels) { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 2 && h > 2) out.add(`"${t.textContent.trim()}" on a ${b.height > 0 ? "panel" : ""} by ${Math.round(h)}px`); }
              }
            }
          }
          return [...out];
        }, k);
        if (r.length) bad.push(`${k.slice(7)}: ${r.join(", ")}`);
      }
      ok(!bad.length, `pills drawn over a dialog or sheet: ${bad.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "discretion-pills-sit-under-the-dialog",
    report: "Nov 28 (14:55, 15:05): Remove viewer discretion dialog, move the pills on both sides to the bottom part (the first fix moved them above the dialog), then even lower",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_remove_viewer_discretion_dialog"); await new Promise(r => setTimeout(r, 1500));
        return [...document.querySelectorAll("#canvas .dev")].map(d => { const t = d.querySelector(".t7"), g = d.querySelector(".dlg7"), k = d.getBoundingClientRect().height / d.offsetHeight, b = d.getBoundingClientRect();
          return { k, pill: t && t.getBoundingClientRect().top, pillB: t && t.getBoundingClientRect().bottom, dlg: g && g.getBoundingClientRect().bottom, bandB: b.top + (d.clientTop + devBand(d)[1]) * k }; });
      });
      ok(r.length === 2 && r.every(x => x.pill != null), "setup: two phones with a pill");
      for (const x of r) ok(x.pill >= x.dlg + 1 && x.pillB <= x.bandB + .5 && x.bandB - x.pillB < 12, `a pill sits at ${Math.round(x.pill)}-${Math.round(x.pillB)}px; it belongs under the dialog (${Math.round(x.dlg)}px) at the bottom of the shown phone (${Math.round(x.bandB)}px)`);
      for (const x of r) ok((x.pill - x.dlg) / x.k >= 18, `a pill is only ${((x.pill - x.dlg) / x.k).toFixed(0)} phone px under the dialog (it belongs well below it, 18 or more)`);
      ok(Math.abs(r[0].pillB - r[1].pillB) < 1, `the two pills end at ${Math.round(r[0].pillB)}px and ${Math.round(r[1].pillB)}px (the same height on both phones)`);
      await ctx.close();
    },
  },
  {
    name: "toggle-glides-land-without-a-jump",
    report: "Nov 28: at the end of the toggles' colour glide the round colour turned into the resting pill abruptly, like a dropped frame (every toggle style and design)",
    async run() {
      // Each kind of toggle in each UI design: near its end the glide plays at a tenth of its speed (DevTools'
      // animation speed) and is filmed; from 60 ms before the end to 200 ms after it no frame may change much
      // from the one before. The old end swapped the merged, rounder colour for the resting pill in one go.
      const CASES = [["lt7", "yt"], ["lt7", "glass"], ["sw", "m3"], ["sw", "glass"], ["opt", "m3"], ["opt", "glass"], ["seg", "yt"], ["seg", "glass"]];
      const LIMIT = 8, bad = [];
      for (const [k, th] of CASES) {
        const { p, ctx } = await open();
        await p.evaluate(([th, k]) => {
          theme = th; applyTheme(); if (k === "sw") design = "toggles"; setPicker(false); renderAll();
          goToSetting(k === "opt" ? "morphe_shorts_player_type" : "morphe_hide_share_button");
          document.head.insertAdjacentHTML("beforeend", "<style>#stick{visibility:hidden!important}</style>"); // the list under the preview
        }, [th, k]);
        await sleep(1000);
        const cdp = await ctx.newCDPSession(p); await cdp.send("Animation.enable");
        const err = await p.evaluate(k => {
          const row = document.querySelector('[data-row="morphe_hide_share_button"]'); let el;
          if (k === "lt7") { const x = row.querySelector(".lt7"), sp = [...x.querySelectorAll(":scope > span")]; el = x.dataset.at === "l" ? sp[sp.length - 1] : sp[0]; }
          else if (k === "sw") el = row.querySelector(".sw");
          else if (k === "opt") { const g = [...document.querySelectorAll("#list .ctl.optgrid")].find(e => e.offsetParent); el = g && g.querySelector('.opt:not([aria-pressed="true"])'); }
          else el = document.querySelector('.appbar .seg button[aria-pressed="false"]');
          if (!el) return "no " + k;
          el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerType: "mouse" })); el.click();
          const box = document.querySelector(".gliding > .glayer")?.parentElement; if (!box || !box._glide) return "no glide for " + k;
          const r = box.getBoundingClientRect(); window.__gl = { a: box._glide.anims[0], clip: [r.left - 4, r.top - 4, r.width + 8, r.height + 8] };
          window.__gl.dur = window.__gl.a.effect.getTiming().duration; return "";
        }, k);
        if (err) { bad.push(`${k}/${th}: setup: ${err}`); await ctx.close(); continue; }
        const now = () => p.evaluate(() => /finished|idle/.test(window.__gl.a.playState) ? null : window.__gl.a.currentTime);
        const [dur, c] = await p.evaluate(() => [window.__gl.dur, window.__gl.clip]);
        for (let i = 0; i < 300; i++) { const t = await now(); if (t === null || t >= dur - 150) break; await sleep(5); }
        await cdp.send("Animation.setPlaybackRate", { playbackRate: .1 });
        const shots = [], times = []; let endAt = 0;
        for (let i = 0; i < 400; i++) {
          const t = await now(); shots.push((await p.screenshot({ clip: { x: c[0], y: c[1], width: c[2], height: c[3] } })).toString("base64")); times.push(t);
          if (t === null && !endAt) endAt = Date.now();
          if (endAt && Date.now() - endAt > 2000) break; // 200 ms of glide time after the end
        }
        const diffs = await p.evaluate(async list => {
          const imgs = await Promise.all(list.map(u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + u; })));
          const cv = document.createElement("canvas"); cv.width = imgs[0].width; cv.height = imgs[0].height; const cx = cv.getContext("2d", { willReadFrequently: true });
          const px = imgs.map(i => { cx.clearRect(0, 0, cv.width, cv.height); cx.drawImage(i, 0, 0); return cx.getImageData(0, 0, cv.width, cv.height).data; });
          return px.slice(1).map((q, i) => { const a = px[i]; let n = 0; for (let j = 0; j < a.length; j += 4) if (Math.max(Math.abs(a[j] - q[j]), Math.abs(a[j + 1] - q[j + 1]), Math.abs(a[j + 2] - q[j + 2])) > 24) n++; return n; });
        }, shots);
        const late = diffs.map((d, i) => [d, times[i]]).filter(([, t]) => t === null || t >= dur - 60);
        ok(late.length > 4 && times.includes(null), `${k}/${th}: setup: the glide's end was not filmed (${shots.length} frames)`);
        const worst = late.reduce((m, x) => x[0] > m[0] ? x : m, [0, 0]);
        if (worst[0] > LIMIT) bad.push(`${k}/${th}: ${worst[0]} pixels changed in one frame at ${worst[1] === null ? "the end" : Math.round(worst[1]) + " of " + Math.round(dur) + " ms"}`);
        await ctx.close();
      }
      ok(!bad.length, "a glide ends with a jump: " + bad.join("; "));
    },
  },
  {
    name: "two-way-toggle-label-turns-with-the-glide",
    report: "Nov 28: on a two-way toggle (Hide | Show) the new label only changed colour after the colour glide had ended",
    async run() {
      const { p, ctx } = await open();
      await p.evaluate(() => { setPicker(false); goToSetting("morphe_hide_share_button"); }); await sleep(900);
      const lbl = () => p.evaluate(() => { const x = document.querySelector('[data-row="morphe_hide_share_button"] .lt7'); const sp = [...x.querySelectorAll(":scope > span:not(.glayer)")]; return { at: x.dataset.at, gliding: x.classList.contains("gliding"), c: sp.map(e => getComputedStyle(e).color) }; });
      const before = await lbl();
      // tap the other side: its label takes the picked colour while the colour still travels (.3 s)
      await p.evaluate(() => { const x = document.querySelector('[data-row="morphe_hide_share_button"] .lt7'), sp = [...x.querySelectorAll(":scope > span")]; (x.dataset.at === "l" ? sp[sp.length - 1] : sp[0]).click(); });
      await sleep(420);
      const mid = await lbl();
      await sleep(1200);
      const fin = await lbl();
      ok(fin.at !== before.at, `setup: the toggle did not change (${before.at} -> ${fin.at})`);
      ok(mid.gliding, "setup: the glide was already over when the label was read");
      const i = fin.at === "l" ? 0 : 1;
      ok(mid.c[i] === fin.c[i], `the picked label is ${mid.c[i]} during the glide and ${fin.c[i]} only after it`);
      await ctx.close();
    },
  },
  {
    name: "sub-settings-pill-never-blinks",
    report: "Nov 28: hiding/unhiding the locked settings dropdown flashes while the parent is Off (fixed earlier only for a parent that is On)",
    async run() {
      const { p, ctx } = await open();
      // the pill of a parent, watched every frame through a tap on it: it must stay, and never be fainter than both
      // of its resting looks (swapped out and faded in from nothing, it blinked)
      const watch = (k, on) => p.evaluate(async ([k, on]) => {
        setPicker(false); peekPar = null; collapsed.clear(); setPref(k, on); commit(); quickSection(sectionOf(k)); await new Promise(r => setTimeout(r, 800));
        document.querySelector(`#list [data-row="${k}"]`).scrollIntoView({ block: "center" }); await new Promise(r => setTimeout(r, 400));
        const pill = () => document.querySelector(`#list [data-row="${k}"] .ttl .kidbtn`), out = [];
        for (const step of ["show", "hide"]) {
          const b = pill(); if (!b) return { err: "no sub-settings pill on " + k };
          const kind = b.matches("[data-kidpeek]") ? "lock" : b.matches("[data-kidtoggle]") ? "count" : "other", from = +getComputedStyle(b).opacity;
          let low = 9, gone = 0; const t0 = performance.now(); b.click();
          await new Promise(res => { const f = () => { const x = pill(); if (!x) gone++; else low = Math.min(low, +getComputedStyle(x).opacity); if (performance.now() - t0 < 700) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
          out.push({ step, kind, from, to: +getComputedStyle(pill()).opacity, low, gone });
        }
        return { out };
      }, [k, on]);
      for (const [k, on, kind] of [["morphe_niconico_comments", false, "lock"], ["morphe_niconico_comments", true, "count"], ["morphe_enhanced_ambient_mode", false, "lock"]]) {
        const r = await watch(k, on); ok(!r.err, "setup: " + r.err);
        for (const s of r.out) {
          ok(s.kind === kind, `setup: ${k} ${on ? "On" : "Off"} shows a ${s.kind} pill, expected a ${kind} pill`);
          ok(!s.gone, `${k} ${on ? "On" : "Off"}, ${s.step}: the pill was missing for ${s.gone} frames`);
          ok(s.low >= Math.min(s.from, s.to) - .03, `${k} ${on ? "On" : "Off"}, ${s.step}: the pill dropped to ${s.low.toFixed(2)} between ${s.from} and ${s.to} (a blink)`);
        }
      }
      await ctx.close();
    },
  },
  {
    name: "ambient-fullscreen-lights-only-the-bars",
    report: "Nov 28: inspect code and animation for Ambient mode in fullscreen (the glow was drawn all around a small video; Morphe only blackens the fullscreen player's background, seen in the bars beside the video)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); quickSection("ambient"); await new Promise(r => setTimeout(r, 500)); select("morphe_disable_fullscreen_ambient_mode", "list"); await new Promise(r => setTimeout(r, 1400));
        return [...document.querySelectorAll("#canvas .dev")].map(dev => {
          const d = dev.getBoundingClientRect(), v = dev.querySelector(".fsv7")?.getBoundingClientRect(), g = dev.querySelector(".am7");
          return v && g ? { land: dev.classList.contains("land"), top: (v.top - d.top) / d.height, bottom: (d.bottom - v.bottom) / d.height, left: (v.left - d.left) / d.width, right: (d.right - v.right) / d.width, glow: +getComputedStyle(g).opacity, words: dev.querySelectorAll(".toastin").length } : null;
        });
      });
      ok(r.length === 2 && r.every(Boolean), "setup: the story did not draw two fullscreen phones with a video and a light");
      for (const d of r) {
        ok(d.land, "the phone is not in fullscreen (landscape)");
        ok(d.top < .06 && d.bottom < .06, `the video does not fill the screen's height (gaps ${d.top.toFixed(2)} / ${d.bottom.toFixed(2)}): fullscreen has no light above or below it`);
        ok(d.left > .04 && d.right > .04 && d.left < .2 && d.right < .2, `the bars beside the video are ${d.left.toFixed(2)} / ${d.right.toFixed(2)} of the screen`);
        ok(!d.words, "a sentence is drawn on the phone (no sentences in redrawn animations)");
      }
      const glow = r.map(d => d.glow).sort();
      ok(glow[0] < .05 && glow[1] > .4, `one phone should have black bars and the other lit bars, the lights are ${glow.join(" and ")}`);
      await ctx.close();
    },
  },
  {
    name: "light-smoothing-and-dim-duration-play-live-over-a-film",
    report: "Nov 28: Light smoothing and Dim duration need a good animation that changes live, with a sample video on repeat",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        setPicker(false); setPref("morphe_enhanced_ambient_mode", true); commit(); quickSection("ambient"); await wait(500);
        const devs = () => [...document.querySelectorAll("#canvas .dev")], rgb = s => (s.match(/rgb\((\d+), ?(\d+), ?(\d+)\)/) || []).slice(1).map(Number);
        const gap = dev => { const a = rgb(dev.querySelector(".apl7 > div").style.background), b = rgb(dev.querySelector(".aml7").style.backgroundImage); return a.length && b.length ? Math.max(...a.map((x, i) => Math.abs(x - b[i]))) : -1; };
        // Light smoothing: the film cuts on, the light of the 0 s phone is on it, the other one trails
        const SM = "morphe_enhanced_ambient_mode_smoothing"; select(SM, "list"); await wait(900);
        if (!SCN[SM] || devs().length !== 2) return { err: "Light smoothing has no comparison of its own" };
        const shots = new Set(), gaps = [[], []], labels = [...document.querySelectorAll("#canvas .dl7 > span")].map(e => e.textContent.trim());
        for (let i = 0; i < 40; i++) { devs().forEach((d, n) => { shots.add(d.querySelector(".apl7 > div").style.background); gaps[n].push(gap(d)); }); await wait(100); }
        // live: the slider goes to 0 and the trailing phone's light closes in on its film, the film carrying on
        const film0 = devs()[1].querySelector(".apl7 > div").style.background;
        const src = document.querySelector(`#list input.wsrc[data-set="${SM}"]`); src.value = "1"; src.dispatchEvent(new Event("input", { bubbles: true })); await wait(450);
        const liveLabel = [...document.querySelectorAll("#canvas .dl7 > span")].map(e => e.textContent.trim()), liveGap = gap(devs()[1]);
        // Dim duration: the page is scrolled, the light dims on both, comes back early with 0 s and late with 3 s
        const DD = "morphe_enhanced_ambient_mode_dim_duration"; setPref(SM, 0); commit(); select(DD, "list"); await wait(600);
        if (!SCN[DD] || devs().length !== 2) return { err: "Dim duration has no comparison of its own" };
        const dl = [...document.querySelectorAll("#canvas .dl7 > span")].map(e => e.textContent.trim()), op = [[], []], moved = new Set(), dshots = new Set(), finger = new Set();
        for (let i = 0; i < 62; i++) { devs().forEach((d, n) => { op[n].push(+getComputedStyle(d.querySelector(".aml7")).opacity); if (!n) { moved.add(Math.round(new DOMMatrix(getComputedStyle(d.querySelector(".acn7")).transform).m42)); dshots.add(d.querySelector(".apl7 > div").style.background); finger.add(getComputedStyle(d.querySelector(".finger")).opacity > .5); } }); await wait(100); }
        return { shots: shots.size, gaps, labels, film0, liveLabel, liveGap, dl, op, moved: moved.size, dshots: dshots.size, finger: finger.size };
      });
      ok(!r.err, r.err);
      ok(r.shots >= 3, `the sample film showed ${r.shots} shots in 4 s, it does not play on repeat`);
      ok(r.labels[0] === "0 s" && r.labels[1] === "1.5 s", `the phones are labelled ${r.labels.join(" | ")}, expected 0 s | 1.5 s (Morphe shows the stored 15 as 1.5 s)`);
      ok(Math.max(...r.gaps[0]) <= 2, `with 0 s the light is up to ${Math.max(...r.gaps[0])} levels off its film: it should follow it closely`);
      ok(Math.max(...r.gaps[1]) > 40 && Math.min(...r.gaps[1]) < Math.max(...r.gaps[1]) - 20, `with 1.5 s the light does not trail the film and close in (gaps ${Math.min(...r.gaps[1])} to ${Math.max(...r.gaps[1])})`);
      ok(r.liveLabel[1] === "0.1 s", `moving the slider did not redraw the comparison (label ${r.liveLabel[1]})`);
      ok(r.dl.join("|") === "3 s|0 s", `Dim duration's phones are labelled ${r.dl.join(" | ")}, expected 3 s | 0 s`);
      ok(r.moved >= 5 && r.finger === 2, "Dim duration: the page is not scrolled by a finger");
      ok(r.dshots >= 3, "Dim duration: the sample film does not play on repeat");
      const low = r.op.map(o => Math.min(...o)), hi = r.op.map(o => Math.max(...o)), dimmed = r.op.map(o => o.filter(x => x < .3).length);
      ok(low.every(x => x < .3) && hi.every(x => x > .7), `Dim duration: the light should dim to a quarter and come back on both phones (lowest ${low.join(" / ")}, highest ${hi.join(" / ")})`);
      ok(dimmed[0] > dimmed[1] + 15, `Dim duration: with 3 s the light stayed dim for ${dimmed[0] / 10} s, with 0 s for ${dimmed[1] / 10} s: the wait is not shown`);
      await ctx.close();
    },
  },
  {
    name: "comments-stories-fit-and-point",
    report: "Nov 28: Copy comments' finger icon is offset; Search comments' search box is cut off; Comments section in Home feed refined from Morphe's code",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), go = async (k, ms) => { quickSection(sectionOf(k)); await wait(500); select(k, "list"); await wait(ms); };
        setPicker(false);
        await go("morphe_copy_comments", 800);
        const hold = [...document.querySelectorAll("#canvas .dev")].map(dev => { const f = dev.querySelector(".finger").getBoundingClientRect(), c = dev.querySelector(".cm7").getBoundingClientRect(); return { in: (f.top - c.top) / c.height, x: (f.left - c.left) / c.width, held: dev.querySelector(".finger").classList.contains("hold") }; });
        // every dialog a story draws inside a phone stays inside it, with all it holds
        const dialogs = {};
        for (const [k, ms] of [["morphe_search_comments", 1300], ["morphe_copy_select_text", 1300], ["morphe_remove_viewer_discretion_dialog", 300]]) {
          await go(k, ms);
          const out = []; document.querySelectorAll("#canvas .dev").forEach(dev => dev.querySelectorAll(".dlg7").forEach(d => { const b = dev.getBoundingClientRect(), q = d.getBoundingClientRect(); const far = Math.max(q.right, ...[...d.querySelectorAll("*")].map(e => e.getBoundingClientRect().right)); out.push({ over: far - (b.right - dev.clientLeft * b.width / dev.offsetWidth), left: q.left - b.left }); }));
          dialogs[k] = out;
        }
        await go("morphe_hide_comments_section_in_home_feed", 300);
        const home = [...document.querySelectorAll("#canvas .dev")].map(dev => { const t = dev.querySelector(".tgt7"); return { teaser: !!t?.querySelector(".hfc7"), count: /Comments\s*1\.2K/.test(t?.textContent || ""), dots: t?.querySelectorAll("i").length || 0, video: !!t?.previousElementSibling?.querySelector(".th7"), sit: document.querySelector("#canvas .sit")?.textContent.trim() || "" }; });
        await wait(1500);
        const after = [...document.querySelectorAll("#canvas .dev")].map(dev => ({ gone: dev.querySelector(".tgt7").getBoundingClientRect().height < 2, videos: [...dev.querySelectorAll(".th7")].filter(e => e.getBoundingClientRect().height > 5).length }));
        return { hold, dialogs, home, after };
      });
      ok(r.hold.length === 2, "setup: Copy comments did not draw two phones");
      for (const h of r.hold) ok(h.held && h.in > .25 && h.in < .75 && h.x > .1 && h.x < .9, `Copy comments: the finger holds ${(h.in * 100).toFixed(0)}% down the comment (${(h.x * 100).toFixed(0)}% across), not its middle`);
      for (const [k, ds] of Object.entries(r.dialogs)) { ok(ds.length, `setup: ${k} drew no dialog`); for (const d of ds) ok(d.over <= .5 && d.left >= 0, `${k}: the dialog runs ${d.over.toFixed(1)}px out of the phone's right side`); }
      ok(r.home.length === 2 && r.home.every(h => h.teaser && h.count && h.dots >= 2 && h.video), `Comments section in Home feed is not drawn as the teaser attached to a video's card: ${JSON.stringify(r.home)}`);
      ok(r.home.every(h => !h.sit), "Comments section in Home feed still has a blue line");
      ok(r.after.filter(a => a.gone).length === 1 && r.after.every(a => a.videos === 2), `only the teaser should go on the Hide phone, both videos stay: ${JSON.stringify(r.after)}`);
      await ctx.close();
    },
  },
  {
    name: "morphe-questions-and-dialogs-in-the-editors-design",
    report: "Nov 28: \"Videos hidden, all time\" opened a plain white box that doesn't follow the redesign; do a pass for similar boxes (Morphe's confirmations before a change, its rows' own simple dialogs)",
    async run() {
      // 1. a setting Morphe asks about before it leaves its default: asked in the editor's dialog, web and App view
      for (const page of ["index.html", "app/index.html"]) {
        const { p, ctx, errors } = await open(page, { touch: page !== "index.html" });
        const r = await p.evaluate(async () => {
          const wait = ms => new Promise(r => setTimeout(r, ms)), K = "morphe_spoof_video_streams", F = "morphe_change_form_factor";
          const calls = []; let native = 0; window.confirm = () => { native++; return true; }; window.alert = () => { native++; };
          if (window.MorpheApp) { Object.assign(window.MorpheApp, { set: (k, v) => calls.push(["set", k, v]), setConfirmed: (k, v) => calls.push(["setConfirmed", k, v]) }); LIVE.values[K] = true; LIVE.values[F] = defaults[F]; }
          setPicker(false); if (state[K] !== true) return { err: "setup: Spoof video streams is not on by default" };
          goToSetting(K); await wait(1200);
          const sw = () => document.querySelector(`#list [data-row="${K}"] [data-sw], #list [data-row="${K}"] .lt7`), on = () => sw()?.getAttribute("aria-checked");
          const open = () => $("dlg").classList.contains("open") && $("dlgBox").dataset.confirm === K, out = { was: on() };
          toggle(K); await wait(500);
          out.asked = open(); out.text = $("dlgBox").textContent; out.design = $("dlgBox").querySelectorAll(".dbtn.primary[data-dlg-ok], .dbtn.tonal[data-dlg-cancel]").length; out.drawnWhileAsking = on(); out.sentWhileAsking = calls.length;
          $("dlgBox").querySelector("[data-dlg-cancel]").click(); await wait(500);
          out.afterCancel = [state[K], on(), $("dlg").classList.contains("open"), calls.length];
          toggle(K); await wait(400); $("dlg").click(); await wait(500); // left by a tap beside it
          out.afterLeave = [state[K], on(), $("dlg").classList.contains("open")];
          toggle(K); await wait(400); $("dlgBox").querySelector("[data-dlg-ok]").click(); await wait(700);
          out.afterOk = [state[K], on(), $("dlg").classList.contains("open")]; out.calls = calls.slice();
          toggle(K); await wait(500); out.backToDefault = [state[K], $("dlg").classList.contains("open")]; // to its default: Morphe does not ask
          // a list setting: its option pills ask too
          goToSetting(F); await wait(1200);
          const pill = [...document.querySelectorAll(`#list [data-row="${F}"] button.opt[data-set]`)].find(b => b.getAttribute("aria-pressed") !== "true");
          if (pill) { pill.click(); await wait(500); out.pillAsked = $("dlg").classList.contains("open") && $("dlgBox").dataset.confirm === F; out.list = $("dlgBox").querySelectorAll(".dbody li").length; $("dlgBox").querySelector("[data-dlg-cancel]").click(); await wait(400); out.pillBack = sameVal(state[F], defaults[F]); }
          out.native = native; return out;
        });
        ok(!r.err, r.err); const at = page === "index.html" ? "web" : "App view";
        ok(r.asked && r.design === 2, `${at}: turning Spoof video streams off did not ask in the editor's dialog (OK and Cancel in its buttons)`);
        ok(/may cause playback issues/.test(r.text) && /proceed/i.test(r.text), `${at}: the dialog does not carry Morphe's question and text: "${r.text.slice(0, 80)}"`);
        ok(r.drawnWhileAsking === r.was && r.sentWhileAsking === 0, `${at}: the change was drawn or sent before it was confirmed`);
        ok(r.afterCancel[0] === true && r.afterCancel[1] === r.was && !r.afterCancel[2] && r.afterCancel[3] === 0, `${at}: Cancel did not put the setting back (${JSON.stringify(r.afterCancel)})`);
        ok(r.afterLeave[0] === true && !r.afterLeave[2], `${at}: leaving the dialog did not put the setting back (${JSON.stringify(r.afterLeave)})`);
        ok(r.afterOk[0] === false && r.afterOk[1] !== r.was && !r.afterOk[2], `${at}: OK did not make the change (${JSON.stringify(r.afterOk)})`);
        if (page !== "index.html") ok(r.calls.length === 1 && r.calls[0][0] === "setConfirmed", `App view: the confirmed change should be saved once, without the app asking again: ${JSON.stringify(r.calls)}`);
        ok(r.backToDefault[0] === true && !r.backToDefault[1], `${at}: going back to the default asked, Morphe does not`);
        ok(r.pillAsked && r.list >= 3 && r.pillBack, `${at}: Change form factor's options did not ask with Morphe's list of changes, or Cancel kept the choice (${r.pillAsked}, ${r.list}, ${r.pillBack})`);
        ok(!r.native, `${at}: a browser dialog was used`);
        ok(!errors.length, `${at}: page errors: ${errors.join("; ")}`);
        await ctx.close();
      }
      // 2. a simple dialog of Morphe's own, handed over by the app: drawn as the editor's dialog, answered through the app
      const { p, ctx, errors } = await open("app/index.html", { touch: true });
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), calls = [];
        Object.assign(window.MorpheApp, { dialogButton: (id, i, typed) => calls.push(["button", id, i, typed]), dialogCancel: id => calls.push(["cancel", id]) });
        const out = {};
        out.handled = morpheNativeDialog({ id: 7, title: "Reset the count of videos hidden?", texts: [], inputs: [], buttons: [{ label: "Cancel", primary: false }, { label: "OK", primary: true }] }); await wait(500);
        const box = $("dlgBox"), btns = () => [...box.querySelectorAll(".acts .dbtn")].map(b => [b.textContent, b.classList.contains("primary")]);
        out.open = $("dlg").classList.contains("open"); out.title = box.querySelector("h2")?.textContent; out.btns = btns(); out.bg = getComputedStyle(box).backgroundColor; out.radius = parseFloat(getComputedStyle(box).borderRadius);
        box.querySelector(".dbtn.primary").click(); await wait(400);
        out.afterOk = [$("dlg").classList.contains("open"), calls.slice()]; calls.length = 0;
        // one with a text to type, left by a tap beside it; then one Morphe closes itself
        morpheNativeDialog({ id: 8, title: "Change API URL", texts: ["The address to use"], inputs: [{ value: "https://a", hint: "URL", multi: false, number: false }], buttons: [{ label: "Reset", primary: false }, { label: "Cancel", primary: false }, { label: "OK", primary: true }] }); await wait(450);
        const inp = box.querySelector("input.ndin"); out.input = inp && inp.value; if (inp) inp.value = "https://b"; out.msg = box.querySelector(".dbody p")?.textContent; out.btns3 = btns();
        [...box.querySelectorAll(".dbtn")].find(b => b.textContent === "Reset").click(); await wait(400); out.typed = calls.slice(); calls.length = 0;
        morpheNativeDialog({ id: 9, title: "A", texts: ["b"], inputs: [], buttons: [{ label: "OK", primary: true }] }); await wait(400); $("dlg").click(); await wait(400); out.left = [$("dlg").classList.contains("open"), calls.slice()]; calls.length = 0;
        morpheNativeDialog({ id: 10, title: "A", texts: ["b"], inputs: [], buttons: [{ label: "OK", primary: true }] }); await wait(400); morpheNativeDialogClosed(10); await wait(400); out.closed = [$("dlg").classList.contains("open"), calls.length];
        out.bad = morpheNativeDialog({ id: 11, title: "x", buttons: [] });
        return out;
      });
      ok(r.handled === true && r.open && r.title === "Reset the count of videos hidden?", "a dialog handed over by the app is not shown as the editor's dialog");
      ok(r.btns.length === 2 && r.btns[0][0] === "OK" && r.btns[0][1] && !r.btns[1][1], `its buttons are not the editor's (main action first): ${JSON.stringify(r.btns)}`);
      ok(r.radius >= 12 && !/255, 255, 255/.test(r.bg), `it is a plain white box (${r.bg}, radius ${r.radius})`);
      ok(!r.afterOk[0] && JSON.stringify(r.afterOk[1]) === JSON.stringify([["button", 7, 1, "[]"]]), `OK should close it and press Morphe's own button 1: ${JSON.stringify(r.afterOk)}`);
      ok(r.input === "https://a" && r.msg === "The address to use" && r.btns3.length === 3, "a dialog with a field does not show its text, value and three buttons");
      ok(JSON.stringify(r.typed) === JSON.stringify([["button", 8, 0, '["https://b"]']]), `the typed text is not passed on with the button: ${JSON.stringify(r.typed)}`);
      ok(!r.left[0] && JSON.stringify(r.left[1]) === JSON.stringify([["cancel", 9]]), `leaving the dialog should cancel Morphe's: ${JSON.stringify(r.left)}`);
      ok(!r.closed[0] && r.closed[1] === 0, "a dialog Morphe closed itself stays open in the editor, or is cancelled a second time");
      ok(r.bad === false, "a dialog without buttons must be left to Morphe");
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "card-opens-with-its-growth-right-after-back",
    report: "Nov 28: App > Miscellaneous, Back, then Browsing quickly: the main menu flashed over the new screen, or the opening animation was skipped",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      const cdp = await ctx.newCDPSession(p), bad = [];
      await p.evaluate(() => { lastTab.g_app = "misc"; if (!pickerOpen) setPicker(true); }); await sleep(800);
      // where each card rests on the still menu page: a quick tap aims there, wherever the menu is on its way in
      const rest = await p.evaluate(() => Object.fromEntries(["g_browse", "g_app"].map(g => { const r = document.querySelector(`#pickGrid [data-group="${g}"]`).getBoundingClientRect(); return [g, [r.left, r.top, r.right, r.bottom]]; })));
      const mid = g => [(rest[g][0] + rest[g][2]) / 2, (rest[g][1] + rest[g][3]) / 2];
      const cases = [];
      for (const back of ["swipe", "arrow", "key"]) for (const wait of [0, 60, 150, 300]) for (const to of ["g_browse", "g_app"]) cases.push({ back, wait, to });
      // the finger goes down while the Back motion is still finishing and lifts after it (what Max's quick taps do)
      cases.push({ back: "swipe", wait: 120, to: "g_browse", hold: 250 }, { back: "swipe", wait: 120, to: "g_app", hold: 250 }, { back: "arrow", wait: 40, to: "g_browse", hold: 250 });
      // Max's phone, test 19 (recorded with the trace): the finger is down for a few frames, all of them within
      // the Back slide. The slide was ended at the press, and the plain menu, with its own top bar, was drawn
      // until the finger lifted: one frame of the main menu between the sliding screen and the growing one.
      cases.push({ back: "swipe", wait: 20, to: "g_browse", hold: 60, direct: true }, { back: "swipe", wait: 20, to: "g_app", hold: 60, direct: true }, { back: "swipe", wait: 60, to: "g_browse", hold: 45, direct: true });
      // The phone's Back key (the system sends a gesture start and Back at once: the screen slides away from
      // its place, 300 ms). Recorded: the screen was a quarter of the way off at the tap and gone in one step.
      cases.push({ back: "system", wait: 20, to: "g_browse", hold: 60, direct: true }, { back: "system", wait: 50, to: "g_app", hold: 60, direct: true }, { back: "system", wait: 150, to: "g_browse", hold: 60, direct: true },
        { back: "system", wait: 60, to: "g_browse", hold: 260, direct: true }); // a slow tap: the slide is over while the finger is still down
      // Second phone run: the click came 30 to 45 ms after the press, before the hurried slide had shown: the
      // old screen was 40% away (Back key) or 70% (swipe) and gone in one step.
      cases.push({ back: "system", wait: 20, to: "g_browse", hold: 30, direct: true }, { back: "system", wait: 20, to: "g_app", hold: 35, direct: true }, { back: "swipe", wait: 20, to: "g_browse", hold: 30, direct: true }, { back: "swipe", wait: 50, to: "g_app", hold: 40, direct: true }, { back: "system", wait: 0, to: "g_browse", direct: true });
      // Fourth phone run: a slow frame (46 to 75 ms) as the hurried slide began; the slide started late, its
      // clock ran out first, and the last 4 to 9% of the old screen went in one step (2 of 6 Back key runs).
      cases.push({ back: "system", wait: 20, to: "g_browse", hold: 30, direct: true, stall: 70 }, { back: "system", wait: 50, to: "g_app", hold: 35, direct: true, stall: 60 }, { back: "swipe", wait: 20, to: "g_browse", hold: 30, direct: true, stall: 60 });
      // Fifth phone run: the key's Back arrived 104 ms after its start (two slow frames); the tap fell between
      // the two and was a plain tap on the old screen: the card never opened (1 of 13 Back key runs).
      cases.push({ back: "late", gap: 110, wait: 20, to: "g_browse", hold: 25, direct: true }, { back: "late", gap: 110, wait: 40, to: "g_app", hold: 30, direct: true }, { back: "late", gap: 60, wait: 10, to: "g_browse", hold: 120, direct: true });
      // Back while the screen is still growing out of its card, then the next card at once
      cases.push({ back: "arrow", wait: 80, to: "g_browse", early: 90 }, { back: "swipe", wait: 80, to: "g_browse", early: 90 }, { back: "key", wait: 0, to: "g_app", early: 150 });
      // a mouse (the App view in a browser): the press and the release can land on different parts of a moving menu
      cases.push({ back: "arrow", wait: 60, to: "g_browse", mouse: true }, { back: "key", wait: 0, to: "g_browse", mouse: true });
      for (const c of cases) {
        const tag = (c.stall ? `a ${c.stall} ms slow frame as the slide hurries, ` : "") + `${c.back === "late" ? "Back key whose Back comes " + c.gap + " ms after its start" : c.back + " back"}, ${c.to === "g_app" ? "same" : "other"} card after ${c.wait} ms${c.hold ? ", finger down " + c.hold + " ms" : ""}${c.early ? ", Back " + c.early + " ms into the growth" : ""}${c.mouse ? ", mouse" : ""}`;
        if (await p.evaluate(() => document.documentElement.classList.contains("menupage"))) { await p.touchscreen.tap(...mid("g_app")); await sleep(c.early || 900); }
        else if (await p.evaluate(() => section !== "misc")) { await p.evaluate(() => { setPicker(true); }); await sleep(700); await p.touchscreen.tap(...mid("g_app")); await sleep(c.early || 900); }
        await p.evaluate(() => {
          const ed = document.querySelector(".editor"), pk = $("picker"), root = document.documentElement, out = window.__nav = { fr: [], tap: -1, first: null, gone: null, bar: null, x: 0 }, t0 = performance.now();
          const f = () => {
            if (window.__nav !== out || performance.now() - t0 > 2500) return;
            const es = getComputedStyle(ed), m = /matrix\(([\d.]+)/.exec(es.transform);
            if (root.classList.contains("peekback")) { const q = /matrix\(([^)]+)\)/.exec(es.transform); out.x = q ? Math.abs(+q[1].split(",")[4]) / ed.offsetWidth : 0; } // how far the old screen has slid
            if (!out.first && ed._grow && out.tap >= 0) { out.gone = out.x; out.bar = +getComputedStyle($("secPill")).opacity; out.kept = !!window.__card && window.__card.isConnected; }
            if (!out.first && ed._grow && out.tap >= 0) { // the growth's first frame: it waits there, as the card
              const b = ed.getBoundingClientRect(), k = b.height / ed.offsetHeight, v = ((/inset\(([^)]*?)(?: round|\))/.exec(ed._grow._clip ? getComputedStyle($("scroller")).clipPath : es.clipPath) || [])[1] || "0").trim().split(/\s+/).map(parseFloat), q = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
              out.first = [b.left + q[3] * k, b.top + q[0] * k, b.right - q[1] * k, b.bottom - q[2] * k];
            }
            out.fr.push({ x: root.classList.contains("peekback") ? out.x : root.classList.contains("menupage") ? 1 : 0, grow: root.classList.contains("cardgrow"), page: root.classList.contains("menupage"), menu: root.classList.contains("menupage") || root.classList.contains("peekback"), op: +es.opacity, sc: m ? +m[1] : 1, pk: +getComputedStyle(pk).opacity });
            requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        });
        if (c.back === "arrow") { const b = await p.evaluate(() => { const r = $("btnBack").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); if (c.mouse) await p.mouse.click(b[0], b[1]); else await p.touchscreen.tap(b[0], b[1]); }
        else if (c.back === "key") await p.evaluate(() => morpheBack());
        else if (c.back === "system") await p.evaluate(() => { morpheBackStart(2, 0); morpheBack(); });
        else if (c.back === "late") await p.evaluate(g => { morpheBackStart(2, 0); setTimeout(() => morpheBack(), g); }, c.gap);
        else { await p.evaluate(() => morpheBackStart(0, 0)); for (let i = 1; i <= 6; i++) { await p.evaluate(i => morpheBackProgress(i / 12, i * 30), i); await sleep(16); } await p.evaluate(() => morpheBack()); }
        await sleep(c.wait);
        const xy = mid(c.to);
        await p.evaluate(g => { __trace.clear(); window.__nav.tap = window.__nav.fr.length; window.__card = document.querySelector(`#pickGrid [data-group="${g}"]`); }, c.to);
        // the slow frame comes right after the hurried slide is set off, before its first frame (wherever else
        // it fell, it hid the growth's first frames from this check's own watching, now and then)
        if (c.stall) await p.evaluate(ms => { const real = __trace.mark; __trace.mark = (k, t) => { real(k, t); if (k === "peek" && /^slides away/.test(t)) { __trace.mark = real; Promise.resolve().then(() => { const t0 = performance.now(); while (performance.now() - t0 < ms); }); } }; }, c.stall);
        if (c.hold) { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: xy[0], y: xy[1] }] }); await sleep(c.hold); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
        else if (c.mouse) await p.mouse.click(xy[0], xy[1]);
        else await p.touchscreen.tap(xy[0], xy[1]);
        await sleep(1100);
        const r = await p.evaluate(() => ({ ...window.__nav, trace: __trace.dump(), menu: document.documentElement.classList.contains("menupage"), group: groupOf(section).id }));
        if (r.menu) { bad.push(`${tag}: the tap was lost, the menu is still the page`); continue; }
        if (r.group !== c.to) { bad.push(`${tag}: opened ${r.group}, not the card under the finger`); continue; }
        const fr = r.fr.slice(r.tap);
        if (!fr.some(x => x.grow && x.op > .05 && x.sc < .7)) bad.push(`${tag}: the opening animation was skipped`);
        else if (!r.first || Math.max(...r.first.map((v, j) => Math.abs(v - rest[c.to][j]))) > 4) bad.push(`${tag}: the screen grew from ${r.first ? Math.round(Math.max(...r.first.map((v, j) => Math.abs(v - rest[c.to][j])))) + "px beside" : "somewhere other than"} its card`);
        if (r.kept === false) bad.push(`${tag}: the menu was built again on the tap that left it`);
        if (r.bar > .2) bad.push(`${tag}: the top bar's new buttons stood at full strength (${r.bar.toFixed(2)}) while the screen was still unseen`);
        if (c.stall && r.gone < .97) bad.push(`${tag}: the old screen was only ${Math.round(r.gone * 100)}% away when it was cut`);
        else if (c.direct && r.gone < .85) bad.push(`${tag}: the old screen was only ${Math.round(r.gone * 100)}% away when it was cut`);
        // the wait for the old screen is no longer than the way it still has to go (the phone: with the full
        // time whatever was left, the menu stood still for 5 to 8 frames before the card grew)
        if (c.direct) {
          const at = k => { const l = r.trace.split("\n").find(l => l.split("\t")[1] === k[0] && l.split("\t")[2].startsWith(k[1])); return l ? parseFloat(l) : NaN; };
          const took = at(["nav", "the menu takes over"]) - at(["press", ""]), left = 1 - ((r.fr[Math.max(0, r.tap - 1)] || {}).x ?? 0), most = Math.max(Math.max(40, 90 * left) + 45, (c.hold || 0) + 60) + (c.stall || 0) + (c.gap || 0); // (or when the finger lifts, if that is later)
          if (took > most) bad.push(`${tag}: the old screen had ${Math.round(left * 100)}% of its way to go at the tap, and the menu took over only ${Math.round(took)} ms after the press (at most ${Math.round(most)})`);
        }
        if (c.direct && fr.some(x => x.page)) bad.push(`${tag}: the plain menu page was drawn for ${fr.filter(x => x.page).length} frame(s) between the sliding screen and the growing one`);
        const flash = fr.find(x => !x.grow && !x.menu && x.pk > .02);
        if (flash) bad.push(`${tag}: the main menu showed over the new screen (opacity ${flash.pk.toFixed(2)})`);
      }
      await ctx.close();
      ok(!bad.length, bad.join("; "));
    },
  },
  {
    name: "menu-glass-is-complete-before-a-card-opens-after-a-back-swipe",
    report: "Nov 28 (phone recordings): after a Back swipe and a quick tap on a card, the menu's UI design toggle was drawn without its words and thumb for one frame of the growth",
    async run() {
      const { p, ctx } = await open("app/index.html", { viewport: { width: 412, height: 915 }, touch: true });
      await p.evaluate(() => { uiPick("glass"); }); await sleep(1200);
      await p.evaluate(() => { if ($("phone").dataset.gt !== "2") { glassForced = 2; glassTierApply(); } lastTab.g_app = "misc"; design = "clean"; renderBar(); renderList(); if (!pickerOpen) setPicker(true); }); await sleep(900);
      ok(await p.evaluate(() => $("phone").dataset.gt === "2" && /lens/.test(document.querySelector("#picker .uirow .seg3-th").style.backdropFilter)), "Full glass could not be switched on for this check (the toggle's thumb wears no lens on the open menu)");
      const xy = g => p.evaluate(g => { const r = document.querySelector(`#pickGrid [data-group="${g}"]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, g);
      const app = await xy("g_app"), browse = await xy("g_browse");
      // from either edge: under the swipe the menu starts 30% to the side, so a thumb near that edge was
      // off the screen when the glass was dealt (the recordings swiped from the right, UI design on Glass)
      for (const [wait, edge] of [[1500, 1], [300, 1], [1500, 0], [300, 0]]) { // the menu drawn again while hidden (900 ms after its card was tapped), and not yet
        await p.touchscreen.tap(...app); await sleep(wait);
        await p.evaluate(() => {
          const out = window.__lens = { fr: [], tap: -1 }, t0 = performance.now(), root = document.documentElement;
          const f = () => { if (window.__lens !== out || performance.now() - t0 > 2200) return;
            const segs = [...document.querySelectorAll("#picker .seg3")];
            out.fr.push({ scr: [...document.querySelectorAll("#scroller .lt7, #scroller .ctl .opt")].map(e => e.style.backdropFilter || e.style.getPropertyValue("--lens7") ? 1 : 0).join(""), lens: segs.map(s => s.querySelector(".seg3-th").style.backdropFilter).join(" | "), th: segs.every(s => s.classList.contains("th")), peek: root.classList.contains("peekback"), grow: root.classList.contains("cardgrow") }); requestAnimationFrame(f); };
          requestAnimationFrame(f);
        });
        const worn = await p.evaluate(() => [...document.querySelectorAll("#scroller .lt7, #scroller .ctl .opt")].map(e => e.style.backdropFilter || e.style.getPropertyValue("--lens7") ? 1 : 0).join(""));
        // toggles bend only while they move since Nov 29 (17:11): at rest only option pills wear a lens, so 3 of them
        ok(wait < 1000 || (worn.match(/1/g) || []).length >= 3, `swipe from the ${edge ? "right" : "left"}, card opened ${wait} ms before: the screen under the swipe has only ${(worn.match(/1/g) || []).length} glass thumbs (${worn}), too few to meet the limit together with the menu's`);
        await p.evaluate(e => morpheBackStart(e, e ? innerWidth : 0), edge); for (let i = 1; i <= 8; i++) { await p.evaluate(([e, i]) => morpheBackProgress(i / 12, e ? innerWidth - i * 30 : i * 30), [edge, i]); await sleep(30); }
        await p.evaluate(() => morpheBack()); await sleep(50);
        await p.evaluate(() => { window.__lens.tap = window.__lens.fr.length; });
        await p.touchscreen.tap(...browse); await sleep(900);
        const r = await p.evaluate(() => ({ ...window.__lens, group: groupOf(section).id }));
        const tag = `swipe from the ${edge ? "right" : "left"}, card opened ${wait} ms before`, swipe = r.fr.slice(0, r.tap).filter(x => x.peek), grow = r.fr.slice(r.tap).filter(x => x.grow);
        ok(r.group === "g_browse", `${tag}: the tap opened ${r.group}`);
        ok(swipe.length > 4 && grow.length > 4, `${tag}: the swipe (${swipe.length} frames) or the growth (${grow.length}) was not seen`);
        const bare = x => !x.th || x.lens.split(" | ").some(v => !/lens/.test(v)), late = swipe.filter(bare).length;
        ok(!late, `${tag}: under the swipe a three-way toggle of the menu had no ${swipe.some(x => !x.th) ? "thumb" : "lens on its thumb"} for ${late} of ${swipe.length} frames (it arrives when a card is tapped, in the growth's first frames)`);
        // the screen's own glass is not dealt again as the swipe starts (the phone: the chips of its bottom card blank for a frame or two)
        const lost = wait < 1000 ? -1 : swipe.findIndex(x => x.scr !== worn); // (a screen opened a moment ago still gets its first glass)
        ok(lost < 0, `${tag}: the screen's glass thumbs changed in frame ${lost + 1} of the swipe (${worn} to ${lost >= 0 ? swipe[lost].scr : ""}): its chips blank for a frame`);
        const last = swipe[swipe.length - 1], turn = grow.findIndex(x => x.lens !== last.lens || x.th !== last.th);
        ok(turn < 0, `${tag}: the toggles' glass changed in frame ${turn + 1} of the growth ("${last.lens}" to "${turn >= 0 ? grow[turn].lens : ""}")`);
        await p.evaluate(() => { setPicker(true); }); await sleep(900);
      }
      await ctx.close();
    },
  },
  {
    name: "colour-settings-picked-in-the-editor-with-the-preview-live",
    report: "Nov 29: Translated text color opened the phone's plain white colour box, and the preview vanished so the colour could not be followed",
    async run() {
      const bad = [];
      for (const page of ["index.html", "appview.html"]) {
        const { p, f, ctx, errors } = await open(page, { touch: true });
        const keys = await f.evaluate(() => Object.keys(PREF).filter(k => PREF[k].type === "string" && /color/.test(k) && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(PREF[k].default))));
        ok(keys.length >= 11, `setup: only ${keys.length} colour settings found`);
        // Morphe offers a theme's custom colour only while that theme is on Custom (ThemeColorCustomAvailability)
        if (page === "index.html" && await f.evaluate(() => V("morphe_theme_color_dark") !== "CUSTOM" && parentsOk("morphe_theme_color_dark_custom"))) bad.push("Dark theme custom colour can be picked while the theme is not on Custom (it changes nothing there)");
        for (const k of page === "index.html" ? keys : ["morphe_live_chat_translate_color", "morphe_custom_snackbar_stroke_color"]) {
          // its parents on (and the theme on its custom colour), so the row can be used
          await f.evaluate(k => {
            setPicker(false);
            const on = x => { for (const q of PREF[x].parents || []) { on(q.key); setPref(q.key, q.mode !== "not"); } };
            on(k);
            // an availability rule (S("x") === "Y"): its first choice
            const m = /S\("(\w+)"\) === "(\w+)"/.exec(PREF[k].availability || "");
            if (!parentsOk(k) && m) setPref(m[1], m[2]);
            commit(); goToSetting(k);
          }, k);
          await sleep(1200);
          const tag = `${page.replace(".html", "")}: ${k.replace("morphe_", "")}`;
          const pill = await f.evaluate(k => { const r = document.querySelector(`[data-row="${k}"]`); if (!r) return { none: "no row" }; const b = r.querySelector("[data-color]"); if (!b) return { none: r.querySelector("input[type=color]") ? "the phone's own colour box (input type=color)" : "no colour control" }; if (b.disabled) return { none: "its control is disabled" };
            // the row just under the preview (which stays on top of the list as it scrolls)
            const sc = $("scroller"), S = $("stick").getBoundingClientRect(), R = b.getBoundingClientRect(); sc.scrollTop += R.top - (S.bottom + 60); return {}; }, k);
          if (pill.none) { bad.push(`${tag}: ${pill.none}`); continue; }
          await sleep(400);
          const box = await f.evaluate(k => { const r = document.querySelector(`[data-row="${k}"] [data-color]`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, k);
          const off = page === "appview.html" ? await p.evaluate(() => { const r = document.querySelector("iframe").getBoundingClientRect(); return [r.x, r.y]; }) : [0, 0];
          await p.touchscreen.tap(off[0] + box[0], off[1] + box[1]); await sleep(500);
          const d = await f.evaluate(() => {
            const dlg = $("dlg"), b = $("dlgBox"), sv = b.querySelector(".cpsv"), S = $("stick").getBoundingClientRect(), B = b.getBoundingClientRect(), L = $("list").getBoundingClientRect();
            const side = L.left >= S.right - 1, dark = parseFloat(getComputedStyle(dlg, "::before").top) || 0;
            return { open: dlg.classList.contains("open"), sv: !!sv, under: side ? B.left >= S.right - 1 : B.top >= S.bottom - 1, undimmed: side ? (parseFloat(getComputedStyle(dlg, "::before").left) || 0) >= S.right - dlg.getBoundingClientRect().left - 2 : dark >= S.bottom - dlg.getBoundingClientRect().top - 2, svr: sv && (r => [r.x + r.width * .8, r.y + r.height * .25])(sv.getBoundingClientRect()), stage: S.height };
          });
          if (!d.open || !d.sv) { bad.push(`${tag}: the editor's colour picker did not open (${await f.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.outerHTML.slice(0, 120) : "nothing"; }, box)})`); continue; }
          if (!d.under) bad.push(`${tag}: the picker covers the preview`);
          if (!d.undimmed) bad.push(`${tag}: the preview is dimmed under the picker`);
          // a drag on the colour square: the preview draws the colour while the finger is still down
          const sx = off[0] + d.svr[0], sy = off[1] + d.svr[1];
          const cdp = await ctx.newCDPSession(p);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx - 30, y: sy + 20 }] }); await sleep(60);
          for (let i = 1; i <= 5; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: sx - 30 + i * 6, y: sy + 20 - i * 4 }] }); await sleep(40); }
          await sleep(450); // a background eases to its colour (.3 s)
          const live = await f.evaluate(k => {
            const v = String(V(k)), m = /^#([0-9a-f]{2})?([0-9a-f]{6})$/i.exec(v), n = parseInt(m[2], 16), rgb = `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`;
            const seen = [...document.querySelectorAll("#stage *, #canvas *")].some(e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.borderTopColor, c.fill, c.stroke, c.backgroundImage, c.boxShadow].some(x => x && x.includes(rgb)); });
            const pill = getComputedStyle(document.querySelector(`[data-row="${k}"] [data-color]`)).backgroundImage.includes(rgb);
            return { v, seen, pill, alpha: m[1] || "" };
          }, k);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(100);
          if (!live.seen) bad.push(`${tag}: the preview does not show the colour while it is picked (${live.v})`);
          if (!live.pill) bad.push(`${tag}: the row's pill does not follow the colour`);
          if (live.alpha === "00") bad.push(`${tag}: the picked colour stays fully see-through (${live.v})`);
          // Cancel puts it back
          const before = await f.evaluate(k => { const b = document.querySelector("#dlgBox .cpsw").style.getPropertyValue("--c"); $("dBack").click(); return b; }, k);
          await sleep(400);
          const after = await f.evaluate(k => [String(V(k)), $("dlg").classList.contains("open")], k);
          if (after[1]) bad.push(`${tag}: Cancel did not close the picker`);
          if (await f.evaluate(([k, b]) => colCss(V(k)) !== b, [k, before])) bad.push(`${tag}: Cancel did not put the colour back (${after[0]})`);
          await cdp.detach();
        }
        ok(!errors.length, `${page}: page errors: ${errors.slice(0, 3).join(" | ")}`);
        await ctx.close();
      }
      ok(!bad.length, bad.join("\n"));
    },
  },
  {
    name: "menu-filters-are-toggles-of-the-real-menu-items",
    report: "Nov 29: Library / You bottom menu filter and Feed flyout menu filter still had a box to type names in",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        const out = {};
        for (const [k, sw] of [["morphe_hide_account_menu_filter_strings", "morphe_hide_account_menu"], ["morphe_hide_feed_flyout_menu_filter_strings", "morphe_hide_feed_flyout_menu"]]) {
          setPicker(false); setPref(sw, true); setPref(k, ""); commit(); goToSetting(k); await new Promise(r => setTimeout(r, 1200));
          const row = document.querySelector(`[data-row="${k}"]`);
          const names = [...row.querySelectorAll(".lchn")].map(e => e.textContent.trim());
          const box = !!row.querySelector("input.lin");
          // hide one item with its toggle: the value holds its name and the menu drawn in the preview loses it
          const t = [...row.querySelectorAll("[data-lch]")].find(b => b.dataset.lch === (k.includes("account") ? "Time watched" : "Share"));
          t && t.click(); await new Promise(r => setTimeout(r, 1500));
          const shown = [...document.querySelectorAll("#stage .dev div, #canvas .dev div")].filter(e => e.getBoundingClientRect().height > 2 && !e.closest(".gone7") && e.children.length <= 2).map(e => e.textContent.trim());
          out[k] = { names, box, value: String(V(k)), title: row.querySelector(".ttl")?.textContent.trim(), stillDrawn: shown.includes(k.includes("account") ? "Time watched" : "Share") };
        }
        return out;
      });
      const bad = [];
      for (const [k, x] of Object.entries(r)) {
        const want = k.includes("account") ? ["Your videos", "Time watched", "Get YouTube Premium"] : ["Save to Watch later", "Share", "Not interested", "Report"];
        if (x.box) bad.push(`${k}: still has a box to type in`);
        if (!want.every(n => x.names.includes(n))) bad.push(`${k}: toggles ${JSON.stringify(x.names)} miss some of ${want.join(", ")}`);
        if (!/Time watched|Share/.test(x.value)) bad.push(`${k}: the toggle did not write the name (${JSON.stringify(x.value)})`);
        if (x.stillDrawn) bad.push(`${k}: the hidden item is still drawn in the preview`);
        if (/filter/i.test(x.title || "")) bad.push(`${k}: titled "${x.title}" like the switch above it`);
      }
      ok(!errors.length, errors.join(" | "));
      ok(!bad.length, bad.join("\n"));
      await ctx.close();
    },
  },
  {
    name: "feed-home-grouped-without-raw-or-repeated-titles",
    report: "Nov 29: Feed > Home seemed to repeat items and was grouped poorly",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_hide_youtube_doodles"); await new Promise(r => setTimeout(r, 1500));
        const heads = [...document.querySelectorAll("#list .subhead")].map(e => e.textContent.trim());
        const rows = [...document.querySelectorAll("#list [data-row]")].filter(r => !r.closest(".kids:not(.open)"));
        const titles = rows.map(r => { const sh = r.closest(".shared")?.querySelector(".shead")?.textContent.trim() || r.querySelector(".over")?.textContent.trim() || ""; return [sh, r.querySelector(".ttl")?.textContent.replace(/\d+$/, "").trim()]; });
        const raw = titles.filter(([, t]) => /^(hide|show|disable|enable) [a-z_ ]+$/.test(t || "") && t === t.toLowerCase());
        const seen = new Map(), dup = [];
        for (const [sh, t] of titles) { const key = sh + "|" + t; if (seen.has(key)) dup.push(key); seen.set(key, 1); }
        return { heads, raw, dup };
      });
      ok(r.heads.length >= 8, `Feed > Home has only ${r.heads.length} headings: ${r.heads.join(", ")}`);
      ok(!r.raw.length, `rows titled with a raw setting name: ${r.raw.map(x => x[1]).join(", ")}`);
      ok(!r.dup.length, `titles repeated in the same group: ${r.dup.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "editor-text-larger-controls-same-size",
    report: "Nov 29: text of the redesign 10% larger, controls not larger; live previews keep their sizes",
    async run() {
      const bad = [];
      for (const th of ["clean", "glass", "yt"]) {
        const { p, ctx } = await open();
        const r = await p.evaluate(async th => {
          if (th !== "clean") { theme = th; applyTheme(); }
          setPicker(false); goToSetting("morphe_hide_cast_button"); await new Promise(r => setTimeout(r, 1500));
          const app = $("app"), m = () => {
            const t = document.querySelector("#list .row .ttl"), tg = document.querySelector("#list .lt7, #list .sw"), tab = document.querySelector("#tabs .tab7"), st = document.querySelector("#stage [style*='font-size']");
            return { t: parseFloat(getComputedStyle(t).fontSize), tg: tg.getBoundingClientRect().width, tgh: tg.getBoundingClientRect().height, tab: tab.getBoundingClientRect().height, st: st ? parseFloat(getComputedStyle(st).fontSize) : 0 };
          };
          const now = m(); app.style.setProperty("--tx", "1"); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const base = m(); app.style.removeProperty("--tx");
          return { now, base };
        }, th);
        const { now, base } = r;
        if (Math.abs(now.t / base.t - 1.1) > .02) bad.push(`${th}: a card title is ${now.t}px, ${base.t}px at the old size (not 10% larger)`);
        if (Math.abs(now.tg - base.tg) > 1.5 || Math.abs(now.tgh - base.tgh) > .5) bad.push(`${th}: a toggle changed size with the text (${base.tg.toFixed(1)} to ${now.tg.toFixed(1)}px wide)`);
        if (Math.abs(now.tab - base.tab) > .5) bad.push(`${th}: the tabs got taller`);
        if (now.st !== base.st) bad.push(`${th}: text in the live preview changed size (${base.st} to ${now.st}px)`);
        await ctx.close();
      }
      ok(!bad.length, bad.join("\n"));
    },
  },
  {
    name: "colour-picker-buttons-one-size",
    report: "Nov 29: Translated text color: OK, Cancel and Default were not the same size",
    async run() {
      const bad = [];
      for (const th of ["clean", "glass", "yt"]) {
        const { p, ctx } = await open();
        const r = await p.evaluate(async th => {
          if (th !== "clean") { theme = th; applyTheme(); }
          setPicker(false); setPref("morphe_live_chat_translate", true); setPref("morphe_live_chat_translate_use_color", true); commit(); goToSetting("morphe_live_chat_translate_color"); await new Promise(r => setTimeout(r, 1200));
          colorPop("morphe_live_chat_translate_color"); await new Promise(r => setTimeout(r, 600));
          return [...document.querySelectorAll("#dlgBox .acts .dbtn")].map(b => { const q = b.getBoundingClientRect(), cs = getComputedStyle(b); return [b.textContent.trim(), Math.round(q.width), Math.round(q.height), cs.backgroundColor]; });
        }, th);
        if (r.length !== 3) { bad.push(`${th}: ${r.length} buttons`); continue; }
        const [w, h] = [r.map(x => x[1]), r.map(x => x[2])];
        if (Math.max(...w) - Math.min(...w) > 2 || Math.max(...h) - Math.min(...h) > 1) bad.push(`${th}: ${r.map(x => `${x[0]} ${x[1]}x${x[2]}`).join(", ")}`);
        if (th !== "yt" && new Set(r.slice(1).map(x => x[3])).size > 1) bad.push(`${th}: Cancel and Default look different (${r.map(x => x[3]).join(" / ")})`);
        await ctx.close();
      }
      ok(!bad.length, bad.join("\n"));
    },
  },
  {
    name: "snackbar-both-themes-and-locks-say-what-unlocks",
    report: "Nov 29: the light snackbar colour and the locked theme custom colours were confusing next to the other options",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); setPref("morphe_custom_snackbar_theme", true); setPref("morphe_custom_snackbar_color_dark", "#123456"); setPref("morphe_custom_snackbar_color_light", "#FFD6E0"); commit();
        goToSetting("morphe_custom_snackbar_corner_radius"); await new Promise(r => setTimeout(r, 1500));
        const bgs = [...document.querySelectorAll('#stage [data-k="morphe_hide_snackbar"] > div, #stage [data-k="morphe_hide_snackbar"]')].map(e => getComputedStyle(e).backgroundColor);
        setPref("morphe_theme_color_dark", "PURE_BLACK"); commit(); goToSetting("morphe_theme_color_dark_custom"); await new Promise(r => setTimeout(r, 1500));
        const need = document.querySelector('[data-row="morphe_theme_color_dark_custom"] .need3')?.textContent.trim() || "";
        return { bgs, need };
      });
      ok(r.bgs.some(b => b.includes("18, 52, 86")) && r.bgs.some(b => b.includes("255, 214, 224")), `the snackbar preview does not show both theme colours at once: ${r.bgs.join(" | ")}`);
      ok(/Custom/.test(r.need), `the locked custom dark colour does not say it needs Custom: "${r.need}"`);
      await ctx.close();
    },
  },
  {
    name: "menu-filter-items-drawn-where-they-sit",
    report: "Nov 29 (14:01): the menu filter toggles had no animation of the item leaving, and no picture of where each item sits; their cards carried a wordy line",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        const out = {};
        for (const [k, sw] of [["morphe_hide_account_menu_filter_strings", "morphe_hide_account_menu"], ["morphe_hide_feed_flyout_menu_filter_strings", "morphe_hide_feed_flyout_menu"]]) {
          setPicker(false); setPref(sw, true); setPref(k, ""); commit(); goToSetting(k); await new Promise(r => setTimeout(r, 1200));
          const row = () => document.querySelector(`[data-row="${k}"]`);
          const sum = row().querySelector(".sum")?.textContent.trim() || "";
          const miss = [];
          for (const name of LIST_NAMES[k]) {
            const t = [...row().querySelectorAll("[data-lch]")].find(b => b.dataset.lch === name); if (!t) { miss.push(name + " (no toggle)"); continue; }
            t.click(); await new Promise(r => setTimeout(r, 450));
            const m = [...document.querySelectorAll("#canvas .dev .tgt7")].filter(e => e.classList.contains("mark7") || e.classList.contains("gone7"));
            const hit = m.find(e => (e.dataset.it || "").toLowerCase().includes(name.toLowerCase()) && !e.classList.contains("instant7"));
            const dev = document.querySelector("#canvas .dev"), d = dev && dev.getBoundingClientRect(), h = hit && hit.getBoundingClientRect();
            if (!hit) miss.push(name + " (not marked)"); else if (h.height > 2 && (h.bottom > d.bottom + 1 || h.top < d.top - 1)) miss.push(name + " (outside the phone)");
            [...row().querySelectorAll("[data-lch]")].find(b => b.dataset.lch === name)?.click(); await new Promise(r => setTimeout(r, 250));
          }
          out[k] = { sum, miss };
        }
        return out;
      });
      const bad = [];
      for (const [k, x] of Object.entries(r)) {
        if (/exactly this name|contains the name/.test(x.sum)) bad.push(`${k}: still says "${x.sum}"`);
        if (x.miss.length) bad.push(`${k}: ${x.miss.join(", ")}`);
      }
      ok(!errors.length, errors.join(" | "));
      ok(!bad.length, bad.join("\n"));
      await ctx.close();
    },
  },
  {
    name: "queue-pages-load-three-without-sentences",
    report: "Nov 29 (14:01): Load queue pages on scroll had white sentences and only 2 videos came in",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_native_queue_fetch_on_scroll"); await new Promise(r => setTimeout(r, 400));
        select("morphe_native_queue_fetch_on_scroll", "list"); await new Promise(r => setTimeout(r, 2600));
        const feet = [...document.querySelectorAll("#canvas .sf7, #canvas .foot")].map(e => e.textContent.trim()).filter(Boolean);
        const sides = [...document.querySelectorAll("#canvas .dl7")].map(c => [...c.querySelectorAll(".q7 > div")].filter(d => /Up next/.test(d.textContent)).length);
        return { feet, sides };
      });
      ok(!r.feet.length, `sentences under the phones: ${r.feet.join(" | ")}`);
      ok(r.sides.includes(3) && r.sides.includes(0), `new videos per side: ${JSON.stringify(r.sides)} (want 0 Off, 3 On)`);
      await ctx.close();
    },
  },
  {
    name: "glass-lens-bends-only-while-moving",
    report: "Nov 29 (14:01, 15:14, 17:11), Nov 30: Glass words never warped; then jagged edges, doubled words, unchanged tabs and a wheel bent at rest; then the lens also touched tabs the glide never reached",
    async run() {
      const { p, ctx } = await open();
      // Light glass: the level a phone may quietly drop to still has these lenses
      await p.evaluate(() => { theme = "glass"; applyTheme(); glassForced = 1; glassTierApply(); design = "clean"; setPicker(false); renderAll(); }); await sleep(800);
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const scaleOf = c => { const id = (getComputedStyle(c).filter.match(/#([^"')]+)/) || [])[1], f = id && document.getElementById(id); return f ? +f.querySelector("feDisplacementMap").getAttribute("scale") : -1; };
        const gx = sp => { const g = document.createRange(); g.selectNodeContents(sp); return g.getBoundingClientRect().left; };
        const out = {};
        // the map is drawn at the screen's own pixels (Skia samples it nearest-neighbour: a CSS-pixel map stretched to the phone showed stair steps)
        const m = lensMap(60, 30, 15, LENS_MOTION); out.mapPx = (m.W || 0) / 60; out.dpr = LENS_DPR();
        goToSetting("morphe_mute_video_button"); await wait(1500);
        let t = document.querySelector('[data-row="morphe_mute_video_button"] .lt7'); t.scrollIntoView({ block: "center" }); await wait(700);
        t = document.querySelector('[data-row="morphe_mute_video_button"] .lt7');
        out.restCopy = !!document.querySelector(".lenscopy"); out.restLensing = !!document.querySelector(".lensing");
        t.click(); let peak = 0, seen = 0, doubled = 0, drift = 0;
        for (let i = 0; i < 16; i++) {
          await wait(30); const c = document.querySelector(".lenscopy"); if (!c) continue; seen++;
          peak = Math.max(peak, scaleOf(c));
          const o = c.previousElementSibling; // the toggle itself: its words are hidden while the copy shows them, never both
          if (!o.classList.contains("lensing") || getComputedStyle(o.querySelector("span")).webkitTextFillColor !== "rgba(0, 0, 0, 0)") doubled++;
          const a = o.querySelectorAll(":scope > span"), b = c.querySelectorAll(":scope > span");
          a.forEach((sp, k) => { if (b[k]) drift = Math.max(drift, Math.abs(gx(sp) - gx(b[k]))); });
        }
        Object.assign(out, { seen, peak, doubled, drift });
        await wait(1200); out.afterCopy = !!document.querySelector(".lenscopy"); out.afterLensing = !!document.querySelector(".lensing");
        // a tab row scrolled to the side: the copy shows the same tabs in the same places
        const row = [...document.querySelectorAll(".tabs7")].find(e => e.offsetWidth && !e.classList.contains("lenscopy"));
        if (row) {
          row.scrollIntoView({ block: "center" }); await wait(500); const ts = [...row.querySelectorAll(".tab7")], cur = ts.findIndex(e => e.getAttribute("aria-selected") === "true");
          const nx = (cur + 1) % ts.length, far = ts.map((e, i) => i).filter(i => i !== cur && i !== nx && Math.abs(i - cur) > 1 && Math.abs(i - nx) > 1).map(i => ts[i].dataset.tab || ts[i].textContent);
          ts[nx].click(); let tabOff = 0, tabSeen = 0, tabPeak = 0, farHit = 0;
          for (let i = 0; i < 14; i++) { await wait(35); const c = document.querySelector(".tabs7.lenscopy"); if (!c) continue; tabSeen++; tabPeak = Math.max(tabPeak, scaleOf(c)); const o = c.previousElementSibling; o.querySelectorAll(":scope > .tab7").forEach(e => { const tx = e.querySelector(".tx") || e; if (far.includes(e.dataset.tab || e.textContent) && getComputedStyle(tx).webkitTextFillColor === "rgba(0, 0, 0, 0)") farHit++; }); /* its own words hidden: drawn by the copy, through the filter */ const A = o.querySelectorAll(".tab7"), B = c.querySelectorAll(".tab7"); A.forEach((e, k) => { if (B[k]) tabOff = Math.max(tabOff, Math.abs(e.getBoundingClientRect().left - B[k].getBoundingClientRect().left)); }); }
          Object.assign(out, { tabSeen, tabOff, tabPeak, farHit, farN: far.length });
        }
        // the wheel: crisp at rest, bent only while it turns
        const w = [...document.querySelectorAll("#list .wheel")].find(e => e.offsetWidth && !e.classList.contains("off"));
        if (w) {
          w.scrollIntoView({ block: "center" }); await wait(700); out.wRest = w.classList.contains("wbend") || getComputedStyle(w.querySelector(".wmag")).display !== "none";
          let pos = +w.dataset.pos || 0, bent = 0;
          for (let i = 0; i < 12; i++) { pos += .25; wheelPaint(w, pos); await new Promise(r => requestAnimationFrame(r)); await wait(16); if (w.classList.contains("wbend")) bent++; }
          out.wBent = bent; await wait(900); out.wAfter = w.classList.contains("wbend");
        }
        return out;
      });
      ok(r.mapPx >= r.dpr - .01, `the lens map is drawn at ${r.mapPx} px per CSS px on a ${r.dpr}x screen`);
      ok(!r.restCopy && !r.restLensing, "a lens copy is on screen at rest");
      ok(r.seen >= 4 && r.peak > 1, `the toggle did not bend while its colour moved (${r.seen} samples, peak ${r.peak})`);
      ok(r.doubled === 0, `the toggle's own words showed under the bent copy (${r.doubled} samples)`);
      ok(r.drift < 1, `the copy's words sat ${r.drift.toFixed(1)} px off the toggle's words`);
      ok(!r.afterCopy && !r.afterLensing, "the lens stayed after the toggle settled");
      if (r.tabSeen !== undefined) { ok(r.tabSeen >= 3 && r.tabPeak > 1, `the tabs did not bend while the fill moved (${r.tabSeen} samples, peak ${r.tabPeak})`); ok(r.tabOff < 1, `the tab copy sat ${r.tabOff.toFixed(1)} px off the tabs`); ok(r.farN > 0, "setup: no tab away from the glide"); ok(!r.farHit, `tabs away from the glide went through the lens (${r.farHit} samples)`); }
      if (r.wRest !== undefined) { ok(!r.wRest, "the wheel is bent at rest"); ok(r.wBent >= 4, `the wheel did not bend while turning (${r.wBent} frames)`); ok(!r.wAfter, "the wheel stayed bent after it stopped"); }
      await ctx.close();
    },
  },
  {
    name: "locks-name-the-setting-they-need",
    report: "Nov 29 (14:01): the snackbar colours were locked while Custom snackbar was off, with only \"Parent setting must be On\"",
    async run() {
      const { p, ctx } = await open();
      const t = await p.evaluate(async () => { setPicker(false); setPref("morphe_custom_snackbar_theme", false); commit(); goToSetting("morphe_custom_snackbar_color_light"); await new Promise(r => setTimeout(r, 1500)); return document.querySelector('[data-row="morphe_custom_snackbar_color_light"]')?.textContent || ""; });
      ok(/Custom snackbar/.test(t) && !/Parent setting must be/.test(t), `the lock does not name Custom snackbar: ${t.slice(0, 200)}`);
      await ctx.close();
    },
  },
  {
    name: "stories-drawn-where-morphe-acts-nov29",
    report: "Nov 29 (14:01): another story was on the wrong screen (Help & feedback); a pass against Morphe's code found about 20 more",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        const html = async (k, ms = 1600) => { setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 300)); select(k, "list"); await new Promise(r => setTimeout(r, ms)); return document.querySelector("#canvas")?.innerHTML || ""; };
        const out = {};
        out.album = /Artist ·/.test(await html("morphe_hide_album_cards")) && !/midnight tapes<\/div>/.test(await html("morphe_hide_album_cards", 200));
        out.youMay = /You may like/.test(await html("morphe_hide_you_may_like_section"));
        out.history = /Recent searches/.test(await html("morphe_settings_search_history"));
        out.series = /Series/.test(await html("morphe_series_tracker"));
        out.notif = /New Short from/.test(await html("morphe_hide_shorts_notifications"));
        out.desc = /Description/.test(await html("morphe_hide_shorts_video_description"));
        out.loop = /Loop \d of/.test(await html("morphe_loop_count", 3200)) === false;
        out.vot = !/voice-over|Привет/.test(await html("morphe_vot_enabled"));
        out.chapters = (await html("morphe_disable_chapter_skip_double_tap", 300), document.querySelectorAll("#canvas .dl7")[0]?.querySelectorAll(".finger, [class*=finger]").length >= 2);
        setPref("morphe_speed_tap_and_hold", 0); commit(); const sp = await html("morphe_speed_tap_and_hold", 1200); out.speed0 = !/0x ▸▸/.test(sp);
        out.mini = /Lo-fi beats/.test(await html("morphe_miniplayer_swipe_up_expand", 300));
        return out;
      });
      const bad = Object.entries(r).filter(([, v]) => !v).map(([k]) => k);
      ok(!errors.length, errors.join(" | "));
      ok(!bad.length, `stories still drawn the old way: ${bad.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "stories-fixed-nov29-pm",
    report: "Nov 29 (15:14): faded half phones hid the shown parts, chapter skip fingers on one side, haptic pill over the level bar, the two navigation animations looked the same, an empty grey page under the opened player, an invented 'Live Short skipped' toast",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        const go = async (k, ms) => { setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 300)); select(k, "list"); await new Promise(r => setTimeout(r, ms)); return [...document.querySelectorAll("#canvas .dl7 .dev")]; };
        const out = {};
        // half phones: the fade is short, and the three stories Max named draw a whole phone
        out.fade = CROP_FADE <= 12;
        // and the parts they show sit clear of the fade (a whole phone, or above the fade of a half one)
        const clear = d => { if (!d.classList.contains("crop7")) return true; const b = d.getBoundingClientRect(), k = b.height / d.offsetHeight, H = d.clientHeight, cut = +d.dataset.cut || CROP_CUT, top = d.classList.contains("ctop7"), edge = top ? b.top + (H - cut - CROP_FADE) * k : b.top + (cut + CROP_FADE) * k; return [...d.querySelectorAll(".tgt7:not(.gone7), .new7, .pd7, .show7")].every(e => { const r = e.getBoundingClientRect(); return r.height < 2 || (top ? r.bottom <= edge + 2 : r.top >= edge - 2); }); };
        for (const k of ["morphe_post_image_download", "morphe_shorts_autoplay_background", "morphe_hide_album_cards", "morphe_hide_shorts_notifications"]) out[k] = (await go(k, 1600)).every(clear);
        // chapter skip: one finger on each side
        { const d = (await go("morphe_disable_chapter_skip_double_tap", 500))[0], b = d.getBoundingClientRect(); const xs = [...d.querySelectorAll(".finger")].map(f => (f.getBoundingClientRect().left + f.getBoundingClientRect().width / 2 - b.left) / b.width); out.fingers = xs.length >= 2 && Math.min(...xs) < .35 && Math.max(...xs) > .65; }
        // haptic: the buzz pill and the level bar never overlap
        { const d = (await go("morphe_swipe_haptic_feedback", 1700))[1]; const v = d.querySelector(".vib7"), l = d.querySelector(".lvl7"); const a = v && v.getBoundingClientRect(), c = l && l.getBoundingClientRect(); out.haptic = !!a && !!c && (a.right <= c.left || c.right <= a.left || a.bottom <= c.top || c.bottom <= a.top); }
        // navigation animations: Off swaps the page at once, On eases it in
        { const ds = await go("morphe_navigation_bar_animations", 0); await new Promise(r => setTimeout(r, 1)); let off = 0, on = 0; for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 25)); const o = ds.map(d => +getComputedStyle(d.querySelector(".pg2") || d).opacity); if (o[0] > .99) off++; if (o[1] > .05 && o[1] < .95) on++; } out.nav = off > 0 && on > 0; }
        // swipe up: a watch page under the opened player
        { const ds = await go("morphe_miniplayer_swipe_up_expand", 2600); const w = ds[1] && ds[1].querySelector(".wp7"); out.watch = !!w && +getComputedStyle(w).opacity > .9 && /Subscribe/.test(w.textContent); }
        // live Shorts: no toast
        { const ds = await go("morphe_skip_live_shorts", 2400); out.live = !/skipped/i.test(ds.map(d => d.textContent).join(" ")); }
        return out;
      });
      const bad = Object.entries(r).filter(([, v]) => !v).map(([k]) => k);
      ok(!errors.length, errors.join(" | "));
      ok(!bad.length, `still drawn the old way: ${bad.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "swipe-zone-preview-flashes-dimming",
    report: "Nov 29 (15:14, then 17:11): Press for Swipe zone preview flashed in a loop and its fade out was never complete; then: flash faster, and dim rather than fade out completely",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_swipe_zone_preview"); await new Promise(r => setTimeout(r, 300)); select("morphe_swipe_zone_preview", "list");
        const o = []; for (let i = 0; i < 70; i++) { await new Promise(r => setTimeout(r, 50)); const zs = [...document.querySelectorAll("#stage .zones")]; o.push(zs.length ? Math.max(...zs.map(z => +getComputedStyle(z).opacity)) : 0); }
        return o;
      });
      const low = Math.min(...r.slice(4)), mids = r.filter(v => v > .45 && v < .9).length;
      let peaks = 0; for (let i = 1; i < r.length; i++) if (r[i] > .95 && r[i - 1] <= .95) peaks++;
      ok(low > .2, `the zones fade out completely between flashes (down to ${low.toFixed(2)})`);
      ok(low < .5, `the zones do not dim between flashes (lowest ${low.toFixed(2)})`);
      ok(peaks >= 4, `the zones flash only ${peaks} times in 3.5 s`);
      ok(mids >= 4, `the zones snap instead of easing (${mids} mid samples)`);
      await ctx.close();
    },
  },
  {
    name: "stories-fixed-nov29-eve",
    report: "Nov 29 (17:11), Nov 30: Double-tap chapter skip lost its two taps, Auto hide skip button hid at once (then stayed 4.5 s, Max wants 1 s and the loop), Skip live Shorts moved on as slowly as a finger, Autoplay in background was incomplete, Push notifications ran off the phone",
    async run() {
      const { p, ctx, errors } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const play = async k => { setPicker(false); goToSetting(k); await wait(300); select(k, "list"); };
        const out = {};
        // two fingers, each tapping twice (a tap restarts the finger's "tap" class)
        await play("morphe_disable_chapter_skip_double_tap");
        const taps = new Map(), obs = new MutationObserver(ms => ms.forEach(m => { const e = m.target; if (e.classList.contains("finger") && e.classList.contains("tap") && !(m.oldValue || "").includes("tap")) taps.set(e, (taps.get(e) || 0) + 1); }));
        obs.observe(document.querySelector("#canvas"), { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
        await wait(1600); obs.disconnect(); out.taps = [...taps.values()].filter(n => n >= 2).length;
        // the skip button stays up a while on the On phone before it fades (frame timeline)
        await play("morphe_sb_auto_hide_skip_button");
        const t0 = performance.now(); let gone = null, offGone = false;
        for (let i = 0; i < 50 && gone == null; i++) { await wait(150); const sk = [...document.querySelectorAll("#canvas .sk")]; if (sk.length === 2) { if (+getComputedStyle(sk[1]).opacity < .5) gone = performance.now() - t0; if (+getComputedStyle(sk[0]).opacity < .5) offGone = true; } }
        let back = null; for (let i = 0; i < 30 && gone != null && back == null; i++) { await wait(100); const sk = [...document.querySelectorAll("#canvas .sk")]; if (sk.length === 2 && +getComputedStyle(sk[1]).opacity > .9) back = performance.now() - t0; }
        out.skipShown = gone; out.offGone = offGone; out.skipBack = back;
        // the automatic move to the next Short takes half the finger's swipe
        await play("morphe_skip_live_shorts"); await wait(200);
        const durs = new Set(); const o2 = new MutationObserver(ms => ms.forEach(m => { const t = m.target.style.transition.match(/transform (\d+)ms/); if (t) durs.add(+t[1]); }));
        o2.observe(document.querySelector("#canvas"), { subtree: true, attributes: true, attributeFilter: ["style"] }); await wait(2600); o2.disconnect();
        out.shortDurs = [...durs].sort((a, b) => a - b);
        // Autoplay in background: On shows the next Shorts' names, Off keeps the same one and shows the loop mark
        await play("morphe_shorts_autoplay_background"); let names = new Set(), loop = false;
        for (let i = 0; i < 45; i++) { await wait(130); const ps = document.querySelectorAll("#canvas .pip7"); if (ps.length === 2) { ps[1].querySelectorAll(".pv8 b").forEach(b => names.add(b.parentElement.textContent)); if (ps[0].querySelector(".lp7")) loop = true; if (ps[0].querySelectorAll(".pv8").length !== 1) loop = "two"; } }
        out.apNames = names.size; out.apLoop = loop;
        // Push notifications: the cards stay inside the phone
        await play("morphe_hide_shorts_notifications"); await wait(1300);
        const d = document.querySelector("#canvas .dev"), R = d.getBoundingClientRect();
        out.notifOver = Math.max(...[...d.querySelectorAll("b")].map(b => b.parentElement.parentElement.getBoundingClientRect().right - R.right));
        return out;
      });
      ok(r.taps >= 2, `the chapter skip's fingers did not both tap twice (${r.taps} of 2)`);
      ok(r.skipShown != null && r.skipShown > 800 && r.skipShown < 1700, `the On phone's Skip button hid after ${r.skipShown == null ? "never" : Math.round(r.skipShown) + " ms"} (Max, Nov 30: it stays 1 s, then the loop begins)`);
      ok(r.skipBack != null && r.skipBack - r.skipShown < 2000, `the Skip button's next round came ${r.skipBack == null ? "never" : Math.round(r.skipBack - r.skipShown) + " ms"} after it hid`);
      ok(!r.offGone, "the Off phone's Skip button hid");
      ok(r.shortDurs.length >= 2 && r.shortDurs[0] * 2 <= r.shortDurs[r.shortDurs.length - 1] + 1, `the automatic move is not twice as fast as the finger's swipe: ${r.shortDurs.join(", ")} ms`);
      ok(r.apNames >= 3, `Autoplay in background On did not move through the next Shorts (${r.apNames} names)`);
      ok(r.apLoop === true, `Autoplay in background Off did not loop the same Short under a loop mark (${r.apLoop})`);
      ok(r.notifOver <= 1, `the push notification cards run ${r.notifOver.toFixed(0)} px past the phone`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "no-code-after-line-comments",
    report: "Nov 29 (17:11): Double-tap chapter skip's taps were written after a // comment on the same line and never ran",
    async run() {
      const fs = require("fs"), path = require("path"), dir = path.join(__dirname, "../../web/js"), bad = [];
      for (const f of fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".js"))) fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((l, i) => {
        const c = l.search(/(^|[\s;)}])\/\/ /); if (c < 0) return; const tail = l.slice(c);
        // a step or call written after the comment: "at(350, () => {", "fingerTo(f, ...);"
        if (/\b(at|later|dT|setTimeout|fingerTo|tapF)\(\d*[^)]*\)\s*=>|\);\s*(at|later|dT|fingerTo|tapF)\(/.test(tail) && /=> \{[^}]*\}\);/.test(tail)) bad.push(`${f}:${i + 1}`);
      });
      ok(!bad.length, `code after a // comment never runs: ${bad.join(", ")}`);
    },
  },
  {
    name: "every-story-keeps-its-parts-clear-of-the-fade",
    report: "Nov 29 (17:11), Nov 30: Push notifications sat in a half phone's faded end; Max asked for a check that covers every story made later, and Skip live Shorts was cropped though its swipe runs top to bottom",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), bad = new Set(), swiped = [];
        setPicker(false); quickSection("feed"); await wait(300);
        // every story drawn as a half phone (all of them come from CROP7), so one added later is checked
        // without being listed here
        for (const k of Object.keys(SCN).filter(k => PREF[k] && CROP7[k])) {
          stopScenario(); pairMemo = null; playScenario(k);
          for (const t of [450, 1100, 1900]) {
            await wait(t === 450 ? 450 : t === 1100 ? 650 : 800);
            for (const d of document.querySelectorAll("#canvas .dev.crop7.port")) {
              if (d.querySelector(".sv7") && !swiped.includes(k)) swiped.push(k); // a whole Short swiping: never a half phone
              const b = d.getBoundingClientRect(), kk = b.height / (d.offsetHeight || 1), H = d.clientHeight, cut = +d.dataset.cut || CROP_CUT, top = d.classList.contains("ctop7");
              const edge = top ? b.top + (H - cut - CROP_FADE + d.clientTop) * kk : b.top + (cut + CROP_FADE + d.clientTop) * kk;
              for (const e of d.querySelectorAll(".tgt7:not(.gone7), .new7, .pd7, .show7")) {
                const q = e.getBoundingClientRect(); if (q.height < 2 || q.width < 2 || getComputedStyle(e).visibility === "hidden") continue;
                const over = top ? q.bottom - Math.max(edge, q.top) : Math.min(edge, q.bottom) - q.top;
                if (over > 2) bad.add(`${k} (${over.toFixed(0)} px)`);
              }
            }
          }
        }
        stopScenario(); return { bad: [...bad], swiped };
      });
      ok(!r.bad.length, `a shown part reaches into a half phone's faded end: ${r.bad.join(", ")}`);
      ok(!r.swiped.length, `a story that swipes whole Shorts is drawn as a half phone: ${r.swiped.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "sole-list-reset-sits-under-the-toggle",
    report: "Nov 30: Comments carousel filter's Reset took a row of its own in the drop-down; Max wants it under the Off / On toggle, sliding in with the drop-down while the toggle rises, on every such card",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), out = { cards: [] };
        setPicker(false);
        for (const par of ["morphe_hide_comments_carousel", "morphe_hide_feed_flyout_menu", "morphe_hide_account_menu"].filter(k => PREF[k])) {
          setPref(par, true); commit(); goToSetting(par); await wait(1300);
          const q = s => document.querySelector(`[data-row="${par}"] ${s}`), kids = () => document.querySelector(`[data-kids-of="${par}"]`);
          if (q(".kidbtn") && q(".kidbtn").getAttribute("aria-expanded") !== "true") { q(".kidbtn").click(); await wait(600); }
          const c = { par, under: !!q(".side > .sreset .lreset"), ownRow: !!kids()?.querySelector(".lreset, .ttlrow") };
          const t0 = q(".lt7").getBoundingClientRect().top; c.open = Math.round(q(".sreset").getBoundingClientRect().height);
          q(".kidbtn").click(); const mid = []; for (let i = 0; i < 5; i++) { await wait(45); mid.push([q(".sreset").getBoundingClientRect().height, kids().getBoundingClientRect().height]); }
          await wait(400); c.closed = Math.round(q(".sreset").getBoundingClientRect().height); c.rise = Math.round(q(".lt7").getBoundingClientRect().top - t0);
          c.together = mid.filter(([a, b]) => a > 1 && a < c.open - 1 && b > 1).length; // both part way at the same moments: one clock
          q(".kidbtn").click(); await wait(600); setPref(par, false); commit(); await wait(800);
          const sr = q(".sreset"); c.off = sr ? Math.round(sr.getBoundingClientRect().height) : 0;
          out.cards.push(c);
        }
        return out;
      });
      ok(r.cards.length >= 3, `setup: ${r.cards.length} cards`);
      for (const c of r.cards) {
        ok(c.under && !c.ownRow, `${c.par}: Reset is not under the toggle (${c.under}) or still has its own row (${c.ownRow})`);
        ok(c.open > 20 && c.closed < 2, `${c.par}: Reset does not open and close with the drop-down (${c.open} / ${c.closed} px)`);
        ok(c.rise > 4 && c.rise < 24, `${c.par}: the toggle did not rise to centre the pair (${c.rise} px)`);
        ok(c.together >= 2, `${c.par}: Reset and the drop-down do not move together (${c.together} shared frames)`);
        ok(c.off < 2, `${c.par}: Reset shows with the switch off (${c.off} px)`);
      }
      await ctx.close();
    },
  },
  {
    name: "twin-rows-name-their-bar",
    report: "Nov 29 (15:14): Navigation showed Create, Notifications, Search and Settings button twice with the same titles (navigation bar and toolbar)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        setPicker(false); goToSetting("morphe_hide_toolbar_create_button"); await new Promise(r => setTimeout(r, 1500));
        const txt = k => { const row = document.querySelector(`[data-row="${k}"]`); return row ? (row.closest(".card, .unit") || row).textContent : ""; };
        return { bar: txt("morphe_hide_create_button"), tool: txt("morphe_hide_toolbar_create_button") };
      });
      ok(/Navigation bar/.test(r.bar), `the navigation bar's Create button row does not say so: ${r.bar.slice(0, 120)}`);
      ok(/Toolbar/.test(r.tool), `the toolbar's Create button row does not say so: ${r.tool.slice(0, 120)}`);
      await ctx.close();
    },
  },
  {
    name: "gesture-hint-not-stuck",
    report: "Nov 25 (12:49): the 'Pull up for precise seeking' pill stayed on screen in Slide to seek, Precise seeking gesture and others",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const vis = () => { const h = document.querySelector('#stage [data-k="morphe_hide_player_gesture_hints"]'); return !!h && getComputedStyle(h).visibility !== "hidden" && h.getBoundingClientRect().height > 0; };
        setPicker(false); quickSection("seekbar"); await new Promise(r => setTimeout(r, 500));
        const out = { rest: vis() };
        for (const k of ["morphe_slide_to_seek", "morphe_disable_precise_seeking_gesture", "morphe_tap_to_seek"]) { select(k, "list"); await new Promise(r => setTimeout(r, 600)); out[k] = vis(); }
        select("morphe_hide_player_gesture_hints", "list"); await new Promise(r => setTimeout(r, 600)); out.own = vis();
        return out;
      });
      const stuck = Object.entries(r).filter(([k, v]) => k !== "own" && v).map(([k]) => k);
      ok(!stuck.length, `the gesture hint pill shows in: ${stuck.join(", ")}`);
      ok(r.own, "the gesture hint pill does not show for its own setting");
      await ctx.close();
    },
  },
  {
    name: "demo-finger-follows-scrolled-page",
    report: "Nov 25 (14:58): Video action bar layout, started from another setting, spawned the finger at the very top of the screen, almost clipped, and it did not come back after the first round",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        setPicker(false); quickSection("watch"); await wait(500);
        select("morphe_hide_player_related_videos", "list"); await wait(1500); // scrolls the watch page down
        select("morphe_video_action_bar_layout", "list");
        const bad = [], seen = []; let shown = 0;
        for (let i = 0; i < 70; i++) {
          await wait(50);
          const f = document.querySelector("#stage .finger.show svg"), row = document.querySelector("#stage .abrow"); if (!f || !row) continue;
          const fr = f.getBoundingClientRect(), rr = row.getBoundingClientRect(), tip = fr.top + fr.height * .3125; shown++;
          seen.push(Math.round(tip - rr.top));
          if (tip < rr.top - 12 || tip > rr.bottom + 12) bad.push(Math.round(tip - rr.top));
        }
        return { bad, shown, seen: seen.slice(0, 40) };
      });
      ok(r.shown > 5, `the finger hardly shows (${r.shown} samples)`);
      ok(!r.bad.length, `the finger is off the action bar row by ${r.bad.slice(0, 5).join(", ")} px; ${r.seen.join(" ")}`);
      await ctx.close();
    },
  },
  {
    name: "feed-like-badge-stacked-fits",
    report: "Nov 25 (14:58): Feed thumbnail like position, the right side black pill: its bottom border is too large (the like bar had no width, and the badge covered the duration)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
        setPicker(false); setPref("morphe_ryd_enabled", true);
        for (const v of ["MIDDLE_RIGHT", "TOP_LEFT"]) {
          setPref("morphe_ryd_feed_counts_position", v); goToSetting("morphe_ryd_feed_counts_position"); await wait(1800);
          const b = [...document.querySelectorAll("#canvas .fb7")].pop(); if (!b) { out[v] = "no badge"; continue; }
          const bar = b.querySelector("i"), br = b.getBoundingClientRect(), th = b.parentElement;
          const others = [...th.querySelectorAll(":scope > span")].map(e => e.getBoundingClientRect());
          const hit = others.some(o => Math.min(o.right, br.right) - Math.max(o.left, br.left) > 1 && Math.min(o.bottom, br.bottom) - Math.max(o.top, br.top) > 1);
          out[v] = { bar: bar ? Math.round(bar.getBoundingClientRect().width / br.width * 100) : -1, hit, dbg: JSON.stringify([br, ...others].map(o => [o.left, o.top, o.right, o.bottom].map(Math.round))) };
        }
        return out;
      });
      for (const [v, x] of Object.entries(r)) {
        ok(typeof x === "object", `${v}: ${x}`);
        ok(x.bar > 60, `${v}: the like bar is ${x.bar}% of the badge's width`);
        ok(!x.hit, `${v}: the badge covers another thumbnail badge ${x.dbg}`);
      }
      await ctx.close();
    },
  },
  {
    name: "long-title-slide-shows-the-end",
    report: "Nov 25 (14:58): Course progress, the scrolling animation for a title that is too long is broken universally (it stopped with the last letters still under the fade)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), k = "morphe_hide_course_progress_section";
        packCols = () => {}; // (equal columns, so Course progress is still too long: packCols, Nov 30, gives it room)
        setPicker(false); quickSection(sectionOf(k)); await wait(700);
        const row = document.querySelector(`#list .kin.duo2 > [data-row="${k}"]`); if (!row) return "no pair cell";
        row.scrollIntoView({ block: "center" }); await wait(300);
        const t0 = row.querySelector(".ttl"), over = t0.scrollWidth - t0.clientWidth;
        row.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        let min = 0, ran = false;
        for (let i = 0; i < 70; i++) { await wait(40); const t = document.querySelector(`#list .kin.duo2 > [data-row="${k}"] .ttl`); if (!t) continue; if (t.classList.contains("mq")) ran = true; min = Math.min(min, parseFloat(getComputedStyle(t).textIndent) || 0); (window.tr7 ||= []).push(Math.round(parseFloat(getComputedStyle(t).textIndent)) + (t.classList.contains("mq") ? "m" : "") + t.getAnimations().length); }
        return { over, min, ran, tr: (window.tr7 || []).join(" ") };
      });
      ok(typeof r === "object", String(r));
      ok(r.over > 1, `the title fits (${r.over}px over), nothing to slide`);
      ok(r.ran, "the press didn't start the slide");
      ok(-r.min >= r.over + 10, `the slide went ${-r.min}px for ${r.over}px of overflow, so the end stayed under the 10px fade ${r.tr}`);
      await ctx.close();
    },
  },
  {
    name: "info-cards-section-holds-its-parts",
    report: "Nov 25 (14:58): are the sub settings under Info cards section correct? (Morphe's sub-settings sit inside YouTube's infocards section, but the preview drew them outside it, so hiding the section left them all showing)",
    async run() {
      const { p, ctx } = await open();
      const k = "morphe_hide_info_cards_section";
      await p.evaluate(async k => { setPicker(false); goToSetting(k); await new Promise(r => setTimeout(r, 900)); }, k);
      await p.click(`#list [data-sw="${k}"]`); await sleep(1500);
      const left = await p.evaluate(() => ["featured_videos_section", "featured_playlists_section", "featured_channels_section", "featured_links_section", "channel_links_section", "subscribe_button"]
        .filter(x => [...document.querySelectorAll(`[data-k="morphe_hide_${x}"]`)].some(e => !e.closest("#list") && e.getBoundingClientRect().height > 1)));
      ok(!left.length, `Info cards section hidden, but these still show: ${left.join(", ")}`);
      await ctx.close();
    },
  },
  {
    name: "wheel-turn-stays-light",
    report: "Nov 25 (14:58): in web view, the Quick actions top margin wheel is very laggy (every value redrew the covered preview and measured the comparison from scratch)",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), k = "morphe_quick_actions_top_margin";
        setPicker(false); goToSetting(k); await wait(1500);
        const src = document.querySelector(`#list [data-wheel="${k}"]`)?.parentElement.querySelector(".wsrc"); if (!src) return "no wheel";
        if (!$("canvas").classList.contains("show")) return "no comparison";
        const r0 = renderCount; let probes = 0;
        const mo = new MutationObserver(rs => rs.forEach(x => x.addedNodes.forEach(n => { if (n.classList && n.classList.contains("probe7")) probes++; })));
        mo.observe($("canvas"), { childList: true, subtree: true });
        for (let i = 1; i <= 10; i++) { src.value = String(i); src.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); }
        mo.disconnect();
        return { renders: renderCount - r0, probes };
      });
      ok(typeof r === "object", String(r));
      ok(r.renders === 0, `the covered preview was redrawn ${r.renders} times for 10 values`);
      ok(r.probes <= 16, `the comparison was measured from scratch ${r.probes / 4} times for 10 values`);
      await ctx.close();
    },
  },
  {
    name: "theme-backgrounds-as-morphe",
    report: "Nov 25 (14:58): the look must react to Dark theme background, Custom dark background and Light theme background as the Morphe code expects; Light theme background did nothing",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
        const look = async (sel, prefs) => { for (const [k, v] of Object.entries(prefs)) setPref(k, v); commit(); goToSetting(sel); await wait(900); const e = document.querySelector("#stage .look7"); return e ? getComputedStyle(e).backgroundColor : "none"; };
        const ed = () => getComputedStyle($("phone")).getPropertyValue("--m-bg").trim();
        setPicker(false);
        out.light = await look("morphe_theme_color_light", { morphe_theme_color_light: "LIGHT_GREEN" });
        out.custom = await look("morphe_theme_color_dark_custom", { morphe_theme_color_dark: "CUSTOM", morphe_theme_color_dark_custom: "#80123456" });
        out.customEd = ed();
        out.bad = await look("morphe_theme_color_dark_custom", { morphe_theme_color_dark_custom: "not a colour" });
        out.named = await look("morphe_theme_color_dark_custom", { morphe_theme_color_dark_custom: "Navy" });
        out.dark = await look("morphe_theme_color_dark", { morphe_theme_color_dark: "DARK_RED" });
        for (const t of ["m3", "glass"]) { theme = t; applyTheme(); out["ed_" + t] = ed(); }
        return out;
      });
      ok(r.light === "rgb(204, 255, 204)", `Light theme background Light green: the App look preview shows ${r.light}`);
      ok(r.custom === "rgb(18, 52, 86)", `Custom dark background #80123456 (made opaque, as Morphe does): ${r.custom}`);
      ok(r.customEd === "#123456", `the editor's background with a custom dark theme: ${r.customEd}`);
      ok(r.bad === "rgb(15, 15, 15)", `a custom colour that isn't one falls back to #0F0F0F: ${r.bad}`);
      ok(r.named === "rgb(0, 0, 128)", `a colour name (Navy), as Android reads it: ${r.named}`);
      ok(r.dark === "rgb(41, 0, 0)", `Dark theme background Dark red: ${r.dark}`);
      // (Nov 28: the Morphe design keeps Morphe Manager's own colours instead; the App look preview still follows)
      ok(r.ed_glass === "#290000", `the Glass design follows the dark theme: ${r.ed_glass}`);
      ok(/^#1a1c1e$/i.test(r.ed_m3), `the Morphe design keeps Morphe Manager's background: ${r.ed_m3}`);
      await ctx.close();
    },
  },
  {
    name: "startup-animation-plays",
    report: "Nov 25 (14:58): Startup animation doesn't do anything: fix and animate it, based on the Morphe code",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), k = "morphe_splash_screen_style", out = { def: defaults[k] };
        setPicker(false);
        for (const v of ["FPS_60_ONE_SECOND", "MORPHE_MONOCHROME", "DISABLED"]) {
          setPref(k, v); commit(); goToSetting(k); await wait(2600);
          const sides = [...document.querySelectorAll("#canvas .dl7")];
          out[v] = sides.map(c => { const s = c.querySelector(".spl7"); return !s ? "none" : s.querySelector(".ytl7") ? "yt" : s.querySelector("span > .mark7") ? "icon" : s.querySelector(".mark7") ? (s.querySelector(".pl7").getAttribute("fill") === "#1e5aa8" ? "morphe" : "morphe-mono") : s.innerHTML.trim() ? "icon" : "empty"; }).join("|");
        }
        return out;
      });
      ok(r.def === "MORPHE_COLOR", `Morphe's own default here is Morphe Color, the editor starts on ${r.def}`);
      ok(r.FPS_60_ONE_SECOND === "morphe|yt", `Color: ${r.FPS_60_ONE_SECOND}`);
      ok(r.MORPHE_MONOCHROME === "morphe|morphe-mono", `Morphe Monochrome: ${r.MORPHE_MONOCHROME}`);
      ok(r.DISABLED === "morphe|icon", `Disabled: ${r.DISABLED}`);
      await ctx.close();
    },
  },
  {
    name: "font-picker-takes-fonts",
    report: "Nov 25 (16:32): Custom font file says Choose image and only lets you pick images",
    async run() {
      const { p, ctx } = await open();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), k = "morphe_custom_font_file";
        setPicker(false); setPref("morphe_custom_font_type", "CUSTOM"); commit(); goToSetting(k); await wait(900);
        const l = document.querySelector(`#list label.filepick:has([data-file="${k}"])`), inp = l && l.querySelector("input");
        const t = document.querySelector(`#list label.filepick:has([data-file="morphe_custom_seekbar_thumb_file"]) input`);
        return l ? { text: l.textContent.trim(), accept: inp.accept, thumb: t ? t.accept : "image/*" } : "no picker";
      });
      ok(typeof r === "object", String(r));
      ok(/font/i.test(r.text) && !/image/i.test(r.text), `the font picker reads "${r.text}"`);
      ok(/\.ttf/.test(r.accept) && /\.otf/.test(r.accept) && !/image/.test(r.accept), `the font picker takes "${r.accept}"`);
      ok(r.thumb === "image/*", `the seekbar thumb picker takes "${r.thumb}"`);
      const f = p.locator('#list input[data-file="morphe_custom_font_file"]');
      await f.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71]) }); await sleep(300);
      const v1 = await p.evaluate(() => state.morphe_custom_font_file);
      ok(!v1, `a picture was taken as the font (${v1})`);
      await f.setInputFiles({ name: "Inter.ttf", mimeType: "font/ttf", buffer: Buffer.from([0, 1, 0, 0]) }); await sleep(300);
      ok(await p.evaluate(() => state.morphe_custom_font_file) === "Inter.ttf", "a .ttf font was not taken");
      await ctx.close();
    },
  },
  {
    name: "back-twice-leaves-once",
    report: "Dec 1 (tools/fuzz, phase 7): Back twice in quick succession on the menu started a second shrink of the editor over the first and told the app to close twice",
    async run() {
      const { f, ctx, errors } = await open("appview.html", { touch: true });
      const r = await f.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        let closes = 0; const close = MorpheApp.close; MorpheApp.close = () => { closes++; };
        const before = document.documentElement.classList.contains("menupage");
        window.morpheBack(); await wait(40); window.morpheBack(); await wait(20);
        const running = document.getElementById("app").getAnimations().filter(a => a.playState === "running").length;
        await wait(400); MorpheApp.close = close;
        return { before, running, closes };
      });
      ok(r.before, "setup: the App view did not start on the menu page");
      ok(r.running <= 1, `the editor shrinks ${r.running} times at once`);
      ok(r.closes === 1, `the app was told to close ${r.closes} times`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "tap-during-spring-back",
    report: "Dec 1 (phase 8, found while writing the navigation's table, app/nav.js): a Back swipe on a screen was cancelled and the Back arrow tapped while the screen sprang back: the menu was believed to be the page but the spring's end closed it, so the screen showed under the menu page's top bar",
    async run() {
      const { p, f, ctx, errors } = await open("appview.html", { touch: true });
      const box = await (await f.frameElement()).boundingBox();
      const at = async sel => { const xy = await f.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); return [box.x + xy[0], box.y + xy[1]]; };
      await p.touchscreen.tap(...await at("#picker .pick")); await sleep(900);
      const opened = await f.evaluate(() => !document.documentElement.classList.contains("menupage"));
      // a Back swipe a fifth of the way, cancelled, then the arrow while the screen springs back
      await f.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        window.morpheBackStart(0, 2);
        for (let i = 1; i <= 6; i++) { await wait(16); window.morpheBackProgress(i / 30, 2 + i * 14); }
        window.morpheBackCancel(); await wait(40);
      });
      await p.touchscreen.tap(...await at("#btnBack")); await sleep(1200);
      const r = await f.evaluate(() => {
        const c = document.documentElement.classList, pk = document.getElementById("picker");
        const mid = document.elementFromPoint(innerWidth / 2, innerHeight * .55);
        return { menupage: c.contains("menupage"), open: pk.classList.contains("open"), drawn: !!(mid && pk.contains(mid)), peek: c.contains("peekback") };
      });
      ok(opened, "setup: the card's screen did not open");
      ok(!r.peek, "the Back swipe's look is still on the page");
      ok(r.menupage === r.open && r.menupage === r.drawn, `the page believes the ${r.menupage ? "menu" : "screen"} is shown, but the menu is ${r.open ? "open" : "closed"} and the centre shows ${r.drawn ? "the menu" : "the screen"}`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "second-finger-during-back-swipe",
    report: "Dec 1 (phase 8, found while writing the navigation's table, app/nav.js): while a Back swipe held a screen, a tap on the Back arrow (a second finger) made the menu the page under the finger: the screen vanished mid-swipe once the menu's growth ended",
    async run() {
      const { p, f, ctx, errors } = await open("appview.html", { touch: true });
      const box = await (await f.frameElement()).boundingBox();
      const at = async sel => { const xy = await f.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); return [box.x + xy[0], box.y + xy[1]]; };
      await p.touchscreen.tap(...await at("#picker .pick")); await sleep(900);
      const opened = await f.evaluate(() => !document.documentElement.classList.contains("menupage"));
      // the swipe holds the screen a quarter of the way while another finger taps the arrow
      await f.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        window.morpheBackStart(0, 2);
        for (let i = 1; i <= 6; i++) { await wait(16); window.morpheBackProgress(i / 24, 2 + i * 17); }
      });
      await p.touchscreen.tap(...await at("#btnBack")); await sleep(700);
      const held = await f.evaluate(() => getComputedStyle(document.querySelector(".editor")).visibility);
      await f.evaluate(() => window.morpheBack()); await sleep(1000);
      const r = await f.evaluate(() => {
        const c = document.documentElement.classList, pk = document.getElementById("picker");
        const mid = document.elementFromPoint(innerWidth / 2, innerHeight * .55);
        return { menupage: c.contains("menupage"), drawn: !!(mid && pk.contains(mid)), peek: c.contains("peekback") };
      });
      ok(opened, "setup: the card's screen did not open");
      ok(held === "visible", `the screen under the held swipe is ${held}`);
      ok(r.menupage && r.drawn && !r.peek, `after the swipe went through: menu page ${r.menupage}, menu drawn ${r.drawn}, swipe look ${r.peek}`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "a-track-run-ends-everything-it-started",
    report: "Dec 1 (phase 9): a story's or a demo's run is a lifetime: its timers, frames, listeners and cleanups all end when the track stops or starts again, so no late callback of the old run reaches the next one",
    async run() {
      const { p, ctx, errors } = await open("index.html");
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const fired = [], life = clock.life("regress");
        clock.after("regress", 30, () => fired.push("after"));
        clock.every("regress", 20, () => fired.push("every"));
        life.frame(() => fired.push("frame"));
        life.timeout(() => fired.push("timeout"), 30);
        const tgt = new EventTarget(); life.listen(tgt, "x", () => fired.push("listener"));
        let undone = 0; life.defer(() => { undone++; });
        clock.stop("regress");
        tgt.dispatchEvent(new Event("x"));
        await wait(120);
        const fresh = []; clock.after("regress", 10, () => fresh.push("new run")); await wait(60);
        // a motion slot: a new motion replaces the old one and starts where it is
        const el = document.createElement("div"); document.body.appendChild(el);
        const a = motion.play(el, "fade", [{ opacity: 0 }, { opacity: 1 }], 400); a.currentTime = 200;
        const b = motion.play(el, "fade", [{ opacity: 0 }, { opacity: 1 }], 400);
        const start = +b.effect.getKeyframes()[0].opacity, aState = a.playState, running = el.getAnimations().length;
        const done = await Promise.race([motion.done(el, "fade").then(x => x), wait(800).then(() => "timeout")]);
        el.remove();
        return { fired, undone, over: life.over, fresh, start, aState, running, done };
      });
      ok(!r.fired.length, `callbacks of a stopped run still ran: ${r.fired.join(", ")}`);
      ok(r.undone === 1 && r.over, "the stopped run's cleanups did not run once");
      ok(r.fresh.length === 1, "the track's next run did not run its timer");
      ok(r.aState === "idle" && r.running === 1, `the replaced motion still runs (${r.aState}, ${r.running} on the element)`);
      ok(Math.abs(r.start - .5) < .1, `the new motion starts at ${r.start}, not where the old one was (0.5)`);
      ok(r.done === true, `motion.done gave ${r.done}`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "modern-js-swaps-match-the-old-code",
    report: "Dec 1 (phase 10): each ES2023-2025 helper that replaced hand-written code gives exactly what the old code gave, in the same order, on the whole catalogue",
    async run() {
      const { p, ctx, errors } = await open("index.html");
      const r = await p.evaluate(() => {
        const bad = [], same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what); };
        // tabsOf (core.js): toSorted for [...base].sort, with each group's own order and with it reversed
        for (const g of GROUPS) {
          const keep = tabOrder[g.id];
          for (const o of [keep, g.tabs.map(([t]) => t).reverse(), g.tabs.map(([t]) => t).slice(1)]) {
            if (o) tabOrder[g.id] = o; else delete tabOrder[g.id];
            const base = g.tabs.filter(([t]) => SECTIONS.some(s => s.id === t)), pos = id => { const i = o ? o.indexOf(id) : -1; return i < 0 ? 1e3 + base.findIndex(([t]) => t === id) : i; };
            same("tabsOf " + g.id, tabsOf(g), o ? [...base].sort((a, b) => pos(a[0]) - pos(b[0])) : base);
          }
          if (keep) tabOrder[g.id] = keep; else delete tabOrder[g.id];
        }
        // the unplaced settings' groups (list.js): Object.groupBy for the hand-written loop, on every setting
        const keys = Object.keys(PREF), name = k => (PREF[k].screenTitle || "Unplaced") + (PREF[k].subScreenTitle ? " › " + PREF[k].subScreenTitle : "");
        const old = {}; for (const k of keys) (old[name(k)] = old[name(k)] || []).push(k);
        const now = Object.groupBy(keys, name);
        same("groupBy keys", Object.keys(now), Object.keys(old)); same("groupBy groups", Object.values(now), Object.values(old));
        // the installed version's layout (app-pre.js): toSorted for slice().sort
        const cmpV = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
        const vs = (CAT && CAT.youtubeVersions) || [];
        same("toSorted versions", vs.toSorted((a, b) => cmpV(b.version, a.version)), vs.slice().sort((a, b) => cmpV(b.version, a.version)));
        // the glass lenses (layout.js): Set difference and an iterator's map, on the page's elements
        const els = [...document.querySelectorAll("*")].slice(0, 400), a = new Set(els.filter((e, i) => i % 3)), b = new Set(els.filter((e, i) => i % 5));
        const oldDiff = []; a.forEach(e => { if (!b.has(e)) oldDiff.push(e); });
        same("Set difference", [...a.difference(b)].map(e => els.indexOf(e)), oldDiff.map(e => els.indexOf(e)));
        same("iterator map", [...new Set(a.values().map(e => e.tagName))], [...new Set([...a].map(e => e.tagName))]);
        return { bad, groups: GROUPS.length, keys: keys.length, versions: vs.length };
      });
      ok(r.keys > 100 && r.groups > 1, `setup: ${r.keys} settings, ${r.groups} groups`);
      ok(!r.bad.length, `the new code differs from the old: ${r.bad.join(", ")}`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "screen-bar-fades-in-once",
    report: "Dec 1 (tools/fuzz, phase 7): a card's screen opened and the menu was closed again right after (as a tab tap does): the top bar's parts faded in a second time, dropping back to nothing halfway",
    async run() {
      const { p, f, ctx, errors } = await open("appview.html", { touch: true });
      const xy = await f.evaluate(() => { const c = document.querySelector("#picker .pick"); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      const box = await (await f.frameElement()).boundingBox();
      await p.touchscreen.tap(box.x + xy[0], box.y + xy[1]); await sleep(60);
      const r = await f.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const page = document.documentElement.classList.contains("menupage");
        const parts = [...document.querySelectorAll(".appbar .secpill, .appbar #btnReset, .appbar .seg")].filter(x => x.offsetWidth);
        const n0 = parts.map(x => x.getAnimations().length);
        setPicker(false); await wait(16);
        const n1 = parts.map(x => x.getAnimations().filter(a => a.playState === "running").length);
        return { page, n0, n1 };
      });
      ok(!r.page, "setup: the card's screen did not open");
      ok(r.n1.every(n => n <= 1), `the top bar's parts fade in more than once at a time (${r.n1.join(", ")})`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "ghost-leaves-with-one-fade",
    report: "Dec 1 (tools/fuzz, PC phase 7 check): a hidden part shown as a ghost for the selected row, and another row tapped right after: the ghost's fade-in kept running beside its fade-out, two motions of its opacity at once",
    async run() {
      const { p, ctx, errors } = await open();
      await p.evaluate(() => setPicker(false)); await sleep(900);
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const el = document.querySelector("#stage .c.off[data-k]"); if (!el) return null;
        const k = el.dataset.k, op = a => { try { return a.effect.getKeyframes().some(f => "opacity" in f); } catch (e) { return false; } };
        ghost(k); await wait(40);
        const on = el.classList.contains("ghost");
        unghost(k); await wait(20);
        return { k, on, n: el.getAnimations().filter(a => a.playState === "running" && !(a instanceof CSSTransition) && op(a)).length };
      });
      ok(r, "setup: no hidden part on the first screen");
      ok(r.on, `setup: ${r.k} did not become a ghost`);
      ok(r.n <= 1, `${r.k}: ${r.n} motions of its opacity run at once while the ghost leaves`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
  {
    name: "text-swap-runs-once-at-a-time",
    report: "Dec 1 (tools/fuzz, PC phase 7 check): the section label changed twice in quick succession (a group opened, Back, another card): its first fade-in ran on under the second, two motions of the same text at once",
    async run() {
      const { p, ctx, errors } = await open();
      const n = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const el = $("secLabel"), was = el.textContent;
        el.textContent = was + " A"; textSwap(el, was); await wait(60);
        el.textContent = was + " B"; textSwap(el, was + " A"); await wait(16);
        return el.getAnimations().filter(a => a.playState === "running").length;
      });
      ok(n <= 1, `the section label runs ${n} fade-ins at once`);
      ok(!errors.length, `page errors: ${errors.join("; ")}`);
      await ctx.close();
    },
  },
];

(async () => {
  const dir = buildSite(), srv = await serve(dir);
  BASE = `http://localhost:${srv.address().port}/`;
  browser = await chromium.launch();
  let fails = 0;
  for (const c of CHECKS.filter((c, i) => (!ONLY || c.name.includes(ONLY)) && i % SHARDS === SHARD - 1)) {
    const t0 = Date.now();
    try { await c.run(); console.log(`ok   ${c.name} (${Date.now() - t0} ms)`); }
    catch (e) { fails++; console.log(`FAIL ${c.name}: ${e.message}\n     guards: ${c.report}`); }
  }
  await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(dir + ".av", { recursive: true, force: true });
  console.log(fails ? `${fails} check(s) failed` : "all checks passed");
  process.exit(fails ? 1 : 0);
})();
