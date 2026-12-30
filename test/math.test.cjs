"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const M = require("../math.js");
const { fieldFor, element: e, equal, multiply, subtract, choices, isCenter, Game } = M;
const rings = [-1n, -2n, -3n, -7n, -11n, -19n, -43n, -67n, -163n];
const halfOmega = e(0n, 1n, 2n);
const plus = (a, b) => e(a.u + b.u, a.v + b.v);
const start = f => new Game(f, M.defaultSeed(f));
function solve(f, z) {
  return finish(M.shortest(f, z));
}

test("Nine rings and the Minkowski covers, including composite layers", () => {
  assert.deepEqual(rings.map(m => fieldFor(m).limit), [1n,1n,1n,1n,1n,2n,3n,4n,7n]);
  assert.throws(() => fieldFor(-5n));
  const f = fieldFor(-163n);
  assert.ok(isCenter(f, e(-3n, -5n, 6n)));
  assert.ok(!isCenter(f, e(1n, -2n, 6n)));
  assert.ok(!isCenter(f, e(1n, 0n, 2n)));
  assert.ok(!isCenter(f, e(1n, 1n, 8n)));
  assert.ok(!isCenter(fieldFor(-1n), halfOmega));
});

test("The two original Bianchi routes keep the original pairs and end with generator 1", () => {
  for (const m of [-19n, -43n]) {
    const g = start(fieldFor(m)), small = m === -19n;
    const one = g.play(halfOmega);
    assert.deepEqual(one.nextA, small ? e(1n,2n) : e(-3n,2n));
    assert.deepEqual(one.nextB, small ? e(4n) : e(4n,1n));
    assert.deepEqual(one.endCenter, e(-1n,1n,2n));
    assert.deepEqual(one.after, small ? e(1n,2n,4n) : e(7n,11n,31n));
    const two = g.play(e(1n, 1n, small ? 2n : 3n));
    assert.deepEqual(two.nextA, e(0n,1n));
    assert.deepEqual(two.nextB, e(2n));
    assert.deepEqual(g.point, halfOmega);
    assert.equal(g.moves.length, 2);
    assert.deepEqual([one.startNorm, one.norm, two.norm, g.final.norm],
      small ? [36n,16n,4n,0n] : [81n,31n,4n,0n]);
    assert.deepEqual(g.final.nextA, e(1n));
    assert.equal(g.final.after, null);
    g.undo();
    assert.ok(!g.final);
    assert.deepEqual(g.point, one.after);
    assert.equal(solve(g.field, g.point).distance, 1);
  }
});

test("An exact division is automatic and takes zero inversions, even at the seed", () => {
  for (const z of [e(0n), e(-3n, 7n), halfOmega]) {
    const f = fieldFor(-19n), g = new Game(f, z);
    assert.equal(g.moves.length, 0);
    assert.equal(g.final.norm, 0n);
    assert.deepEqual(solve(f, z), { distance: 0, hint: null });
    assert.throws(() => g.play(z, false), /exact/);
    assert.throws(() => g.play(e(12n)));
    g.play(e(12n), false);
    g.undo();
    assert.ok(g.final);
  }
});

test("Boundary and exterior inversions require exploration and preserve or increase the norm", () => {
  const f = fieldFor(-43n), g = start(f);
  g.play(halfOmega);
  assert.equal(M.position(f, g.point, halfOmega), "boundary");
  assert.throws(() => g.play(halfOmega), /circle/);
  assert.equal(g.moves.length, 1);
  const boundary = g.play(halfOmega, false);
  assert.equal(boundary.norm, 31n);
  assert.equal(M.position(f, g.point, boundary.endCenter), "boundary");
  g.undo();
  assert.throws(() => g.play(e(0n)), /outside/);
  const outside = g.play(e(0n), false);
  assert.ok(outside.norm > outside.startNorm);
  assert.equal(M.position(f, g.point, outside.endCenter), "inside");
  assert.throws(() => g.play(e(1n, 0n, 2n), false), /cover/);
  assert.ok(g.final || g.available.length > 0);
});

test("All nine puzzles have the expected shortest paths, including the shortcut at −19", () => {
  const minima = [1,2,2,2,1,1,2,2,2];
  for (const [i,m] of rings.entries()) {
    const f = fieldFor(m), g = start(f);
    for (let n = minima[i]; n > 0; n--) {
      const { distance, hint } = solve(f, g.point);
      assert.equal(distance, n);
      assert.ok(g.available.some(c => equal(c, hint)));
      if (m === -19n) assert.deepEqual(hint, e(-1n,1n,2n));
      const move = g.play(hint);
      assert.ok(move.norm < move.startNorm);
      assert.equal(M.position(f, g.point, move.endCenter), "outside");
    }
    assert.ok(g.final);
  }
});

test("At −67 the smallest next remainder costs an extra inversion", () => {
  const f = fieldFor(-67n), g = start(f);
  const routes = g.available.map(c => {
    const move = g.play(c);
    const length = 1 + solve(f, g.point).distance;
    g.undo();
    return [move.norm, length];
  });
  assert.deepEqual(routes, [[103n,3], [116n,2], [157n,3]]);
  assert.deepEqual(solve(f, g.point).hint, e(0n,1n,3n));
});

test("Bézout, inverse identities, and the ideal hold across every retained residue class", () => {
  for (const m of rings) {
    const f = fieldFor(m);
    for (let p = 1n; p <= f.limit; p++) {
      for (let v = -p; v <= p; v++) for (let u = -p; u <= p; u++) {
        const c = e(u,v,p);
        if (!isCenter(f,c) || c.d !== p) continue;
        const a = e(3n,-5n), b = e(2n,6n);
        const move = M.division(f,a,b,c);
        const { s, q, t, nextA, nextB } = move;
        assert.deepEqual(plus(multiply(f,s,q), multiply(f,t,e(p))), e(1n));
        assert.deepEqual(subtract(multiply(f,q,nextA), multiply(f,t,nextB)), a);
        assert.deepEqual(plus(multiply(f,e(p),nextA), multiply(f,s,nextB)), b);
        assert.equal(move.endCenter.d, p);
      }
    }
  }
});

test("Exact decimals and strict comparisons are independent of plotting precision", () => {
  const f = fieldFor(-19n), zero = e(0n);
  assert.deepEqual(M.parseCoordinates("−1/3", ".500"), e(-2n,3n,6n));
  assert.throws(() => M.parseCoordinates("1/0", "1"));
  const d = 10n ** 45n;
  assert.ok(choices(f, e(d - 1n,0n,d)).some(c => equal(c,zero)));
  assert.ok(!choices(f, e(d + 1n,0n,d)).some(c => equal(c,zero)));
  assert.ok(!choices(f, e(1n)).some(c => equal(c,zero)));
});

// Independent bounded scan and unmerged search as a check on row bounds
// and the solver's symmetry reduction.
test("Small rational seeds agree with exhaustive enumeration in all nine rings", () => {
  for (const m of rings) {
    const f = fieldFor(m);
    function brute(z, depth) {
      if (isCenter(f, z)) return 0;
      if (!depth) return Infinity;
      let best = Infinity;
      for (const c of choices(f, z)) {
        const g = new Game(f, z);
        g.play(c);
        best = Math.min(best, 1 + brute(g.point, depth - 1));
      }
      return best;
    }
    for (let u = -2n; u <= 2n; u++) for (let v = 0n; v < 4n; v++) {
      const z = e(u, v, 5n);
      const available = choices(f,z);
      assert.ok(available.length > 0);
      let total = 0;
      for (let p = 1n; p <= f.limit; p++) {
        for (let x = -p - 2n; x <= p + 2n; x++) for (let y = -2n; y <= p + 2n; y++) {
          const center = e(x,y,p);
          if (center.d !== p || !isCenter(f,center)) continue;
          if (M.position(f,z,center) !== "inside") continue;
          total++;
          assert.ok(available.some(c => equal(c,center)));
        }
      }
      assert.equal(total, available.length);
      const { distance } = solve(f,z);
      assert.equal(brute(z,distance), distance);
    }
  }
});

function finish(search) {
  let r;
  do { r = search.next(); } while (!r.done);
  return r.value;
}

test("The ideal index stays fixed through exploration, reductions and exact division", () => {
  // In the Gaussian opening the generated ideal is proper, of index 5.
  assert.equal(start(fieldFor(-1n)).idealNorm, 5n);
  for (const m of rings) {
    const f = fieldFor(m);
    for (const seed of [M.defaultSeed(f), e(0n), e(4n,-3n,11n), e(-3n,2n,7n)]) {
      const g = new Game(f, seed), index = g.idealNorm;
      g.play(e(5n,1n), false);
      while (!g.final) {
        assert.equal(g.idealNorm, index);
        g.play(g.available[0]);
      }
      assert.equal(M.normNumerator(f,g.final.nextA), index);
      assert.equal(g.idealNorm, index);
    }
  }
});

test("New challenges have the requested minimum in every ring and do not repeat the seed", () => {
  let state = 142;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (const m of rings) {
    const f = fieldFor(m);
    let previous = M.defaultSeed(f);
    for (const n of [1, 2, 5, 5, 10, 15]) {
      const seed = finish(M.challenge(f, n, previous, random));
      assert.ok(!equal(seed, previous));
      const g = new Game(f, seed);
      for (let k = n; k > 0; k--) {
        const { distance, hint } = solve(f, g.point);
        assert.equal(distance, k);
        g.play(hint);
      }
      assert.equal(g.final.norm, 0n);
      previous = seed;
    }
  }
  const f = fieldFor(-19n);
  const z = finish(M.challenge(f, M.maxChallenge, null, random));
  assert.equal(solve(f,z).distance, M.maxChallenge);
  for (const n of [0, -1, 1.5, NaN, Infinity, M.maxChallenge + 1]) {
    assert.throws(() => finish(M.challenge(f,n)), RangeError);
  }
});

test("An inversion preview matches the next move without mutating the run", () => {
  for (const m of rings) {
    const f = fieldFor(m), g = start(f);
    for (const center of [...g.available, e(5n)]) {
      const preview = M.division(f, g.currentA, g.currentB, center);
      assert.equal(g.moves.length, 0);
      assert.deepEqual(g.point, g.seed);
      assert.deepEqual(g.play(center, false).after, preview.after);
      g.undo();
    }
  }
});

test("The revised paper routes retain the actual input pairs, ideal indices and exact step", () => {
  for (const small of [true,false]) {
    const f = fieldFor(small ? -19n : -43n);
    const pair = small ? {a:e(-39n,6n), b:e(2n,14n)} : {a:e(-13n,-1n), b:e(-3n,2n)};
    const game = new Game(f,null,"dh",pair);
    const run = finish(M.solution(game,"paper"));
    assert.deepEqual(run.seed, small ? e(-102n,279n,506n) : e(-9n,29n,47n));
    assert.deepEqual(run.moves.map(m => m.center), [halfOmega,small ? e(4n,1n,2n) : e(1n,1n,3n)]);
    assert.deepEqual(run.final.center,small ? e(2n,1n,2n) : e(4n,1n,2n));
    const all = [...run.moves,run.final];
    assert.deepEqual(all.map(m => m.norm),small ? [176n,64n,0n] : [31n,4n,0n]);
    assert.deepEqual(all.map(m => M.idealIndex(f,m.nextA,m.nextB)),small ? [4n,16n,64n] : [1n,1n,4n]);
    assert.equal(game.idealNorm,1n);
    assert.equal(game.moves.length,0);
    assert.deepEqual(run.final.nextA,small ? e(8n) : e(2n));
    if (!small) assert.equal(M.position(f,run.moves[0].after,halfOmega),"boundary");
    for (const m of all) {
      assert.deepEqual(m.nextA,m.b);
      assert.deepEqual(m.endCenter,e(0n));
      assert.equal(m.s,undefined);
      if (m.after) {
        assert.deepEqual(multiply(f,subtract(m.center,m.before),m.after),e(1n,0n,m.p));
        assert.equal(M.position(f,m.after,m.endCenter),"outside");
      }
    }
    const bianchi = finish(M.solution(new Game(f,null,"bianchi",pair)));
    assert.equal(bianchi.moves.length, small ? 5 : 2);
    for (const m of [...bianchi.moves,bianchi.final]) assert.equal(M.idealIndex(f,m.nextA,m.nextB),1n);
  }
});

test("Shortest routes and smallest remainders in the comparison examples", () => {
  for (const [m,z,counts] of [
    [-19n,e(-3n,14n,25n),[2,4]],[-19n,e(42n,40n,105n),[9,5]],
    [-67n,e(2n,5n,13n),[2,2]],[-2n,e(-2n,1n,5n),[2,2]],[-19n,halfOmega,[0,0]]
  ]) {
    const runs = ["bianchi","dh"].map(alg => finish(M.solution(new Game(fieldFor(m),z,alg))));
    assert.deepEqual(runs.map(g=>g.moves.length),counts);
    if (m === -2n) assert.deepEqual(runs[0].moves.map(m=>m.after),runs[1].moves.map(m=>m.after));
    if (m === -67n) for (const run of runs) assert.equal(finish(M.solution(run,"greedy")).moves.length,3);
  }
});

test("DH hints, replay and challenge lengths in all nine rings", () => {
  let state = 607;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  for (const m of rings) {
    const f = fieldFor(m);
    for (const n of [1,5, f.limit > 1n ? 50 : 12]) {
      const seed = finish(M.challenge(f,n,null,random,"dh"));
      const g = new Game(f,seed,"dh");
      const replay = finish(M.solution(g));
      assert.equal(replay.moves.length,n);
      assert.deepEqual(finish(M.shortest(f,seed,0,"dh")).hint,replay.moves[0].center);
      for (const {center,after} of replay.moves) assert.deepEqual(g.play(center).after,after);
      assert.equal(g.final.norm,0n);
      g.undo();
      assert.equal(g.final,null);
    }
  }
});

test("Unit disks give the same shortest paths for all three algorithms in norm-Euclidean rings", () => {
  for (const m of rings.slice(0,5)) {
    const f = fieldFor(m);
    for (const z of [M.defaultSeed(f),e(0n),e(13n,-6n,19n)]) {
      const solutions = ["euclidean","bianchi","dh"].map(alg=>finish(M.solution(new Game(f,z,alg))));
      const path = run => [...run.moves,run.final].map(({center,nextA,nextB})=>[center,nextA,nextB]);
      assert.deepEqual(path(solutions[0]),path(solutions[1]));
      assert.deepEqual(path(solutions[0]),path(solutions[2]));
    }
  }
});

test("Euclidean exact division requires a lattice point, and gaps do not produce an exact step", () => {
  const f = fieldFor(-19n);
  const g = new Game(f,halfOmega,"euclidean");
  assert.equal(g.field.limit,1n);
  assert.equal(f.limit,2n);
  assert.equal(g.final,null);
  assert.deepEqual(g.available,[]);
  assert.throws(()=>g.play(e(1n,1n,2n),false),/cover/);
  assert.equal(finish(M.solution(g)).noReducingRoute,true);
  for (const alg of ["bianchi","dh"]) assert.equal(new Game(f,halfOmega,alg).final.norm,0n);
  const start = new Game(f,e(0n,1n,3n),"euclidean");
  for (const strategy of ["shortest","greedy","paper"]) {
    const run = finish(M.solution(start,strategy));
    assert.equal(run.moves.length,2);
    assert.equal(run.final,null);
    assert.equal(!!run.noReducingRoute,strategy==="shortest");
    for (const m of run.moves) {
      assert.equal(m.p,1n);
      assert.deepEqual(m.nextA,m.b);
      assert.ok(m.norm < m.startNorm);
      assert.equal(M.idealIndex(f,m.nextA,m.nextB),run.idealNorm);
    }
  }
  const success = finish(M.solution(new Game(f,e(1n,0n,2n),"euclidean")));
  assert.equal(success.moves.length,1);
  assert.equal(success.final.norm,0n);
});

test("principal generators divide both entries and have the ideal index", () => {
  for (const m of rings) {
    const f = fieldFor(m);
    for (const alg of ["bianchi","euclidean","dh"]) {
      const game = new Game(f,null,alg,{a:e(-39n,6n),b:e(2n,14n)});
      const run = finish(M.solution(game));
      const pairs = [[run.a,run.b], ...run.moves.map(s=>[s.nextA,s.nextB])];
      if (run.final) pairs.push([run.final.nextA,run.final.nextB]);
      const gens = pairs.map(([a,b])=>{
        const g = run.principal(a,b);
        assert.equal(M.divide(f,a,g).d,1n);
        assert.equal(M.divide(f,b,g).d,1n);
        assert.equal(M.normNumerator(f,g),M.idealIndex(f,a,b));
        return g;
      });
      if (m===-19n && alg==="dh") assert.deepEqual(gens,[e(1n),e(2n),e(4n),e(8n)]);
    }
  }
});

test("Square windows include edges and check both complex coordinates", () => {
  const f = fieldFor(-1n);
  assert.ok(M.insideWindow(f,e(-3n,3n),3));
  assert.ok(!M.insideWindow(f,e(31n,0n,10n),3));
  assert.ok(!M.insideWindow(fieldFor(-19n),e(-1n,2n),3));
});

test("A shared bounded challenge keeps shortest routes within the window", () => {
  let state = 123;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  const f = fieldFor(-19n), algorithms = ["bianchi","dh","euclidean"];
  const seed = finish(M.windowChallenge(f,5,null,"bianchi",algorithms,3,random));
  assert.ok(solve(f,seed).distance >= 5);
  for (const algorithm of algorithms) {
    const game = new Game(f,seed,algorithm);
    const run = finish(M.solution(game,"shortest",3));
    assert.ok(run.fits);
    assert.equal(run.moves.length,finish(M.solution(game)).moves.length);
    assert.ok(run.moves.every(move => M.insideWindow(f,move.after,3)));
  }
});

test("A Euclidean challenge can be played and solved in every ring, including those with gaps", () => {
  let state = 54;
  const random = () => ((state = (Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  for (const m of rings) {
    const f = fieldFor(m);
    const seed = finish(M.windowChallenge(f,5,null,"euclidean",["euclidean"],3,random));
    const game = new Game(f,seed,"euclidean");
    const run = finish(M.solution(game,"shortest",3));
    assert.ok(run.fits && run.final);
    assert.equal(run.moves.length,5);
    assert.ok(run.moves.every(move=>move.p===1n && move.norm<move.startNorm));
    assert.deepEqual(run.principal(run.currentA,run.currentB),game.principal(game.a,game.b));
  }
});

test("Switching from a Euclidean gap restores every disk layer and the unreduced starting pair", () => {
  for (const m of rings.slice(5)) {
    const field = fieldFor(m);
    const game = new Game(field,null,"euclidean",{a:e(0n,2n),b:e(4n)});
    assert.equal(game.available.length,0);
    assert.equal(finish(M.shortest(field,game.seed,0,"euclidean")),null);
    for (const algorithm of ["dh","bianchi"]) {
      const other = new Game(game.field,null,algorithm,game);
      assert.equal(other.field.limit,field.limit);
      assert.ok(other.final);
      assert.deepEqual(other.a,game.a);
      assert.deepEqual(other.b,game.b);
    }
  }
});

test("Three half-unit disks reproduce the paper pair and all backward and forward steps", () => {
  const f = fieldFor(-19n);
  const centers = [0n,4n,2n].map(u=>e(u,1n,2n));
  const pair = M.buildSeed(f,"dh",centers);
  assert.deepEqual(pair.a,e(-39n,6n));
  assert.deepEqual(pair.b,e(2n,14n));
  assert.deepEqual(pair.backwards.map(step=>[step.a,step.b]),[
    [e(2n,1n),e(2n)],[e(1n,7n),e(4n,2n)],[pair.a,pair.b]
  ]);
  const run = finish(M.solution(new Game(f,null,"dh",pair),"built"));
  assert.deepEqual([...run.moves,run.final].map(step=>step.center),centers);
  assert.deepEqual([run.seed,...run.moves.map(step=>step.after)],pair.backwards.map(step=>step.point).reverse());
  assert.deepEqual(run.final.nextA,e(8n));
});

test("Each rule reverses its own routes, including the zero-inversion case", () => {
  for (const m of rings) {
    const f = fieldFor(m);
    for (const alg of ["euclidean","bianchi","dh"]) {
      const original = finish(M.solution(new Game(f,alg==="euclidean" ? e(2n,0n,5n) : M.defaultSeed(f),alg)));
      const centers = [...original.moves,original.final].map(step=>step.center);
      const pair = M.buildSeed(f,alg,centers);
      assert.ok(equal(pair.seed,original.seed));
      assert.ok(equal(M.buildSeed(f,alg,[centers.at(-1)]).seed,original.point));
      const run = finish(M.solution(new Game(f,null,alg,pair),"built"));
      assert.deepEqual([...run.moves,run.final].map(step=>step.center),centers);
    }
  }
});

test("Builder rejects invalid denominators, division by zero and premature termination", () => {
  const f = fieldFor(-19n);
  assert.throws(()=>M.buildSeed(f,"euclidean",[halfOmega]),/unavailable/);
  assert.throws(()=>M.buildSeed(f,"dh",[e(1n),e(0n)]),/division by zero/);
  assert.throws(()=>M.buildSeed(f,"bianchi",[e(0n),e(1n)]),/reaches a center/);
  assert.throws(()=>M.buildSeed(f,"dh",[]),/Choose a center/);
});

test("My path follows a chosen detour even when there is a shorter route", () => {
  const f = fieldFor(-1n);
  const pair = M.buildSeed(f,"euclidean",[e(0n),e(2n),e(2n)]);
  const game = new Game(f,null,"euclidean",pair);
  assert.equal(finish(M.solution(game,"built")).moves.length,2);
  assert.equal(finish(M.solution(game,"shortest")).moves.length,1);
});
