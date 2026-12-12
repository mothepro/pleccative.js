/*!
 * pleccative.js: exact arithmetic for pleccative numbers.
 * https://github.com/mothepro/pleccative.js · MIT License
 *
 * A pleccative number is written with three signs instead of two:
 *
 *   +  positive     +1, +2, +3, …
 *   ω  omegative    ω1, ω2, ω3, …   (the meme's up-left "negative" leg)
 *   ı  pleccative   ı1, ı2, ı3, …   (the new leg, written with a bar)
 *
 * "Done right", the three unit signs cancel together:  +1 + ω1 + ı1 = 0.
 * That makes them the cube roots of unity (1, ω, ω²) and turns the number
 * line into a hexagonal plane: the Eisenstein integers ℤ[ω].
 *
 * Internally every number is stored exactly as  a + b·ω  with rational a, b
 * (BigInt fractions), so nothing is ever rounded.
 */

// ───────────────────────────── Fractions ─────────────────────────────

const babs = (x) => (x < 0n ? -x : x);

function gcd(a, b) {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

function log10Big(x) {
  const s = babs(x).toString();
  const head = Number(s.slice(0, 15));
  return Math.log10(head) + (s.length - Math.min(15, s.length));
}

export class Fraction {
  constructor(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) throw new PleccativeError("Division by zero");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
    Object.freeze(this);
  }

  static from(x) {
    if (x instanceof Fraction) return x;
    if (typeof x === "bigint") return new Fraction(x);
    if (typeof x === "number") {
      if (!Number.isFinite(x)) throw new PleccativeError(`Not a finite number: ${x}`);
      if (Number.isSafeInteger(x)) return new Fraction(BigInt(x));
      return Fraction.parse(String(x));
    }
    if (typeof x === "string") return Fraction.parse(x);
    throw new TypeError(`Cannot turn ${String(x)} into a fraction`);
  }

  /** Parses "12", "-3.25", "1e-3" or "7/4". */
  static parse(str) {
    const s = String(str).trim();
    const frac = /^([+-]?\d+)\s*\/\s*(\d+)$/.exec(s);
    if (frac) return new Fraction(BigInt(frac[1]), BigInt(frac[2]));
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(s);
    if (!m || (m[2] === "" && !m[3])) throw new PleccativeError(`Not a number: "${s}"`);
    const [, sign, int, dec = "", exp = "0"] = m;
    let n = BigInt((int || "0") + dec);
    let d = 10n ** BigInt(dec.length);
    const e = Number(exp);
    if (e > 0) n *= 10n ** BigInt(e);
    if (e < 0) d *= 10n ** BigInt(-e);
    return new Fraction(sign === "-" ? -n : n, d);
  }

  add(o) { return new Fraction(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Fraction(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Fraction(this.n * o.n, this.d * o.d); }
  div(o) {
    if (o.n === 0n) throw new PleccativeError("Division by zero");
    return new Fraction(this.n * o.d, this.d * o.n);
  }
  neg() { return new Fraction(-this.n, this.d); }
  abs() { return this.n < 0n ? this.neg() : this; }
  cmp(o) {
    const l = this.n * o.d;
    const r = o.n * this.d;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  equals(o) { return this.n === o.n && this.d === o.d; }
  sign() { return this.n < 0n ? -1 : this.n > 0n ? 1 : 0; }
  isZero() { return this.n === 0n; }
  isInteger() { return this.d === 1n; }

  toNumber() {
    const n = Number(this.n);
    const d = Number(this.d);
    if (Number.isFinite(n) && Number.isFinite(d)) return n / d;
    const sign = this.n < 0n ? -1 : 1;
    return sign * 10 ** (log10Big(this.n) - log10Big(this.d));
  }

  toString() {
    return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`;
  }
}

Fraction.ZERO = new Fraction(0n);
Fraction.ONE = new Fraction(1n);
const HALF = new Fraction(1n, 2n);

// ───────────────────────────── Errors ─────────────────────────────

export class PleccativeError extends Error {
  constructor(message, { start = null, end = null, kind = "math" } = {}) {
    super(message);
    this.name = "PleccativeError";
    this.start = start;
    this.end = end;
    this.kind = kind;
  }
}

// ───────────────────────────── Signs ─────────────────────────────

/** Sign glyphs, indexed 0 = positive, 1 = omegative, 2 = pleccative. */
export const SIGNS = Object.freeze(["+", "ω", "ı"]);
export const SIGN_NAMES = Object.freeze(["positive", "omegative", "pleccative"]);

// ───────────────────────────── Primality ─────────────────────────────

function modPow(base, exp, mod) {
  let r = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) r = (r * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return r;
}

/** Deterministic for n < 3.3·10²⁴, probable-prime beyond. */
export function isRationalPrime(n) {
  n = babs(BigInt(n));
  if (n < 2n) return false;
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  outer: for (const a of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let i = 1; i < s; i++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

// ───────────────────────────── Pleccative numbers ─────────────────────────────

const SQRT3 = Math.sqrt(3);

/**
 * An exact pleccative number  a + b·ω.
 *
 *   ω  = ω1 (omegative one)   = e^(2πi/3)
 *   ω² = ı1 (pleccative one)  = −1 − ω
 */
export class Pleccative {
  constructor(a = 0, b = 0) {
    this.a = Fraction.from(a);
    this.b = Fraction.from(b);
    Object.freeze(this);
  }

  /** a + b·ω */
  static of(a = 0, b = 0) {
    return new Pleccative(a, b);
  }

  /** Accepts a Pleccative, a JS number/bigint (positive leg), or an expression string. */
  static from(x) {
    if (x instanceof Pleccative) return x;
    if (x instanceof LegNumber) return x.toPleccative();
    if (typeof x === "string") return Pleccative.parse(x);
    return new Pleccative(x, 0);
  }

  /** p·(+1) + q·(ω1) + r·(ı1) */
  static fromSigns(p = 0, q = 0, r = 0) {
    const P = Fraction.from(p);
    const Q = Fraction.from(q);
    const R = Fraction.from(r);
    return new Pleccative(P.sub(R), Q.sub(R));
  }

  /** The unit of a sign: 0 → +1, 1 → ω1, 2 → ı1. */
  static unit(sign) {
    return UNITS[((sign % 3) + 3) % 3];
  }

  /** Evaluates an expression such as "ı4 + 2" or "(+3ı2) × ı1". */
  static parse(text, options = {}) {
    return calc(text, { ...options, model: "grid" }).value;
  }

  // ── arithmetic ──
  add(o) {
    o = Pleccative.from(o);
    return new Pleccative(this.a.add(o.a), this.b.add(o.b));
  }
  sub(o) {
    o = Pleccative.from(o);
    return new Pleccative(this.a.sub(o.a), this.b.sub(o.b));
  }
  neg() {
    return new Pleccative(this.a.neg(), this.b.neg());
  }
  mul(o) {
    o = Pleccative.from(o);
    // (a + bω)(c + dω) = ac + (ad + bc)ω + bdω²,   ω² = −1 − ω
    const { a, b } = this;
    const { a: c, b: d } = o;
    const bd = b.mul(d);
    return new Pleccative(a.mul(c).sub(bd), a.mul(d).add(b.mul(c)).sub(bd));
  }
  /** Complex conjugate: swaps the ω and ı legs. */
  conj() {
    return new Pleccative(this.a.sub(this.b), this.b.neg());
  }
  /** Norm = |z|² = a² − ab + b² (always a non-negative rational). */
  norm() {
    const { a, b } = this;
    return a.mul(a).sub(a.mul(b)).add(b.mul(b));
  }
  inv() {
    const N = this.norm();
    if (N.isZero()) throw new PleccativeError("Division by zero");
    const c = this.conj();
    return new Pleccative(c.a.div(N), c.b.div(N));
  }
  div(o) {
    return this.mul(Pleccative.from(o).inv());
  }
  /** Integer powers (negative powers divide). */
  pow(e) {
    let n = typeof e === "bigint" ? e : BigInt(e);
    if (n < 0n) {
      if (this.isZero()) throw new PleccativeError("Division by zero");
      return this.inv().pow(-n);
    }
    if (n > 100000n) throw new PleccativeError("Exponent too large");
    let result = Pleccative.ONE;
    let base = this;
    while (n > 0n) {
      if (n & 1n) result = result.mul(base);
      base = base.mul(base);
      n >>= 1n;
    }
    return result;
  }

  // ── geometry ──
  /** Real part as an exact fraction: a − b/2. */
  reExact() {
    return this.a.sub(this.b.mul(HALF));
  }
  /** Imaginary part divided by √3, exact: b/2. */
  imOverSqrt3() {
    return this.b.mul(HALF);
  }
  get re() {
    return this.a.toNumber() - this.b.toNumber() / 2;
  }
  get im() {
    return (this.b.toNumber() * SQRT3) / 2;
  }
  abs() {
    return Math.sqrt(this.norm().toNumber());
  }
  /** Angle from the positive leg, in radians (−π, π]. */
  arg() {
    return Math.atan2(this.im, this.re);
  }

  // ── predicates ──
  isZero() {
    return this.a.isZero() && this.b.isZero();
  }
  equals(o) {
    o = Pleccative.from(o);
    return this.a.equals(o.a) && this.b.equals(o.b);
  }
  /** True when the number sits on a cell of the hex grid (a, b are integers). */
  isInteger() {
    return this.a.isInteger() && this.b.isInteger();
  }
  /** True for ordinary (real) numbers: they live on the old number line. */
  isReal() {
    return this.b.isZero();
  }
  /** The six units: ±(+1), ±(ω1), ±(ı1). */
  isUnit() {
    return this.isInteger() && this.norm().equals(Fraction.ONE);
  }
  /** Is this a prime of the hex grid (an Eisenstein prime)? */
  isPrime() {
    if (!this.isInteger() || this.isZero() || this.isUnit()) return false;
    const a = this.a.n;
    const b = this.b.n;
    // On one of the six unit directions: an associate of an ordinary integer n.
    if (a === 0n || b === 0n || a === b) {
      const n = babs(a === 0n ? b : a);
      return n % 3n === 2n && isRationalPrime(n);
    }
    return isRationalPrime(this.norm().n);
  }

  /** Which leg the number lies on (0 = +, 1 = ω, 2 = ı), or null. */
  leg() {
    const parts = this.parts();
    return parts.length === 1 ? parts[0].sign : null;
  }

  // ── formatting ──
  /**
   * Three-sign coefficients [p, q, r] ≥ 0 with at least one zero, such that
   * z = p·(+1) + q·(ω1) + r·(ı1). Every number uses at most two adjacent signs.
   */
  signs() {
    let m = Fraction.ZERO;
    if (this.a.cmp(m) < 0) m = this.a;
    if (this.b.cmp(m) < 0) m = this.b;
    return [this.a.sub(m), this.b.sub(m), Fraction.ZERO.sub(m)];
  }

  /** Non-zero three-sign parts in order +, ω, ı:  [{ sign, value }]. */
  parts() {
    return this.signs()
      .map((value, sign) => ({ sign, value }))
      .filter((p) => !p.value.isZero());
  }

  /** Three-sign form, e.g. "+3ı2", "ω5", "0". Parses back to the same number. */
  toString() {
    const parts = this.parts();
    if (!parts.length) return "0";
    return parts.map((p) => SIGNS[p.sign] + p.value.toString()).join("");
  }

  /** "a + bω" form, e.g. "1 − 2ω". */
  toOmegaString() {
    return linear(this.a, this.b, "ω");
  }

  /** Exact complex form, e.g. "2 − √3·i". */
  toComplexString() {
    const re = this.reExact();
    const k = this.imOverSqrt3();
    if (k.isZero()) return fmtSigned(re, true);
    const coef = k.abs();
    const imag = (coef.equals(Fraction.ONE) ? "" : fmtFrac(coef)) + "√3·i";
    if (re.isZero()) return (k.sign() < 0 ? "−" : "") + imag;
    return `${fmtSigned(re, true)} ${k.sign() < 0 ? "−" : "+"} ${imag}`;
  }

  /** Ordinary-number form for real values ("−2", "7/4"), else null. */
  toRealString() {
    return this.isReal() ? fmtSigned(this.a, true) : null;
  }

  toJSON() {
    return this.toString();
  }
}

function fmtFrac(f) {
  return f.toString();
}

function fmtSigned(f, unicodeMinus) {
  const s = f.toString();
  return unicodeMinus ? s.replace("-", "−") : s;
}

function linear(a, b, sym) {
  if (b.isZero()) return fmtSigned(a, true);
  const bAbs = b.abs();
  const bTxt = (bAbs.equals(Fraction.ONE) ? "" : bAbs.toString()) + sym;
  if (a.isZero()) return (b.sign() < 0 ? "−" : "") + bTxt;
  return `${fmtSigned(a, true)} ${b.sign() < 0 ? "−" : "+"} ${bTxt}`;
}

const UNITS = Object.freeze([
  new Pleccative(1, 0), // +1
  new Pleccative(0, 1), // ω1
  new Pleccative(-1, -1), // ı1 = ω² = −1 − ω
]);

Pleccative.ZERO = new Pleccative(0, 0);
Pleccative.ONE = UNITS[0];
Pleccative.OMEGATIVE = UNITS[1];
Pleccative.PLECCATIVE = UNITS[2];

// ───────────────────────────── The meme version: three legs ─────────────────────────────

/** How the original meme drawing labels its three legs. */
export const MEME_SIGNS = Object.freeze(["+", "−", "ı"]);
export const MEME_SIGN_NAMES = Object.freeze(["positive", "negative", "pleccative"]);

/**
 * The meme read literally: numbers live only on three legs (positive up-right,
 * negative up-left, pleccative down) and any two different signs cancel, the
 * way + and − do (Michael Penn's "Guess #1"). It is commutative but not
 * associative: (+4 + −3) + ı2 = ı1, but +4 + (−3 + ı2) = +3.
 *
 * Signs multiply like turns (− × − = ı), so negating is turning to the next
 * leg: −(+3) = −3, −(−3) = ı3, −(ı3) = +3. Each still cancels its opposite.
 */
export class LegNumber {
  constructor(sign = 0, mag = 0) {
    const m = Fraction.from(mag);
    if (m.sign() < 0) throw new PleccativeError("Leg lengths are never negative");
    this.sign = m.isZero() ? 0 : ((sign % 3) + 3) % 3;
    this.mag = m;
    Object.freeze(this);
  }
  isZero() {
    return this.mag.isZero();
  }
  add(o) {
    if (this.isZero()) return o;
    if (o.isZero()) return this;
    if (this.sign === o.sign) return new LegNumber(this.sign, this.mag.add(o.mag));
    const c = this.mag.cmp(o.mag);
    if (c === 0) return LegNumber.ZERO;
    return c > 0 ? new LegNumber(this.sign, this.mag.sub(o.mag)) : new LegNumber(o.sign, o.mag.sub(this.mag));
  }
  neg() {
    return this.rotate(1);
  }
  sub(o) {
    return this.add(o.neg());
  }
  mul(o) {
    return new LegNumber(this.sign + o.sign, this.mag.mul(o.mag));
  }
  div(o) {
    if (o.isZero()) throw new PleccativeError("Division by zero");
    return new LegNumber(this.sign - o.sign + 3, this.mag.div(o.mag));
  }
  rotate(k) {
    return new LegNumber(this.sign + k, this.mag);
  }
  pow(n) {
    n = Number(n);
    if (n < 0) {
      if (this.isZero()) throw new PleccativeError("Division by zero");
      return new LegNumber(3 - this.sign, Fraction.ONE.div(this.mag)).pow(-n);
    }
    let mag = Fraction.ONE;
    for (let i = 0; i < n; i++) mag = mag.mul(this.mag);
    return new LegNumber(this.sign * n, mag);
  }
  equals(o) {
    return this.sign === o.sign && this.mag.equals(o.mag);
  }
  /** The same point on the hex grid (the negative leg is where ω points). */
  toPleccative() {
    const c = [0, 0, 0];
    c[this.sign] = this.mag;
    return Pleccative.fromSigns(...c);
  }
  parts() {
    return this.isZero() ? [] : [{ sign: this.sign, value: this.mag }];
  }
  toString() {
    return this.isZero() ? "0" : MEME_SIGNS[this.sign] + this.mag.toString();
  }
  toJSON() {
    return this.toString();
  }
}
LegNumber.ZERO = new LegNumber(0, 0);

// ───────────────────────────── Models ─────────────────────────────

function integerExponent(x, isReal, intValue) {
  if (!isReal) throw new PleccativeError("Exponents must be ordinary whole numbers, like 3 or −2");
  if (intValue === null) throw new PleccativeError("Exponents must be whole numbers");
  return exponentSize(intValue);
}

function exponentSize(n) {
  if (babs(n) > 4096n) throw new PleccativeError("Exponent too large (limit 4096)");
  return n;
}

// In the meme, −2 is a number on the negative leg, not "minus two": there are no negative exponents.
function legExponent(e) {
  const plusLeg = e.isZero() || e.sign === 0;
  if (!plusLeg || !e.mag.isInteger())
    throw new PleccativeError("The meme has no negative exponents: use a whole number on the + leg, like 3");
  return exponentSize(e.mag.n);
}

const gridExponent = (e) => integerExponent(e, e.isReal(), e.isReal() && e.a.isInteger() ? e.a.n : null);

/**
 * The two ways to read the meme. "grid" (the default) is pleccative numbers done
 * right: +1 + ω1 + ı1 = 0 and numbers fill a hex grid. "meme" is the three legs
 * as drawn, where any two different signs cancel.
 */
export const models = Object.freeze({
  grid: Object.freeze({
    id: "grid",
    signs: SIGNS,
    signNames: SIGN_NAMES,
    literal: (sign, value) => Pleccative.unit(sign).mul(new Pleccative(value)),
    exponent: gridExponent,
    toPlane: (x) => x,
    zero: Pleccative.ZERO,
  }),
  meme: Object.freeze({
    id: "meme",
    signs: MEME_SIGNS,
    signNames: MEME_SIGN_NAMES,
    literal: (sign, value) => new LegNumber(sign, value),
    exponent: legExponent,
    toPlane: (x) => x.toPleccative(),
    zero: LegNumber.ZERO,
  }),
});

function modelOf(model) {
  const M = typeof model === "string" ? models[model] : model;
  if (!M) throw new PleccativeError(`Unknown model "${model}". Use "grid" or "meme".`);
  return M;
}

// ───────────────────────────── Tokenizer ─────────────────────────────

const OMEG_CHARS = new Set(["ω", "Ω", "ꞷ"]);
const PLEC_CHARS = new Set(["|", "ı", "ǀ", "∣", "│"]);

function tokenize(src) {
  const tokens = [];
  let i = 0;
  const push = (type, start, end, value) => tokens.push({ type, start, end, value });
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      if (!m) throw new PleccativeError(`Unexpected "${ch}"`, { start: i, end: i + 1, kind: "syntax" });
      push("num", i, i + m[0].length, m[0]);
      i += m[0].length;
      continue;
    }
    if (OMEG_CHARS.has(ch)) {
      push("omeg", i, i + 1);
      i++;
      continue;
    }
    // lowercase "w" not followed by a letter is the omegative sign
    if (ch === "w" && !/[A-Za-z_]/.test(src[i + 1] ?? "")) {
      push("omeg", i, i + 1);
      i++;
      continue;
    }
    if (PLEC_CHARS.has(ch)) {
      push("plec", i, i + 1);
      i++;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      push("ident", i, i + m[0].length, m[0]);
      i += m[0].length;
      continue;
    }
    const ops = {
      "+": "plus",
      "-": "minus",
      "−": "minus",
      "–": "minus",
      "*": "times",
      "×": "times",
      "·": "times",
      "⋅": "times",
      "/": "div",
      "÷": "div",
      "^": "pow",
      "(": "lp",
      ")": "rp",
      "=": "eq",
    };
    if (ops[ch]) {
      push(ops[ch], i, i + 1);
      i++;
      continue;
    }
    throw new PleccativeError(`Unexpected "${ch}"`, { start: i, end: i + 1, kind: "syntax" });
  }
  push("eof", src.length, src.length);
  return tokens;
}

// ───────────────────────────── Parser ─────────────────────────────

/**
 * Parses one statement:  [name =] expression
 *
 * Grammar (lowest to highest precedence):
 *   expr    := term ( ("+" | "−") term | <ω/ı-signed term, read as "+"> )*
 *   term    := unary ( ("×" | "÷") unary | <implicit ×: "(" or a name> unary )*
 *   unary   := ("+" | "−") unary | (ω | ı) unary | power | (ω | ı) alone, meaning ω1 / ı1
 *   power   := primary ( "^" unary )?
 *   primary := number | (ω | ı) number | name | "(" expr ")"
 *
 * A sign glyph glued to a number ("ı4") is a single literal, so "ı4^2" = (ı4)².
 * Signed terms side by side add up, so "+3ı2" means +3 + ı2.
 */
export function parse(source) {
  const src = String(source ?? "");
  const tokens = tokenize(src);
  let pos = 0;
  const peek = (k = 0) => tokens[pos + k];
  const next = () => tokens[pos++];
  const err = (msg, tok = peek()) =>
    new PleccativeError(msg, { start: tok.start, end: Math.max(tok.end, tok.start + 1), kind: "syntax" });
  const expect = (type, msg) => {
    if (peek().type !== type) throw err(msg);
    return next();
  };

  function expr() {
    let left = term();
    for (;;) {
      const t = peek();
      if (t.type === "plus" || t.type === "minus") {
        next();
        const right = term();
        left = bin(t.type === "plus" ? "+" : "−", left, right);
      } else if (t.type === "omeg" || t.type === "plec") {
        const right = term();
        left = bin("+", left, right, true);
      } else return left;
    }
  }

  // A sign with no number after it means one of that sign: "2ω" = 2 × ω1, "1 + ω" = 1 + ω1.
  const ENDS = new Set(["eof", "plus", "minus", "times", "div", "rp"]);
  const bareSign = (t) => (t.type === "omeg" || t.type === "plec") && ENDS.has(peek(1).type);
  const unitLiteral = (t) => ({ type: "num", sign: t.type === "omeg" ? 1 : 2, value: Fraction.ONE, start: t.start, end: t.end });

  function term() {
    let left = unary();
    for (;;) {
      const t = peek();
      if (bareSign(t)) {
        next();
        left = bin("×", left, unitLiteral(t), true);
      } else if (t.type === "times" || t.type === "div") {
        next();
        const right = unary();
        left = bin(t.type === "times" ? "×" : "÷", left, right);
      } else if (t.type === "lp" || t.type === "ident") {
        const right = unary();
        left = bin("×", left, right, true);
      } else if (t.type === "num") {
        throw err("Missing an operator between two numbers");
      } else return left;
    }
  }

  function unary() {
    const t = peek();
    if (t.type === "plus" || t.type === "minus") {
      next();
      const arg = unary();
      return { type: "unary", op: t.type === "plus" ? "+" : "−", arg, start: t.start, end: arg.end };
    }
    if (bareSign(t)) {
      next();
      return unitLiteral(t);
    }
    if ((t.type === "omeg" || t.type === "plec") && peek(1).type !== "num") {
      next();
      if (peek().type === "eof") throw err(`"${t.type === "omeg" ? "ω" : "ı"}" needs a number after it`);
      const arg = unary();
      return { type: "unary", op: t.type === "omeg" ? "ω" : "ı", arg, start: t.start, end: arg.end };
    }
    return power();
  }

  function power() {
    const base = primary();
    if (peek().type === "pow") {
      next();
      const exp = unary();
      return bin("^", base, exp);
    }
    return base;
  }

  function primary() {
    const t = peek();
    if (t.type === "num") {
      next();
      return { type: "num", sign: 0, value: Fraction.parse(t.value), start: t.start, end: t.end };
    }
    if (t.type === "omeg" || t.type === "plec") {
      next();
      const n = next();
      return {
        type: "num",
        sign: t.type === "omeg" ? 1 : 2,
        value: Fraction.parse(n.value),
        start: t.start,
        end: n.end,
      };
    }
    if (t.type === "ident") {
      next();
      return { type: "var", name: t.value, start: t.start, end: t.end };
    }
    if (t.type === "lp") {
      next();
      if (peek().type === "rp") throw err("Empty parentheses");
      const inner = expr();
      const close = expect("rp", "Missing “)”");
      return { ...inner, start: t.start, end: close.end, paren: true };
    }
    if (t.type === "eof") throw err("Expression ends too early");
    if (t.type === "rp") throw err("Unexpected “)”");
    if (t.type === "eq") throw err("Only one “=” is allowed, right after a name");
    throw err(`Unexpected "${src.slice(t.start, t.end)}"`);
  }

  function bin(op, left, right, implicit = false) {
    return { type: "bin", op, left, right, implicit, start: left.start, end: right.end };
  }

  // statement
  let name = null;
  if (peek().type === "ident" && peek(1).type === "eq") {
    name = next().value;
    next();
  }
  if (peek().type === "eof") {
    if (name) throw err(`Give ${name} a value after “=”`);
    return { name: null, expr: null, source: src };
  }
  const e = expr();
  if (peek().type !== "eof") {
    const t = peek();
    if (t.type === "rp") throw err("Unexpected “)”");
    if (t.type === "eq") throw err("“=” must come right after a variable name, like z = ı4 + 2");
    throw err(`Unexpected "${src.slice(t.start, t.end)}"`);
  }
  return { name, expr: e, source: src };
}

// ───────────────────────────── Evaluator ─────────────────────────────

/**
 * Evaluates a parsed statement.
 *   model:  "grid" (default) or "meme" (the three legs as drawn)
 *   lookup: (name) => value of that variable, in the same model
 * Returns { name, value, steps } where each step records one operation for
 * visualising: { op, left, right, result, k?, n?, src, leftSrc, rightSrc, minor }.
 */
export function evaluate(statement, { model = "grid", lookup } = {}) {
  const M = modelOf(model);
  const meme = M.id === "meme";
  const src = statement.source ?? "";
  const text = (n) => src.slice(n.start, n.end).trim();
  const steps = [];
  if (!statement.expr) return { name: statement.name, value: null, steps };

  const wrap = (node, fn) => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof PleccativeError && e.start == null) {
        throw new PleccativeError(e.message, { start: node.start, end: node.end, kind: e.kind });
      }
      throw e;
    }
  };

  function ev(node) {
    switch (node.type) {
      case "num":
        return M.literal(node.sign, node.value);
      case "var": {
        if (!lookup) throw new PleccativeError(`Unknown variable “${node.name}”`, node);
        return wrap(node, () => lookup(node.name));
      }
      case "unary": {
        const x = ev(node.arg);
        if (node.op === "+") return x;
        if (node.op === "−") {
          const r = x.neg();
          // in the meme version, minus turns to the next leg
          const op = meme ? { op: "rotate", k: 1 } : { op: "neg" };
          steps.push({ ...op, left: x, result: r, src: text(node), leftSrc: text(node.arg), minor: isLiteral(node.arg) });
          return r;
        }
        const k = node.op === "ω" ? 1 : 2;
        const r = meme ? x.rotate(k) : x.mul(Pleccative.unit(k));
        steps.push({ op: "rotate", k, left: x, result: r, src: text(node), leftSrc: text(node.arg), minor: false });
        return r;
      }
      case "bin": {
        const x = ev(node.left);
        const y = ev(node.right);
        const base = { left: x, right: y, src: text(node), leftSrc: text(node.left), rightSrc: text(node.right), minor: false };
        switch (node.op) {
          case "+": {
            const r = x.add(y);
            steps.push({ ...base, op: "add", result: r, minor: node.implicit && isLiteral(node.left) && isLiteral(node.right) });
            return r;
          }
          case "−": {
            const r = x.sub(y);
            // the meme version has no walking backwards: subtracting is adding the next leg
            if (meme) steps.push({ ...base, op: "add", right: y.neg(), result: r });
            else steps.push({ ...base, op: "sub", result: r });
            return r;
          }
          case "×": {
            const r = x.mul(y);
            steps.push({ ...base, op: "mul", result: r });
            return r;
          }
          case "÷": {
            const r = wrap(node, () => x.div(y));
            steps.push({ ...base, op: "div", result: r });
            return r;
          }
          case "^": {
            const n = wrap(node.right, () => M.exponent(y));
            const r = wrap(node, () => x.pow(n));
            steps.push({ ...base, op: "pow", n: Number(n), result: r });
            return r;
          }
        }
      }
    }
    throw new PleccativeError("Unknown expression");
  }

  const value = ev(statement.expr);
  return { name: statement.name, value, steps };
}

/** A bare number such as 4, +4 or ı4 (written as a cell, not computed). */
function isLiteral(n) {
  return n.type === "num" || (n.type === "unary" && n.op === "+" && n.arg.type === "num");
}

/** Parse + evaluate in one call. */
export function calc(text, options = {}) {
  return evaluate(parse(text), options);
}

/**
 * For a sum of three or more terms, compares (a + b) + c with a + (b + c).
 * In the grid model they always agree; in the meme version they often don't.
 * Returns null unless the expression is such a sum.
 */
export function regroupings(source, { model = "grid", lookup } = {}) {
  const M = modelOf(model);
  const st = parse(source);
  if (!st.expr) return null;
  const terms = [];
  const collect = (n) => {
    if (n.type === "bin" && n.op === "+" && !n.paren) {
      collect(n.left);
      collect(n.right);
    } else terms.push(n);
  };
  collect(st.expr);
  if (terms.length < 3) return null;
  const vals = terms.map((term) => evaluate({ expr: term, source: st.source }, { model: M, lookup }).value);
  const txt = terms.map((term) => st.source.slice(term.start, term.end).trim());
  const left = vals.reduce((acc, v) => acc.add(v));
  const right = vals.reduceRight((acc, v) => v.add(acc));
  const leftText = txt.slice(1).reduce((acc, s) => `(${acc} + ${s})`, txt[0]);
  const rightText = txt.slice(0, -1).reduceRight((acc, s) => `(${s} + ${acc})`, txt[txt.length - 1]);
  const strip = (s) => s.slice(1, -1);
  return {
    left,
    right,
    leftText: strip(leftText),
    rightText: strip(rightText),
    same: M.toPlane(left).equals(M.toPlane(right)),
  };
}

// ───────────────────────────── Expression lists ─────────────────────────────

/** Names of the variables a parsed statement uses. */
export function variablesOf(statement) {
  const out = new Set();
  const walkNode = (n) => {
    if (!n) return;
    if (n.type === "var") out.add(n.name);
    walkNode(n.arg);
    walkNode(n.left);
    walkNode(n.right);
  };
  walkNode(statement?.expr ?? statement);
  return [...out];
}

function unknownVariable(name) {
  if (name === "i") return "“i” isn’t defined. The pleccative sign is ı (type |), and ω is typed w.";
  return `“${name}” isn’t defined yet. Give it a value in another line, like ${name} = ı4.`;
}

/**
 * Evaluates a list of formulas that can use each other's results, like the
 * rows of a graphing calculator. Order doesn't matter and cycles are reported.
 *
 *   entries: strings, or { source, name } objects. A formula can name itself
 *            ("z = ı4 + 2"); otherwise `name` (if given) is how others refer to it.
 *   model:   "grid" (default) or "meme".
 *
 * Returns one result per entry, in order:
 *   { index, source, name, statement, value, steps, error, uses }
 * where `error` is a PleccativeError (or null) and `uses` lists referenced names.
 */
export function evaluateList(entries, { model = "grid" } = {}) {
  const M = modelOf(model);
  const items = entries.map((entry, index) => {
    const { source = "", name = null } = typeof entry === "string" ? { source: entry } : entry ?? {};
    const item = { index, source: String(source), name, statement: null, value: null, steps: [], error: null, uses: [] };
    if (!item.source.trim()) return item;
    try {
      item.statement = parse(item.source);
    } catch (e) {
      item.error = e instanceof PleccativeError ? e : new PleccativeError(String(e?.message ?? e));
      return item;
    }
    if (item.statement.name) item.name = item.statement.name;
    item.uses = variablesOf(item.statement);
    return item;
  });

  const byName = new Map();
  for (const it of items) {
    if (!it.statement?.expr || it.error || !it.name) continue;
    if (byName.has(it.name)) it.error = new PleccativeError(`“${it.name}” is already defined in another line`);
    else byName.set(it.name, it);
  }

  const done = new Set();
  const visiting = new Set();
  const run = (it) => {
    if (done.has(it)) return it;
    if (visiting.has(it)) throw new PleccativeError(`Circular: ${it.name} depends on itself`);
    visiting.add(it);
    try {
      const res = evaluate(it.statement, {
        model: M,
        lookup: (n) => {
          const dep = byName.get(n);
          if (!dep) throw new PleccativeError(unknownVariable(n));
          run(dep);
          if (dep.error) {
            throw new PleccativeError(
              dep.error.message.startsWith("Circular") ? dep.error.message : `${n} has a problem (see its line)`,
            );
          }
          return dep.value;
        },
      });
      it.value = res.value;
      it.steps = res.steps;
    } catch (e) {
      it.error = e instanceof PleccativeError ? e : new PleccativeError(String(e?.message ?? e));
    }
    visiting.delete(it);
    done.add(it);
    return it;
  };
  for (const it of items) if (it.statement?.expr && !it.error) run(it);
  return items;
}

// ───────────────────────────── Geometry for drawing ─────────────────────────────

/**
 * The path taken when adding `delta` to `from`, as segments { from, to, sign }.
 *
 * Grid model: walk along each sign of `delta` in turn (ı4 + 2: four steps ı,
 * then two steps +). Meme version: walk back toward 0 to cancel, then out along
 * the other leg. Whole moves of up to `maxUnitSteps` are split into unit steps,
 * one per hex cell; longer or fractional moves are a single segment.
 */
export function walk(from, delta, { model = "grid", maxUnitSteps = 40 } = {}) {
  from = Pleccative.from(from);
  delta = Pleccative.from(delta);
  const segs = [];
  let p = from;
  const go = (unit, amount, sign) => {
    if (amount.isZero()) return;
    if (amount.isInteger() && amount.n <= BigInt(maxUnitSteps)) {
      for (let i = 0n; i < amount.n; i++) {
        const q = p.add(unit);
        segs.push({ from: p, to: q, sign });
        p = q;
      }
    } else {
      const q = p.add(unit.mul(new Pleccative(amount)));
      segs.push({ from: p, to: q, sign });
      p = q;
    }
  };

  if (modelOf(model).id === "meme") {
    if (delta.isZero()) return segs;
    const ds = delta.leg();
    if (ds === null || (!from.isZero() && from.leg() === null)) {
      throw new PleccativeError("In the meme version numbers live on the three legs only");
    }
    const dm = delta.parts()[0].value;
    if (from.isZero() || from.leg() === ds) {
      go(Pleccative.unit(ds), dm, ds);
      return segs;
    }
    const fm = from.parts()[0].value;
    go(Pleccative.unit(from.leg()).neg(), fm.cmp(dm) <= 0 ? fm : dm, ds);
    const rest = dm.sub(fm);
    if (rest.sign() > 0) go(Pleccative.unit(ds), rest, ds);
    return segs;
  }

  for (const part of delta.parts()) go(Pleccative.unit(part.sign), part.value, part.sign);
  return segs;
}

/**
 * Multiplying by `y` turns by `angle` radians (counter-clockwise positive) and
 * stretches by `scale`. Handy for animating products.
 */
export function turnOf(y) {
  y = Pleccative.from(y);
  return { angle: y.arg(), scale: y.abs(), norm: y.norm() };
}

/** Cartesian point of a number on the plane (+1 at (1, 0), ω1 at 120°). */
export function toPoint(z) {
  z = Pleccative.from(z);
  return { x: z.re, y: z.im };
}

export default Pleccative;
