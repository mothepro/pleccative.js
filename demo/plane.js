// The hexagonal number plane: a canvas view of every pleccative number.
//
// Each cell of the hex grid is one number a + b·ω. The three legs (+, ω, ı)
// leave the centre 120° apart. Variables sit on the grid as coloured hex chips,
// and each calculation can be replayed as a walk (adding) or a turn (multiplying).

import { Pleccative, Fraction, walk } from "../src/pleccative.js";
import { numHTML, signHTML, walkHTML, stretchHTML, turnText, fmtNum, sym } from "./format.js";

const SQ3 = Math.sqrt(3);
const Y_VIEW = Math.PI / 6; // + leg points up-right, ı leg straight down (the meme's "Y")
const MIN_S = 12;
const MAX_S = 160;
const FONT = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = {
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t) => 1 - (1 - t) ** 3,
  back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
  linear: (t) => t,
};
const smooth = (t) => t * t * (3 - 2 * t);

const W = (z) => [z.re, z.im];
const cellKey = (a, b) => `${a},${b}`;

function toLatticeF(x, y) {
  const b = (2 * y) / SQ3;
  return [x + b / 2, b];
}

/** Nearest lattice point (cube-coordinate rounding on the hex grid). */
function roundLattice(fa, fb) {
  const q = fa;
  const r = -fb;
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq, -rr];
}

function cellSigns(a, b) {
  const m = Math.min(a, b, 0);
  return [a - m, b - m, -m];
}

function legOf(a, b) {
  if (b === 0 && a > 0) return 0;
  if (a === 0 && b > 0) return 1;
  if (a === b && a < 0) return 2;
  return -1;
}

function isPrimeInt(n) {
  if (n < 2) return false;
  if (n % 2 === 0) return n === 2;
  if (n % 3 === 0) return n === 3;
  for (let i = 5; i * i <= n; i += 6) if (n % i === 0 || n % (i + 2) === 0) return false;
  return true;
}

const primeMemo = new Map();
function isCellPrime(a, b) {
  const k = cellKey(a, b);
  let v = primeMemo.get(k);
  if (v === undefined) {
    const N = a * a - a * b + b * b;
    if (N <= 1) v = false;
    else if (a === 0 || b === 0 || a === b) {
      const n = Math.abs(a === 0 ? b : a);
      v = n % 3 === 2 && isPrimeInt(n);
    } else v = isPrimeInt(N);
    if (primeMemo.size > 50000) primeMemo.clear();
    primeMemo.set(k, v);
  }
  return v;
}

const colorMemo = new Map();
function rgba(color, alpha) {
  let c = colorMemo.get(color);
  if (!c) {
    c = [0, 0, 0];
    const s = color.trim();
    if (s[0] === "#") {
      const h = s.length === 4 ? [...s.slice(1)].map((x) => x + x).join("") : s.slice(1, 7);
      c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    } else {
      const m = s.match(/[\d.]+/g);
      if (m) c = m.slice(0, 3).map(Number);
    }
    colorMemo.set(color, c);
  }
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

function hexPath(ctx, sx, sy, off, f = 1) {
  ctx.moveTo(sx + off[0][0] * f, sy + off[0][1] * f);
  for (let k = 1; k < 6; k++) ctx.lineTo(sx + off[k][0] * f, sy + off[k][1] * f);
  ctx.closePath();
}

function arrowHead(ctx, x, y, angle, size) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(angle - 0.45), y - size * Math.sin(angle - 0.45));
  ctx.lineTo(x - size * Math.cos(angle + 0.45), y - size * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class PlaneView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.cam = { x: 0, y: 0, s: 44, rot: Y_VIEW };
    this.goal = { ...this.cam };
    this.model = "grid"; // or "meme": numbers live on the three legs only
    this.layers = { labels: true, realLine: true, primes: false, threeSigns: true };
    this.legFade = 1; // ω and ı legs fade in/out with the threeSigns layer
    this.markers = new Map();
    this.hidden = new Set();
    this.trail = new Map();
    this.items = [];
    this.tweens = [];
    this.gen = 0;
    this.hover = null;
    this.hoverMarker = null;
    this.pointers = new Map();
    this.handlers = {};
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.lastT = performance.now();

    this._frame = this._frame.bind(this);
    this.readTheme();
    this._bindEvents();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    const dark = matchMedia("(prefers-color-scheme: dark)");
    dark.addEventListener?.("change", () => this.readTheme());
    // a host page (like claude.ai) may set data-theme on <html>
    new MutationObserver(() => this.readTheme()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    requestAnimationFrame(this._frame);
  }

  // ───────────── events & settings ─────────────

  on(name, fn) {
    (this.handlers[name] ||= []).push(fn);
  }
  emit(name, ...args) {
    for (const fn of this.handlers[name] || []) fn(...args);
  }

  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => cs.getPropertyValue(n).trim() || d;
    this.theme = {
      bg: v("--bg", "#f7f7f7"),
      line: v("--grid-line", "#dddddd"),
      ink: v("--ink", "#161616"),
      muted: v("--muted", "#646464"),
      legs: [v("--pos", "#5b3fe0"), v("--omg", "#d4461b"), v("--plc", "#9a6700")],
      glow: v("--glow", "#138f4a"),
      tagBg: v("--tag-bg", "#ffffff"),
      onChip: "#ffffff",
    };
  }

  setInsets(insets) {
    Object.assign(this.insets, insets);
  }
  setModel(model) {
    this.model = model;
  }
  setLayer(name, on) {
    this.layers[name] = on;
  }
  /** "y" (three legs as a Y) or "complex" (+ to the right, − to the left). */
  setOrientation(view, { duration = 0, immediate = false } = {}) {
    const to = view === "y" ? Y_VIEW : 0;
    this.goal.rot = to;
    this.turnAnim = null;
    if (immediate || this.reduced) this.cam.rot = to;
    else if (duration) this.turnAnim = { from: this.cam.rot, to, t0: performance.now(), dur: duration };
  }
  get orientation() {
    return Math.abs(this.goal.rot) < 1e-6 ? "complex" : "y";
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.w = Math.max(1, r.width);
    this.h = Math.max(1, r.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  // ───────────── coordinates ─────────────

  get cx() {
    return (this.insets.left + this.w - this.insets.right) / 2;
  }
  get cy() {
    return (this.insets.top + this.h - this.insets.bottom) / 2;
  }

  w2s(x, y, cam = this.cam) {
    const c = Math.cos(cam.rot);
    const s = Math.sin(cam.rot);
    const dx = x - cam.x;
    const dy = y - cam.y;
    return [this.cx + (dx * c - dy * s) * cam.s, this.cy - (dx * s + dy * c) * cam.s];
  }

  s2w(px, py, cam = this.cam) {
    const c = Math.cos(cam.rot);
    const s = Math.sin(cam.rot);
    const rx = (px - this.cx) / cam.s;
    const ry = -(py - this.cy) / cam.s;
    return [cam.x + rx * c + ry * s, cam.y - rx * s + ry * c];
  }

  // ───────────── camera ─────────────

  zoomAt(px, py, factor, immediate = false) {
    const g = this.goal;
    const [wx, wy] = this.s2w(px, py, g);
    g.s = clamp(g.s * factor, MIN_S, MAX_S);
    const [wx2, wy2] = this.s2w(px, py, g);
    g.x += wx - wx2;
    g.y += wy - wy2;
    if (immediate) Object.assign(this.cam, { x: g.x, y: g.y, s: g.s });
  }

  zoomBy(factor) {
    this.zoomAt(this.cx, this.cy, factor);
  }

  panBy(dx, dy) {
    const c = Math.cos(this.cam.rot);
    const s = Math.sin(this.cam.rot);
    const rx = -dx / this.cam.s;
    const ry = dy / this.cam.s;
    this.cam.x += rx * c + ry * s;
    this.cam.y += -rx * s + ry * c;
    this.goal.x = this.cam.x;
    this.goal.y = this.cam.y;
  }

  home() {
    Object.assign(this.goal, { x: 0, y: 0, s: 44 });
  }

  /** Smoothly frame a set of world points (the origin is always included). */
  fit(points, { pad = 64, maxS = 80, immediate = false } = {}) {
    const rot = this.goal.rot;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    let x0 = 0;
    let x1 = 0;
    let y0 = 0;
    let y1 = 0;
    for (const [x, y] of points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const rx = x * c - y * s;
      const ry = x * s + y * c;
      x0 = Math.min(x0, rx);
      x1 = Math.max(x1, rx);
      y0 = Math.min(y0, ry);
      y1 = Math.max(y1, ry);
    }
    // small canvases get less padding, and overlays may only eat part of the view
    pad = Math.min(pad, Math.min(this.w, this.h) * 0.08);
    const availW = Math.max(this.w * 0.55, this.w - this.insets.left - this.insets.right - 2 * pad);
    const availH = Math.max(this.h * 0.5, this.h - this.insets.top - this.insets.bottom - 2 * pad);
    const scale = clamp(Math.min(availW / Math.max(x1 - x0, 1e-6), availH / Math.max(y1 - y0, 1e-6)), MIN_S, maxS);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    this.goal.x = mx * c + my * s;
    this.goal.y = -mx * s + my * c;
    this.goal.s = scale;
    if (immediate) Object.assign(this.cam, this.goal);
  }

  fitMarkers(opts = {}) {
    const pts = [...this.markers.values()].map((m) => [m.tx, m.ty]);
    this.fit(pts.length ? pts : [[2, 2], [-2, -2]], { maxS: 56, pad: 80, ...opts });
  }

  // ───────────── markers (variables on the grid) ─────────────

  /** list: [{ id, name, color, z: Pleccative }] */
  setMarkers(list) {
    const now = performance.now();
    const seen = new Set();
    for (const it of list) {
      seen.add(it.id);
      const [tx, ty] = W(it.z);
      const m = this.markers.get(it.id);
      if (!m) {
        this.markers.set(it.id, { ...it, x: tx, y: ty, tx, ty, appear: now, text: it.z.toString() });
      } else {
        Object.assign(m, it, { tx, ty, text: it.z.toString() });
      }
    }
    for (const id of [...this.markers.keys()]) if (!seen.has(id)) this.markers.delete(id);
  }

  hideMarker(id) {
    this.hidden.add(id);
  }
  showMarker(id) {
    if (!this.hidden.delete(id)) return;
    const m = this.markers.get(id);
    if (m) {
      m.appear = performance.now();
      m.x = m.tx;
      m.y = m.ty;
    }
  }

  markerAt(px, py) {
    let hit = null;
    const r = Math.max(11, this.cam.s * 0.46);
    for (const m of this.markers.values()) {
      if (this.hidden.has(m.id)) continue;
      const [sx, sy] = this.w2s(m.x, m.y);
      if (Math.hypot(px - sx, py - sy) <= r) hit = m;
    }
    return hit;
  }

  // ───────────── animation primitives ─────────────

  tween(dur, fn = () => {}, easing = ease.inOut) {
    const gen = this.gen;
    if (this.reduced) dur = Math.min(dur, 40);
    return new Promise((resolve) => this.tweens.push({ t0: performance.now(), dur, fn, easing, resolve, gen }));
  }

  wait(ms) {
    return this.tween(ms);
  }

  /** Stop any running walk/turn and clear the overlay. */
  cancel() {
    this.gen++;
    for (const t of this.tweens) t.resolve(false);
    this.tweens = [];
    this.items = [];
  }

  light(z, strength = 1) {
    if (!z.isInteger()) return;
    this.trail.set(cellKey(Number(z.a.n), Number(z.b.n)), { t0: performance.now(), strength });
  }

  // ───────────── step playback ─────────────

  /**
   * Plays one calculation step. step = { op, left, right, result, k?, n?, model? }
   * with Pleccative operands. Resolves true when it ran to the end.
   */
  async play(step) {
    this.cancel();
    const gen = this.gen;
    const alive = () => gen === this.gen;
    const { op } = step;
    const L = step.left;
    const R = step.right;
    const res = step.result;
    const meme = step.model === "meme";
    const ink = this.theme.ink;

    if (op === "locate" || op === "add" || op === "sub") {
      const from = op === "locate" ? Pleccative.ZERO : L;
      const delta = op === "locate" ? res : op === "add" ? R : R.neg();
      const { pts, colors } = this._path(from, delta, step.model);
      this.fit([...pts.map(W), W(res)], { maxS: 56, pad: 72 });

      if (op === "locate") {
        this.emit(
          "caption",
          res.isZero()
            ? "0 is the centre, where all three legs meet."
            : `${numHTML(res)}: start at 0 and walk ${walkHTML(res)}.`,
        );
      } else if (meme) {
        const same = from.isZero() || R.isZero() || from.leg() === R.leg();
        this.emit(
          "caption",
          same
            ? `Same leg: ${numHTML(L)} + ${numHTML(R)} keeps walking outward.`
            : `Meme rule: different signs cancel. ${numHTML(R)} pulls ${numHTML(L)} back toward 0.`,
        );
      } else if (op === "add") {
        this.emit("caption", `Add ${numHTML(R)}: from ${numHTML(L)}, walk ${walkHTML(R)}.`);
      } else {
        this.emit(
          "caption",
          `Subtract ${numHTML(R)} = add its opposite ${numHTML(R.neg())}: from ${numHTML(L)}, walk ${walkHTML(R.neg())}.`,
        );
      }

      if (op !== "locate" && !from.isZero()) {
        const arrow = { type: "arrow", from: [0, 0], to: W(from), p: 0, color: ink, width: 2.5, alpha: 0.55 };
        this.items.push(arrow);
        if (!(await this.tween(320, (p) => (arrow.p = p)))) return false;
      }
      if (!(await this._animatePath(pts, colors))) return false;
      if (op !== "locate" && !res.isZero()) {
        const sum = { type: "arrow", from: [0, 0], to: W(res), p: 0, color: this.theme.glow, width: 2, alpha: 0.5, dash: [5, 5] };
        this.items.push(sum);
        this.tween(300, (p) => (sum.p = p));
      }
      return this._land(res, alive);
    }

    if (op === "mul" || op === "div" || op === "rotate" || op === "neg") {
      let x = L;
      let y;
      let caption;
      if (op === "rotate") {
        y = Pleccative.unit(step.k);
        caption = meme
          ? `A ${signHTML(step.k)} in front moves ${numHTML(x)} to the next leg: ${turnText(y.arg())}.`
          : `A ${signHTML(step.k)} in front turns a number: ${numHTML(x)} → ${turnText(y.arg())}.`;
      } else if (op === "neg") {
        y = Pleccative.ONE.neg();
        caption = `The opposite of ${numHTML(x)}: turn 180° through 0.`;
      } else if (op === "div") {
        y = R.inv();
        caption = `÷ ${numHTML(R)} undoes × ${numHTML(R)}: ${turnText(y.arg())}${
          y.norm().equals(Fraction.ONE) ? "" : `, then scale ${stretchHTML(y.norm())}`
        }.`;
      } else {
        y = R;
        if (!R.isUnit() && L.isUnit()) {
          x = R;
          y = L;
        }
        const stretch = y.norm().equals(Fraction.ONE) ? "" : `${y.arg() ? " and" : ""} stretch ${stretchHTML(y.norm())}`;
        const turn = Math.abs(y.arg()) < 1e-12 ? (stretch ? "" : "no turn") : turnText(y.arg());
        caption = `× ${numHTML(y)}: ${turn}${stretch}.`;
      }
      if (x.isZero()) caption = "Anything times 0 is 0.";
      const pts = [W(x), W(res)];
      if (op === "mul" && !y.isUnit()) pts.push(W(y));
      this.fit(pts, { maxS: 56, pad: 80 });
      this.emit("caption", caption);
      if (!(await this._animateTurn(x, y, op === "mul" ? y : null))) return false;
      return this._land(res, alive);
    }

    if (op === "pow") {
      const n = step.n;
      if (n === 0) {
        this.fit([[1, 0]], { maxS: 56 });
        this.emit("caption", "Anything to the power 0 is +1.");
        return this._land(res, alive);
      }
      const base = n < 0 ? L.inv() : L;
      const count = Math.abs(n);
      const shown = Math.min(count, 36);
      const powers = [Pleccative.ONE];
      for (let i = 0; i < shown; i++) powers.push(powers[i].mul(base));
      this.fit([...powers.map(W), W(res)], { maxS: 56, pad: 80 });
      const per = base.norm().equals(Fraction.ONE) ? "" : ` and stretches ${stretchHTML(base.norm())}`;
      this.emit(
        "caption",
        `${numHTML(L)}<sup>${n}</sup>: start at +1 and multiply by ${numHTML(base)} ${count} time${count === 1 ? "" : "s"}. Each one ${turnText(base.arg()).replace("turn", "turns")}${per}.`,
      );
      if (!(await this._animatePowers(powers))) return false;
      return this._land(res, alive);
    }
    return true;
  }

  async _land(res, alive) {
    if (!alive()) return false;
    this.light(res, 1.6);
    const ring = { type: "ring", at: W(res), p: 0, color: this.theme.glow };
    this.items.push(ring);
    this.emit("landed", res);
    return this.tween(700, (p) => (ring.p = p), ease.out);
  }

  /** Path points + colours for a walk, straight from the library's walk(). */
  _path(from, delta, model = "grid") {
    const segs = walk(from, delta, { model });
    return { pts: [from, ...segs.map((s) => s.to)], colors: segs.map((s) => s.sign) };
  }

  async _animatePath(pts, colors) {
    const nseg = pts.length - 1;
    if (nseg <= 0) return true;
    const item = {
      type: "path",
      pts: pts.map(W),
      colors: colors.map((k) => this.theme.legs[k]),
      progress: 0,
    };
    this.items.push(item);
    let lit = 0;
    const dur = clamp(260 + nseg * 130, 420, 2000);
    return this.tween(
      dur,
      (p) => {
        item.progress = p * nseg;
        const reached = Math.floor(item.progress + 1e-9);
        while (lit < reached) {
          lit++;
          this.light(pts[lit]);
        }
      },
      ease.inOut,
    );
  }

  async _animateTurn(x, y, multiplier) {
    const ink = this.theme.ink;
    const X = W(x);
    const r0 = Math.hypot(X[0], X[1]);
    const a0 = Math.atan2(X[1], X[0]);
    const theta = y.arg();
    const sigma = y.abs();
    const base = { type: "arrow", from: [0, 0], to: X, p: 0, color: ink, width: 2.5, alpha: 0.6 };
    this.items.push(base);
    if (multiplier && !multiplier.isUnit()) {
      this.items.push({ type: "arrow", from: [0, 0], to: W(multiplier), p: 1, color: this.theme.muted, width: 1.5, alpha: 0.6, dash: [4, 5] });
      this.items.push({ type: "arrow", from: [0, 0], to: [1, 0], p: 1, color: this.theme.legs[0], width: 1.5, alpha: 0.6, dash: [4, 5] });
    }
    if (!(await this.tween(340, (p) => (base.p = p)))) return false;
    if (r0 === 0) return true;
    const moving = { type: "arrow", from: [0, 0], to: X, p: 1, color: this.theme.glow, width: 3 };
    const arc = { type: "arc", r: r0, a0, a1: a0, color: this.theme.glow };
    this.items.push(arc, moving);
    if (Math.abs(theta) > 1e-9) {
      const dur = clamp((Math.abs(theta) / Math.PI) * 1100, 420, 1300);
      const ok = await this.tween(dur, (p) => {
        const a = a0 + theta * p;
        arc.a1 = a;
        moving.to = [r0 * Math.cos(a), r0 * Math.sin(a)];
      });
      if (!ok) return false;
    }
    if (Math.abs(sigma - 1) > 1e-9) {
      const a = a0 + theta;
      const ok = await this.tween(650, (p) => {
        const r = r0 * lerp(1, sigma, p);
        moving.to = [r * Math.cos(a), r * Math.sin(a)];
      });
      if (!ok) return false;
    }
    return true;
  }

  async _animatePowers(powers) {
    const spiral = { type: "poly", pts: [W(powers[0])], color: this.theme.glow, alpha: 0.5 };
    const moving = { type: "arrow", from: [0, 0], to: W(powers[0]), p: 0, color: this.theme.glow, width: 3 };
    this.items.push(spiral, moving);
    if (!(await this.tween(300, (p) => (moving.p = p)))) return false;
    const per = clamp(3600 / (powers.length - 1), 160, 520);
    for (let i = 1; i < powers.length; i++) {
      const A = W(powers[i - 1]);
      const B = W(powers[i]);
      const ra = Math.hypot(...A);
      const rb = Math.hypot(...B);
      const aa = Math.atan2(A[1], A[0]);
      let da = Math.atan2(B[1], B[0]) - aa;
      // keep the turn direction of the base
      const turn = powers[1].arg();
      if (turn > 0 && da < -1e-9) da += 2 * Math.PI;
      if (turn < 0 && da > 1e-9) da -= 2 * Math.PI;
      if (Math.abs(turn) < 1e-12) da = 0;
      const ok = await this.tween(per, (p) => {
        const r = lerp(ra, rb, p);
        const a = aa + da * p;
        moving.to = [r * Math.cos(a), r * Math.sin(a)];
      });
      if (!ok) return false;
      spiral.pts.push(B);
      this.items.push({ type: "dot", at: B, color: this.theme.glow, r: 3.5 });
      this.light(powers[i], 0.8);
    }
    return true;
  }

  // ───────────── input ─────────────

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY, moved: false });
      if (this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(p.x - q.x, p.y - q.y) };
      }
      c.classList.add("dragging");
    });
    c.addEventListener("pointermove", (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        this._hoverAt(e.offsetX, e.offsetY);
        return;
      }
      const dx = e.offsetX - p.x;
      const dy = e.offsetY - p.y;
      p.x = e.offsetX;
      p.y = e.offsetY;
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > 5) p.moved = true;
      if (this.pointers.size === 1 && p.moved) {
        this.panBy(dx, dy);
      } else if (this.pointers.size === 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 0 && this.pinch.d > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch.d, true);
        this.pinch.d = d;
        a.moved = b.moved = true;
      }
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (!this.pointers.size) c.classList.remove("dragging");
      if (p && !p.moved && e.type === "pointerup") this._click(e.offsetX, e.offsetY);
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("pointerleave", () => {
      this.hover = null;
      this.hoverMarker = null;
    });
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const k = e.ctrlKey ? 0.012 : 0.0018;
        this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * k), true);
      },
      { passive: false },
    );
    c.addEventListener("keydown", (e) => {
      const step = 60;
      const keys = {
        ArrowLeft: () => this.panBy(step, 0),
        ArrowRight: () => this.panBy(-step, 0),
        ArrowUp: () => this.panBy(0, step),
        ArrowDown: () => this.panBy(0, -step),
        "+": () => this.zoomBy(1.25),
        "=": () => this.zoomBy(1.25),
        "-": () => this.zoomBy(0.8),
        0: () => this.home(),
        f: () => this.fitMarkers(),
      };
      if (keys[e.key]) {
        e.preventDefault();
        keys[e.key]();
      }
    });
  }

  _pick(px, py) {
    const m = this.markerAt(px, py);
    const [x, y] = this.s2w(px, py);
    const [a, b] = roundLattice(...toLatticeF(x, y));
    return { marker: m, a, b, z: Pleccative.of(a, b) };
  }

  _click(px, py) {
    const { marker, a, b, z } = this._pick(px, py);
    this.trail.set(cellKey(a, b), { t0: performance.now(), strength: 1 });
    this.emit("pick", { marker: marker ? marker.id : null, z });
  }

  _hoverAt(px, py) {
    const { marker, a, b, z } = this._pick(px, py);
    this.hover = [a, b];
    this.hoverMarker = marker;
    this.canvas.style.cursor = "pointer";
  }

  // ───────────── frame loop ─────────────

  _frame(now) {
    const dt = Math.min(64, now - this.lastT);
    this.lastT = now;

    if (this.tweens.length) {
      const list = this.tweens;
      this.tweens = [];
      for (const t of list) {
        if (t.gen !== this.gen) {
          t.resolve(false);
          continue;
        }
        const p = t.dur <= 0 ? 1 : Math.min(1, (now - t.t0) / t.dur);
        t.fn(t.easing(p));
        if (p >= 1) t.resolve(true);
        else this.tweens.push(t);
      }
    }

    const k = 1 - Math.exp(-dt / 120);
    const c = this.cam;
    const g = this.goal;
    c.x += (g.x - c.x) * k;
    c.y += (g.y - c.y) * k;
    c.s = Math.exp(Math.log(c.s) + (Math.log(g.s) - Math.log(c.s)) * k);
    const ta = this.turnAnim;
    if (ta) {
      const p = Math.min(1, (now - ta.t0) / ta.dur);
      c.rot = lerp(ta.from, ta.to, smooth(p));
      if (p >= 1) this.turnAnim = null;
    } else c.rot += (g.rot - c.rot) * (1 - Math.exp(-dt / 260));

    const want = this.layers.threeSigns ? 1 : 0;
    this.legFade = this.reduced ? want : this.legFade + (want - this.legFade) * (1 - Math.exp(-dt / 380));

    const km = 1 - Math.exp(-dt / 140);
    for (const m of this.markers.values()) {
      m.x += (m.tx - m.x) * km;
      m.y += (m.ty - m.y) * km;
    }

    for (const [key, tr] of this.trail) if (now - tr.t0 > 2600) this.trail.delete(key);

    this.draw(now);
    requestAnimationFrame(this._frame);
  }

  // ───────────── drawing ─────────────

  draw(now) {
    const { ctx, w, h, cam, theme } = this;
    const legsOnly = this.model === "meme";
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);

    const s = cam.s;
    const R = s / SQ3;
    const off = [];
    for (let k = 0; k < 6; k++) {
      const ang = cam.rot + Math.PI / 6 + (k * Math.PI) / 3;
      off.push([R * Math.cos(ang), -R * Math.sin(ang)]);
    }

    const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => toLatticeF(...this.s2w(x, y)));
    const aMin = Math.floor(Math.min(...corners.map((p) => p[0]))) - 1;
    const aMax = Math.ceil(Math.max(...corners.map((p) => p[0]))) + 1;
    const bMin = Math.floor(Math.min(...corners.map((p) => p[1]))) - 1;
    const bMax = Math.ceil(Math.max(...corners.map((p) => p[1]))) + 1;

    const base = new Path2D();
    const special = [];
    const all = s >= 60 && this.layers.labels ? [] : null;
    const hv = this.hover;
    for (let b = bMin; b <= bMax; b++) {
      for (let a = aMin; a <= aMax; a++) {
        const [sx, sy] = this.w2s(a - b / 2, (b * SQ3) / 2);
        if (sx < -R || sx > w + R || sy < -R || sy > h + R) continue;
        hexPath(base, sx, sy, off);
        const leg = legOf(a, b);
        const key = cellKey(a, b);
        const tr = this.trail.get(key);
        const prime = this.layers.primes && !legsOnly && isCellPrime(a, b);
        const origin = a === 0 && b === 0;
        const hovered = hv && hv[0] === a && hv[1] === b;
        const neg = b === 0 && a < 0 && this.layers.realLine && !legsOnly;
        if (leg >= 0 || origin || tr || prime || hovered || neg) special.push({ a, b, sx, sy, leg, tr, prime, origin, hovered, neg });
        else if (all) all.push({ a, b, sx, sy });
      }
    }

    // grid lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = theme.line;
    ctx.globalAlpha = legsOnly ? 0.4 : 1;
    ctx.stroke(base);
    ctx.globalAlpha = 1;

    // the ordinary number line (+ and −), still hiding in the plane
    if (this.layers.realLine && !legsOnly) {
      const L = Math.hypot(w, h) / s + Math.hypot(cam.x, cam.y) + 2;
      const [x0, y0] = this.w2s(-L, 0);
      const [x1, y1] = this.w2s(L, 0);
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = rgba(theme.muted, 0.45);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.restore();
    }

    // special cells
    for (const c of special) {
      const legColor = c.leg >= 0 ? theme.legs[c.leg] : null;
      const lvl = c.tr ? this._trailLevel(c.tr, now) : 0;
      let fill = null;
      let stroke = null;
      let lw = 1;
      if (c.prime) fill = rgba(theme.ink, 0.11);
      const fade = c.leg >= 1 && !legsOnly ? this.legFade : 1;
      if (legColor && fade > 0.01) {
        fill = rgba(legColor, 0.13 * fade);
        stroke = rgba(legColor, 0.6 * fade);
      }
      if (c.neg && this.legFade < 0.99) {
        // the familiar − side of the number line, while ω and ı are hidden
        fill = rgba(theme.muted, 0.14 * (1 - this.legFade));
        stroke = rgba(theme.muted, 0.55 * (1 - this.legFade));
      }
      if (c.origin) {
        fill = rgba(theme.ink, 0.07);
        stroke = rgba(theme.ink, 0.6);
        lw = 1.5;
      }
      if (lvl > 0.01) {
        const col = legColor || theme.glow;
        fill = rgba(col, 0.1 + 0.28 * lvl);
        stroke = rgba(col, 0.3 + 0.6 * lvl);
        lw = 1 + 1.2 * lvl;
      }
      if (fill) {
        ctx.beginPath();
        hexPath(ctx, c.sx, c.sy, off, 1);
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.beginPath();
        hexPath(ctx, c.sx, c.sy, off, 0.94);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
    }

    // labels
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    if (this.layers.labels && s >= 22) {
      const fs = clamp(s * 0.3, 9, 16);
      for (const c of special) {
        if (c.origin) this._label("0", c.sx, c.sy, fs, 700, theme.ink, 0.85);
        else if (c.leg >= 0) {
          const n = c.leg === 0 ? c.a : c.leg === 1 ? c.b : -c.a;
          const alpha = c.leg >= 1 && !legsOnly ? this.legFade : 1;
          if (alpha > 0.02) this._label(sym(c.leg) + n, c.sx, c.sy, fs, 700, theme.legs[c.leg], alpha);
        } else if (c.neg) {
          this._label("−" + -c.a, c.sx, c.sy, fs * 0.92, this.legFade < 0.5 ? 700 : 600, theme.muted, 0.9);
        } else if (all && !legsOnly) {
          this._cellLabel(c.a, c.b, c.sx, c.sy, fs * 0.78);
        }
      }
      if (all && !legsOnly) {
        for (const c of all) {
          if (c.b === 0 && c.a < 0 && this.layers.realLine) this._label("−" + -c.a, c.sx, c.sy, fs * 0.92, 600, theme.muted, 0.9);
          else this._cellLabel(c.a, c.b, c.sx, c.sy, fs * 0.78);
        }
      }
    }

    // hover: light the hexagon and write its number on it
    if (hv) {
      const [a, b] = hv;
      const [sx, sy] = this.w2s(a - b / 2, (b * SQ3) / 2);
      ctx.beginPath();
      hexPath(ctx, sx, sy, off, 0.94);
      ctx.fillStyle = theme.tagBg;
      ctx.fill();
      ctx.strokeStyle = rgba(theme.ink, 0.6);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const onLeg = legOf(a, b) >= 0 || (a === 0 && b === 0);
      if (!legsOnly || onLeg) this._hoverLabel(a, b, sx, sy, s);
    }

    this._drawMarkers(now, off, R);
    this._drawItems();
    this._drawTags(now, R);
  }

  _trailLevel(tr, now) {
    const t = (now - tr.t0) / 2600;
    if (t >= 1) return 0;
    return Math.min(1, tr.strength) * (t < 0.08 ? 1 : 1 - smooth((t - 0.08) / 0.92));
  }

  _label(text, x, y, size, weight, color, alpha) {
    const { ctx } = this;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillText(text, x - ctx.measureText(text).width / 2, y + 0.5);
    ctx.globalAlpha = 1;
  }

  /** The hovered cell's number, big enough to read at any zoom. */
  _hoverLabel(a, b, x, y, s) {
    const { ctx, theme } = this;
    const sg = cellSigns(a, b);
    const parts = [];
    for (let k = 0; k < 3; k++) if (sg[k]) parts.push({ text: sym(k) + sg[k], color: theme.legs[k] });
    if (!parts.length) parts.push({ text: "0", color: theme.ink });
    const size = clamp(s * 0.3, 12, 17);
    ctx.font = `700 ${size}px ${FONT}`;
    const width = parts.reduce((sum, p) => sum + ctx.measureText(p.text).width, 0);
    const real = b === 0 && a < 0 && this.model === "grid" ? `= −${-a}` : null;
    // too wide for the hexagon (zoomed out): sit on a small card instead
    if (width > s * 0.86 || s < 30) {
      const padX = 7;
      const hgt = size + 10;
      ctx.beginPath();
      ctx.roundRect(x - width / 2 - padX, y - hgt / 2, width + 2 * padX, hgt, 7);
      ctx.fillStyle = theme.tagBg;
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(theme.ink, 0.25);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    this._parts(parts, x, real && s >= 44 ? y - size * 0.35 : y, size, 700, 1);
    if (real && s >= 44) this._label(real, x, y + size * 0.62, size * 0.72, 600, theme.muted, 1);
  }

  _cellLabel(a, b, x, y, size) {
    const sg = cellSigns(a, b);
    const parts = [];
    for (let k = 0; k < 3; k++) if (sg[k]) parts.push({ text: sym(k) + sg[k], color: this.theme.legs[k] });
    this._parts(parts, x, y, size, 600, 0.75);
  }

  _parts(parts, x, y, size, weight, alpha = 1) {
    const { ctx } = this;
    ctx.font = `${weight} ${size}px ${FONT}`;
    const widths = parts.map((p) => ctx.measureText(p.text).width);
    let cx = x - widths.reduce((s, v) => s + v, 0) / 2;
    ctx.globalAlpha = alpha;
    parts.forEach((p, i) => {
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, cx, y + 0.5);
      cx += widths[i];
    });
    ctx.globalAlpha = 1;
    return widths.reduce((s, v) => s + v, 0);
  }

  _groups() {
    const groups = new Map();
    for (const m of this.markers.values()) {
      if (this.hidden.has(m.id)) continue;
      const settled = Math.hypot(m.x - m.tx, m.y - m.ty) < 0.02;
      const key = settled ? m.text : `moving:${m.id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    return [...groups.values()];
  }

  _drawMarkers(now, off, R) {
    const { ctx } = this;
    for (const group of this._groups()) {
      const m = group[0];
      const [sx, sy] = this.w2s(m.x, m.y);
      if (sx < -R * 2 || sx > this.w + R * 2 || sy < -R * 2 || sy > this.h + R * 2) continue;
      const age = clamp((now - m.appear) / 420, 0, 1);
      const pop = ease.back(age);
      const onCell = m.z.isInteger();
      ctx.save();
      ctx.shadowColor = rgba(m.color, 0.45);
      ctx.shadowBlur = 10;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      if (onCell) hexPath(ctx, sx, sy, off, 0.84 * pop);
      else ctx.arc(sx, sy, Math.max(0, Math.max(5, R * 0.55) * pop), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (group.length > 1) {
        ctx.beginPath();
        if (onCell) hexPath(ctx, sx, sy, off, 0.84 * pop);
        ctx.strokeStyle = rgba(group[1].color, 0.9);
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      if (this.cam.s >= 18 && pop > 0.6) {
        const names = group.map((g) => g.name);
        const label = names.length > 2 ? `${names[0]}+${names.length - 1}` : names.join("·");
        const fs = clamp(this.cam.s * (label.length > 2 ? 0.22 : 0.3), 8, 17);
        this._label(label, sx, sy, fs, 750, this.theme.onChip, 1);
      }
    }
  }

  _drawTags(now, R) {
    if (!this.layers.labels || this.cam.s < 16) return;
    const { ctx, theme } = this;
    const fs = clamp(this.cam.s * 0.26, 11, 14);
    for (const group of this._groups()) {
      const m = group[0];
      const [sx, sy] = this.w2s(m.x, m.y);
      if (sx < -40 || sx > this.w + 40 || sy < -40 || sy > this.h + 40) continue;
      const age = clamp((now - m.appear - 150) / 300, 0, 1);
      if (age <= 0) continue;
      const parts = [];
      group.forEach((g, i) => {
        parts.push({ text: g.name, color: g.color, weight: 750 });
        parts.push({ text: i === group.length - 1 ? " = " : " = ", color: theme.muted, weight: 500 });
      });
      const zparts = m.z.parts();
      if (!zparts.length) parts.push({ text: "0", color: theme.ink, weight: 650 });
      for (const p of zparts) parts.push({ text: sym(p.sign) + p.value.toString(), color: theme.legs[p.sign], weight: 650 });
      ctx.font = `600 ${fs}px ${FONT}`;
      const widths = parts.map((p) => {
        ctx.font = `${p.weight} ${fs}px ${FONT}`;
        return ctx.measureText(p.text).width;
      });
      const tw = widths.reduce((a, b) => a + b, 0);
      const padX = 7;
      const bh = fs + 9;
      const x = sx + R * 0.72;
      const y = sy - R * 0.95 - bh;
      ctx.globalAlpha = age;
      roundRect(ctx, x, y, tw + padX * 2, bh, 7);
      ctx.fillStyle = rgba(theme.tagBg, 0.94);
      ctx.fill();
      ctx.strokeStyle = rgba(m.color, 0.85);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      let cx = x + padX;
      parts.forEach((p, i) => {
        ctx.font = `${p.weight} ${fs}px ${FONT}`;
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, cx, y + bh / 2 + 0.5);
        cx += widths[i];
      });
      ctx.globalAlpha = 1;
    }
  }

  _drawItems() {
    const { ctx } = this;
    for (const it of this.items) {
      ctx.save();
      ctx.globalAlpha = it.alpha ?? 1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (it.type === "path") {
        const n = it.pts.length - 1;
        let tip = this.w2s(...it.pts[0]);
        ctx.lineWidth = 4;
        for (let i = 0; i < n && i < it.progress; i++) {
          const t = Math.min(1, it.progress - i);
          const a = this.w2s(...it.pts[i]);
          const b = this.w2s(...it.pts[i + 1]);
          tip = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
          ctx.strokeStyle = it.colors[i];
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(tip[0], tip[1]);
          ctx.stroke();
        }
        const col = it.colors[Math.min(n - 1, Math.max(0, Math.ceil(it.progress) - 1))];
        ctx.fillStyle = this.theme.tagBg;
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tip[0], tip[1], 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (it.type === "arrow") {
        const [x0, y0] = this.w2s(...it.from);
        const [x1f, y1f] = this.w2s(...it.to);
        const x1 = lerp(x0, x1f, it.p);
        const y1 = lerp(y0, y1f, it.p);
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len < 1) {
          ctx.restore();
          continue;
        }
        const ang = Math.atan2(y1 - y0, x1 - x0);
        const head = Math.min(11, len * 0.4);
        ctx.strokeStyle = ctx.fillStyle = it.color;
        ctx.lineWidth = it.width ?? 2.5;
        if (it.dash) ctx.setLineDash(it.dash);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1 - Math.cos(ang) * head * 0.7, y1 - Math.sin(ang) * head * 0.7);
        ctx.stroke();
        ctx.setLineDash([]);
        arrowHead(ctx, x1, y1, ang, head);
      } else if (it.type === "arc") {
        const [ox, oy] = this.w2s(0, 0);
        const r = it.r * this.cam.s;
        const rot = this.cam.rot;
        if (r > 2 && Math.abs(it.a1 - it.a0) > 1e-4) {
          ctx.strokeStyle = ctx.fillStyle = it.color;
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.arc(ox, oy, r, -(it.a0 + rot), -(it.a1 + rot), it.a1 > it.a0);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (it.type === "poly") {
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        it.pts.forEach((p, i) => {
          const [x, y] = this.w2s(...p);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.stroke();
      } else if (it.type === "dot") {
        const [x, y] = this.w2s(...it.at);
        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(x, y, it.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.type === "ring") {
        const [x, y] = this.w2s(...it.at);
        ctx.globalAlpha = 1 - it.p;
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, this.cam.s * (0.35 + it.p * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
