"use strict";

const DHMath = (() => {
  function gcd(a, b) {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b) [a, b] = [b, a % b];
    return a;
  }

  // Every field element is (u + vω)/d in lowest terms, with d positive.
  function element(u, v = 0n, d = 1n) {
    if (!d) throw new RangeError("A denominator must be nonzero.");
    if (d < 0n) return element(-u, -v, -d);
    const g = gcd(gcd(u, v), d);
    return { u: u / g, v: v / g, d: d / g };
  }

  function fraction(n, d) {
    const r = element(n, 0n, d);
    return { n: r.u, d: r.d };
  }

  function parseFraction(input) {
    const s = input.trim().replaceAll("−", "-");
    const pair = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(s);
    if (pair) return fraction(BigInt(pair[1]), BigInt(pair[2]));
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) {
      throw new RangeError("Enter an integer, fraction, or decimal in each box.");
    }
    const [whole, decimals = ""] = s.replace(/^[+-]/, "").split(".");
    const sign = s.startsWith("-") ? -1n : 1n;
    return fraction(sign * BigInt(whole + decimals), 10n ** BigInt(decimals.length));
  }

  function fromFractions(u, v) {
    const d = u.d / gcd(u.d, v.d) * v.d;
    return element(u.n * (d / u.d), v.n * (d / v.d), d);
  }

  function parseCoordinates(u, v) {
    return fromFractions(parseFraction(u), parseFraction(v));
  }

  function equal(a, b) {
    return a.u === b.u && a.v === b.v && a.d === b.d;
  }

  // The fixed Minkowski covers use consecutive inert products through
  // these bounds. The first five rings use only the unit disks.
  const rings = new Map([
    [-1n, 1n], [-2n, 1n], [-3n, 1n], [-7n, 1n], [-11n, 1n],
    [-19n, 2n], [-43n, 3n], [-67n, 4n], [-163n, 7n],
  ]);

  function fieldFor(m) {
    if (!rings.has(m)) throw new RangeError("Choose one of the nine imaginary quadratic PIDs.");
    const half = (m % 4n + 4n) % 4n === 1n;
    const limit = rings.get(m);
    const rows = Array.from({ length: Number(limit) + 1 }, (_, p) =>
      Array.from({ length: p }, (_, r) => gcd(BigInt(r), BigInt(p)) === 1n));
    return {
      m, limit, rows, trace: half ? 1n : 0n, norm: half ? (1n - m) / 4n : -m,
      shift: half ? 0.5 : 0, height: Math.sqrt(Number(-m)) / (half ? 2 : 1),
    };
  }

  // Classical division uses the same lattice but only its unit disks.
  function coverFor(field, algorithm) {
    // A game may have handed us its unit-only view of a larger cover.
    if (algorithm !== "euclidean" && field.limit !== rings.get(field.m)) return fieldFor(field.m);
    return algorithm === "euclidean" && field.limit > 1n
      ? { ...field, limit: 1n, rows: field.rows.slice(0, 2) } : field;
  }

  function defaultSeed({ m }) {
    switch (m) {
      case -19n: return element(-2n, 3n, 6n);
      case -43n: return element(-2n, 4n, 9n);
      case -67n: return element(2n, 5n, 13n);
      case -163n: return element(-4n, 3n, 10n);
      default: return element(-2n, 1n, 5n);
    }
  }

  function subtract(a, b) {
    return element(a.u * b.d - b.u * a.d, a.v * b.d - b.v * a.d, a.d * b.d);
  }

  function multiply(f, a, b) {
    const vv = a.v * b.v;
    return element(a.u * b.u - f.norm * vv,
      a.u * b.v + a.v * b.u + f.trace * vv, a.d * b.d);
  }

  function normNumerator(f, a) {
    return a.u * a.u + f.trace * a.u * a.v + f.norm * a.v * a.v;
  }

  function divide(f, a, b) {
    const norm = normNumerator(f, b);
    const inverse = element((b.u + f.trace * b.v) * b.d, -b.v * b.d, norm);
    return multiply(f, a, inverse);
  }

  function diskPosition(f, z) {
    const diff = normNumerator(f, z) - z.d * z.d;
    return diff < 0n ? "inside" : diff === 0n ? "boundary" : "outside";
  }

  function floorRatio(n, d) {
    return n < 0n ? -((-n + d - 1n) / d) : n / d;
  }

  function isCenter(f, z) {
    // On these filtered rows the represented denominator is already reduced.
    return z.d <= f.limit && gcd(z.v, z.d) === 1n;
  }

  function position(f, z, c) {
    return diskPosition(f, subtract(element(c.u, c.v), multiply(f, element(c.d), z)));
  }

  // Enumerate exactly the open disks containing z. Scaling by p makes
  // the radius one. Four rows suffice even for ω = (1 + √−3)/2.
  function choices(f, z) {
    const list = [];
    for (let p = 1n; p <= f.limit; p++) {
      const row = floorRatio(p * z.v, z.d);
      for (let v = row - 1n; v <= row + 2n; v++) {
        if (gcd(v, p) !== 1n) continue;
        const y = z.d * v - p * z.v;
        const left = floorRatio(2n * p * z.u - f.trace * y, 2n * z.d);
        for (let u = left; u <= left + 1n; u++) {
          const x = z.d * u - p * z.u;
          const norm = normNumerator(f, { u: x, v: y });
          if (norm < z.d * z.d) list.push({ center: element(u, v, p), norm });
        }
      }
    }
    list.sort((a, b) => a.norm < b.norm ? -1 : a.norm > b.norm ? 1 : 0);
    return list.map(item => item.center);
  }

  function bezout(f, c) {
    const p = c.d, q = element(c.u, c.v);
    if (p === 1n) return { q, p, s: element(0n), t: element(1n) };
    // The primes dividing p are inert and gcd(v,p)=1, so N(q) is
    // invertible modulo p. Take s to be the conjugate of q/N(q) mod p.
    // Signed remainders keep s small for the Bianchi map.
    const nq = normNumerator(f, q);
    let inv = 1n;
    while (inv < p && (inv * nq) % p !== 1n) inv++;
    if (inv === p) throw new Error("This center has no Bézout coefficients.");
    const v = (inv * q.v) % p;
    const s = element((inv * q.u) % p + f.trace * v, -v);
    const sq = multiply(f, s, q);
    const t = element((1n - sq.u) / p, -sq.v / p);
    return { q, p, s, t };
  }

  // Keep actual pairs for history. Reducing a/b at each step would
  // silently change the ideal and the norm sequence.
  function division(f, a, b, center, algorithm = "bianchi") {
    const p = center.d, q = element(center.u, center.v);
    let nextA = b, endCenter = element(0n), s, t;
    if (algorithm === "euclidean") {
      if (p !== 1n) throw new RangeError("Euclidean quotients must be quadratic integers.");
    } else if (algorithm === "bianchi") {
      ({ s, t } = bezout(f, center));
      const sa = multiply(f, s, a), tb = multiply(f, t, b);
      nextA = element(sa.u + tb.u, sa.v + tb.v);
      endCenter = element(-s.u, -s.v, p);
    } else if (algorithm !== "dh") throw new RangeError("Unknown division algorithm.");
    const nextB = subtract(multiply(f, q, b), multiply(f, element(p), a));
    const norm = normNumerator(f, nextB);
    return { a, b, center, q, p, s, t, nextA, nextB, norm,
      startNorm: normNumerator(f, b), endCenter,
      after: norm ? divide(f, nextA, nextB) : null };
  }

  // Index of the Z-span of a, ωa, b, ωb in the integral basis. The
  // 2×2 minors reduce to the two norms and two mixed determinants.
  function idealIndex(f, a, b) {
    const cross = (x, y) => x.u * y.v - x.v * y.u;
    return gcd(gcd(normNumerator(f, a), normNumerator(f, b)),
      gcd(cross(a, b), cross(a, multiply(f, element(0n, 1n), b))));
  }

  // Compute a generator independently of the displayed algorithm. Use
  // the full PID cover even when the Euclidean comparison gets stuck.
  function generator(field, a, b) {
    const f = fieldFor(field.m);
    while (b.u || b.v) {
      const z = divide(f,a,b);
      const center = isCenter(f,z) ? z : choices(f,z)[0];
      const step = division(f,a,b,center,"bianchi");
      a = step.nextA;
      b = step.nextB;
    }
    // Choose a consistent associate among ±1 and the extra units of
    // the Gaussian and Eisenstein rings. In particular show (1) for R.
    let best = a;
    const unit = f.m === -1n || f.m === -3n ? element(0n,1n) : element(-1n);
    const order = f.m === -1n ? 4 : f.m === -3n ? 6 : 2;
    for (let i=1; i<order; i++) {
      a = multiply(f,a,unit);
      if (a.u > best.u || (a.u === best.u && a.v > best.v)) best = a;
    }
    return best;
  }

  class Game {
    constructor(field, seed, algorithm = "bianchi", pair = null) {
      this.field = coverFor(field, algorithm);
      this.algorithm = algorithm;
      this.bound = pair?.bound ?? 0;
      this.built = pair?.built ?? null;
      this.a = pair?.a ?? element(seed.u, seed.v);
      this.b = pair?.b ?? element(seed.d);
      this.seed = pair ? divide(field, this.a, this.b) : seed;
      this.generators = new WeakMap();
      this.idealNorm = idealIndex(field, this.a, this.b);
      this.moves = [];
      this.refresh();
    }

    principal(a,b) {
      // A non-DH step is unimodular, so reuse the starting generator.
      if (this.algorithm !== "dh") { a = this.a; b = this.b; }
      const cached = this.generators.get(b);
      if (cached?.a === a) return cached.value;
      const value = generator(this.field,a,b);
      this.generators.set(b,{a,value});
      return value;
    }

    refresh() {
      const last = this.moves.at(-1);
      this.point = last?.after ?? this.seed;
      this.currentA = last?.nextA ?? this.a;
      this.currentB = last?.nextB ?? this.b;
      this.final = isCenter(this.field, this.point)
        ? division(this.field, this.currentA, this.currentB, this.point, this.algorithm) : null;
      this.available = this.final ? [] : choices(this.field, this.point);
    }

    play(center, restricted = true) {
      if (!isCenter(this.field, center)) throw new Error("Choose a center in the displayed cover.");
      if (equal(this.point, center)) throw new Error("The division is exact here. There is no inversion at the center.");
      const move = division(this.field, this.currentA, this.currentB, center, this.algorithm);
      if (restricted && this.final) throw new Error("This run is complete.");
      if (restricted && move.norm >= move.startNorm) {
        throw new Error(move.norm === move.startNorm
          ? "The point is on this circle. Choose a disk containing it strictly inside."
          : "The point lies outside this disk. Choose one containing it.");
      }
      move.before = this.point;
      this.moves.push(move);
      this.refresh();
      return move;
    }

    undo() {
      this.moves.pop();
      this.refresh();
    }
  }

  // The cover is invariant under translations by R_m. Translating the
  // input and the center together gives the same image up to translation
  // (a different Bézout lift only adds a lattice vector). Negation and
  // conjugation also preserve distances and the filtered rows.
  function key(f, z) {
    const d = z.d;
    const mod = x => ((x % d) + d) % d;
    const x = mod(z.u), y = mod(z.v), v = mod(-y), u = mod(x + f.trace * y);
    const a = y < v ? y : v;
    const b = y === a ? x : mod(-x), c = y === a ? mod(-u) : u;
    return d + ":" + a + ":" + (b < c ? b : c);
  }

  // Compare both coordinates exactly, squaring the imaginary one to
  // avoid rounding at a square boundary in the complex plane.
  function insideWindow(f,z,bound) {
    const scale = 1n + f.trace, edge = BigInt(bound)*z.d*scale;
    const real = scale*z.u + f.trace*z.v;
    return real >= -edge && real <= edge && -f.m*z.v*z.v <= edge*edge;
  }

  // Breadth-first search counts inversions only. The last, exact division
  // has cost zero. Yield periodically so long custom seeds remain cancellable.
  function* shortest(f, seed, suffixLength = 0, algorithm = "bianchi", trace = false, bound = 0, maxDepth = Infinity) {
    f = coverFor(f, algorithm);
    if (isCenter(f, seed)) return trace ? { distance: 0, hint: null, path: [] } : { distance: 0, hint: null };
    // Translates can have different continuations in a fixed window.
    const stateKey = z => bound ? [z.u,z.v,z.d].join("/") : key(f,z);
    const seen = new Set([stateKey(seed)]);
    let queue = [{ z: seed, hint: null }], depth = 0, work = 0;
    while (queue.length && depth < maxDepth) {
      depth++;
      const next = [];
      for (const node of queue) {
        const { z, hint } = node;
        for (const center of choices(f, z)) {
          const { after } = division(f, element(z.u, z.v), element(z.d), center, algorithm);
          if (bound && !insideWindow(f,after,bound)) continue;
          const first = hint ?? center;
          if (isCenter(f, after)) {
            const result = { distance: depth, hint: first };
            // Every suffix of a shortest route is shortest from its own
            // start. Only the challenge generator needs the parent links.
            if (suffixLength && depth >= suffixLength) {
              let start = node;
              for (let i = 1; i < suffixLength; i++) start = start.parent;
              result.suffix = start.z;
            }
            if (trace) {
              const path = [center];
              for (let at = node; at.parent; at = at.parent) path.push(at.center);
              result.path = path.reverse();
            }
            return result;
          }
          const id = stateKey(after);
          if (!seen.has(id)) {
            seen.add(id);
            // Preserve the actual lift for replay. Only the visited key
            // identifies lattice translates, reflections and conjugates.
            next.push({ z: after, center, hint: first, parent: suffixLength || trace ? node : null });
          }
        }
        if (++work % 64 === 0) yield;
      }
      queue = next;
    }
    if (bound || algorithm === "euclidean") return null;
    throw new Error("No route through this cover.");
  }

  // Keep the opening point close to the origin without changing its
  // distance. Whole lattice translations preserve the filtered cover.
  function inPeriod(z) {
    const { u, v, d } = z;
    return element(u - d * floorRatio(2n * u + d, 2n * d), v - d * floorRatio(v, d), d);
  }

  const maxChallenge = 50;

  function* challenge(f, length, previous, random = Math.random, algorithm = "bianchi", bound = 0) {
    if (!Number.isInteger(length) || length < 1 || length > maxChallenge) {
      throw new RangeError("Enter a whole number from 1 to " + maxChallenge + ".");
    }
    f = coverFor(f, algorithm);
    // In a ring with gaps most random fractions have no Euclidean route.
    // Build backwards with z = q - 1/z′, then certify the true minimum.
    if (algorithm === "euclidean" && rings.get(f.m) > 1n) {
      if (bound === 2 && length > 1)
        throw new Error("Try ±3 or larger for a multi-step Euclidean challenge in this ring.");
      const one = element(1n);
      const pick = complex => {
        const sign = random() < .5 ? -1n : 1n;
        if (complex && (!bound || f.height <= bound) && random() < .55)
          return element(BigInt(Math.floor(random()*3)-1),sign);
        return element(sign * (bound && bound <= 3 ? 2n : 2n + BigInt(Math.floor(random()*2))));
      };
      for (let attempt=0; attempt<64; attempt++) {
        yield;
        let z = pick(attempt < 48);
        for (let i=1; i<length; i++) {
          let q = pick(attempt < 48);
          if (!q.v && !z.v && q.u*z.u > 0n) q = element(-q.u);
          z = subtract(q,divide(f,one,z));
        }
        const seed = subtract(element(BigInt(Math.floor(random()*3)-1)),divide(f,one,z));
        if (previous && equal(seed,previous)) continue;
        if ((yield* shortest(f,seed,0,algorithm))?.distance === length) return seed;
      }
      throw new Error("No matching Euclidean route found. Try a larger window or fewer inversions.");
    }
    // Random long DH searches can branch very widely. Work backwards
    // near half-unit centers with a unique reducing choice instead. Test
    // uniqueness at each step, then certify the resulting seed by BFS.
    if (algorithm === "dh" && f.limit > 1n && length > 12) {
      const center = () => {
        const v = 5n + 2n * BigInt(Math.floor(3 * random()));
        return element(-v / 2n - BigInt(random() < .5), v, 2n);
      };
      for (let attempt = 0; attempt < 12; attempt++) {
        yield;
        let z = center();
        for (let i = 0; i < length; i++) {
          const c = center();
          z = subtract(c, divide(f, element(1n, 0n, 2n), z));
          const options = choices(f,z);
          if (options.length !== 1 || !equal(options[0], c) || isCenter(f,z)) break;
          if (i === length-1) {
            const seed = inPeriod(z);
            if (previous && equal(seed, inPeriod(previous))) break;
            if ((yield* shortest(f,seed,0,algorithm)).distance === length) return seed;
          }
        }
      }
    }
    // Begin with small denominators, then widen the search if the
    // candidates are too easy. Draw all bits even beyond Number precision.
    const draw = bits => {
      let n = 0n;
      for (let i = 0; i < bits; i += 32) {
        n = (n << 32n) + BigInt(Math.floor(random() * 2 ** 32));
      }
      return n % (1n << BigInt(bits));
    };
    let bits = Math.max(2, Math.floor(1.2 * length));
    const old = previous && inPeriod(previous);
    let candidate = null;
    for (let attempt = 0; attempt < 64; attempt++) {
      yield;
      const d = (1n << BigInt(bits)) + draw(bits);
      const z = element(draw(bits + 1) % d, 1n + draw(bits + 1) % (d - 1n), d);
      const result = yield* shortest(f, z, length, algorithm);
      if (!result) continue;
      if (result.distance < length) {
        if (candidate && attempt >= 5) return candidate;
        bits = Math.min(2 * length + 8, bits + Math.max(1, length - result.distance));
        continue;
      }
      const seed = inPeriod(result.suffix);
      bits = Math.max(2, bits - (result.distance - length));
      if (old && equal(seed, old)) continue;
      // Prefer puzzles with a choice to make on the very first turn.
      if (attempt < 5 && (seed.v === 0n || choices(f, seed).length < 2)) continue;
      // Direct hits usually have shorter, easier-to-read coordinates.
      if (!candidate || seed.d < candidate.d) candidate = seed;
      if (length > 12 || result.distance === length || attempt >= 5) return candidate;
    }
    if (candidate) return candidate;
    throw new Error("Could not find a fresh seed. Try generating again.");
  }

  function* windowChallenge(f,length,previous,target,algorithms,bound,random=Math.random) {
    if (!bound) return yield* challenge(f,length,previous,random,target);
    for (let i=0; i<160; i++) {
      const seed = yield* challenge(f,length,previous,random,target,bound);
      if (!insideWindow(f,seed,bound)) continue;
      let fits = true;
      for (const alg of algorithms) {
        const run = yield* solution(new Game(f,seed,alg),"shortest",bound);
        if (!run.fits) { fits = false; break; }
      }
      if (fits) return seed;
    }
    throw new Error("No matching seed found. Try a larger window or fewer inversions.");
  }

  // The last center q/p supplies the terminal pair (q,p). Apply the
  // adjugate at each earlier center. For DH the determinant p scales the
  // resulting pair, so keep the integer entries instead of dividing by p.
  function buildSeed(field, algorithm, centers) {
    const f = coverFor(field,algorithm);
    if (!centers.length) throw new Error("Choose a center for the exact division.");
    for (const [i,c] of centers.entries()) {
      if (!isCenter(f,c)) throw new Error("Center " + (i+1) + " is unavailable for this algorithm.");
    }
    const last = centers.at(-1);
    let a = element(last.u,last.v), b = element(last.d);
    const backwards = [{a,b,center:last,point:last}];
    for (let i=centers.length-2; i>=0; i--) {
      const c = centers[i], q = element(c.u,c.v);
      const {s,t} = algorithm === "bianchi" ? bezout(f,c) : {s:element(0n),t:element(1n)};
      const prevA = subtract(multiply(f,q,a),multiply(f,t,b));
      const prevB = subtract(multiply(f,element(c.d),a),multiply(f,element(-s.u,-s.v),b));
      if (!prevB.u && !prevB.v) throw new Error("Step " + (i+1) + " would require division by zero. Change a center or extend the list.");
      a = prevA;
      b = prevB;
      backwards.push({a,b,center:c,s,t,point:divide(f,a,b)});
    }
    const pair = {a,b,built:{algorithm,centers:centers.slice()}};
    const run = new Game(f,null,algorithm,pair);
    for (let i=0; i<centers.length-1; i++) {
      if (run.final) throw new Error("The path reaches a center before step " + (i+1) + ". Change the order or add another center.");
      if (position(f,run.point,centers[i]) !== "inside")
        throw new Error("Disk " + (i+1) + " does not strictly contain the point. Change a center or extend the list.");
      run.play(centers[i]);
    }
    if (!run.final || !equal(run.point,last)) throw new Error("The path does not end at the chosen center.");
    return {...pair,seed:run.seed,backwards};
  }

  function* solution(game, strategy = "shortest", bound = game.bound) {
    const run = new Game(game.field, game.seed, game.algorithm, game);
    if (strategy === "built" && game.built?.algorithm === game.algorithm) {
      for (const center of game.built.centers.slice(0,-1)) run.play(center);
    } else if (strategy === "shortest" || strategy === "built") {
      let result = yield* shortest(run.field, run.seed, 0, run.algorithm, true);
      if (result && bound) {
        // Keep the global minimum. Search all equally short in-window paths.
        const alternative = yield* shortest(run.field,run.seed,0,run.algorithm,true,bound,result.distance);
        if (alternative) result = alternative;
      }
      if (result) {
        for (const center of result.path) run.play(center);
      } else {
      // Exhaustion proves only that there is no strictly reducing route.
      // Display an actual path to a dead end, without an invented exact step.
        run.noReducingRoute = true;
      }
    }
    if (strategy === "paper" && run.algorithm !== "euclidean") run.play(element(0n, 1n, 2n));
    while (!run.final && run.available.length) {
      run.play(run.available[0]);
      if (run.moves.length % 64 === 0) yield;
    }
    run.fits = !bound || (insideWindow(run.field,run.seed,bound) &&
      run.moves.every(m => insideWindow(run.field,m.after,bound)));
    return run;
  }

  // Convert only for plotting or an explicitly approximate readout. Even when
  // both integers overflow binary64 their quotient can be near the origin.
  function toNumber(n, d) {
    const top = Number(n), bottom = Number(d);
    if (Number.isFinite(top) && Number.isFinite(bottom)) return top / bottom;
    if (!n) return 0;
    const numerator = (n < 0n ? -n : n).toString(), denominator = d.toString();
    const leading = s => Number(s.slice(0, 16)) / 10 ** (Math.min(16, s.length) - 1);
    const magnitude = leading(numerator) / leading(denominator);
    return (n < 0n ? -1 : 1) * Number(magnitude + "e" + (numerator.length - denominator.length));
  }

  function cartesian(f, z) {
    return {
      x: toNumber(2n * z.u + f.trace * z.v, 2n * z.d),
      y: z.v === 0n ? 0 : toNumber(z.v, z.d) * f.height,
    };
  }

  function coefficientAt(value, scale) {
    // Favor a simple fraction when it is indistinguishable at this zoom.
    for (const d of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]) {
      const n = Math.round(value * d);
      if (Math.abs(value - n / d) * scale <= 0.4) return fraction(BigInt(n), BigInt(d));
    }
    const digits = Math.min(16, Math.max(0, Math.ceil(Math.log10(scale * 2))));
    return parseFraction(value.toFixed(digits));
  }

  function seedAt(f, x, y, scale) {
    const v = y / f.height;
    return fromFractions(coefficientAt(x - f.shift * v, scale),
      coefficientAt(v, scale * Math.hypot(f.shift, f.height)));
  }

  function fractionText(n, d) {
    const r = fraction(n, d);
    return String(r.n) + (r.d === 1n ? "" : "/" + r.d);
  }

  function format(z, f, mode) {
    const cart = mode === "cartesian";
    const real = cart ? fraction(2n * z.u + f.trace * z.v, 2n * z.d) : fraction(z.u, z.d);
    const imag = fraction(z.v, z.d * (cart ? 1n + f.trace : 1n));
    const text = real.n ? fractionText(real.n, real.d).replace("-", "−") : "";
    if (!imag.n) return text || "0";
    const unit = cart ? (f.m === -1n ? "i" : "i√" + (-f.m)) : "ω";
    const n = imag.n < 0n ? -imag.n : imag.n;
    const term = (n === 1n ? "" : String(n)) + unit + (imag.d === 1n ? "" : "/" + imag.d);
    if (!text) return (imag.n < 0n ? "−" : "") + term;
    return text + (imag.n < 0n ? " − " : " + ") + term;
  }

  function approximate(f, z) {
    const { x, y } = cartesian(f, z);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return "";
    const fmt = n => (Math.abs(n) >= 1e7 || (n !== 0 && Math.abs(n) < 0.0001)
      ? n.toExponential(3) : n.toFixed(4)).replaceAll("-", "−");
    return "≈ " + fmt(x) + (y < 0 ? " − " : " + ") + fmt(Math.abs(y)) + "i";
  }

  function divisionText(f, move, mode) {
    const fmt = z => format(z, f, mode);
    const group = s => s.startsWith("−") || s.includes(" + ") || s.includes(" − ") ? "(" + s + ")" : s;
    const left = move.p === 1n ? fmt(move.a) : move.p + " · " + group(fmt(move.a));
    return left + " = " + group(fmt(move.q)) + " · " + group(fmt(move.b)) +
      (move.norm ? " − " + group(fmt(move.nextB)) : "");
  }

  const sub = index => String(index).replace(/\d/g, d => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
  return { element, parseFraction, parseCoordinates, equal, fieldFor, defaultSeed, subtract,
    multiply, divide, normNumerator, position, isCenter, choices, division, shortest,
    Game, generator, idealIndex, buildSeed, solution, insideWindow, windowChallenge, challenge, maxChallenge, cartesian, seedAt, fractionText, format, approximate, divisionText, sub };
})();

if (typeof module !== "undefined" && module.exports) module.exports = DHMath;
