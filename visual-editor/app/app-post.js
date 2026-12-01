"use strict";
// In-app mode, part 2 (loaded after boot.js). Every change the editor stores is sent to Morphe's
// own settings; Back and Restart go to the app.
import "./app-pre.js"; import "./boot.js"; // run first: the files keep their old order (tools/esm/convert.js)
import { INAPP } from "./env.js";
import { override } from "./hooks.js";
import { $ } from "./dom.js";
import { motion } from "./motion.js";
import { esc, PREF, section, changedPrefs, state, loadPrefs, store, classicParentsOk } from "./core.js";
import { baseline } from "./scenes/sections.js";
import { sectionOf } from "./stories/members.js";
import { renderBar, pickDirty, paintPicker, setPicker, GLIDE_REDUCED, searching, openResult, commit, pendingRestart,
  DLG_OPEN_MS, cssVar, setDlgOnClose, openDialog, closeDialog, leaveHost, restartDialog, pendingDialog, placeSeg3,
  dialogBody, confirmedKeys } from "./list.js";
import { snack } from "./interactions.js";
import { select, quickSection } from "./select.js";
import { liquidSync } from "./layout.js";
import { LIVE } from "./app-pre.js";
import { nav } from "./nav.js";
if (INAPP) {
  // Every change goes through setPref (core.js), which lists the key in changedPrefs; each save
  // sends exactly those keys to Morphe. The first save only ends the start-up (values the editor
  // fitted to this YouTube version are not changes the user made).
  let started = false;
  const fileSave = store.save;
  store.save = function () {
    const keys = [...changedPrefs];
    changedPrefs.clear();
    fileSave();
    if (!Object.keys(PREF).length) return;
    if (!started) { started = true; carryPending(); return; }
    for (const k of keys) {
      if (!(k in LIVE.values)) continue;
      // a change the editor already asked about in its own dialog (confirmChange) is saved without Morphe
      // asking again; every other change of such a setting still gets the app's question
      const sure = confirmedKeys.delete(k) && typeof MorpheApp.setConfirmed === "function";
      try { if (sure) MorpheApp.setConfirmed(__morpheKey(k), JSON.stringify(state[k])); else MorpheApp.set(__morpheKey(k), JSON.stringify(state[k])); } catch (e) { /* ignore */ }
    }
  };
  // Changes saved earlier that still wait for a restart (Morphe keeps the values YouTube runs with):
  // they count as changed from the start, so the restart prompt on leaving lists them again, and
  // window.__pendingAtOpen holds them for the prompt shown when the editor opens.
  window.__pendingAtOpen = [];
  function carryPending() {
    let p = {};
    try { p = JSON.parse(MorpheApp.pending ? MorpheApp.pending() : "{}") || {}; } catch (e) { /* older app */ }
    for (const mk in p) { const k = __editorKey(mk); if (k in PREF) { baseline[k] = p[mk]; __pendingAtOpen.push(k); } }
    if (__pendingAtOpen.length) { renderBar(); pendingDialog(__pendingAtOpen); } // "Changes not applied yet": apply and restart, continue, or reset
  }
  // Leaving with "Save for later": the values are already saved; Morphe keeps the list for next time.
  window.savePendingForLater = () => {
    const o = {}; for (const k of pendingRestart()) o[__morpheKey(k)] = baseline[k];
    try { MorpheApp.savePending(JSON.stringify(o)); } catch (e) { /* older app */ }
  };
  // "Reset": every change waiting for a restart goes back to the value YouTube runs with.
  window.resetPendingChanges = () => {
    // Morphe puts the values back itself (resetPending), so they are loaded, not sent again
    loadPrefs(Object.fromEntries(pendingRestart().map(k => [k, baseline[k]])));
    try { MorpheApp.resetPending(); } catch (e) { /* older app */ }
    commit();
  };
  // Morphe kept another value (a confirmation was declined, or the value was refused).
  window.morpheSetValue = (k, json) => {
    k = __editorKey(k); // Morphe's key for a setting the editor knows under another (app-pre.js)
    if (!(k in PREF)) return;
    try { loadPrefs({ [k]: JSON.parse(json) }); } catch (e) { return; }
    commit();
  };
  // Availability as Morphe's own list has it. Available natively: unlocked whatever the catalogue's
  // parents say. Not available: the catalogue's parents explain it if they can, otherwise the
  // availability rule (which reads the native value, see applyLive) locks it.
  const catalogueParentsOk = classicParentsOk;
  override("classicParentsOk", k => (__liveAvail[k] === true ? true : catalogueParentsOk(k)));
  window.morpheAvailability = map => {
    let changed = false;
    for (const mk in map) { const k = __editorKey(mk); if (k in __liveAvail && __liveAvail[k] !== map[mk]) { __liveAvail[k] = map[mk]; changed = true; } }
    if (changed) commit();
  };
  // The leave and reopen prompts (restartDialog, pendingDialog in list.js) run Morphe's own actions here.
  leaveHost.restart = () => { try { MorpheApp.restart(); } catch (e) { /* ignore */ } };
  leaveHost.saveForLater = () => { savePendingForLater(); try { MorpheApp.close(); } catch (e) { /* ignore */ } };
  leaveHost.reset = leaving => { resetPendingChanges(); if (leaving) { try { MorpheApp.close(); } catch (e) { /* ignore */ } } else snack("Changes reset"); };
  // Navigation in the app: the editor opens on the screen menu, shown as a page of cards. A card
  // opens its live preview screen; Back (key, gesture or arrow) from a screen returns to the menu,
  // Back from the menu leaves the editor. The restart prompt only comes when leaving the editor.
  // Where the page is (the menu, a screen, the motions between them) is one state, app/nav.js: nav.menu
  // says whether the menu is the page, and nav.go moves the state and writes its <html> classes.
  const pickerToggle = setPicker;
  const menuTitle = document.createElement("div");
  menuTitle.className = "menutitle"; menuTitle.setAttribute("aria-hidden", "true"); // no title (Max, Nov 30); it stays as the space that keeps Reset order at the right
  $("secPill").before(menuTitle);
  // Reset order (list.js, shown while the menu is open) sits between the title and search
  menuTitle.after($("barOrd"));
  $("secPill").onclick = null; $("secPill").removeAttribute("aria-haspopup"); $("secPill").tabIndex = -1;
  // One owner for every motion between the menu page and a screen (Max, Nov 28: App > Miscellaneous, Back,
  // then Browsing quickly flashed the main menu over the new screen, and the opening animation was skipped).
  // The screen's growth took its card from the press recorded at pointerdown (cardTap). A tap that landed
  // while the Back motion was still finishing had no card (the menu behind a sliding screen takes no
  // presses, and the menu page taking over cleared the record), so the screen appeared at once and the
  // menu, still above it, faded out over it. Now:
  // - a press while a Back motion is still finishing ends that motion at once (settle), so the page under
  //   the finger is still and the tap goes to what is there;
  // - the card is the one the click reaches, measured on the still page (opened), so every card tap grows;
  // - a growth still running is put in place before the next motion starts (stopGrow).
  // - what each input does while one of these motions runs is one cell of nav.js's table (NAV_TABLE).
  let opened = null, resettled = false;
  const quiet = () => nav.quiet(); // a few frames without transitions (nav.js)
  // where a card rests: without the press look that scales it under the finger, and without the few px
  // it still rises while the menu comes in (.pick, base.css)
  const stillRect = el => {
    const r = el.getBoundingClientRect(), t = getComputedStyle(el).transform, m = t && t !== "none" ? new DOMMatrixReadOnly(t) : null;
    const w = r.width / (m && m.a > 0 ? m.a : 1), h = r.height / (m && m.d > 0 ? m.d : 1);
    return { left: r.left - (m ? m.e : 0) + (r.width - w) / 2, top: r.top - (m ? m.f : 0) + (r.height - h) / 2, width: w, height: h };
  };
  function stopGrow() { const e = document.querySelector(".editor"); if (e._grow) { const a = e._grow; e._growEnd(); a.cancel(); } }
  // The finish verb (nav.js): the motion running now reaches its end at once. True when one did.
  const finish = () => {
    if (nav.is("leaving", "landed", "springBack")) { const done = peek.done; clearTimeout(peek.timer); peek.timer = 0; __trace.mark("settle", "the Back " + (nav.is("springBack") ? "swipe's spring back" : "slide") + " ends at once (the screen was " + Math.round(peekGone() * 100) + "% away)"); done(); return true; } // the screen sliding away after a Back swipe, or springing back after a cancelled one
    if (nav.is("menuGrow")) { const pop = $("picker")._pop; __trace.mark("settle", "the menu's growth ends at once"); if (pop) pop.finish(); nav.go("menu", "its growth ended at once"); return true; } // the menu growing out of the Back arrow
    if (nav.is("growing", "grown")) { stopGrow(); return true; } // a screen growing out of its card is in place at once
    return false;
  };
  const menuPart = x => (x && x.closest ? x.closest("#picker button, #picker [data-sec], #picker [data-group], #picker input, #picker a, #picker label") : null);
  // From the moment a Back swipe is let go the menu is the page, also where the old screen still slides
  // over it: a quick tap is aimed at the card that is about to be there.
  // A press does not end the motion (Max's phone, Nov 28, recorded with the trace: it did, so the old
  // screen vanished in one step and the plain menu, with its own top bar, was drawn for as long as the finger
  // was down, one frame, before the next screen began to grow: the flash). The motion goes on under the
  // finger; when the finger lifts, the click ends it, is aimed, and starts the growth in the same step, so
  // no frame of the plain menu is drawn between the sliding screen and the growing one.
  // The press hurries the motion to its end (HURRY_MS), so the old screen is out of the way by the time the
  // finger lifts and the next screen is drawn (on the phone it was a quarter of the way off and then gone in
  // one step). While the finger is down the menu does not take over (it would show its own top bar for
  // those frames): it does when the finger lifts without a tap.
  const HURRY_MS = 90, HURRY_MIN = 40;
  // (nav.js backKey: Back from the key or the button, no finger on the edge. The app sends its start and then
  // the Back itself; on the phone the two came 104 ms apart over two slow frames, and a tap between them was
  // a plain tap on the old screen. From the key's start the screen is leaving: a tap waits for the Back.)
  // the Back slide, from where the screen is now, to its end in HURRY_MS
  const hurry = () => {
    if (!nav.is("leaving") || peek.hurried) return;
    const done = peek.done, es = getComputedStyle(ed), ps = getComputedStyle(pk), now = [es.transform, es.boxShadow, ps.transform, ps.opacity];
    clearTimeout(peek.timer);
    ed.style.transition = pk.style.transition = "none"; [ed.style.transform, ed.style.boxShadow, pk.style.transform, pk.style.opacity] = now;
    barParts().forEach(x => { const o = getComputedStyle(x).opacity; x.style.transition = "none"; x.style.opacity = o; }); barMorphFreeze();
    void ed.offsetWidth; peek.hurried = true;
    // the rest of the way takes its share of HURRY_MS: a screen that is nearly gone does not leave the
    // menu standing still for the full time before the card grows (the phone: a pause of 5 to 8 frames)
    peekTo(1, Math.max(HURRY_MIN, Math.round(HURRY_MS * (1 - peekGone()))), "cubic-bezier(.3, .7, .4, 1)", done);
  };
  // the slide is over: the menu takes over, and a tap that waited for it (the click below) goes on at once,
  // in the same step, so the plain menu is not drawn in between
  const peekOver = () => { const p = peek, tap = p && p.tap; if (!p) return; p.tap = null; p.done(); if (tap) tap(); };
  document.addEventListener("pointerdown", e => {
    opened = null;
    const v = nav.verb("press"); resettled = v !== "run"; // (hurry, queue or ignore: the tap is aimed when the finger lifts)
    if (!resettled) return;
    if (v === "ignore") { e.stopPropagation(); return; } // (nav.js: a second finger under a Back swipe, the editor leaving)
    __trace.mark("press", "during a Back motion: it hurries on, the tap is aimed when the finger lifts");
    e.stopPropagation(); // no press look or hold on a part that only passes under the finger
    if (v === "queue") peek.rush = peek.held = true; // the Back key's slide hurries from its start (morpheBack)
    else if (nav.is("leaving")) { hurry(); peek.held = true; }
    else if (nav.is("menuGrow")) { const pop = $("picker")._pop; if (pop) pop.updatePlaybackRate(2.5); }
    // (landed: the slide is over already, and the menu takes over when the finger lifts)
  }, true);
  const lifted = () => {
    if (nav.verb("lift") !== "run" || !peek || !peek.held) return;
    peek.held = false;
    // (a tap's click comes right after and takes over itself, finish)
    const p = peek;
    if (nav.is("landed")) setTimeout(() => { if (peek === p && nav.is("landed")) peekOver(); }, 80);
  };
  document.addEventListener("pointerup", lifted, true); document.addEventListener("pointercancel", lifted, true);
  document.addEventListener("click", e => {
    // A quick tap lifts while the old screen is still on its way out (the phone: the click came 30 to 45 ms
    // after the press, the screen was 40% away and gone in one step). The tap waits the few frames the slide
    // still takes, then goes to what rests under the finger there.
    const v = nav.verb(e.isTrusted ? "tap" : "click");
    if (v === "ignore") { e.stopPropagation(); e.preventDefault(); return; }
    if (v === "queue") {
      const x = e.clientX, y = e.clientY; hurry(); peek.rush = true; resettled = false;
      __trace.mark("aim", "the tap waits for the old screen to leave (" + Math.round(peekGone() * 100) + "% away)");
      peek.tap = () => { const real = menuPart(document.elementFromPoint(x, y)); __trace.mark("aim", real ? "the tap goes to what rests under the finger" : "nothing to tap rests under the finger: the tap is dropped"); if (real) real.click(); };
      e.stopPropagation(); e.preventDefault(); return;
    }
    const was = resettled || v === "finish"; resettled = false;
    if (v === "finish") finish();
    if (was && e.isTrusted) {
      // the tap belongs to what rests under the finger now, not to what was passing there (a card of the
      // menu while it grew, a row of the screen that was leaving)
      const at = document.elementFromPoint(e.clientX, e.clientY), real = menuPart(at);
      if (real ? real !== menuPart(e.target) : !(at && (at === e.target || e.target.contains(at)))) {
        __trace.mark("aim", real ? "the tap goes to what rests under the finger" : "nothing to tap rests under the finger: the tap is dropped");
        e.stopPropagation(); e.preventDefault(); if (real) real.click(); return;
      }
    }
    const c = nav.menu && e.target.closest && e.target.closest("#picker .pick");
    opened = c ? { rect: stillRect(c), radius: getComputedStyle(c).borderRadius, t: performance.now() } : null;
  }, true);
  // src (opening): the button the menu grows from, null when it is already in place (after a Back swipe)
  function setMenu(on, src) {
    if (!on && window.__drawBehind) window.__drawBehind(); // the screen behind the menu, not drawn yet at start (boot.js)
    stopGrow(); // a screen still growing out of its card is in place at once
    if ($("picker")._pop) $("picker")._pop.finish(); // and so is a menu still growing out of the Back arrow
    // the card just tapped, before the menu goes: its screen grows out of it (cardGrow)
    const tap = !on && nav.menu && opened && performance.now() - opened.t < 1000 && opened;
    // the page does not change (the menu closed again while a screen is already the page, as a tab tap
    // does right after its card's tap): the top bar is already that page's, and fading its parts in again
    // dropped them back to nothing halfway through their fade (found by tools/fuzz, Dec 1)
    const same = on === nav.menu;
    __trace.mark("nav", on ? `the menu takes over${src ? " (grows out of " + (src.id || "a button") + ")" : src === null ? " (already in place)" : ""}` : nav.menu ? `the menu is left for ${section}${tap ? ", growing out of its card" : " WITHOUT a card to grow from"}` : "the menu is closed (it was not the page)");
    opened = null;
    // a bar morph still running (the arrow's, below) is in place at once
    barArrowN++; if (bm && !peek) { barMorphEnd(); barParts().forEach(x => { x.style.opacity = x.style.transition = ""; }); }
    // the Back arrow: the screen's bar parts fade and the menu's bar comes in while the menu grows out of the
    // arrow, as they do with the Back slide (the phone, Nov 30: they went in one frame, then search jumped)
    const arrow = on && !nav.menu && src && !GLIDE_REDUCED.matches;
    if (arrow) barMorphStart();
    nav.go(on ? "menu" : "screen", on ? "the menu takes over" : "the menu is left");
    if (on) { $("scroller").scrollTop = 0; $("app").classList.remove("barhidden"); }
    // opening: from the Back arrow when it was tapped, else no growth (Back key, swipe: the menu is the page
    // underneath). Closing: the menu doesn't shrink into a button, the screen grows from its card instead.
    pickerToggle(on, on ? (src === undefined ? null : src) : null);
    // the menu growing out of the Back arrow grows over the screen, which stays drawn under it until the menu
    // covers it (Max's phone, Nov 30, recorded: the screen went at once, an empty frame, then the menu grew)
    const pop = on && $("picker")._pop;
    if (pop) { growPop = pop; nav.go("menuGrow", "out of " + (src.id || "a button")); pop.finished.catch(() => {}).then(() => { if (nav.is("menuGrow") && growPop === pop) nav.go("menu", "its growth ended"); /* (unless a newer one runs) */ }); }
    $("app").style.setProperty("--abh", document.querySelector(".appbar").offsetHeight + "px");
    // The top bar's parts that have just appeared fade in: with the screen's growth when there is one (they
    // stood there at full strength while the screen was still unseen), else over a few frames. On Max's phone
    // (Nov 28, recorded) a part shown at once was sometimes drawn half-made on its first frame, as a
    // blurred blob without its icon; at no strength that frame is not seen.
    if (arrow && bm) {
      const t = `${BAR_ARROW_MS}ms cubic-bezier(.2, .8, .3, 1)`, parts = barParts().filter(x => x.offsetWidth);
      barMorphDraw(0); parts.forEach(x => { x.style.transition = "none"; x.style.opacity = getComputedStyle(x).opacity; }); void document.querySelector(".appbar").offsetWidth;
      barMorphGo(t); barMorphDraw(1); parts.forEach(x => { x.style.transition = `opacity ${t}`; x.style.opacity = "0"; });
      // over when its own move ends (motion.js), not on a clock guessed beside it
      const n = ++barArrowN;
      motion.transition(bm.sr, "transform", BAR_ARROW_MS).then(() => { if (n !== barArrowN || !bm || peek) return; barMorphEnd(); parts.forEach(x => { x.style.opacity = x.style.transition = ""; }); quiet(); });
    }
    // (after a Back slide or the arrow the menu's bar is already in place: src null, or the morph above)
    const bar = GLIDE_REDUCED.matches || same || (on && (src === null || arrow)) ? [] : [...document.querySelectorAll(on ? ".appbar .menutitle, .appbar > .barord, .appbar > .baroff" : ".appbar .secpill, .appbar #btnReset, .appbar .seg")].filter(x => x.offsetWidth)
      .map(x => motion.play(x, "fade", [{ opacity: 0, offset: 0 }], { duration: tap ? BAR_IN_MS + 40 : BAR_IN_MS, easing: "ease-out", fill: "backwards" }));
    if (tap) cardGrow(tap.rect, tap.radius, bar);
  }
  const BAR_IN_MS = 140, BAR_ARROW_MS = 260, GROWN_AT = .7;
  let barArrowN = 0, growPop = null; // (share of the growth's time after which the screen covers the menu; the menu's growth out of the arrow)
  // A card opens its screen the way a popup opens from its button (Max, Nov 25: "cards on the main menu also
  // have a pop-in animation with the appropriate morph effect"): the screen starts as the card, in its
  // place and with its round corners, and grows to the whole page with the soft spring while the menu stays
  // still underneath. Going back stays the Back swipe (or the arrow).
  function cardGrow(r, radius, bar = []) {
    const ed = document.querySelector(".editor");
    if (GLIDE_REDUCED.matches || !r || r.width < 8 || __trace.flag("nogrow")) { quiet(); __trace.mark("grow", "none (reduced motion, no card, or switched off): the screen is in place at once"); return; }
    if (ed._grow) ed._grow.cancel();
    nav.go("growing", "out of its card");
    // Max, Nov 26 evening: the top two cards began their growth at the top edge of the menu, not at their
    // own. The screen started at the card's width but at its own tall shape, centred on the card: far taller
    // than the card, so over the top cards it ran past the menu's top (and past the bottom over the lowest).
    // It now starts as the card exactly: scaled to the card's width, centred on it, and cut to the card's
    // height and corners (clip-path, in the screen's own px), then opens out to the whole screen.
    const b = ed.getBoundingClientRect(), k = b.width / (ed.offsetWidth || 1) || 1, w = ed.offsetWidth || 1, h = ed.offsetHeight || 1;
    const s0 = Math.max(.12, Math.min(1, r.width / k / w)), rad = parseFloat(radius) || 20;
    const dx = (r.left + r.width / 2 - b.left - b.width / 2) / k, dy = (r.top + r.height / 2 - b.top - b.height / 2) / k;
    const cut = Math.max(0, (h - r.height / k / s0) / 2), round = (rad / s0).toFixed(1);
    ed.style.transformOrigin = "50% 50%";
    // The card's shape (the clip) is cut on the screen's content, not on the moving screen itself (Max, Nov 30:
    // a rare frame with parts of the screen missing while a card opened, often Browsing and App > Miscellaneous;
    // the phone: never once the clip was taken off). A clip that changes every frame keeps the screen's move
    // on the page's own thread, where the screen is drawn again at each new size, and on a busy frame parts
    // of it were not ready. The move alone runs by itself and the screen is drawn once.
    const sc = $("scroller"), timing = { duration: DLG_OPEN_MS + 30, easing: cssVar("--spring-soft") || "ease-out" };
    const a = ed._grow = motion.play(ed, "grow", [
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s0.toFixed(3)})`, opacity: 0 },
      { offset: .22, opacity: 1 },
      { transform: "translate(0px, 0px) scale(1)", opacity: 1 }], timing);
    const clip = motion.play(sc, "clip", [{ clipPath: `inset(${cut.toFixed(1)}px 0px ${cut.toFixed(1)}px 0px round ${round}px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], timing);
    a._clip = clip;
    // Max, Nov 26 (every card: "animates open and then pops/flashes"). The new screen is drawn in the same
    // moment, so the first frame came late and the growth was already halfway (46% -> 82% in one frame):
    // it now waits, as the card, until the first frame is drawn and starts from there.
    __trace.mark("grow", `waits as the card at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    a.pause(); clip.pause(); bar.forEach(x => x.pause());
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.forEach(x => x.play()); if (ed._grow === a) { a.play(); clip.play(); __trace.mark("grow", "plays"); covered(); } }));
    // Max's phone, Nov 29 (recorded with debug off, then traced): a tap within about 0.6 s of a Back showed
    // the whole menu for one frame near the end of the growth. At about 92% the WebView makes a new mask for
    // the screen's card-shaped clip, and after a Back it was sometimes drawn before it was ready: for that
    // frame the screen was not drawn and the menu under it showed through. By GROWN_AT the screen covers the
    // menu, which then is put away (html.grown, app.css), so nothing is left to show through.
    const covered = () => { if (ed._grow !== a) return; if (a.playState === "running" && a.currentTime >= GROWN_AT * (DLG_OPEN_MS + 30)) { nav.go("grown", "covers the menu"); __trace.mark("grow", "covers the menu, which is put away"); } else if (a.playState === "running" || a.playState === "paused") requestAnimationFrame(covered); };
    // And at the end the menu under it (closed, but held in place while the screen grew) faded out over
    // the screen for 200 ms. It goes at once instead, the way the Back swipe puts it away (peekreset).
    const end = () => {
      if (ed._grow !== a) return; ed._grow = null; ed.style.transformOrigin = ""; clip.cancel();
      __trace.mark("grow", a.playState === "finished" ? "ended" : "stopped early at " + Math.round(a.currentTime || 0) + " ms");
      quiet(); if (nav.is("growing", "grown")) nav.go("screen", "in place");
    };
    a.onfinish = end; a.oncancel = end; ed._growEnd = end; // (stopGrow ends it early: Back, or another motion, while it grows)
  }
  // Every caller that closed the dropdown (a card, search, the scrim) now leaves the menu page.
  override("setPicker", (open, src) => setMenu(open, src));
  const searchOpen = openResult;
  override("openResult", k => { const s = nav.menu && sectionOf(k); if (s && s !== section) quickSection(s); setMenu(false); searchOpen(k); });

  // Leaving the editor (Max, Nov 25: "too abrupt", the window went white and then animated): the editor
  // shrinks a little and fades into the dark background first, and the app then closes Morphe's settings
  // over a dark screen (WebEditorDialog.leaveSettings). A Back swipe on the menu page (leavePeek below)
  // follows the finger the same way before it lets go.
  const phone = $("app"); // (#phone and #devwrap are pinned with transform: none !important in app.css)
  // Max, Nov 26: leaving is smooth, 15% faster (200 -> 170 ms); entering is the same motion played backwards
  // (it was the app fading and lifting the whole WebView, which hitched). Both run on the page's compositor.
  const LEAVE_MS = 170, AWAY = { transform: "scale(.9)", opacity: 0, borderRadius: "28px" };
  // A second Back while the editor is already leaving (Back twice in quick succession) changes nothing: it
  // started a second shrink over the first and told the app to close twice (found by tools/fuzz, Dec 1).
  // (nav.js: the state is exiting until the app is told to close)
  const leaveOut = done => {
    if (nav.is("exiting")) return;
    nav.go("exiting", "the editor leaves");
    if (GLIDE_REDUCED.matches) { nav.go("menu", "the app closes it"); return done(); }
    const cur = getComputedStyle(phone).transform, from = cur && cur !== "none" ? cur : "scale(1)";
    phone.style.transformOrigin = "50% 50%";
    const a = motion.play(phone, "inout", [{ transform: from, opacity: 1, borderRadius: getComputedStyle(phone).borderRadius }, AWAY], { duration: LEAVE_MS, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" });
    a.onfinish = () => { if (nav.is("exiting")) nav.go("menu", "the app closes it"); done(); };
  };
  // Entering: the page waits drawn but out of sight (AWAY) until the app shows its window
  // (WebEditorDialog.reveal calls morpheEnter), then grows in: leaveOut reversed, same length, the
  // mirrored curve. An app that never calls it (older build) gets it after 600 ms.
  let entered = GLIDE_REDUCED.matches;
  if (!entered) { phone.style.transformOrigin = "50% 50%"; Object.assign(phone.style, AWAY); }
  window.morpheEnter = () => {
    if (entered) return; entered = true;
    const a = motion.play(phone, "inout", [AWAY, { transform: "scale(1)", opacity: 1, borderRadius: "0px" }], { duration: LEAVE_MS, easing: "cubic-bezier(0, 0, .6, 1)" });
    phone.style.transform = phone.style.opacity = phone.style.borderRadius = "";
    a.onfinish = a.oncancel = () => { phone.style.transformOrigin = ""; };
  };
  setTimeout(() => window.morpheEnter(), 600);
  const leave = () => {
    if (pendingRestart().length) { leaveBack(); return restartDialog(); }
    leaveOut(() => { try { MorpheApp.close(); } catch (e) { /* ignore */ } });
  };
  $("btnBack").onclick = () => (nav.menu ? leave() : setMenu(true, $("btnBack")));
  $("btnBack").setAttribute("aria-label", "Back");
  // The phone's Back key: close what is open first, then go back like the arrow.
  window.morpheBack = () => {
    if ($("dlg").classList.contains("open")) { closeDialog(); return; }
    if ($("tut") && $("tut").classList.contains("on")) { $("tut").closeTutorial ? $("tut").closeTutorial() : $("tutOk") && $("tutOk").click(); return; }
    if (searching) { $("qClose").click(); return; }
    $("btnBack").click();
  };
  // Action rows (import / export, export logs, links...): a tap runs Morphe's own row, so its
  // dialog or screen opens exactly as in the regular settings. Search results lead to them too.
  const runAction = k => { try { MorpheApp.action(k); actionRan = true; } catch (e) { snack("Update the visual editor patch to use this"); } };
  window.__morpheAction = runAction;
  // Import / Export opens as one of the editor's dialogs, in the editor's design and motion (Max, Nov 25:
  // Morphe's own dialog was plain white). Its text is Morphe's export of the current values and Save
  // applies through the same Setting API as every change here; the file buttons open Morphe's own row.
  const OWN_DIALOG = new Set(["morphe_pref_import_export"]);
  // Morphe's own rows can change settings behind the editor: Import / Export applies the pasted or
  // imported text on Save (AbstractPreferenceFragment.importSettingsText, Setting.importFromJSON),
  // and Morphe may add more such rows. When the editor gets the screen back after one (its dialog or a
  // file picker closed), it reads Morphe's values again, so it shows what Morphe now has. They are not
  // edits made in the editor, so nothing is sent back. The ones that need a restart are noted by the
  // app (MorpheApp.pending) and count as changed here too, so leaving shows the editor's own restart
  // prompt and never Morphe's dialog. MorpheApp.state is the same read the editor starts with; the
  // app calls morpheReloadValues itself once it has noted them.
  // A simple dialog of Morphe's own (a row's "Reset?", a value to type), opened by one of its rows: the app
  // keeps it open but unseen and hands its title, texts, fields and buttons over, and the editor shows it as
  // one of its own dialogs, growing out of the row that was tapped (Max, Nov 28: "Videos hidden, all time"
  // opened a plain white box; every such box should follow the redesign). A button here presses Morphe's
  // button with what was typed, so Morphe's own code does the work; leaving the dialog cancels Morphe's.
  // Returns true: the app shows Morphe's dialog itself when the page does not answer.
  let nativeDlg = 0;
  window.morpheNativeDialog = d => {
    if (!d || !Array.isArray(d.buttons) || !d.buttons.length) return false;
    const fields = (d.inputs || []).map((f, i) => f.multi
      ? `<textarea class="ndin" data-ni="${i}" placeholder="${esc(f.hint || "")}" aria-label="${esc(f.hint || d.title || "")}">${esc(f.value || "")}</textarea>`
      : `<input class="ndin" data-ni="${i}" type="text" ${f.number ? 'inputmode="decimal"' : ""} value="${esc(f.value || "")}" placeholder="${esc(f.hint || "")}" aria-label="${esc(f.hint || d.title || "")}" autocomplete="off">`).join("");
    // the main action first, as in the editor's own dialogs
    const btns = d.buttons.map((b, i) => ({ label: String(b.label || ""), primary: !!b.primary, i })).sort((a, b) => b.primary - a.primary);
    const body = (d.texts || []).map(dialogBody).join("") + fields;
    openDialog(`<h2 id="dlgTitle">${esc(d.title || "")}</h2>${body ? `<div class="dbody">${body}</div>` : ""}<div class="acts">${btns.map(b => `<button class="dbtn ${b.primary ? "primary" : "tonal"}" data-nb="${b.i}">${esc(b.label)}</button>`).join("")}</div>`);
    const box = $("dlgBox"); box.onchange = null; nativeDlg = d.id;
    setDlgOnClose(() => { nativeDlg = 0; try { MorpheApp.dialogCancel(d.id); } catch (e) { /* older app */ } });
    box.onclick = e => {
      const b = e.target.closest("[data-nb]"); if (!b) return;
      const typed = [...box.querySelectorAll("[data-ni]")].map(x => x.value);
      setDlgOnClose(null); nativeDlg = 0; closeDialog();
      try { MorpheApp.dialogButton(d.id, +b.dataset.nb, JSON.stringify(typed)); } catch (e) { /* older app */ }
    };
    const first = box.querySelector("[data-ni]"); if (first) setTimeout(() => { first.focus(); try { first.setSelectionRange(first.value.length, first.value.length); } catch (e) { /* not a text field */ } }, 80);
    return true;
  };
  // Morphe closed its dialog itself: the editor's copy goes too
  window.morpheNativeDialogClosed = id => { if (nativeDlg !== id) return; nativeDlg = 0; setDlgOnClose(null); closeDialog(); };
  let actionRan = false;
  window.morpheReloadValues = () => {
    let live; try { live = JSON.parse(MorpheApp.state()); } catch (e) { return; }
    const vals = (live && live.values) || {}, next = {};
    for (const mk in vals) { const k = __editorKey(mk); if (k in PREF && JSON.stringify(state[k]) !== JSON.stringify(vals[mk])) next[k] = vals[mk]; }
    const any = Object.keys(next).length > 0;
    if (any) { loadPrefs(next); Object.assign(baseline, next); }
    // what now waits for a restart: the baseline is the value YouTube still runs with
    let p = {}, had = pendingRestart().length;
    try { p = JSON.parse(MorpheApp.pending ? MorpheApp.pending() : "{}") || {}; } catch (e) { /* older app */ }
    for (const mk in p) { const k = __editorKey(mk); if (k in PREF) baseline[k] = p[mk]; }
    if (any) commit(); else if (pendingRestart().length !== had) renderBar();
  };
  const backFromAction = () => { if (!actionRan || document.hidden) return; actionRan = false; setTimeout(window.morpheReloadValues, 60); };
  window.addEventListener("focus", backFromAction);
  document.addEventListener("visibilitychange", backFromAction);
  document.addEventListener("click", e => {
    const row = e.target.closest("#list [data-row]");
    if (!row || !__liveActions.has(row.dataset.row) || OWN_DIALOG.has(row.dataset.row)) return;
    e.stopPropagation(); select(row.dataset.row, "list"); runAction(row.dataset.row);
  }, true);
  // Back swipe, iOS-like (Max, Nov 24, every design): while the Back gesture is held on a screen, the
  // screen follows the finger sideways with a shadow on its edge, and the card menu comes in behind it
  // from a little to the side (parallax) and brightens. Letting go slides the screen the rest of the way
  // and the menu takes over; swiping back in springs it back (--spring). The app forwards the system
  // gesture (Android 14+ predictive back) with the finger's place (x, in page px); a swipe in from the
  // left edge of the page does the same where the system leaves that edge to the app (three-button
  // navigation, older Android). Without x (an older app) the progress stands in for the finger.
  let peek = null;
  const ed = document.querySelector(".editor"), pk = $("picker");
  const peekW = () => ed.offsetWidth || innerWidth;
  // f: how far the screen has gone (0 = in place, 1 = gone)
  // the screen's own top bar parts (its icon, Reset, Original / Morphe) leave with the screen: they fade as it
  // slides away, on the same clock, the way they fade in with its growth (Max, Nov 30: on Back they stood still
  // for the whole slide and then swapped in one step)
  const barParts = () => [...document.querySelectorAll(".appbar .secpill, .appbar #btnReset, .appbar .seg")];
  // ...and the menu's own top bar comes in on that clock (Max, Nov 30: leaving a card, the main menu's bar
  // changed out of time with the slide; the phone: search jumped to the right edge in one frame after it).
  // barMorph holds the bar in the screen's layout (.barmorph, app.css) while search moves to where the menu
  // puts it and Reset order fades in at its menu place; at f = 1 it looks exactly like the menu's bar, which
  // takes over when the morph ends.
  let bm = null;
  // Where the menu puts them is worked out from the bar alone (search last at its right edge, Reset order just
  // before it, both centred in the bar), with the class on the bar only: trying the menu's layout on the
  // whole page (classes on html) restyled every row of the screen at the swipe's first frame, a hitch at the
  // start of every Back on a long screen (Max, Nov 30: the App card, also when swiping slowly).
  const barMorphStart = () => {
    barMorphEnd();
    const bar = document.querySelector(".appbar"), sr = $("btnSearch"), o = $("barOrd");
    if (!bar || !sr || !o || !sr.offsetWidth) return;
    const cs = getComputedStyle(bar), gap = parseFloat(cs.columnGap) || 0, pr = parseFloat(cs.paddingRight) || 0, pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    const b = bar.getBoundingClientRect(), s0 = sr.getBoundingClientRect(), k = b.width / (bar.offsetWidth || 1) || 1;
    const ss = getComputedStyle(sr), s1 = b.right - (pr + (parseFloat(ss.marginRight) || 0)) * k - s0.width; // search's left in the menu
    bar.classList.add("barmorph");
    const os = getComputedStyle(o), ml = parseFloat(os.marginLeft) || 0, mr = parseFloat(os.marginRight) || 0, ow = o.offsetWidth, oh = o.offsetHeight;
    o.style.left = ((s1 - b.left) / k - (parseFloat(ss.marginLeft) || 0) - gap - mr - ow - ml).toFixed(2) + "px";
    o.style.top = (pt + (bar.clientHeight - pt - pb - oh - (parseFloat(os.marginTop) || 0) - (parseFloat(os.marginBottom) || 0)) / 2).toFixed(2) + "px";
    // Disable redesign (list.js #barOff) fades in at its menu place too: just right of the back arrow
    const f = $("barOff"), bk = $("btnBack");
    if (f && bk) { const fs = getComputedStyle(f); f.style.left = (bk.offsetLeft + bk.offsetWidth + (parseFloat(getComputedStyle(bk).marginRight) || 0) + gap + (parseFloat(fs.marginLeft) || 0)).toFixed(2) + "px";
      f.style.top = (pt + (bar.clientHeight - pt - pb - f.offsetHeight - (parseFloat(fs.marginTop) || 0) - (parseFloat(fs.marginBottom) || 0)) / 2).toFixed(2) + "px"; }
    bm = { sr, o, bar, dx: (s1 - s0.left) / k, base: +os.opacity || 1, fades: f && bk ? [o, f] : [o] }; bm.fades.forEach(x => { x._bmBase = +getComputedStyle(x).opacity || 1; }); /* each from its own look: a greyed Reset order stays greyed */
    sr.style.transition = "none"; bm.fades.forEach(x => { x.style.transition = "none"; }); // it follows the finger itself (its press spring made it trail)
  };
  const barMorphDraw = f => { if (!bm) return; bm.sr.style.transform = `translateX(${(bm.dx * f).toFixed(2)}px)`; const v = Math.min(1, Math.max(0, (f - .3) / .7)); bm.fades.forEach(x => { x.style.opacity = String(x._bmBase * v); }); };
  const barMorphGo = t => { if (!bm) return; bm.sr.style.transition = `transform ${t}`; bm.fades.forEach(x => { x.style.transition = `opacity ${t}`; }); };
  const barMorphFreeze = () => { if (!bm) return; const a = getComputedStyle(bm.sr).transform; bm.sr.style.transition = "none"; bm.sr.style.transform = a; bm.fades.forEach(x => { const v = getComputedStyle(x).opacity; x.style.transition = "none"; x.style.opacity = v; }); };
  function barMorphEnd() {
    if (!bm) return; const { sr, o, bar, fades } = bm; bm = null;
    // in place in this frame: search's own press spring (a transform transition) would carry it back
    sr.style.transition = "none"; sr.style.transform = "";
    fades.forEach(x => { x.style.transition = "none"; x.style.left = x.style.top = x.style.opacity = ""; });
    bar.classList.remove("barmorph");
    void getComputedStyle(sr).transform; void getComputedStyle(o).opacity;
    requestAnimationFrame(() => { if (!bm) { sr.style.transition = ""; fades.forEach(x => { x.style.transition = ""; }); } });
  }
  const peekDraw = f => {
    const s = peek.edge === 1 ? -1 : 1, w = peekW();
    peek.f = f;
    barParts().forEach(x => { if (x._peekBase == null) x._peekBase = +getComputedStyle(x).opacity; x.style.opacity = String(x._peekBase * Math.max(0, 1 - f * 1.4)); }); // (from its own look: a greyed Reset stays greyed)
    barMorphDraw(f);
    ed.style.transform = `translateX(${s * f * w}px)`;
    ed.style.boxShadow = `${-s * 6}px 0 24px rgba(0,0,0,${(.45 * (1 - f * .6)).toFixed(3)})`;
    pk.style.transform = `translateX(${-s * 30 * (1 - f)}%)`;
    pk.style.opacity = String(.7 + .3 * f);
  };
  // how far the screen is right now (its slide is a transition): 0 in place, 1 gone
  const peekGone = () => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(ed).transform); return m ? Math.min(1, Math.abs(+m[1].split(",")[4]) / peekW()) : 0; };
  const peekAt = (p, x) => {
    if (typeof x === "number" && isFinite(x)) return Math.min(1, Math.max(0, (peek.edge === 1 ? peek.x - x : x - peek.x) / peekW()));
    return Math.min(1, Math.max(0, p)) * .45; // an older app: the progress only
  };
  // Back to the plain page in one frame, with nothing transitioning (Max, Nov 24: a back swipe started and
  // then cancelled flashed the screen, and a see-through copy of the menu faded out over it: the menu went
  // back above the screen while its closing fade, and its cards' fades, still ran). closeMenu: the menu
  // behind is put away at once (a cancelled swipe); otherwise it stays as the page (the swipe went through).
  const peekEnd = closeMenu => {
    quiet();
    if (closeMenu) pk.classList.remove("open");
    nav.go("screen", closeMenu ? "the Back swipe is undone" : "the slide is over");
    ed.style.transition = ed.style.transform = ed.style.boxShadow = ed.style.opacity = pk.style.opacity = pk.style.transform = pk.style.transition = "";
    barParts().forEach(x => { x.style.opacity = x.style.transition = ""; x._peekBase = null; });
    barMorphEnd();
    void pk.offsetWidth; void ed.offsetWidth; // the final look is worked out now, with transitions off
    peek = null;
  };
  // from where the screen is to f, then done (the spring when it comes back, a quick glide when it leaves)
  // The slide's own end is the signal that it is over (its transition ending), not a clock started beside
  // it: on the phone a slow frame (46 to 75 ms) as the hurried slide began made the slide start late, the
  // clock ran out first, and the last 4 to 9% of the old screen went in one step. The clock stays as a net,
  // for a slide that never ends by itself; a slide with no way to go is over at once.
  const peekTo = (f, ms, ease, done) => {
    __trace.mark("peek", `${f ? "slides away" : "springs back"} over ${ms} ms from ${peek.f.toFixed(2)}`);
    if (__trace.flag("nogrow")) ms = 0;
    const t = `${ms}ms ${ease}`, still = !ms || Math.abs(peekGone() - f) < .004, p = peek;
    ed.style.transition = `transform ${t}, box-shadow ${t}`; pk.style.transition = `transform ${t}, opacity ${t}`;
    barParts().forEach(x => { x.style.transition = `opacity ${t}`; }); barMorphGo(t);
    peekDraw(f); p.done = done;
    if (ed._peekEnd) ed.removeEventListener("transitionend", ed._peekEnd);
    const over = () => {
      if (peek !== p || !p.timer) return;
      clearTimeout(p.timer); ed.removeEventListener("transitionend", ed._peekEnd); ed._peekEnd = null;
      // the slide is over while the finger that hurried it is still down: the menu takes over when it lifts
      if (p.held && nav.is("leaving")) { p.timer = 0; nav.go("landed", "the finger is still down"); __trace.mark("peek", "over; the menu takes over when the finger lifts"); return; }
      if (p.tap) { p.timer = 0; peekOver(); } else done();
    };
    ed._peekEnd = e => { if (e.target === ed && e.propertyName === "transform") over(); };
    ed.addEventListener("transitionend", ed._peekEnd);
    p.timer = setTimeout(over, still ? 0 : ms + 150);
  };
  // The menu page under a Back swipe: the whole editor shrinks toward the finger with round corners (as
  // Android shows the screen it goes back to), and letting go leaves (leaveOut). Not while a restart waits:
  // then Back asks first.
  let lp = null;
  const lpDraw = f => {
    lp.f = f; const s = lp.edge === 1 ? -1 : 1;
    phone.style.transformOrigin = "50% 50%";
    phone.style.transform = `translateX(${(s * f * 24).toFixed(1)}px) scale(${(1 - .1 * f).toFixed(4)})`;
    phone.style.borderRadius = (28 * f).toFixed(1) + "px"; phone.style.overflow = "hidden";
  };
  // the editor back in place (a cancelled swipe, or a restart prompt instead of leaving)
  function leaveBack() {
    const was = nav.is("exitPeek");
    if (!was && !phone.style.transform) return;
    lp = null; if (was) nav.go("menu", "the editor is back in place"); phone.getAnimations().forEach(a => a.cancel());
    phone.style.transition = "transform 280ms cubic-bezier(.2, .8, .3, 1), border-radius 280ms";
    phone.style.transform = ""; phone.style.borderRadius = "";
    motion.transition(phone, "transform", 280).then(() => { if (!nav.is("exitPeek")) phone.style.transition = phone.style.overflow = phone.style.transformOrigin = ""; });
  }
  const leaveAt = (p, x) => typeof x === "number" && isFinite(x) ? Math.min(1, Math.max(0, (lp.edge === 1 ? lp.x - x : x - lp.x) / peekW())) : Math.min(1, Math.max(0, p));
  const backStart = (edge, x) => {
    const v = nav.verb("backStart");
    // a Back that already went through is the menu page now, so this one starts from it; a screen still
    // growing out of its card is in place before it follows the finger
    if (v === "finish") { finish(); return backStart(edge, x); }
    if (v !== "run") return;
    if (nav.menu) {
      if (pendingRestart().length) return; // Back asks first (the restart prompt)
      lp = { edge: edge === 1 ? 1 : 0, x: typeof x === "number" && isFinite(x) ? x : (edge === 1 ? peekW() : 0), f: 0 };
      nav.go("exitPeek", "a Back swipe on the menu"); phone.style.transition = "none"; lpDraw(0); return;
    }
    if (peek) { clearTimeout(peek.timer); peekEnd(true); } // (a new swipe over one still on the screen)
    peek = { edge: edge === 1 ? 1 : 0, key: edge === 2, x: typeof x === "number" && isFinite(x) ? x : (edge === 1 ? peekW() : 0), f: 0 };
    if (pickDirty) paintPicker(); // (left undrawn when its last card was tapped, list.js renderBar)
    pk.classList.add("open"); // the menu, drawn behind the screen
    nav.go(peek.key ? "backKey" : "peeking", peek.key ? "the Back key is down" : "a Back swipe");
    // The menu is complete from the swipe's first frame: its three-way toggles get their thumbs (they can
    // be measured now) and the glass its lenses, worked out where the menu rests, before it is put beside
    // the screen. Under the swipe it starts 30% to one side, so a thumb near that edge counted as off the
    // screen and got its lens only when the menu took over: in the very frames a tapped card began to grow,
    // and on the phone the UI design toggle was drawn without its words and thumb for one of them.
    ed.style.transition = pk.style.transition = "none"; pk.style.transform = "none";
    placeSeg3(); liquidSync(0, true);
    barMorphStart();
    peekDraw(0);
  };
  window.morpheBackStart = backStart;
  window.morpheBackProgress = (p, x) => {
    if (nav.verb("backMove") !== "run") return;
    if (nav.is("exitPeek")) lpDraw(leaveAt(p, x)); else peekDraw(peekAt(p, x));
  };
  window.morpheBackCancel = () => {
    if (nav.verb("backCancel") !== "run") return;
    if (nav.is("exitPeek")) return leaveBack();
    // no overshoot: a spring past the start showed a strip of the menu at the other edge for a moment
    nav.go("springBack", "the Back swipe is cancelled");
    peekTo(0, 320, "cubic-bezier(.2, .8, .3, 1)", () => { if (!peek) return; peekEnd(true); });
  };
  const keyBack = window.morpheBack;
  window.morpheBack = () => {
    const v = nav.verb("back");
    if (v === "finish") finish(); // (the menu growing out of the arrow is in place, then Back goes on from the menu)
    else if (v !== "run") return;
    if (nav.is("exitPeek")) { lp = null; return leave(); }
    if (!nav.is("peeking", "backKey")) return keyBack(); // what is open closes first, then the arrow
    // the gesture was let go: the screen slides the rest of the way, then the menu page takes over
    const left = 1 - peek.f;
    nav.go("leaving", "the Back swipe is let go"); // from here the menu is the page: a press hurries the slide (nav.js)
    peekTo(1, Math.round(140 + 160 * left), "cubic-bezier(.2, .8, .3, 1)", () => { peekEnd(); setMenu(true, null); });
    if (peek.rush) hurry(); // a tap already waits for this Back (it came between the key's start and the Back)
  };
  // every call from the app is noted when it arrives (the Back gesture's progress only once per gesture)
  let steps = 0;
  for (const name of ["morpheBack", "morpheBackStart", "morpheBackCancel", "morpheBackProgress", "morpheEnter", "morpheReloadValues", "morpheNativeDialog", "morpheNativeDialogClosed"]) {
    const real = window[name]; if (typeof real !== "function") continue;
    window[name] = function (...a) {
      if (name === "morpheBackStart") steps = 0;
      if (name !== "morpheBackProgress") __trace.mark("java", `${name}(${a.map(x => typeof x === "number" ? Math.round(x * 100) / 100 : typeof x).join(", ")})`);
      else if (!steps++) __trace.mark("java", "morpheBackProgress (the first of this gesture)");
      return real.apply(this, a);
    };
  }
  // the page's own edge swipe (where the system doesn't take the edge)
  (() => {
    let sw = null;
    document.addEventListener("touchstart", e => {
      sw = null;
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > 20 || nav.verb("edge") !== "run" || (nav.menu && pendingRestart().length)) return;
      sw = { x: t.clientX, y: t.clientY, on: false, lx: t.clientX, lt: performance.now(), v: 0 };
    }, { capture: true, passive: true });
    document.addEventListener("touchmove", e => {
      if (!sw) return;
      const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
      if (!sw.on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > dx) { sw = null; return; }
        if (dx < 10) return;
        sw.on = true; window.morpheBackStart(0, t.clientX);
        if (!nav.is("peeking", "exitPeek")) { sw = null; return; }
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now(); if (now > sw.lt) sw.v = (t.clientX - sw.lx) / (now - sw.lt) * 1000;
      sw.lx = t.clientX; sw.lt = now;
      window.morpheBackProgress(0, t.clientX);
    }, { capture: true, passive: false });
    const end = () => {
      const s = sw; sw = null;
      const g = nav.is("exitPeek") ? lp : nav.is("peeking") ? peek : null;
      if (!s || !s.on || !g) return;
      if (g.f > .33 || s.v > 500) window.morpheBack(); else window.morpheBackCancel();
    };
    document.addEventListener("touchend", end, true); document.addEventListener("touchcancel", end, true);
  })();
  setMenu(true);
  // Tell the app the first screen is drawn, so it can fade the editor in (no loading frames).
  // The screen behind the menu is drawn after the app has faded the editor in (boot.js).
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { MorpheApp.ready(); } catch (e) { /* older app */ }
    setTimeout(() => { if (window.__drawBehind) window.__drawBehind(); }, 400);
  }));
}
