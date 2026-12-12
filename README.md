# pleccative.js

**Exact arithmetic for pleccative numbers in JavaScript.** One file, zero dependencies. Works in browsers, Node 18+, Deno and Bun.

Pleccative numbers add a third sign to positive and negative. Taken seriously, the three signs are the cube roots of 1 and the number line becomes a hexagonal plane (mathematicians call it the Eisenstein integers). This library lets you compute with them, parse formulas, evaluate lists of formulas that refer to each other, and get the geometry you need to draw them.

```js
import { Pleccative } from "./pleccative.js";

Pleccative.parse("ı4 + 2").toString();        // "+2ı4"
Pleccative.parse("+1 + ω1 + ı1").isZero();    // true: the three signs cancel together
Pleccative.parse("ı1 × ı1").toString();       // "ω1"
Pleccative.parse("7 ÷ (+3ı2)").toString();    // "+3ω2"  (7 isn't prime here)
```

The [demo page](index.html) is a visual calculator built on this library: a list of formulas where every result becomes a variable, drawn as a hexagon on the number plane, with each step animated (adding is walking, multiplying is turning).

## The three signs

| Sign | Name | Written | Meaning |
| --- | --- | --- | --- |
| `+` | positive | `+1, +2, +3…` | the usual counting numbers |
| `ω` | omegative | `ω1, ω2, ω3…` | the meme's up-left leg, 120° from `+` |
| `ı` | pleccative | `ı1, ı2, ı3…` | the new leg, 240° from `+` |

The rule that makes everything work is `+1 + ω1 + ı1 = 0`. Two signs alone don't cancel, so the old `−1` isn't on any leg: it sits between two of them, at `ω1ı1`. That's why the up-left leg is renamed *omegative* rather than *negative*.

Every number is a walk along at most two neighbouring legs, and that's how it's printed: `+2ı4` means "2 steps along `+`, then 4 steps along `ı`". Printed numbers parse back to themselves.

Multiplying signs works like turning: `ı × ı = ω`, `ω × ω = ı`, `ω × ı = +`. Multiplying by `ı1` turns any number 120° clockwise; multiplying by `ω1` turns it 120° counter-clockwise.

Typing: `|` is accepted for `ı` and a lone `w` for `ω`, so `w2 + |3` works from any keyboard. `*` and `/` work for `×` and `÷`. The textbook `a + bω` form parses too: `1 − 2ω` is the same number as `+3ı2`.

## Install

The library is the single file [`src/pleccative.js`](src/pleccative.js). Copy it into your project, or import it straight from this repository. An npm package is planned.

```js
import { Pleccative, calc, evaluateList } from "./pleccative.js";
```

## API

### `Pleccative`

An immutable number `a + b·ω`, where `a` and `b` are exact fractions (BigInt-based, never rounded).

```js
const z = Pleccative.parse("+3ı2");   // from a formula
Pleccative.of(1, -2);                 // a + bω form: the same number
Pleccative.fromSigns(3, 0, 2);        // 3·(+1) + 0·(ω1) + 2·(ı1): the same number
Pleccative.ONE;  Pleccative.OMEGATIVE;  Pleccative.PLECCATIVE;  Pleccative.ZERO;
```

Arithmetic. Each method accepts a `Pleccative`, a JS number or bigint, or a formula string:

```js
z.add("ı1"); z.sub(2); z.mul("ω1"); z.div("+2ω1"); z.neg();
z.pow(3); z.pow(-1); z.inv(); z.conj();
```

Questions:

```js
z.isZero(); z.equals("1 − 2ω"); z.isInteger();  // isInteger: on a hex cell?
z.isReal();      // on the ordinary number line?
z.isUnit();      // one of the six units ±1, ±ω1, ±ı1
z.isPrime();     // a prime of the hex grid (Eisenstein prime)
z.leg();         // 0, 1 or 2 if it lies on the +, ω or ı leg, else null
```

Formatting and geometry:

```js
z.toString();          // "+3ı2"    three-sign form (round-trips through parse)
z.parts();             // [{ sign: 0, value: Fraction(3) }, { sign: 2, value: Fraction(2) }]
z.signs();             // [3, 0, 2] as Fractions
z.toOmegaString();     // "1 − 2ω"
z.toComplexString();   // "2 − √3·i"
z.toRealString();      // null (or e.g. "−2" for ordinary numbers)
z.norm();              // Fraction(7) = |z|²
z.abs(); z.arg();      // √7, angle in radians from the + leg
z.re; z.im;            // 2, −1.732…
```

### `calc(text, options)`

Parses and evaluates one formula. Returns `{ name, value, steps }`.

```js
calc("z = (+3ı2) × ı1").value.toString();   // "ω2ı3"
calc("a × ı1", { lookup: (name) => Pleccative.parse("ı4") }).value; // variables
```

Options:

- `model`: `"plane"` (default) or `"legs"`; see [Two models](#two-models).
- `lookup(name)`: returns the value of a variable.

Each entry in `steps` describes one operation, so you can explain or animate it: `{ op, left, right, result, src, leftSrc, rightSrc, minor }`. `op` is one of `add`, `sub`, `mul`, `div`, `pow`, `neg` or `rotate`. `minor` marks steps that only build a literal, like the `+` in `+3ı2`.

Grammar, from lowest to highest precedence: `+ −`, then `× ÷` (and implicit multiplication like `2a` or `2(…)`), then the unary signs `+ − ω ı`, then `^`. A sign glued to a number is a single literal, so `ı4^2` means `(ı4)²`. Signed terms side by side add up, so `+3ı2` means `+3 + ı2`.

Errors are `PleccativeError`s with `start`/`end` positions into the text and `kind` set to `"syntax"` or `"math"`.

### `evaluateList(entries, options)`

Evaluates a list of formulas that use each other's results, like the rows of a graphing calculator. Order doesn't matter. Duplicate names, unknown names and cycles come back as per-line errors, so one broken line doesn't stop the rest.

```js
const lines = evaluateList([
  { source: "a + b", name: "A" },   // `name` is used when a line doesn't name itself
  "a = ı4",
  "b = +2",
  { source: "A × ı1", name: "B" },
]);
lines.map((l) => l.value?.toString());   // ["+2ı4", "ı4", "+2", "ω4ı2"]
```

Each result is `{ index, source, name, statement, value, steps, error, uses }`, where `uses` lists the names the line refers to.

### Geometry for drawing

```js
walk(from, delta, { model, maxUnitSteps })  // segments [{ from, to, sign }] of the path from → from + delta
turnOf(y)                                   // { angle, scale, norm }: what multiplying by y does
toPoint(z)                                  // { x, y } with +1 at (1, 0) and ω1 at 120°
```

`walk(0, "ı4 + 2")` gives two unit steps along `+` and then four along `ı`, one per hex cell. That's the trail the demo lights up.

### Lower-level pieces

- `parse(text)` returns `{ name, expr, source }`, a syntax tree with source positions.
- `evaluate(statement, options)` evaluates a parsed statement.
- `variablesOf(statement)` lists the names a statement uses.
- `regroupings(text, options)` compares `(a + b) + c` with `a + (b + c)` for a sum.
- `Fraction`, `LegNumber`, `models`, `SIGNS`, `SIGN_NAMES`, `isRationalPrime`.

## Two models

There are two ways to read the meme, and the library implements both so you can compare them:

- **`"plane"` (default, done right).** `+1 + ω1 + ı1 = 0`. Numbers fill a hex plane. Addition is commutative and associative, every number has exactly one opposite, and multiplication distributes. This is the Eisenstein integers.
- **`"legs"` (naive).** Numbers live only on the three legs, and any two different signs cancel (`+1 + ı1 = 0`). It looks fine until you regroup:

  ```js
  calc("(+4 + ω3) + ı2", { model: "legs" }).value.toString(); // "ı1"
  calc("+4 + (ω3 + ı2)", { model: "legs" }).value.toString(); // "+3"
  ```

  Addition isn't associative, and `−` is undefined because every number has two opposites.

## The demo page

`index.html` with the files in [`demo/`](demo) is the visual calculator:

- **A guided tour.** Eight short stops, each one a few formulas the calculator plays for you: from the ordinary + / − line, turned into the three-sign Y, to walking, turning and where −1 went.
- **A formula list.** Every result is a variable with its own coloured hex chip. Click a chip, or its hexagon on the grid, to use it in the formula you're writing.
- **Live updates.** Rows react to each other. Number rows get a slider and a sign-turn button, so you can scrub a value and watch every hexagon that depends on it glide to its new place.
- **Show me.** Press Enter or **Show me** to animate a result: addition walks along the legs, multiplication turns and stretches, powers spiral.
- **Views and layers.** Zoom and pan freely, switch between the meme's Y view and the complex-plane view, and toggle the ordinary number line and the primes layer.

The demo has no build step. Serve the folder with any static server:

```sh
python3 -m http.server 5173
```

## Tests

```sh
node --test test/
```

`deno test test/` runs the same suite.

## Credits

The ideas come from the viral "third type of number" meme and two videos that worked it out properly: [pleccative numbers done right](https://www.youtube.com/watch?v=RP6hlKQOuzw) by TheGrayCuber and [what if there was a third sign?](https://www.youtube.com/watch?v=_kuGLIlUim4) by Michael Penn. The hex grid is inspired by [autographos.org](https://autographos.org).

## License

[MIT](LICENSE)
