import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Pleccative as P,
  Fraction,
  calc,
  parse,
  PleccativeError,
} from "../src/pleccative.js";

const s = (text, opts) => calc(text, opts).value.toString();

test("the three unit signs cancel together", () => {
  assert.equal(s("+1 + ω1 + ı1"), "0");
  assert.ok(P.parse("+1 + ω1 + ı1").isZero());
});

test("but two signs alone do not cancel", () => {
  assert.equal(s("+1 + ω1"), "+1ω1");
  assert.equal(s("-1"), "ω1ı1"); // the old negative one sits between the ω and ı legs
  assert.equal(s("ω1 + ı1"), "ω1ı1");
  assert.ok(P.parse("ω1 + ı1").equals(P.of(-1)));
});

test("every cell is a walk along at most two adjacent legs", () => {
  assert.equal(s("ı4 + 2"), "+2ı4");
  assert.equal(s("+3ı2"), "+3ı2");
  assert.equal(s("ω2 + 5 + ı1"), "+4ω1");
  for (let a = -6; a <= 6; a++) {
    for (let b = -6; b <= 6; b++) {
      const z = P.of(a, b);
      const zeros = z.signs().filter((c) => c.isZero()).length;
      assert.ok(zeros >= 1, `${z} should use at most two signs`);
      assert.ok(P.parse(z.toString()).equals(z), `${z} should round-trip`);
    }
  }
});

test("multiplication table of the signs", () => {
  assert.equal(s("ı1 × ı1"), "ω1");
  assert.equal(s("ω1 × ω1"), "ı1");
  assert.equal(s("ω1 × ı1"), "+1");
  assert.equal(s("ω1^3"), "+1");
  assert.equal(s("ı1^3"), "+1");
  assert.equal(s("ωı5"), "+5");
});

test("multiplying by ı1 turns by −120°", () => {
  const z = P.parse("+3ı2");
  const t = z.mul(P.PLECCATIVE);
  const turn = (t.arg() - z.arg() + 2 * Math.PI) % (2 * Math.PI);
  assert.ok(Math.abs(turn - (4 * Math.PI) / 3) < 1e-12);
  assert.equal(t.norm().toString(), z.norm().toString());
});

test("√−3 lives in the hex grid", () => {
  assert.equal(s("(+1ω2)^2"), "ω3ı3");
  assert.ok(P.parse("(+1ω2)^2").equals(P.of(-3)));
});

test("7 is not prime here, but 2 and 5 are", () => {
  assert.equal(s("(+3ı2) × (+3ω2)"), "+7");
  assert.equal(s("7 ÷ (+3ı2)"), "+3ω2");
  assert.equal(P.of(7).isPrime(), false);
  assert.equal(P.of(2).isPrime(), true);
  assert.equal(P.of(5).isPrime(), true);
  assert.equal(P.of(3).isPrime(), false);
  assert.equal(P.parse("+3ı2").isPrime(), true);
  assert.equal(P.parse("+2ı1").isPrime(), true); // 1 − ω, norm 3
  assert.equal(P.parse("+1ı1").isUnit(), true); // 1 + ω² = −ω
  assert.equal(P.parse("ω2").isPrime(), true);
  assert.equal(P.ONE.isPrime(), false);
});

test("exact fractions and division", () => {
  assert.equal(s("1 ÷ 2"), "+1/2");
  assert.equal(s("ı1 ÷ ω1"), "ω1");
  assert.equal(s("2.5 + ı0.5"), "+5/2ı1/2");
  const z = P.parse("(+3ı2) ÷ (+2ω1)");
  assert.ok(z.mul(P.parse("+2ω1")).equals(P.parse("+3ı2")));
  assert.throws(() => calc("1 ÷ 0"), PleccativeError);
});

test("powers, including negative ones", () => {
  assert.equal(s("(+1ω1)^6"), "+1");
  assert.equal(s("2^-2"), "+1/4");
  assert.equal(s("ı1^-1"), "ω1");
  assert.throws(() => calc("2^ı1"), /whole numbers/);
});

test("formats", () => {
  const z = P.parse("+3ı2");
  assert.equal(z.toOmegaString(), "1 − 2ω");
  assert.equal(z.toComplexString(), "2 − √3·i");
  assert.equal(P.of(-2).toRealString(), "−2");
  assert.equal(z.toRealString(), null);
  assert.equal(P.parse("ı1 − ω1").toComplexString(), "−√3·i");
});

test("variables and assignment", () => {
  const scope = { a: P.parse("ı4"), b: P.of(2) };
  const lookup = (n) => {
    if (!(n in scope)) throw new PleccativeError(`Unknown variable “${n}”`);
    return scope[n];
  };
  const r = calc("z = a + b", { lookup });
  assert.equal(r.name, "z");
  assert.equal(r.value.toString(), "+2ı4");
  assert.equal(calc("2a", { lookup }).value.toString(), "ı8");
  assert.equal(calc("aı1", { lookup }).value.toString(), "ı5"); // juxtaposed sign adds
  assert.equal(calc("ıb", { lookup }).value.toString(), "ı2");
  assert.throws(() => calc("q + 1", { lookup }), /Unknown variable/);
});

test("w and | are typing shortcuts for ω and ı", () => {
  assert.equal(s("w2 + |3"), s("ω2 + ı3"));
  assert.equal(s("|4^2"), "ω16");
});

test("syntax errors carry a position", () => {
  try {
    calc("2 + (3");
    assert.fail("should throw");
  } catch (e) {
    assert.ok(e instanceof PleccativeError);
    assert.equal(e.kind, "syntax");
    assert.equal(typeof e.start, "number");
  }
  assert.throws(() => parse("2 3"), /operator/);
  assert.equal(parse("").expr, null);
});

test("steps describe each operation", () => {
  const { steps } = calc("(+3ı2) × ı1 + 1");
  assert.deepEqual(
    steps.map((st) => st.op),
    ["add", "mul", "add"],
  );
  assert.equal(steps[1].src, "(+3ı2) × ı1");
  assert.equal(steps[0].minor, true); // "+3ı2" is just a literal cell
});

test("addition regroups freely, and every number has one opposite", () => {
  assert.equal(s("(+4 + ω3) + ı2"), s("+4 + (ω3 + ı2)"));
  assert.equal(s("(+4 + ω3) + ı2"), "+2ω1");
  const z = P.parse("+3ı2");
  assert.ok(z.add(z.neg()).isZero());
});

test("fractions", () => {
  assert.equal(Fraction.parse("0.25").toString(), "1/4");
  assert.equal(Fraction.parse("7/14").toString(), "1/2");
  assert.equal(Fraction.from(1e21).toString(), "1000000000000000000000");
  assert.equal(new Fraction(10n ** 400n, 3n * 10n ** 399n).toNumber().toFixed(6), "3.333333");
});

test("expression lists: rows can use each other in any order", async () => {
  const { evaluateList } = await import("../src/pleccative.js");
  const out = evaluateList([
    { source: "a + b", name: "A" },
    "a = ı4",
    "b = +2",
    { source: "A × ı1", name: "B" },
    { source: "", name: "C" },
  ]);
  assert.deepEqual(
    out.map((r) => [r.name, r.value?.toString() ?? null, r.error?.message ?? null]),
    [
      ["A", "+2ı4", null],
      ["a", "ı4", null],
      ["b", "+2", null],
      ["B", "ω4ı2", null],
      ["C", null, null],
    ],
  );
  assert.deepEqual(out[0].uses, ["a", "b"]);
});

test("expression lists: cycles, duplicates and unknown names are errors", async () => {
  const { evaluateList } = await import("../src/pleccative.js");
  const out = evaluateList(["x = y + 1", "y = x × ı1", "x = 3", "z = q", "w2 + i"]);
  assert.match(out[0].error.message, /Circular/);
  assert.match(out[1].error.message, /Circular/);
  assert.match(out[2].error.message, /already defined/);
  assert.match(out[3].error.message, /isn’t defined/);
  assert.match(out[4].error.message, /pleccative sign is ı/);
});

test("walk: the path the demo draws", async () => {
  const { walk } = await import("../src/pleccative.js");
  const plane = walk(0, P.parse("ı4 + 2"));
  assert.deepEqual(plane.map((s) => s.sign), [0, 0, 2, 2, 2, 2]);
  assert.equal(plane.at(-1).to.toString(), "+2ı4");
  assert.equal(walk(0, P.parse("100"), { maxUnitSteps: 40 }).length, 1);
});

test("a + bω form parses and round-trips", () => {
  assert.ok(P.parse("1 − 2ω").equals(P.of(1, -2)));
  assert.equal(s("ω"), "ω1");
  assert.equal(s("1 + ω"), "+1ω1");
  assert.equal(s("2ω × ı"), "+2");
  assert.equal(s("2ω3"), "+2ω3"); // a sign followed by a number is still a literal
  for (const [a, b] of [[1, -2], [0, 1], [-3, 0], [5, 5], ["1/2", "-3/2"], [0, "-7/3"]]) {
    const z = P.of(a, b);
    assert.ok(P.parse(z.toOmegaString()).equals(z), z.toOmegaString());
  }
});

test("meme version: three legs, and any two different signs cancel", async () => {
  const { LegNumber, regroupings, walk, evaluateList } = await import("../src/pleccative.js");
  const m = (text) => s(text, { model: "meme" });
  assert.equal(m("−3"), "−3"); // on the negative leg, where the meme draws it
  assert.equal(m("+4 + −3"), "+1");
  assert.equal(m("ı2 + −5"), "−3");
  assert.equal(m("ω3"), "−3"); // ω names the same leg
  // regrouping changes the answer: why the meme reading breaks
  assert.equal(m("(+4 + −3) + ı2"), "ı1");
  assert.equal(m("+4 + (−3 + ı2)"), "+3");
  const g = regroupings("+4 + −3 + ı2", { model: "meme" });
  assert.equal(g.same, false);
  assert.equal(regroupings("+4 + ω3 + ı2").same, true); // the grid never minds
  // minus turns to the next leg, and still cancels
  for (const leg of [0, 1, 2]) {
    const x = new LegNumber(leg, 3);
    assert.ok(x.add(x.neg()).isZero(), x.toString());
  }
  // the walk goes back toward 0 to cancel, then out along the other leg
  const path = walk(P.from("ω3"), P.from("ı5"), { model: "meme" }).map((seg) => seg.to.toString());
  assert.deepEqual(path, ["ω2", "ω1", "0", "ı1", "ı2"]);
  const rows = evaluateList(["a = −3", "a + ı5"], { model: "meme" });
  assert.deepEqual(rows.map((r) => r.value.toString()), ["−3", "ı2"]);
  assert.throws(() => calc("1", { model: "nope" }), PleccativeError);
  // no negative exponents in the meme: −2 is a number on the negative leg
  assert.equal(calc("(−2)^3", { model: "meme" }).value.toString(), "+8"); // signs multiply: three turns

  assert.throws(() => calc("2^−1", { model: "meme" }), /no negative exponents/);
  assert.equal(calc("2^−1").value.toRealString(), "1/2"); // on the grid, −1 is an ordinary number
});
