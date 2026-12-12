// Small HTML/text formatting helpers shared by the app and the plane view.
import { Fraction, models } from "../src/pleccative.js";

// The grid writes the signs + ω ı; the meme version writes + − ı.
let notation = models.grid;
export function setNotation(model) {
  notation = models[model] ?? models.grid;
}
export const sym = (k) => notation.signs[k];
export const signName = (k) => notation.signNames[k];

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A pleccative (or three-legs) number as coloured sign parts: +2ı4 */
export function numHTML(z) {
  const parts = z.parts();
  if (!parts.length) return '<span class="sg sg-z">0</span>';
  return parts.map((p) => `<span class="sg sg-${p.sign}">${sym(p.sign)}${esc(p.value)}</span>`).join("");
}

export function signHTML(k, { name = false } = {}) {
  return `<span class="sg sg-${k}">${name ? signName(k) : sym(k)}</span>`;
}

export function fmtNum(x, digits = 3) {
  if (!Number.isFinite(x)) return "∞";
  let s = Math.abs(x) < 1e-12 ? "0" : x.toFixed(digits);
  if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  if (s === "-0") s = "0";
  return s.replace("-", "−");
}

/** "2 steps + then 4 steps ı" */
export function walkHTML(z) {
  const parts = z.parts();
  if (!parts.length) return "stay at 0";
  return parts
    .map((p) => `${esc(p.value)} step${p.value.equals(Fraction.ONE) ? "" : "s"} ${signHTML(p.sign)}`)
    .join(" then ");
}

/** Exact square root of a non-negative fraction, or null. */
export function sqrtFraction(f) {
  const r = (n) => {
    if (n < 0n) return null;
    if (n < 2n) return n;
    let x = BigInt(Math.floor(Math.sqrt(Number(n))));
    while (x * x > n) x--;
    while ((x + 1n) * (x + 1n) <= n) x++;
    return x * x === n ? x : null;
  };
  const a = r(f.n);
  const b = r(f.d);
  return a === null || b === null ? null : new Fraction(a, b);
}

/** "×2", "×√7 ≈ 2.646" */
export function stretchHTML(norm) {
  const root = sqrtFraction(norm);
  if (root) return `×${esc(root)}`;
  const inner = norm.isInteger() ? esc(norm) : `(${esc(norm)})`;
  return `×√${inner} ≈ ${fmtNum(Math.sqrt(norm.toNumber()))}`;
}

export function turnText(theta) {
  const deg = Math.round(((Math.abs(theta) * 180) / Math.PI) * 10) / 10;
  if (deg < 0.05) return "no turn";
  if (Math.abs(deg - 180) < 0.05) return "turn 180°";
  return `turn ${fmtNum(deg, 1)}° ${theta > 0 ? "counter-clockwise" : "clockwise"}`;
}
