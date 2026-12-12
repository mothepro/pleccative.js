// pleccative.js: the visual calculator.
// A Desmos-style list of formulas. Every result is a variable with its own hex chip,
// drawn on the hex grid; click a chip (or its cell) to use it in the next formula.

import { evaluateList, variablesOf, regroupings, models, Pleccative } from "../src/pleccative.js";
import { PlaneView } from "./plane.js";
import { esc, numHTML, signHTML, walkHTML, fmtNum, stretchHTML, setNotation, sym, signName } from "./format.js";
import { track } from "./analytics.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// The first result is green, like the hex glow; the rest stay clear of the leg colours.
const PALETTE = ["#16a34a", "#2563eb", "#c026d3", "#0e9488", "#e11d74", "#4b5563", "#4d7c0f", "#0284c7", "#9333ea", "#b45309"];
const AUTO_NAMES = "ABCDEFGHJKLMNPQRSTUVXYZ".split("");
const touch = matchMedia("(pointer: coarse)").matches;

const PRESETS = {
  start: { rows: ["a = ı4", "a + 2"] }, // "a + 2" becomes A
  signs: { rows: ["+3", "ω3", "ı3"], view: "y" },
  // the meme read literally: same three sums, different groupings, different answers
  meme: { model: "meme", rows: ["(+4 + −3) + ı2", "+4 + (−3 + ı2)"], view: "y" },
  walk: { rows: ["ı4 + 2"] },
  negative: { rows: ["−1", "ω1 + 1"], layers: { realLine: true } },
  turn: { rows: ["z = +3ı2", "z × ı1", "z × ω1", "z × ı1 × ı1"] },
  powers: { rows: ["ω1^3", "s = +1ω1", "s^6"] },
  sqrt: { rows: ["r = +1ω2", "r^2"] },
  primes: { rows: ["p = +3ı2", "q = +3ω2", "p × q"], layers: { primes: true } },
};

const state = {
  model: "grid", // or "meme"
  rows: [],
  activeId: null,
  nextId: 1,
  colorCursor: 0,
  stepIndex: -1,
};

const rowsEl = $("#rows");
const inspector = $("#inspector");
const captionEl = $("#caption");
const plane = new PlaneView($("#plane"));

plane.on("caption", (html) => {
  captionEl.innerHTML = html;
  captionEl.classList.add("show");
  if (tour.open) $("#tour-live").innerHTML = html;
});
plane.on("pick", ({ marker, z }) => {
  if (marker != null) collect(rowById(marker));
  else insertCell(z);
});

function layoutInsets() {
  const tb = $(".toolbar").getBoundingClientRect();
  const insets = { top: Math.min(tb.height + 16, 80), bottom: 64, left: 0 };
  const card = $("#tour");
  if (!card.hidden) {
    const r = card.getBoundingClientRect();
    const stage = $("#stage").getBoundingClientRect();
    // beside the card on wide stages, above it on narrow ones
    if (stage.width >= 720) insets.left = r.width + 24;
    else if (r.top < stage.bottom) insets.bottom = Math.max(insets.bottom, stage.bottom - r.top + 12);
  }
  plane.setInsets(insets);
}

// ───────────── rows ─────────────

function rowById(id) {
  return state.rows.find((r) => r.id === id);
}
const activeRow = () => rowById(state.activeId);

const ASSIGN = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/;

function usedNames() {
  const used = new Set();
  for (const r of state.rows) {
    if (r.auto) used.add(r.auto);
    const m = ASSIGN.exec(r.text);
    if (m) used.add(m[1]);
  }
  return used;
}

function nextAutoName() {
  const used = usedNames();
  for (let round = 1; ; round++) {
    for (const ch of AUTO_NAMES) {
      const name = round === 1 ? ch : ch + round;
      if (!used.has(name)) return name;
    }
  }
}

function createRow(text = "", { after = null, focus = false } = {}) {
  const row = {
    id: state.nextId++,
    text,
    // rows that name themselves ("z = …") don't use up a letter
    auto: ASSIGN.test(text) ? null : nextAutoName(),
    color: PALETTE[state.colorCursor++ % PALETTE.length],
  };
  const idx = after ? state.rows.indexOf(after) + 1 : state.rows.length;
  state.rows.splice(idx, 0, row);
  buildRowEl(row);
  const nextEl = state.rows[idx + 1]?.el ?? null;
  rowsEl.insertBefore(row.el, nextEl);
  if (focus) focusRow(row);
  return row;
}

function buildRowEl(row) {
  const li = document.createElement("li");
  li.className = "row";
  li.style.setProperty("--c", row.color);
  li.innerHTML = `
    <button type="button" class="chip" title="">${esc(row.auto ?? "")}</button>
    <div class="row-body">
      <input class="row-input" type="text" spellcheck="false" autocomplete="off" autocapitalize="off"
             enterkeyhint="go" placeholder="Type a formula…" />
      <div class="row-out"></div>
      <div class="row-ctl" hidden>
        <button type="button" class="turn" title="Turn the sign: + → ω → ı"></button>
        <input type="range" min="0" max="20" step="1" aria-label="Value" />
        <output></output>
      </div>
    </div>
    <button type="button" class="row-del" aria-label="Delete this formula" title="Delete">×</button>`;
  row.el = li;
  row.input = $(".row-input", li);
  row.chip = $(".chip", li);
  row.out = $(".row-out", li);
  row.ctl = $(".row-ctl", li);
  row.input.value = row.text;
  row.input.setAttribute("aria-label", `Formula ${row.auto ?? ""}`);

  row.input.addEventListener("input", () => {
    normalizeInput(row.input);
    row.text = row.input.value;
    changed();
  });
  row.input.addEventListener("focus", () => setActive(row));
  row.input.addEventListener("keydown", (e) => onRowKey(e, row));
  for (const el of [row.chip, $(".row-del", li), $(".turn", li)]) {
    el.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the caret where it is
  }
  row.chip.addEventListener("click", () => collect(row));
  $(".row-del", li).addEventListener("click", () => removeRow(row));
  $(".turn", li).addEventListener("click", () => turnLiteral(row));
  $("input[type=range]", li).addEventListener("input", (e) => slideLiteral(row, Number(e.target.value)));
  li.addEventListener("pointerdown", (e) => {
    if (e.target === li || e.target.classList.contains("row-out")) {
      setActive(row);
    }
  });
}

function focusRow(row, caretAtEnd = true) {
  if (!row) return;
  setActive(row);
  if (touch && document.activeElement !== row.input) return;
  row.input.focus({ preventScroll: false });
  if (caretAtEnd) {
    const n = row.input.value.length;
    row.input.setSelectionRange(n, n);
  }
}

function setActive(row) {
  if (state.activeId === row.id) return;
  state.activeId = row.id;
  state.stepIndex = -1;
  for (const r of state.rows) r.el.classList.toggle("active", r.id === row.id);
  renderInspector();
}

function removeRow(row) {
  const i = state.rows.indexOf(row);
  if (i < 0) return;
  state.rows.splice(i, 1);
  row.el.remove();
  if (!state.rows.length) createRow();
  const next = state.rows[Math.min(i, state.rows.length - 1)];
  state.activeId = null;
  setActive(next);
  changed();
}

function ensureTrailingRow() {
  const last = state.rows[state.rows.length - 1];
  if (!last || last.text.trim()) return createRow();
  return last;
}

function onRowKey(e, row) {
  const i = state.rows.indexOf(row);
  if (e.key === "Enter") {
    e.preventDefault();
    commit(row);
  } else if (e.key === "ArrowDown" && i < state.rows.length - 1) {
    e.preventDefault();
    focusRow(state.rows[i + 1]);
  } else if (e.key === "ArrowUp" && i > 0) {
    e.preventDefault();
    focusRow(state.rows[i - 1]);
  } else if (e.key === "Backspace" && !row.input.value && state.rows.length > 1) {
    e.preventDefault();
    const prev = state.rows[Math.max(0, i - 1)];
    removeRow(row);
    focusRow(prev === row ? state.rows[0] : prev);
  } else if (e.key === "Escape") {
    plane.cancel();
    captionEl.classList.remove("show");
  }
}

/** Typing shortcuts: | → ı, w → ω, * → ×, / → ÷, - → − */
function normalizeInput(input) {
  const v = input.value;
  const out = v
    .replace(/\|/g, "ı")
    .replace(/w(?![A-Za-z_])/g, (m, offset) => (/[A-Za-z0-9_]/.test(v[offset - 1] ?? "") && /[A-Za-z_]/.test(prevIdentStart(v, offset)) ? m : "ω"))
    .replace(/\*/g, "×")
    .replace(/\//g, "÷")
    .replace(/-/g, "−");
  if (out !== v) {
    const pos = input.selectionStart;
    input.value = out;
    input.setSelectionRange(pos, pos);
  }
}

// a "w" that ends an identifier such as "new" stays a letter
function prevIdentStart(v, offset) {
  let i = offset - 1;
  while (i >= 0 && /[A-Za-z0-9_]/.test(v[i])) i--;
  return v[i + 1] ?? "";
}

// ───────────── inserting & collecting ─────────────

function insertText(text, { row = activeRow() ?? ensureTrailingRow(), operand = false } = {}) {
  const inp = row.input;
  const focused = document.activeElement === inp;
  let start = inp.selectionStart ?? inp.value.length;
  let end = inp.selectionEnd ?? start;
  if (!focused && touch) start = end = inp.value.length;
  const before = inp.value.slice(0, start);
  const after = inp.value.slice(end);
  let ins = text;
  if (operand && /[0-9A-Za-z_)]\s*$/.test(before)) ins = ` × ${text}`;
  inp.value = before + ins + after;
  const caret = before.length + ins.length;
  inp.setSelectionRange(caret, caret);
  row.text = inp.value;
  setActive(row);
  if (!touch) inp.focus();
  changed();
}

/** Use a result as a variable in the formula you're writing. */
/** Does `row` use `target`, directly or through other rows? */
function dependsOn(row, target, seen = new Set()) {
  if (row === target) return true;
  if (seen.has(row)) return false;
  seen.add(row);
  for (const name of variablesOf(row.parsed)) {
    const r = state.byName?.get(name);
    if (r && dependsOn(r, target, seen)) return true;
  }
  return false;
}

function collect(src) {
  if (!src) return;
  let target = activeRow();
  // never write a loop: the new formula goes to a fresh row instead
  if (!target || dependsOn(src, target)) {
    const last = state.rows[state.rows.length - 1];
    target = last && !last.text.trim() && last !== src ? last : createRow();
  }
  insertText(src.name, { row: target, operand: true });
  src.chip.classList.remove("pulse");
  void src.chip.offsetWidth;
  src.chip.classList.add("pulse");
}

function insertCell(z) {
  let target = activeRow() ?? ensureTrailingRow();
  const text = z.toString();
  const empty = !target.input.value.trim();
  insertText(!empty && z.parts().length > 1 ? `(${text})` : text, { row: target, operand: true });
}

// ───────────── literal rows: slider + sign turn ─────────────

function literalOf(row) {
  let e = row.parsed?.expr;
  let plus = false;
  if (e?.type === "unary" && e.op === "+" && e.arg.type === "num") {
    e = e.arg;
    plus = true;
  } else if (state.model === "meme" && e?.type === "unary" && e.op === "−" && e.arg.type === "num" && e.arg.sign === 0) {
    // the meme writes its up-left leg as −3
    const v = e.arg.value;
    return v.isInteger() && v.n <= 999n ? { sign: 1, n: Number(v.n), plus: false } : null;
  }
  if (e?.type === "num" && e.value.isInteger() && e.value.n <= 999n) return { sign: e.sign, n: Number(e.value.n), plus };
  return null;
}

function writeLiteral(row, sign, n, plus) {
  const lhs = row.userName ? `${row.userName} = ` : "";
  const body = sign === 0 ? `${plus ? "+" : ""}${n}` : `${sym(sign)}${n}`;
  row.text = row.input.value = lhs + body;
  changed({ keepScene: false });
}

function slideLiteral(row, n) {
  const lit = literalOf(row);
  if (lit) writeLiteral(row, lit.sign, n, lit.plus);
}

function turnLiteral(row) {
  const lit = literalOf(row);
  if (lit) writeLiteral(row, (lit.sign + 1) % 3, lit.n, true);
}

// ───────────── evaluation ─────────────


// All the maths runs in the library: evaluateList resolves names, order and cycles.
function evaluateAll() {
  const M = models[state.model];
  for (const row of state.rows) if (!row.auto && !ASSIGN.test(row.text)) row.auto = nextAutoName();
  const results = evaluateList(
    state.rows.map((r) => ({ source: r.text, name: r.auto })),
    { model: state.model },
  );
  state.byName = new Map();
  state.rows.forEach((row, i) => {
    const r = results[i];
    Object.assign(row, {
      parsed: r.statement,
      name: r.name ?? "",
      userName: r.statement?.name ?? null,
      value: r.value,
      steps: r.steps,
      error: r.error,
      plane: r.value ? M.toPlane(r.value) : null, // where it sits on the grid
    });
    if (r.name && r.statement?.expr && !state.byName.has(r.name)) state.byName.set(r.name, row);
  });
}

function renderRows() {
  for (const row of state.rows) {
    row.chip.textContent = row.name;
    row.chip.title = row.value ? `Use ${row.name} in your formula` : row.name;
    row.el.classList.toggle("empty", !row.text.trim());
    row.el.classList.toggle("has-error", !!row.error);
    row.el.classList.toggle("has-value", !!row.value);
    row.input.setAttribute("aria-label", `Formula ${row.name}`);
    if (row.error) {
      row.out.innerHTML = `<span class="err">${esc(row.error.message)}</span>`;
    } else if (row.value) {
      const real = state.model === "grid" && row.plane.isReal() && row.plane.a.sign() < 0 ? `<span class="aside">= ${esc(row.plane.toRealString())}</span>` : "";
      row.out.innerHTML = `<span class="eq">=</span> ${numHTML(row.value)} ${real}`;
    } else row.out.innerHTML = "";

    const lit = !row.error && literalOf(row);
    row.ctl.hidden = !lit;
    if (lit) {
      const range = $("input[type=range]", row.ctl);
      range.max = String(Math.max(20, lit.n));
      range.value = String(lit.n);
      $(".turn", row.ctl).innerHTML = `↻ ${signHTML(lit.sign)}`;
      $(".turn", row.ctl).title = `${signName(lit.sign)}: click to turn the sign 120°`;
      $("output", row.ctl).innerHTML = `${signHTML(lit.sign)}${lit.n}`;
    }
  }
}

function renderMarkers() {
  plane.setMarkers(
    state.rows.filter((r) => r.plane && !r.error).map((r) => ({ id: r.id, name: r.name, color: r.color, z: r.plane })),
  );
}

let pending = 0;
function changed({ keepScene = false } = {}) {
  markExample(null);
  if (!keepScene) {
    plane.cancel();
    captionEl.classList.remove("show");
  }
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(refresh);
}

function refresh() {
  evaluateAll();
  renderRows();
  renderMarkers();
  renderInspector();
  const last = state.rows[state.rows.length - 1];
  if (last.text.trim()) createRow();
  saveHash();
}

// ───────────── inspector ─────────────

function visibleSteps(row) {
  const major = row.steps.filter((s) => !s.minor);
  return major;
}

function stepText(st) {
  const L = esc(st.leftSrc ?? "");
  const R = esc(st.rightSrc ?? "");
  switch (st.op) {
    case "add":
      return `${L} + ${R}`;
    case "sub":
      return `${L} − ${R}`;
    case "mul":
      return `${L} × ${R}`;
    case "div":
      return `${L} ÷ ${R}`;
    case "pow":
      return `${L}<sup>${esc(st.n)}</sup>`;
    case "neg":
      return `−(${L})`;
    case "rotate":
      return `${signHTML(st.k)}(${L})`;
  }
  return esc(st.src);
}

function renderInspector() {
  // An empty row keeps showing the result you just computed.
  let row = activeRow();
  if (row && (row.value || row.error)) state.shownId = row.id;
  else if (rowById(state.shownId)?.value) row = rowById(state.shownId);
  if (!row || (!row.value && !row.error)) {
    inspector.innerHTML = `<p class="insp-empty">Type a formula, press <kbd>Enter</kbd>, and watch it happen on the grid.</p>`;
    return;
  }
  if (row.error) {
    inspector.innerHTML = `<p class="insp-error">${esc(row.error.message)}</p>`;
    return;
  }
  const z = row.plane;
  const facts = [];
  facts.push(["Walk from 0", walkHTML(row.value)]);
  if (state.model === "grid") {
    facts.push(["a + bω", esc(z.toOmegaString())]);
    facts.push(["Complex", `${esc(z.toComplexString())}${z.isReal() ? "" : ` <span class="aside">≈ ${fmtNum(z.re)} ${z.im < 0 ? "−" : "+"} ${fmtNum(Math.abs(z.im))}i</span>`}`]);
  }
  const norm = z.norm();
  facts.push(["Size", z.isZero() ? "0" : `|${esc(row.name)}| = ${stretchHTML(norm).slice(1)} <span class="aside">norm ${esc(norm)}</span>`]);
  if (!z.isZero()) facts.push(["Direction", `${fmtNum((z.arg() * 180) / Math.PI, 1)}° from ${signHTML(0)}`]);

  const badges = [];
  const leg = z.leg();
  if (leg !== null) badges.push(`on the ${signHTML(leg, { name: true })} leg`);
  else if (!z.isZero() && z.isInteger()) badges.push("between two legs");
  if (!z.isInteger()) badges.push("between cells");
  if (state.model === "grid" && z.isReal() && !z.isZero()) badges.push(`ordinary number ${esc(z.toRealString())}`);
  if (z.isUnit()) badges.push("a unit (a sign)");
  if (state.model === "grid" && z.isPrime()) badges.push("pleccative prime");

  // The meme version's flaw, shown where it happens: regrouping a sum changes it.
  let regroup = "";
  if (state.model === "meme") {
    regroup = `<p class="meme-note">Meme version: numbers live on the three legs, and any two different signs cancel. <a href="guide.html#meme">What's different?</a></p>`;
    try {
      const src = row.text.replace(/^\s*[A-Za-z_][A-Za-z0-9_]*\s*=/, (m) => " ".repeat(m.length));
      const g = regroupings(src, { model: "meme", lookup: (n) => state.byName.get(n)?.value });
      if (g && !g.same) {
        regroup += `<div class="warn"><b>Grouping changes the answer.</b> ${esc(g.leftText)} = ${numHTML(g.left)}, but ${esc(g.rightText)} = ${numHTML(g.right)}. On the hex grid, both give the same.</div>`;
      }
    } catch {
      /* not a plain sum */
    }
  }

  const steps = visibleSteps(row);
  const stepsHTML = steps.length
    ? `<ol class="steps">${steps
        .map(
          (st, i) =>
            `<li><button type="button" data-step="${i}" class="${i === state.stepIndex ? "on" : ""}">${stepText(st)} = ${numHTML(st.result)}</button></li>`,
        )
        .join("")}</ol>`
    : "";

  inspector.innerHTML = `
    <div class="insp-head">
      <span class="mini-chip" style="--c:${row.color}">${esc(row.name)}</span>
      <span class="insp-val">${numHTML(row.value)}</span>
      <button type="button" class="replay" title="Show me how (Enter)">▶ Show me</button>
    </div>
    ${regroup}
    ${stepsHTML}
    ${badges.length ? `<p class="badges">${badges.map((b) => `<span>${b}</span>`).join("")}</p>` : ""}
    <details class="more" ${state.moreOpen ? "open" : ""}>
      <summary>More about ${esc(row.name)}</summary>
      <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    </details>`;
  $(".replay", inspector).addEventListener("click", () => playRow(row));
  $(".more", inspector).addEventListener("toggle", (e) => (state.moreOpen = e.target.open));
  $$("[data-step]", inspector).forEach((b) =>
    b.addEventListener("click", () => playRow(row, Number(b.dataset.step))),
  );
}

// ───────────── playing ─────────────

async function playRow(row, only = null) {
  if (!row?.plane || row.error) return;
  const M = models[state.model];
  const toP = (v) => (v == null ? null : M.toPlane(v));
  const steps = visibleSteps(row);
  const list = only != null ? [steps[only]] : steps;
  const hide = only == null;
  if (hide) plane.hideMarker(row.id);
  try {
    if (!list.length) {
      await plane.play({ op: "locate", result: row.plane, model: state.model });
      return;
    }
    for (let i = 0; i < list.length; i++) {
      const st = list[i];
      state.stepIndex = only ?? i;
      highlightStep();
      const ok = await plane.play({ ...st, left: toP(st.left), right: toP(st.right), result: toP(st.result), model: state.model });
      if (!ok) return;
      if (i < list.length - 1 && !(await plane.wait(450))) return;
    }
  } finally {
    if (hide) plane.showMarker(row.id);
  }
}

function highlightStep() {
  $$("[data-step]", inspector).forEach((b) => b.classList.toggle("on", Number(b.dataset.step) === state.stepIndex));
}

function commit(row) {
  cancelAnimationFrame(pending);
  refresh();
  if (row.error) {
    row.el.classList.remove("shake");
    void row.el.offsetWidth;
    row.el.classList.add("shake");
    return;
  }
  const i = state.rows.indexOf(row);
  let next = state.rows[i + 1];
  if (!next) next = createRow();
  if (row.value) playRow(row);
  focusRow(next);
}

// ───────────── keypad ─────────────

$("#keypad").addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) e.preventDefault();
});
$("#keypad").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const row = activeRow() ?? ensureTrailingRow();
  if (b.dataset.ins != null) {
    let t = b.dataset.ins;
    if (t.startsWith(" ") && /\s$/.test(row.input.value.slice(0, row.input.selectionStart ?? 0))) t = t.trimStart();
    insertText(t, { row });
  } else if (b.dataset.act === "back") {
    const inp = row.input;
    let s = inp.selectionStart ?? inp.value.length;
    const e2 = inp.selectionEnd ?? s;
    if (touch && document.activeElement !== inp) s = inp.value.length;
    const from = s === e2 ? Math.max(0, s - 1) : s;
    inp.value = inp.value.slice(0, from) + inp.value.slice(Math.max(e2, s));
    inp.setSelectionRange(from, from);
    row.text = inp.value;
    changed();
  } else if (b.dataset.act === "clear") {
    row.input.value = row.text = "";
    changed();
  } else if (b.dataset.act === "enter") {
    commit(row);
  }
});

// ───────────── grid or meme ─────────────

/** "grid": pleccative numbers done right. "meme": the three legs as drawn. */
function setModel(model, { silent = false } = {}) {
  model = model === "meme" ? "meme" : "grid";
  const was = state.model;
  state.model = model;
  const meme = model === "meme";
  plane.setModel(model);
  setNotation(model);
  document.body.dataset.model = model;
  $$("[data-model]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.model === model)));
  for (const layer of ["primes", "realLine"]) $(`[data-layer="${layer}"]`).disabled = meme;
  const key = $(".k-omg"); // the up-left leg: ω on the grid, − in the meme
  key.textContent = key.dataset.ins = meme ? "−" : "ω";
  key.title = meme ? "negative" : "omegative (or type w)";
  if (meme) {
    plane.setLayer("threeSigns", true);
    plane.legFade = 1;
  }
  if (!silent && was !== model) {
    changed();
    track("select_model", { model });
  }
}
$$("[data-model]").forEach((b) => b.addEventListener("click", () => setModel(b.dataset.model)));

/** The address's query, with ?model=meme while the meme version is on. */
// Settings ride in the query (?model=meme, ?view=line, ?primes); other parameters are kept.
function searchFor(model, { view, primes } = {}) {
  const q = new URLSearchParams(location.search);
  for (const k of ["model", "view", "primes"]) q.delete(k);
  if (model === "meme") q.set("model", "meme");
  if (view === "complex") q.set("view", "line");
  if (primes) q.set("primes", "");
  const s = q.toString().replace(/(^|&)primes=(?=&|$)/, "$1primes");
  return s ? `?${s}` : "";
}

// ───────────── toolbar ─────────────

function setView(view, opts) {
  plane.setOrientation(view, opts);
  $$("[data-view]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.view === view)));
}
$$("[data-view]").forEach((b) =>
  b.addEventListener("click", () => {
    setView(b.dataset.view, { duration: 900 });
    saveHash();
  }),
);

function setLayer(name, on) {
  plane.setLayer(name, on);
  $(`[data-layer="${name}"]`).setAttribute("aria-pressed", String(on));
}
$$("[data-layer]").forEach((b) =>
  b.addEventListener("click", () => {
    setLayer(b.dataset.layer, b.getAttribute("aria-pressed") !== "true");
    saveHash();
  }),
);

$$("[data-zoom]").forEach((b) =>
  b.addEventListener("click", () => {
    const z = b.dataset.zoom;
    if (z === "in") plane.zoomBy(1.4);
    else if (z === "out") plane.zoomBy(1 / 1.4);
    else if (z === "fit") plane.fitMarkers();
    else plane.home();
  }),
);

// The address bar always holds the formulas, so Share hands that link to the system share
// sheet. Where there is none (Firefox, for one), or inside an embedding frame (where the
// address isn't this page's own), the button stays hidden: the address bar is the link.
let framed = false;
try {
  framed = window.top !== window.self;
} catch {
  framed = true;
}
$("#share").closest(".tb-group").hidden = framed || typeof navigator.share !== "function";
$("#share").addEventListener("click", async () => {
  saveHash(true);
  const rows = state.rows.map((r) => r.text).filter((t) => t.trim());
  try {
    await navigator.share({ title: "pleccative.js", url: location.href });
    track("share", { method: "native", formulas: rows.length });
  } catch {} // closed without sharing
});

// ───────────── presets & sharing ─────────────

function loadRows(texts, { model = "grid", layers = {}, view } = {}, { turn = false } = {}) {
  plane.cancel();
  captionEl.classList.remove("show");
  for (const r of state.rows) r.el.remove();
  state.rows = [];
  state.activeId = null;
  state.colorCursor = 0;
  setModel(model, { silent: true });
  for (const t of texts) createRow(t);
  setLayer("primes", !!layers.primes);
  if (layers.realLine != null) setLayer("realLine", layers.realLine);
  plane.setLayer("threeSigns", layers.threeSigns ?? true);
  if (view) setView(view, { duration: turn ? 1500 : 0 });
  refresh();
  const lastFilled = [...state.rows].reverse().find((r) => r.value);
  if (lastFilled) setActive(lastFilled);
}

let sceneGen = 0;
/** Load a set of rows, fit them in view, then play the last one. */
function showScene(scene, { play = true, turn = false } = {}) {
  const gen = ++sceneGen;
  loadRows(scene.rows, scene, { turn });
  requestAnimationFrame(() => {
    layoutInsets();
    plane.fitMarkers();
    const row = activeRow();
    if (play && row) setTimeout(() => gen === sceneGen && playRow(row), 350);
  });
}

function loadPreset(name, opts) {
  if (!PRESETS[name]) return;
  showScene(PRESETS[name], opts);
  markExample(name);
}

function markExample(name) {
  $$(".ex").forEach((b) => b.setAttribute("aria-current", String(b.dataset.preset === name)));
}

$$("[data-preset]").forEach((b) =>
  b.addEventListener("click", () => {
    if (tour.open) closeTour({ restore: false });
    loadPreset(b.dataset.preset);
    track("select_example", { example: b.dataset.preset });
  }),
);

// The address bar spells out the formulas, one per ";":  #a=ı4;a+2
// Spaces are left out unless they sit between two names or numbers ("a b" is a × b),
// and come back around = + − × when a link is opened.
const WORDY = /[A-Za-z0-9_.]/;
function compactFormula(text) {
  const t = text.trim();
  let out = "";
  for (let i = 0; i < t.length; i++) {
    if (!/\s/.test(t[i])) {
      out += t[i];
      continue;
    }
    let j = i;
    while (/\s/.test(t[j] ?? "")) j++;
    if (WORDY.test(t[i - 1] ?? "") && WORDY.test(t[j] ?? "")) out += " ";
    i = j - 1;
  }
  return out.replace(/[%;#&\s"<>`]/g, (c) => encodeURIComponent(c));
}
const SPACED = new Set(["+", "-", "−", "–", "×", "*", "·", "⋅", "÷"]);
function spaceFormula(text) {
  let out = "";
  let prev = "";
  for (const ch of text) {
    if (ch === "=" || (SPACED.has(ch) && /[A-Za-z0-9_.)]/.test(prev))) out = `${out.trimEnd()} ${ch} `;
    else out += ch;
    if (ch !== " ") prev = ch;
  }
  return out.trim().replace(/ {2,}/g, " ");
}

let hashTimer = 0;
function saveHash(now = false) {
  clearTimeout(hashTimer);
  const write = () => {
    if (tour.open) return; // tour scenes aren't yours; the link comes back when it closes
    const rows = state.rows.map((r) => r.text).filter((t) => t.trim());
    const untouched =
      !plane.layers.primes && JSON.stringify(rows) === JSON.stringify(PRESETS.start.rows);
    let url = location.pathname;
    if (untouched || !rows.length) url += searchFor(state.model);
    else {
      let hash = rows.map(compactFormula).join(";");
      if (PRESETS[hash] || hash === "tour") hash += ";"; // a lone formula named like an example
      url += `${searchFor(state.model, { view: plane.orientation, primes: plane.layers.primes })}#${hash}`;
    }
    try {
      history.replaceState(null, "", url);
    } catch {}
  };
  if (now) write();
  else hashTimer = setTimeout(write, 500);
}

const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function loadHash() {
  const raw = location.hash.slice(1);
  if (!raw) return false;
  // a plain #name opens an example (the guide page links to these)
  const name = decode(raw);
  if (name !== "start" && PRESETS[name]) {
    loadPreset(name);
    return true;
  }
  if (name === "tour") {
    loadPreset("start", { play: false });
    requestAnimationFrame(() => openTour(0));
    return true;
  }
  const q = new URLSearchParams(location.search);
  let view = q.get("view") === "line" ? "complex" : "y";
  let primes = q.has("primes");
  let rows = null;
  try {
    // links made before: #v=complex&p=1&f=["a = ı4","a + 2"]
    const old = new URLSearchParams(raw);
    const list = JSON.parse(old.get("f") ?? "null");
    if (Array.isArray(list)) {
      rows = list.map(String);
      if (old.get("v") === "complex") view = "complex";
      if (old.get("p") === "1") primes = true;
    }
  } catch {}
  rows ??= raw.split(";").map(decode).map(spaceFormula).filter(Boolean);
  if (!rows.length) return false;
  loadRows(rows.slice(0, 60), { model: state.model, layers: { primes }, view });
  return true;
}

// ───────────── guided tour ─────────────
// Each stop loads a few rows into the calculator and plays the last one,
// so the explanation and the animation happen together.

const S = (k, text) => `<span class="sg sg-${k}">${text}</span>`;
const TOUR = [
  {
    title: "The numbers you know",
    text: `Ordinary numbers sit on one line: ${S(0, "+")} to the right, − to the left. Putting − in front turns a number halfway around.`,
    rows: ["a = +3", "−a"],
    view: "complex",
    layers: { realLine: true, threeSigns: false },
  },
  {
    title: "Now three signs",
    text: `Pleccative numbers have three: ${S(0, "+")} positive, ${S(1, "ω")} omegative and ${S(2, "ı")} pleccative, each a direction 120° apart. Turned this way, they make a Y.`,
    rows: ["+3", "ω3", "ı3"],
    view: "y",
  },
  {
    title: "One rule",
    text: `One of each sign adds up to nothing: ${S(0, "+1")} + ${S(1, "ω1")} + ${S(2, "ı1")} = 0. Three steps, and you're back where you started.`,
    rows: ["+1 + ω1 + ı1"],
  },
  {
    title: "Every hexagon is a number",
    text: `Two signs together leave the legs: ${S(2, "ı4")} + 2 lands on ${S(0, "+2")}${S(2, "ı4")}. Any number needs at most two signs.`,
    rows: ["ı4 + 2"],
  },
  {
    title: "Keep a result",
    text: `Every result gets a hexagon chip. Name it, or click the chip (or its hexagon on the grid) to use it in the next formula.`,
    rows: ["a = ı4 + 2", "a + ω3"],
    pulse: ".row .chip",
  },
  {
    title: "Multiplying turns",
    text: `× ${S(2, "ı1")} turns a number 120° clockwise and × ${S(1, "ω1")} turns it back. So signs multiply like turns: ${S(2, "ı1")} × ${S(2, "ı1")} = ${S(1, "ω1")}.`,
    rows: ["z = +3ı2", "z × ı1"],
  },
  {
    title: "Where did − go?",
    text: `The old number line is still here, dashed. Its minus side runs between two legs: −1 = ${S(1, "ω1")}${S(2, "ı1")}.`,
    rows: ["−1"],
    view: "y",
    layers: { realLine: true },
  },
  {
    title: "Your turn",
    text: `Type a formula on the left. The keypad has ${S(1, "ω")} and ${S(2, "ı")} (or type <kbd>w</kbd> and <kbd>|</kbd>). Drag to pan, scroll to zoom.`,
    rows: null, // back to what you had before the tour
  },
];

const tour = { open: false, i: 0, saved: null };
const tourEl = $("#tour");

function snapshot() {
  return {
    rows: state.rows.map((r) => r.text).filter((t) => t.trim()),
    model: state.model,
    view: plane.layers.threeSigns ? plane.orientation : "y", // mid-intro, the Y is where it's headed
    layers: { primes: plane.layers.primes, realLine: plane.layers.realLine },
  };
}

function openTour(i = 0) {
  if (!tour.open) {
    tour.saved = snapshot();
    track("tour_start");
  }
  tour.open = true;
  tourEl.hidden = false;
  document.body.classList.add("touring");
  $("#tour-dots").innerHTML = TOUR.map(() => "<i></i>").join("");
  goTour(i);
}

function goTour(i) {
  tour.i = Math.max(0, Math.min(TOUR.length - 1, i));
  const stop = TOUR[tour.i];
  const last = tour.i === TOUR.length - 1;
  $("#tour-count").textContent = `${tour.i + 1} / ${TOUR.length}`;
  $("#tour-title").textContent = stop.title;
  $("#tour-text").innerHTML = stop.text;
  $("#tour-live").innerHTML = "";
  $(".tour-back", tourEl).disabled = tour.i === 0;
  $(".tour-next", tourEl).textContent = last ? "Done" : "Next";
  $(".tour-replay", tourEl).hidden = !stop.rows;
  $$("#tour-dots i").forEach((d, k) => d.classList.toggle("on", k === tour.i));
  $$(".tour-pulse").forEach((el) => el.classList.remove("tour-pulse"));
  layoutInsets();
  if (stop.rows) showScene({ view: "y", ...stop }, { turn: true });
  else showScene(tour.saved ?? PRESETS.start, { play: false, turn: true });
  if (stop.pulse) requestAnimationFrame(() => $(stop.pulse)?.classList.add("tour-pulse"));
  $(".tour-next", tourEl).focus({ preventScroll: true });
}

function closeTour({ restore = true } = {}) {
  if (!tour.open) return;
  const onLastStop = tour.i === TOUR.length - 1;
  track(onLastStop ? "tour_complete" : "tour_close", { stop: tour.i + 1 });
  tour.open = false;
  tourEl.hidden = true;
  document.body.classList.remove("touring");
  $$(".tour-pulse").forEach((el) => el.classList.remove("tour-pulse"));
  try {
    localStorage.setItem("pleccative.toured", "1");
  } catch {}
  layoutInsets();
  if (restore && !onLastStop) showScene(tour.saved ?? PRESETS.start, { play: false, turn: true });
  else plane.fitMarkers();
}

tourEl.addEventListener("click", (e) => {
  const act = e.target.closest("[data-tour]")?.dataset.tour;
  if (act === "next") tour.i === TOUR.length - 1 ? closeTour() : goTour(tour.i + 1);
  else if (act === "back") goTour(tour.i - 1);
  else if (act === "close") closeTour();
  else if (act === "replay") {
    const row = activeRow();
    if (row) playRow(row);
  }
});
document.addEventListener("keydown", (e) => {
  if (!tour.open || e.target.closest?.("input, textarea, canvas")) return;
  if (e.key === "Escape") closeTour();
  else if (e.key === "ArrowRight") goTour(tour.i + 1);
  else if (e.key === "ArrowLeft") goTour(tour.i - 1);
});
$$("#tour-open, [data-open-tour]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.preventDefault();
    $("#calculator").scrollIntoView({ behavior: "smooth", block: "start" });
    openTour(0);
  }),
);

// ───────────── phone menu ─────────────
// The examples always live in the menu. On phones the version switch and the view
// toggles move in too, so the grid keeps only zoom and Share. The same buttons move,
// listeners and all.

const narrow = matchMedia("(max-width: 860px)");
const menu = $("#menu");
const menuBtn = $("#menu-btn");

function placeControls() {
  for (const home of $$("[data-slot]")) {
    const part = $(`[data-part="${home.dataset.slot}"]`);
    const target = narrow.matches ? $(`[data-menu-slot="${home.dataset.slot}"]`) : home;
    if (part && target && part.parentElement !== target) target.append(part);
  }
  if (!narrow.matches) setMenu(false);
}

function setMenu(open) {
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
}

menuBtn.addEventListener("click", () => setMenu(menu.hidden));
// picking something closes the menu; flipping a view toggle leaves it open
menu.addEventListener("click", (e) => {
  if (e.target.closest("[data-preset], [data-model], [data-open-tour], a")) setMenu(false);
});
document.addEventListener("click", (e) => {
  if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) setMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) {
    setMenu(false);
    menuBtn.focus();
  }
});
narrow.addEventListener("change", placeControls);
placeControls();

// ───────────── boot ─────────────

layoutInsets();
new ResizeObserver(layoutInsets).observe($("#stage"));
if (new URLSearchParams(location.search).get("model") === "meme") setModel("meme", { silent: true });
const shared = loadHash();
let toured = false;
try {
  toured = localStorage.getItem("pleccative.toured") === "1";
} catch {}
if (!shared && state.model === "meme") {
  // a link to the meme version: show the Y as drawn, no intro
  showScene({ ...PRESETS.start, model: "meme", view: "y" }, { play: false });
} else if (!shared) {
  // Open on the familiar + / − line, then turn it into the three-sign Y.
  loadPreset("start", { play: false });
  setView("complex", { immediate: true });
  plane.setLayer("threeSigns", false);
  plane.legFade = 0;
  if (toured)
    setTimeout(() => {
      setView("y", { duration: 1600 });
      plane.setLayer("threeSigns", true);
      plane.fitMarkers();
    }, 900);
  else setTimeout(() => openTour(0), 600); // first visit: the tour does the turning
}
requestAnimationFrame(() => plane.fitMarkers({ immediate: true }));

// Expose for tinkering in the console.
Object.assign(window, { Pleccative, plane });
