"use strict";
// Stories: flying comments (Niconico comments).
import "./members.js"; // runs first: the files keep their old order (tools/esm/convert.js)
import { expose } from "../env.js";
import { ART, slid, V } from "../core.js";
import { SCN_HOLD, scen, device, playerArea, MOVE_MS, at } from "./kit.js";
import { turn } from "./fullscreen.js";
import { DUO_OTHER, DUO_UNIT } from "./section-order.js";
import { pageRows, cmt7, toast7 } from "../demos/more.js";
import { ico7, row7, feed7 } from "./kit-more.js";

// ---------- Flying comments (Niconico comments), the settings under it that change when or how comments fly.
// Read from NiconicoCommentsController / YouTubeChatSource / NiconicoCommentsOverlayView (Max, Nov 24: each of
// these gets its own animation; the others under it, such as Max refresh rate, can't be drawn and don't flash).
const NICO7 = ["8888888", "the stove!!", "cosy", "wow", "need this cabin", "lol", "草"];
// The size, pace, area and opacity every flying-comment story draws with, read from the settings (Max, Nov 25:
// the stories ignored the Display area slider). NiconicoCommentsController: in portrait, with "Separate
// settings for portrait" on, the portrait font size, travel duration and display area are used instead.
// 20 sp is 6 px in a story phone and a 7 s flight is 2.4 s, the pace the stories were drawn at.
function nicoCfg(portrait, over = {}, force) {
  const P = force || portrait && V("morphe_niconico_comments_portrait") && V("morphe_niconico_comments_separate_portrait");
  const g = k => { const key = "morphe_niconico_comments_" + (P ? "portrait_" : "") + k; return slid(key, over[k] ?? V(key)); };
  return { fs: 6 * g("font_size") / 20, ms: Math.round(2400 * g("travel_duration") / 7), area: g("display_area"), op: slid("morphe_niconico_comments_opacity") / 100 };
}
// the layer comments fly in: the top part of the video the display area allows (dashed when it is not all of it)
const naLayer = (c = nicoCfg(false), css = "") => `<div class="na7" data-fs="${c.fs}" data-ms="${c.ms}" style="position:absolute;left:0;right:0;top:0;height:${c.area}%;overflow:hidden;opacity:${c.op};${c.area < 100 ? "outline:1px dashed rgba(255,255,255,.3);outline-offset:-1px;" : ""}${css}"></div>`;
// after a turn, the layer takes the other orientation's values
function naApply(dev, c) { const a = dev.querySelector(".na7"); if (!a) return; a.dataset.fs = c.fs; a.dataset.ms = c.ms; a.style.height = c.area + "%"; a.style.outline = c.area < 100 ? "1px dashed rgba(255,255,255,.3)" : ""; }
// how many lanes of comments fit the layer
const naLanes = (area, fs) => Math.max(1, Math.floor((area.clientHeight - 2) / (fs * 1.25)));
// one comment flies right to left across the area (.na7), in a lane (taken modulo the lanes that fit), at the
// layer's size and pace unless the story gives its own (o.k scales them, for a small window)
function nico7(area, text, lane, o = {}) {
  if (!area || !area.isConnected) return null;
  const k = o.k || 1, fs = o.fs || (Number(area.dataset.fs) || 6) * k, e = document.createElement("span");
  e.className = "nc7"; e.textContent = text;
  e.style.cssText = `position:absolute;left:100%;top:${2 + (lane % naLanes(area, fs)) * fs * 1.25}px;white-space:nowrap;font-size:${fs}px;font-weight:700;color:${o.color || "#fff"};text-shadow:0 0 2px #000,0 0 2px #000;${o.css || ""}`;
  area.appendChild(e);
  const w = area.clientWidth + e.offsetWidth + 4;
  const a = e.animate([{ transform: "translateX(0)" }, { transform: `translateX(-${w}px)` }], { duration: o.ms || (Number(area.dataset.ms) || 2400) * (o.k ? .8 : 1), easing: "linear" });
  a.onfinish = () => e.remove();
  return e;
}
// a stream of comments, one every `gap` ms from `from`, lanes taken in turn
function nicoRun(dev, list, { from = 250, gap = 330, lanes = 3, fs, ms, k, area = ".na7" } = {}) {
  list.forEach((t, i) => at(from + i * gap, () => nico7(dev.querySelector(area), t, i % lanes, { fs, ms, k })));
}
const badge7n = (t, bg) => `<span style="position:absolute;left:5px;top:5px;z-index:2;padding:1px 4px;border-radius:3px;background:${bg};font-size:5.5px;font-weight:700">${t}</span>`;
// YouTubeChatSource: a video's kind decides whether its chat flies (live stream, Premiere playing, ended Premiere)
for (const [key, badge, bg, on1, off1] of [
  ["niconico_comments_live_streams", "● LIVE", "#cc0000", "The live chat flies across the video", "No flying comments on live streams"],
  ["niconico_comments_live_premieres", "PREMIERE", "#3a3a3a", "The Premiere's chat flies across the video", "No flying comments while a Premiere plays"],
  ["niconico_comments_ended_premieres", "Premiered 2 days ago", "rgba(0,0,0,.6)", "Its chat replay flies across the video", "No flying comments on ended Premieres"]]) {
  scen("danmaku", key, (box, on) => {
    box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div>${badge7n(badge, bg)}${naLayer()}`);
    const dev = box.querySelector(".dev");
    if (on) nicoRun(dev, NICO7); else at(300, () => toast7(dev, "No flying comments", "80%"));
    return on ? on1 : off1;
  });
}
// NiconicoCommentsOverlayView.setHideCrowdedComments: when every lane of the display area is taken, a new
// comment is dropped instead of being drawn over the others
scen("danmaku", "niconico_comments_hide_crowded", (box, on) => {
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div>${naLayer()}`);
  const dev = box.querySelector(".dev"), area = () => dev.querySelector(".na7"), n = naLanes(area(), Number(area().dataset.fs) || 6);
  // a burst: the first comments take every lane, the rest arrive while they are full
  const pool = ["8888888", "the stove!!", "cosy", "wow", "need this cabin", "lol", "草", "nice", "so calm", "cabin goals", "88888", "the snow!"];
  const burst = Array.from({ length: n + Math.min(6, n + 2) }, (_, i) => pool[i % pool.length]), drop = burst.length - n;
  burst.forEach((t, i) => at(250 + i * Math.max(60, 140 * 2 / n), () => {
    if (!on || i < n) return void nico7(area(), t, i % n, { ms: 2600 });
    if (i < n + 2) { const e = nico7(area(), t, i % n, { ms: 2600, css: "opacity:.25" }); if (e) e.animate([{ opacity: .9 }, { opacity: 0 }], { duration: 420, fill: "forwards" }); } // dropped: a ghost that fades at the edge
  }));
  at(1700, () => toast7(dev, on ? `Full: ${drop} dropped, none overlap` : "Comments pile on each other", "72%"));
  return on ? "When the area is full, new comments are dropped" : "New comments are drawn over the others (stock)";
});
// NiconicoCommentsController: a comment longer than the limit is never shown (100 is "no limit")
scen("danmaku", "niconico_comments_max_length", (box, v) => {
  const max = Number(v) || 100, none = max >= 100;
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div>${naLayer()}`);
  const dev = box.querySelector(".dev"), long = "the most relaxing cabin build I have seen in my whole life";
  ["cosy", long, "wow", "8888888"].forEach((t, i) => at(250 + i * 380, () => {
    const e = nico7(dev.querySelector(".na7"), t, i % 3, { ms: 2800 });
    if (e && t === long && !none) { e.style.textDecoration = "line-through"; e.style.color = "#ff6b6b"; e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, delay: 250, fill: "forwards" }); }
  }));
  at(1500, () => toast7(dev, none ? "Every comment flies" : `1 comment over ${max} characters hidden`, "72%"));
  return none ? "Comments of any length fly" : `Comments over ${max} characters are hidden`;
});
// NiconicoCommentsController: in picture-in-picture the comments are drawn scaled down to fit the window
scen("danmaku", "niconico_comments_pip", (box, on) => {
  box.innerHTML = device("port", pageRows(feed7(row7(2, "Night train to Bodø") + row7(4, "Lo-fi beats") + row7(5, "Aurora timelapse"))) + `<div style="position:absolute;right:4px;bottom:22px;width:52px;height:30px;border-radius:3px;overflow:hidden;background:${ART[3]};box-shadow:0 2px 6px rgba(0,0,0,.6);z-index:3">${naLayer()}</div>`);
  const dev = box.querySelector(".dev");
  if (on) nicoRun(dev, NICO7.slice(0, 5), { k: .6, lanes: 4 }); else at(400, () => toast7(dev, "No comments in the window", "40%"));
  return on ? "The comments shrink to fit the window" : "No comments in picture-in-picture";
});
// NiconicoCommentsController.shouldShow: in portrait only with "Show in portrait"; in landscape always
scen("danmaku", "niconico_comments_portrait", (box, on) => {
  box.innerHTML = device("land", playerArea(3, naLayer()));
  const dev = box.querySelector(".dev");
  nicoRun(dev, NICO7.slice(0, 3), { gap: 300 });
  at(1300, () => turn(dev, "port", () => naApply(dev, nicoCfg(true))));
  if (on) nicoRun(dev, NICO7.slice(3), { from: 2000, gap: 300, k: .75 });
  else at(2000, () => toast7(dev, "Only in landscape", "60%"));
  return on ? "Comments keep flying in portrait" : "Comments stop when the phone is upright";
});
// NiconicoCommentsController.usesPortraitSettings: portrait uses its own font size, travel duration and
// display area (the "in portrait" settings) instead of the landscape ones. The turn is 20% quicker than the
// others (Max, Nov 25).
scen("danmaku", "niconico_comments_separate_portrait", (box, on) => {
  box.innerHTML = device("land", playerArea(3, naLayer()));
  const dev = box.querySelector(".dev"), L = nicoCfg(false), P0 = nicoCfg(true, {}, true);
  // the same values in portrait: an example of a smaller portrait size, so the two sides differ
  const P = on ? { ...P0, fs: P0.fs === L.fs ? L.fs * .6 : P0.fs } : L, sp = c => Math.round(c.fs * 20 / 6);
  nicoRun(dev, NICO7.slice(0, 3), { gap: 300 });
  at(1300, () => turn(dev, "port", () => naApply(dev, P), MOVE_MS * .8));
  // the landscape size in the small portrait player reads as big; its own size fits it
  nicoRun(dev, NICO7.slice(3), { from: 1900, gap: 320, lanes: 2 });
  at(2200, () => toast7(dev, on ? `Portrait: ${sp(P)} sp, its own` : `Portrait: ${sp(L)} sp, as landscape`, "78%"));
  return on ? "Portrait gets its own size, speed and area" : "Portrait uses the landscape size, speed and area";
});
SCN_HOLD.morphe_niconico_comments_portrait = SCN_HOLD.morphe_niconico_comments_separate_portrait = 3800;
// The three "in portrait" sliders (Max, Nov 25: they did nothing): the upright player with comments flying at
// the slider's value, the other portrait values as set
for (const [k, other, unit] of [["portrait_font_size", 12, " sp"], ["portrait_travel_duration", 4, " s"], ["portrait_display_area", 50, "%"]]) {
  const key = "morphe_niconico_comments_" + k;
  DUO_OTHER[key] = other; DUO_UNIT[key] = unit;
  scen("danmaku", "niconico_comments_" + k, (box, v) => {
    box.innerHTML = device("port", playerArea(3, naLayer(nicoCfg(true, { [k.slice(9)]: v }, true))));
    nicoRun(box.querySelector(".dev"), NICO7, { gap: 300 });
    return "";
  });
}
// YouTubeChatSource: on a video without a chat, top comments with a time in them (1:23) fly at that time
scen("danmaku", "niconico_comments_timed_comments", (box, on) => {
  box.innerHTML = device("port", playerArea(3, naLayer(nicoCfg(true)) + `<b class="tc7" style="position:absolute;left:4px;bottom:3px;font-size:5.5px;text-shadow:0 0 2px #000">1:20</b>`));
  const dev = box.querySelector(".dev"), below = dev.querySelector(".dv-below");
  below.style.cssText = "font-size:6px;gap:4px;padding:5px"; below.innerHTML = `<b style="font-size:6.5px">Comments</b>${cmt7(2, `<span style="color:#3ea6ff">1:23</span> the stove is lit!`)}${cmt7(5, "Lovely build")}`;
  [21, 22, 23].forEach((s, i) => at(450 + i * 450, () => { const t = dev.querySelector(".tc7"); if (t) t.textContent = "1:" + s; }));
  at(1350, () => { if (on) nico7(dev.querySelector(".na7"), "the stove is lit!", 1, { k: .85 }); else toast7(dev, "Nothing flies", "22%"); });
  return on ? "At 1:23 that comment flies across" : "Only chat flies; this video has none";
});
// YouTubeChatSource: on replays of live streams and Premieres, the timed comments are added to the chat replay
scen("danmaku", "niconico_comments_timed_comments_with_replay", (box, on) => {
  box.innerHTML = device("land", `<div style="position:absolute;inset:0;background:${ART[3]}"></div>${badge7n("Chat replay", "rgba(0,0,0,.6)")}${naLayer()}`);
  const dev = box.querySelector(".dev");
  nicoRun(dev, ["8888888", "cosy", "lol", "wow"], { gap: 420 });
  if (on) at(620, () => nico7(dev.querySelector(".na7"), "1:23 the stove is lit!", 2, { css: "color:#9fd3ff" }));
  at(1400, () => toast7(dev, on ? "Chat replay + timed comments" : "Chat replay only", "72%"));
  return on ? "The chat replay and timed comments fly together" : "Only the chat replay flies (stock)";
});

// The like and dislike pill under a video in the stories. Its labels get room to spare on both sides of the
// divider: tiny text in the scaled phone is measured at its small size but drawn larger, and on some phones
// (other font metrics) it came out wider than measured and ran into the divider (Max, Nov 25: "Hidden by
// owner" clipped). Nothing in it may shrink, so the pill grows instead of cutting a label.
const likePill7 = (like, dislike) => `<div class="lkp7" style="display:flex;width:max-content;border-radius:8px;background:#272727;font-size:5.5px;align-items:center;white-space:nowrap"><span style="display:flex;flex:none;gap:2px;align-items:center;padding:2px 3px;border-right:1px solid #444">${ico7("like", 6)}<span style="padding-right:1.5px">${like}</span></span><span style="display:flex;flex:none;gap:2px;align-items:center;padding:2px 4px 2px 3px">${ico7("dislike", 6)}${dislike}</span></div>`;
// Exports, and window access to this file's names as when it was a classic script (the checks and the
// console use them, web/js/env.js). Generated by tools/esm/convert.js.
export { likePill7 };
expose({ NICO7: () => NICO7, nicoCfg: () => nicoCfg, naLayer: () => naLayer, naApply: () => naApply,
  naLanes: () => naLanes, nico7: () => nico7, nicoRun: () => nicoRun, badge7n: () => badge7n,
  likePill7: () => likePill7 },
  { nicoCfg: v => (nicoCfg = v), naApply: v => (naApply = v), nico7: v => (nico7 = v), nicoRun: v => (nicoRun = v) });
