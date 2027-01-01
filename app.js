"use strict";

(() => {
  const M = DHMath, setNotation = Notation.write;
  const el = id => document.getElementById(id);
  const checked = id => el(id).checked;
  const zName = i => "z" + M.sub(i);
  const name = (symbol, i) => symbol + M.sub(i);
  const centerName = i => name("q", i) + (game.algorithm === "euclidean" ? "" : "/" + name("p", i));
  const fmt = z => M.format(z, game.field, output);
  const pair = (a, b) => "(" + fmt(a) + ", " + fmt(b) + ")";
  const count = k => k + (k === 1 ? " inversion" : " inversions");
  const norm = a => M.normNumerator(game.field, a);
  const motion = el("game-motion"), speed = el("game-speed");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) motion.value = "step";
  for (const [setting,id] of [[motion,"motion"],[speed,"speed"]]) {
    setting.addEventListener("change", () => { el(id).value = setting.value; });
    el(id).addEventListener("change", () => { setting.value = el(id).value; });
  }
  const incoming = SeedLink.read(M);
  const initialField = M.fieldFor(-19n);
  const gaussianSeed = M.element(3n,3n,8n);
  const defaultSeed = f => game.algorithm === "euclidean" && f.m === -1n ? gaussianSeed : M.defaultSeed(f);
  let game = incoming ? new M.Game(incoming.field,null,"bianchi",incoming)
    : new M.Game(initialField, M.defaultSeed(initialField));
  let output = "lattice", review = null, placing = false, edit = null;
  let solutions = new Map();

  const previewMode = () => document.querySelector('input[name="preview"]:checked').value;

  function boardState() {
    const restricted = checked("restrict");
    return { game, review, placing, draft: edit?.value ?? null, restricted,
      preview: previewMode() !== "none", geometry: previewMode() === "geometry", fadeMoves: checked("fade-moves"), showArrows: checked("show-arrows"),
      highlight: checked("highlight"), hint: checked("hint") && solutions.get(game.point)?.hint,
      canPlay: !(game.final && restricted) && !placing && !edit && review === null };
  }

  const plot = new DHPlot(el("plane"), boardState(), {
    pick: onPlotPick, hover: showHover, enter: turnAction,
  });

  // Cache each position for Undo. A search for the initial score may still
  // be running when a player moves. Discard stale work after a restart.
  function solve() {
    const run = game, point = run.point;
    if (solutions.has(point)) return;
    solutions.set(point, undefined);
    const search = (function* () {
      const best = yield* M.shortest(run.field,point,0,run.algorithm);
      if (!run.bound || !best?.distance) return best;
      return (yield* M.shortest(run.field,point,0,run.algorithm,false,run.bound,best.distance)) ?? best;
    })();
    function resume() {
      if (game !== run) return;
      if (game.point !== point && game.seed !== point) {
        solutions.delete(point);
        return;
      }
      const start = performance.now();
      do {
        const result = search.next();
        if (result.done) {
          solutions.set(point, result.value);
          return;
        }
      } while (performance.now() - start < 9);
      setTimeout(() => {
        resume();
        if (game === run && solutions.get(point) !== undefined && !el("single").hidden) refreshBoard();
      }, 0);
    }
    resume();
  }

  function showHover(hit) {
    if (!el("geometry").hidden) InversionGeometry.display(hit?.geometry);
    el("plot-readout").hidden = !hit;
    if (!hit) return;
    const target = el("readout-value");
    if (hit.kind === "center") {
      writeCenter(target, centerName(game.moves.length), hit.value);
    } else setNotation(target, hit.label + " = " + fmt(hit.value));
    const next = el("readout-next");
    next.hidden = !hit.destination;
    if (hit.destination) {
      setNotation(next, zName(game.moves.length + 1) + " = " + fmt(hit.destination) +
        (hit.offscreen ? " (outside view)" : ""));
    }
    const note = { inside: "Inside the disk", outside: "Outside the disk", boundary: "On the circle" };
    el("readout-decimal").textContent = hit.kind === "center"
      ? (M.equal(hit.value, game.point) ? "Exact division" : note[hit.where]) +
          (hit.blocked ? " · Unavailable" : "")
      : output === "cartesian" ? M.approximate(game.field, hit.value) : "";
  }

  function writeCenter(target, label, c) {
    target.replaceChildren();
    if (label) setNotation(target,label + " = ");
    if (c.d === 1n || output === "cartesian") {
      const value = document.createElement("span");
      setNotation(value, fmt(c));
      target.append(value);
    } else {
      const math = document.createElementNS("http://www.w3.org/1998/Math/MathML", "math");
      const numerator = fmt(M.element(c.u, c.v));
      math.innerHTML = '<mfrac><mtext>' + numerator + '</mtext><mn>' + c.d + '</mn></mfrac>';
      math.setAttribute("aria-label", "(" + numerator + ")/" + c.d);
      target.append(math);
    }
  }

  function createLegend() {
    const layers = el("layers"), select = el("denominator");
    layers.replaceChildren();
    select.replaceChildren();
    for (let p = 1; p <= Number(game.field.limit); p++) {
      const item = document.createElement("span");
      const circle = document.createElement("i");
      circle.className = "disk-key";
      circle.style.borderColor = layerColor(p);
      circle.style.backgroundColor = layerColor(p, .12);
      item.append(circle, p === 1 ? "Unit disks" : "1/" + p);
      layers.append(item);
      select.add(new Option(String(p), String(p)));
    }
  }

  function setInputs(z) {
    el("seed-u").value = M.fractionText(z.u, z.d);
    el("seed-v").value = M.fractionText(z.v, z.d);
  }

  function readSeed() {
    try {
      const value = M.parseCoordinates(el("seed-u").value, el("seed-v").value);
      edit = M.equal(value, game.seed) ? null : { value };
    } catch (error) {
      edit = { error: error.message };
    }
    review = null;
    placing = false;
    refreshBoard();
    renderHistory();
  }

  function refreshBoard() {
    el("solve").disabled = placing || !!edit;
    el("geometry").hidden = previewMode() !== "geometry";
    const f = game.field;
    el("apply-seed").disabled = placing || !!edit?.error || (!edit && !game.moves.length);
    el("apply-seed").textContent = !edit && game.moves.length ? "Restart" : "Apply";
    el("seed-error").textContent = edit?.error ?? "";
    const seed = edit?.value ?? game.seed;
    const number = M.choices(f, seed).length;
    el("seed-position").textContent = M.isCenter(f, seed) ? "Disk center" :
      "Inside " + number + (number === 1 ? " disk" : " disks");
    el("seed-position").hidden = !!edit?.error;
    el("place-seed").setAttribute("aria-pressed", String(placing));
    el("place-label").textContent = placing ? "Cancel pick" : "Pick on plot";
    el("undo").disabled = !game.moves.length || placing || !!edit || review !== null;
    el("plane").setAttribute("aria-label", "Complex plane for m = " + String(f.m).replace("-", "−") +
      ". " + count(game.moves.length) + ".");
    const state = boardState();
    const k = game.moves.length;
    const minimum = z => solutions.get(z) === null ? "None" : solutions.get(z)?.distance ?? "…";
    el("initial").textContent = minimum(game.seed);
    el("solve").textContent = solutions.get(game.seed) === null
      ? (M.choices(game.field,game.seed).length ? "▶ Play route" : "View gap") : "▶ Play solution";
    el("taken").textContent = k;
    el("remaining").textContent = minimum(game.point);
    el("exploring").hidden = state.restricted;
    el("active-key").hidden = !state.canPlay || !state.highlight || !!game.final;
    el("hint-key").hidden = !state.hint || !state.canPlay;
    el("start-key").hidden = el("end-key").hidden = (review ?? k - 1) < 0 && !(state.preview && state.canPlay);
    plot.setState(state);
    renderTurn(state);
  }

  function displayTurn(title, detail, action) {
    el("turn-title").textContent = title;
    setNotation(el("turn-detail"), detail);
    el("turn-action").textContent = action;
  }

  function idealResult() {
    const generator = game.principal(game.final.nextA,game.final.nextB);
    const ring = "R₋" + M.sub(-game.field.m);
    return "(" + fmt(generator) + ")" +
      (norm(generator) === 1n ? " = " + ring : "");
  }

  function renderTurn(state) {
    const k = game.moves.length, choices = el("choices");
    choices.replaceChildren();
    const trapped = game.algorithm === "euclidean" && state.restricted && !game.final && !game.available.length &&
      !placing && !edit && review === null;
    el("trap-options").hidden = !trapped;
    el("turn-action").hidden = trapped;
    el("path-heading").textContent = trapped ? "You’re caught in Euclid’s trap!" : "Find your own path";
    el("path-tip").innerHTML = trapped
      ? "No unit disk contains this point in its interior. Try another algorithm with the original pair."
      : "Click the center of a disk containing the point. Some paths take more inversions. Use <b>Undo move</b> to try another center.";
    el("ideal-result").hidden = true;
    el("turn-values").hidden = true;
    if (placing) {
      displayTurn("Place the seed", "Click the plot to set both lattice coordinates, then choose Apply.", "Cancel pick");
    } else if (edit) {
      displayTurn("Edit the starting seed", "Apply the seed coordinates to start a new run.", "Cancel edit");
    } else if (review !== null) {
      const move = game.moves[review];
      displayTurn(move ? "Viewing inversion " + (review + 1) : "Viewing the seed",
        move ? centerName(review) + " = " + fmt(move.center) + " took " + zName(review) + " to " + zName(review + 1) + "." :
          "The starting seed is " + fmt(game.seed) + ".", "Back to play");
    } else if (trapped) {
      displayTurn("No reducing quotient", "No quadratic integer is strictly less than one unit from " +
        zName(k) + " = " + fmt(game.point) + ". No quotient lowers the norm.", "");
    } else if (game.final) {
      const minimum = solutions.get(game.seed)?.distance;
      const general = game.moves.some(move => move.norm >= move.startNorm);
      const title = general ? "Disk center reached in exploration" :
        minimum === k && k ? "Optimal solution!" : "Disk center reached!";
      displayTurn(title, zName(k) + " = " + fmt(game.point) +
        " is a disk center. The remainder is zero. " +
        count(k) + " · " + (general ? "Minimum with decreasing norms " : "Minimum ") + (solutions.get(game.seed) === null ? "none" : minimum ?? "…") + ".",
        !state.restricted ? "Enter center" : k ? "Restart" : "Pick a new seed");
      el("ideal-result").hidden = !checked("show-ideal");
      setNotation(el("ideal-result"), game.algorithm === "dh"
        ? "I₀ = " + pair(game.a,game.b) + ",   I" + M.sub(k+1) + " = " + idealResult()
        : "I = " + pair(game.a,game.b) + " = " + idealResult());
    } else {
      const status = state.restricted ? "Choose a disk center" : "Explore general inversions";
      const values = el("turn-values");
      values.hidden = false;
      values.replaceChildren();
      const point = document.createElement("span");
      setNotation(point, zName(k) + " = " + fmt(game.point) + ",");
      values.append(point);
      appendText(values, "turn-norm", "N(b" + M.sub(k) + ") = " + norm(game.currentB));
      const instruction = !state.restricted ? "Choose any center." :
        state.highlight ? "Click a marked center." : "Choose a disk containing the point.";
      displayTurn(status, instruction, "Enter center");
      // Sort spatially, without giving away the smallest remainder.
      const coords = c => M.cartesian(game.field, c);
      const centers = [...game.available].sort((a, b) => coords(a).x - coords(b).x || coords(b).y - coords(a).y);
      for (const center of centers) {
        const optimal = state.hint && M.equal(state.hint, center);
        if (!state.highlight && !optimal) continue;
        const button = document.createElement("button");
        button.className = "choice" + (optimal ? " best" : "");
        writeCenter(button, "", center);
        button.setAttribute("aria-label", (optimal ? "Optimal center " : "Center ") + fmt(center));
        if (optimal) button.title = "An optimal move";
        const preview = () => plot.setHover({ kind: "center", value: center, where: "inside" });
        button.addEventListener("mouseenter", preview);
        button.addEventListener("focus", preview);
        button.addEventListener("mouseleave", () => plot.setHover(null));
        button.addEventListener("blur", () => plot.setHover(null));
        button.addEventListener("click", () => commit(center));
        choices.append(button);
      }
    }
  }

  function appendText(parent, className, text) {
    const span = document.createElement("span");
    span.className = className;
    if (["entry-math","entry-division-label","turn-norm","norm"].includes(className)) setNotation(span, text);
    else span.textContent = text;
    parent.append(span);
  }

  function appendValue(row, name, value) {
    appendText(row, "entry-math", name + " = " + fmt(value));
    if (output === "cartesian") {
      const approx = M.approximate(game.field, value);
      if (approx) appendText(row, "entry-approx", approx);
    }
  }

  function renderHistory() {
    const list = el("history-list");
    const focused = document.activeElement?.closest(".history-row")?.dataset.move;
    const fragment = document.createDocumentFragment();
    const selected = review ?? game.moves.length - 1;
    const ideals = checked("show-ideal"), divisions = checked("show-division");
    function entry(index, title, b) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "history-row";
      row.dataset.move = String(index);
      row.setAttribute("aria-pressed", String(index === selected));
      const head = document.createElement("span");
      head.className = "history-line";
      appendText(head, "entry-label", title);
      appendText(head, "norm", "N(b" + M.sub(index + 1) + ") = " + norm(b));
      row.append(head);
      fragment.append(row);
      return row;
    }
    function showIdeal(row, a, b) {
      if (!ideals) return;
      const line = document.createElement("span");
      line.className = "history-line ideal-line";
      const index = b ? Number(row.dataset.move) + 1 : game.moves.length + 1;
      const symbol = game.algorithm === "dh" ? name("I", index) : "I";
      appendText(line, "entry-math", symbol + " = " + (b ? pair(a, b) + " = (" + fmt(game.principal(a,b)) + ")" : idealResult()));
      row.append(line);
    }
    function showDivision(row, i, move) {
      if (checked("show-q")) {
        const center = document.createElement("span");
        center.className = "entry-math";
        writeCenter(center, centerName(i), move.center);
        row.append(center);
        if (output === "cartesian") appendText(row, "entry-approx", M.approximate(game.field, move.center));
      }
      if (checked("show-z") && move.after) appendValue(row, zName(i + 1), move.after);
      if (divisions) {
        appendText(row, "entry-division-label", (game.algorithm === "euclidean" ? "" : "p" + M.sub(i)) + "a" + M.sub(i) + " = q" + M.sub(i) +
          "b" + M.sub(i) + (move.norm ? " − b" + M.sub(i + 1) : ""));
        appendText(row, "entry-math", M.divisionText(game.field, move, output));
        if (move.s) {
          const coefficients = document.createElement("span");
          coefficients.className = "coefficients";
          appendText(coefficients, "entry-math", name("s", i) + " = " + fmt(move.s) + ",");
          appendText(coefficients, "entry-math", name("t", i) + " = " + fmt(move.t));
          row.append(coefficients);
        }
        appendText(row, "entry-math", name("a", i + 1) + " = " + fmt(move.nextA));
      }
      showIdeal(row, move.nextA, move.norm ? move.nextB : null);
    }
    const seed = entry(-1, "Starting seed", game.b);
    if (checked("show-z")) appendValue(seed, "z₀", game.seed);
    if (divisions) appendText(seed, "entry-math", "a₀ = " + fmt(game.a) + ",  b₀ = " + fmt(game.b));
    showIdeal(seed, game.a, game.b);
    game.moves.forEach((move, i) => {
      const row = entry(i, "Inversion " + (i + 1), move.nextB);
      if (move.norm >= move.startNorm) {
        appendText(row, "general", move.norm === move.startNorm ? "Boundary · norm unchanged" : "Outside · norm increased");
      }
      showDivision(row, i, move);
    });
    if (game.final) {
      const i = game.moves.length;
      const final = document.createElement("div");
      final.className = "history-row exact";
      const head = document.createElement("span");
      head.className = "history-line";
      appendText(head, "entry-label", "Exact division");
      appendText(head, "norm", "N(b" + M.sub(i + 1) + ") = 0");
      final.append(head);
      showDivision(final, i, game.final);
      fragment.append(final);
    }
    list.replaceChildren(fragment);
    if (focused !== undefined) list.querySelector('[data-move="' + focused + '"]')?.focus({ preventScroll: true });
  }

  function resetView() {
    const b = game.bound;
    if (b) plot.setBounds(-b,b,-b,b);
    else plot.resetView();
  }

  function showStart(before) {
    before.before(el("start-data"));
    const f = game.field;
    const root = f.m === -1n ? "<mi>i</mi>" : "<msqrt><mrow><mo>−</mo><mn>" + (-f.m) + "</mn></mrow></msqrt>";
    const omega = f.trace ? "<mfrac><mrow><mn>1</mn><mo>+</mo>" + root + "</mrow><mn>2</mn></mfrac>" : root;
    el("start-ring").innerHTML = `<math><msub><mi>R</mi><mn>−${-f.m}</mn></msub></math>
      <math displaystyle="true"><mo>=</mo><mi>ℤ</mi><mo>+</mo><mi>ℤ</mi><mi>ω</mi><mo>,</mo><mspace width=".5em"/><mi>ω</mi><mo>=</mo>${omega}</math>`;
    setNotation(el("start-pair"), "(" + M.format(game.a) + ", " + M.format(game.b) + ")");
    setNotation(el("start-point"),M.format(game.seed));
  }

  function refreshRun() {
    showStart(document.querySelector("#single .path-prompt"));
    solve();
    refreshBoard();
    renderHistory();
    plot.showPoint(game.point);
  }

  function resetRun(field, seed, pair = null, algorithm = game.algorithm, bound = pair?.bound ?? 0, auto = false) {
    game = new M.Game(field, seed, algorithm, pair);
    game.bound = bound;
    updateRelatedLinks();
    if (algorithm === "euclidean") el("trap-options").replaceChildren(Replay.trapLinks(game));
    el("field").value = field.m;
    if (!pair) setExample(null);
    if (!game.built && el("strategy").value === "built") el("strategy").value = "shortest";
    solutions = new Map();
    placing = false;
    edit = null;
    review = null;
    setInputs(game.seed);
    createLegend();
    if (mode === "compare" || mode.endsWith("-solution")) {
      showReplay(auto);
    } else if (mode !== "home") {
      refreshRun();
      resetView();
    }
  }

  function commit(center) {
    if (!boardState().canPlay) return false;
    const origin = { ...plot.view };
    try {
      game.play(center, checked("restrict"));
    } catch (error) {
      if (!el("quotient-dialog").open) el("turn-detail").textContent = error.message;
      el("quotient-error").textContent = error.message;
      return false;
    }
    refreshRun();
    plot.animateMove(origin, motion.value, Number(speed.value));
    return true;
  }

  function undo() {
    game.undo();
    review = null;
    refreshRun();
  }

  function onPlotPick(hit) {
    if (placing && hit?.kind === "seed") {
      setInputs(hit.value);
      readSeed();
      if (window.matchMedia("(max-width: 750px)").matches) el("seed-form").scrollIntoView({ block: "nearest" });
      return;
    }
    if (hit?.kind === "center") commit(hit.value);
    else if (hit?.kind !== "point" && boardState().canPlay && el("trap-options").hidden) {
      el("turn-detail").textContent = "Click a disk center, or use Enter center to type its coordinates.";
    }
  }

  function turnAction() {
    if (el("turn-action").hidden) return;
    if (placing || edit || review !== null) {
      placing = false;
      edit = null;
      review = null;
      setInputs(game.seed);
      refreshRun();
    } else if (game.final && checked("restrict")) {
      if (game.moves.length) resetRun(game.field, game.seed, game);
      else el("place-seed").click();
    } else {
      el("denominator").value = "1";
      el("quotient-u").value = "";
      el("quotient-v").value = "0";
      el("quotient-error").textContent = "";
      el("quotient-dialog").showModal();
      el("quotient-u").focus();
    }
  }

  const challengeDialog = el("challenge-dialog");
  const lengthInput = el("challenge-length");
  lengthInput.max = String(M.maxChallenge);
  el("challenge-range").textContent = "Choose a whole number from 1 to " + M.maxChallenge + ".";
  el("new-challenge").addEventListener("click", () => {
    el("target-row").hidden = mode !== "compare";
    const targets = el("comparison").value.split(",");
    for (const option of el("challenge-target").options) {
      option.disabled = mode === "compare" && !targets.includes(option.value);
    }
    el("challenge-target").value = mode === "compare" && !targets.includes(game.algorithm) ? targets[0] : game.algorithm;
    setNotation(el("challenge-description"),mode === "compare"
      ? "Choose which algorithm must meet the requested minimum. The other algorithms will use the same seed."
      : "Generate a " + Replay.names[game.algorithm] + " challenge in R₋" + M.sub(-game.field.m) +
      " whose shortest reducing route takes exactly this many inversions. The final exact division is automatic.");
    el("challenge-error").textContent = "";
    challengeDialog.showModal();
    lengthInput.focus();
    lengthInput.select();
  });

  let challengeFrame;
  function challengeBusy(busy) {
    el("window-bound").disabled = el("challenge-start").disabled = el("challenge-target").disabled = lengthInput.disabled = busy;
    el("challenge-status").textContent = busy ? "Finding a seed…" : "";
  }
  challengeDialog.addEventListener("close", () => {
    cancelAnimationFrame(challengeFrame);
    challengeBusy(false);
  });
  el("challenge-cancel").addEventListener("click", () => challengeDialog.close());
  el("challenge-form").addEventListener("submit", event => {
    event.preventDefault();
    if (lengthInput.disabled) return;
    const bound = Number(el("window-bound").value);
    const target = el("challenge-target").value;
    const selected = mode === "compare" ? el("comparison").value.split(",") : [target];
    const search = M.windowChallenge(game.field,lengthInput.valueAsNumber,game.seed,target,selected,bound);
    const deadline = performance.now()+8000;
    el("challenge-error").textContent = "";
    challengeBusy(true);
    function resume() {
      if (!challengeDialog.open) return;
      const start = performance.now();
      try {
        do {
          if (bound && performance.now()>deadline) throw new Error("Search timed out. Try a larger window or fewer inversions.");
          const result = search.next();
          if (result.done) {
            challengeDialog.close();
            resetRun(game.field,result.value,null,game.algorithm,bound);
            if (!el("single").hidden && window.matchMedia("(max-width: 750px)").matches) {
              el("plane").closest(".board").scrollIntoView({ block: "start" });
            }
            return;
          }
        } while (performance.now() - start < 9);
        challengeFrame = requestAnimationFrame(resume);
      } catch (error) {
        challengeBusy(false);
        el("challenge-error").textContent = error.message;
      }
    }
    challengeFrame = requestAnimationFrame(resume);
  });

  el("turn-action").addEventListener("click", turnAction);
  el("undo").addEventListener("click", undo);
  for (const input of document.querySelectorAll('input[name="preview"]')) {
    input.addEventListener("change", refreshBoard);
  }
  for (const id of ["fade-moves", "show-arrows", "restrict", "highlight", "hint"]) {
    el(id).addEventListener("change", refreshBoard);
  }
  el("quotient-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      const q = M.parseCoordinates(el("quotient-u").value, el("quotient-v").value);
      const p = BigInt(el("denominator").value);
      if (q.d !== 1n) throw new Error("The numerator needs two integer coefficients.");
      const center = M.element(q.u, q.v, p);
      if (center.d !== p || !M.isCenter(game.field, center)) {
        throw new Error("This row is omitted. Choose v relatively prime to p.");
      }
      if (commit(center)) el("quotient-dialog").close();
    } catch (error) { el("quotient-error").textContent = error.message; }
  });
  el("place-seed").addEventListener("click", () => {
    placing = !placing;
    review = null;
    refreshBoard();
    renderHistory();
    if (placing) {
      if (window.matchMedia("(max-width: 750px)").matches) el("plane").scrollIntoView({ block: "center" });
      el("plane").focus({ preventScroll: true });
    }
  });
  for (const id of ["seed-u", "seed-v"]) el(id).addEventListener("input", readSeed);
  el("seed-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!el("apply-seed").disabled) resetRun(game.field, edit?.value ?? game.seed, edit ? null : game);
  });

  el("history-list").addEventListener("click", event => {
    const row = event.target.closest("button[data-move]");
    if (!row || placing || edit) return;
    const index = Number(row.dataset.move);
    review = index === game.moves.length - 1 ? null : index;
    refreshBoard();
    renderHistory();
    plot.showPoint(index === -1 ? game.seed : game.moves[index].after ?? game.moves[index].before);
  });
  for (const id of ["show-q", "show-z", "show-division", "show-ideal"]) {
    el(id).addEventListener("change", () => { renderHistory(); refreshBoard(); });
  }
  for (const input of document.querySelectorAll('[name="output"]')) input.addEventListener("change", () => {
    output = input.value;
    refreshBoard();
    renderHistory();
  });

  el("field").addEventListener("change", () => {
    const field = M.fieldFor(BigInt(el("field").value));
    resetRun(field, defaultSeed(field));
  });

  el("zoom-in").addEventListener("click", () => plot.zoom(1.5));
  el("zoom-out").addEventListener("click", () => plot.zoom(1 / 1.5));
  el("reset-view").addEventListener("click", () => resetView());
  el("open-guide").addEventListener("click", () => el("guide-dialog").showModal());
  for (const button of document.querySelectorAll(".close-dialog")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
  el("open-bounds").addEventListener("click", () => {
    const box = plot.layout();
    const values = { xmin: box.xMin, xmax: box.xMax, ymin: box.yMin, ymax: box.yMax };
    for (const [id, value] of Object.entries(values)) el(id).value = String(Number(value.toPrecision(13)));
    el("bounds-error").textContent = "";
    el("bounds-dialog").showModal();
  });
  el("bounds-form").addEventListener("submit", event => {
    event.preventDefault();
    const bounds = ["xmin", "xmax", "ymin", "ymax"].map(id => el(id).valueAsNumber);
    const [xMin, xMax, yMin, yMax] = bounds;
    if (bounds.some(value => !Number.isFinite(value) || Math.abs(value) > 1e9)) {
      el("bounds-error").textContent = "Each coordinate must be between −1 billion and 1 billion.";
    } else if (xMax - xMin < 0.0001 || yMax - yMin < 0.0001) {
      el("bounds-error").textContent = "Each maximum must exceed its minimum by at least 0.0001.";
    } else {
      plot.setBounds(...bounds);
      el("bounds-dialog").close();
    }
  });
  const examples = [
    {id:"paper-19", m:-19, a:[-39,6], b:[2,14], title:"How the ideals differ",
      detail:"In the paper’s first example, Dedekind–Hasse takes two inversions and the ideals follow (1) → (2) → (4) → (8). Bianchi takes five inversions and preserves (1) throughout.", paper:true},
    {id:"paper-43", m:-43, a:[-13,-1], b:[-3,2], title:"Right on the boundary",
      detail:"In the second paper example, the half-unit disk just misses z₁. Watch a third-unit disk take over.", paper:true},
    {id:"bianchi-first", m:-19, a:[-3,14], b:[25,0], title:"Bianchi gets there first",
      detail:"Both start at the same half-unit disk. Bianchi needs two inversions and Dedekind–Hasse needs four."},
    {id:"long-jumps", m:-19, a:[42,40], b:[105,0], title:"Fewer steps, more distance",
      detail:"Dedekind–Hasse reaches a center in five inversions, yet travels farther than Bianchi does in nine."},
    {id:"greedy", m:-67, a:[2,5], b:[13,0], title:"The smallest remainder costs a move",
      detail:"Switch from Shortest route to Smallest remainder. Both paths take an extra inversion."},
    {id:"shortcut", m:-19, a:[-2,3], b:[6,0], title:"The original Bianchi puzzle",
      detail:"Try ω/2 followed by (1 + ω)/2 in Bianchi. Then look for the single inversion that beats this route."},
    {id:"original-43", m:-43, a:[-2,4], b:[9,0], title:"Two ways out",
      detail:"Try ω/2 followed by (1 + ω)/3 with Bianchi. Compare your path with the shortest solution."},
    {id:"gap", m:-19, a:[0,1], b:[3,0], title:"Two steps into a gap",
      detail:"Start at ω/3. The Euclidean route runs out of reducing quotients after two inversions. Try other quotients in Euclid’s trap."},
    {id:"exact", m:-19, a:[0,1], b:[2,0], title:"Which centers count?",
      detail:"At ω/2 the generalized algorithms divide exactly. The Euclidean algorithm has no reducing quotient."},
    {id:"same", m:-2, a:[-2,1], b:[5,0], title:"Two identical paths",
      detail:"Every disk has radius one. With s = 0 and t = 1, both rules give exactly the same sequence."}
  ];
  const inputPair = item => {
    const value = coords => M.element(...coords.map(BigInt));
    return {a:value(item.a), b:value(item.b)};
  };
  let mode = "home", example = null, fresh = !incoming;
  function setExample(item) {
    if (!item && example && location.hash === "#" + example.id) {
      history.replaceState(null,"","#compare");
    }
    example = item;
    const paper = el("strategy").querySelector('[value="paper"]');
    paper.disabled = paper.hidden = !item?.paper;
    el("strategy").value = item?.paper ? "paper" : "shortest";
  }
  function showReplay(auto) {
    const custom = el("strategy").querySelector('[value="built"]');
    const active = mode === "compare" ? el("comparison").value.split(",") : [game.algorithm];
    custom.hidden = custom.disabled = !active.includes(game.built?.algorithm);
    if (custom.disabled && el("strategy").value === "built") el("strategy").value = "shortest";
    showStart(el("example-note"));
    el("example-note").hidden = !example ||
      (["gap","exact"].includes(example.id) && (mode !== "compare" || !el("comparison").value.includes("euclidean"))) || (example.paper && el("strategy").value !== "paper") ||
      (!example.paper && el("strategy").value !== "shortest" && example.id !== "greedy");
    setNotation(el("example-note"),example ? example.title + " · " + example.detail : "");
    if (el("strategy").value === "built") {
      el("example-note").hidden = false;
      el("example-note").textContent = Replay.names[game.built.algorithm] + " follows your chosen centers." +
        (mode === "compare" ? " The other panels search for shortest routes." : " Choose Shortest route to check for a shortcut.");
    }
    Replay.start(game,mode === "compare",auto);
  }
  function updateRelatedLinks() {
    el("trap-link").href = SeedLink.href("euclids-trap",game);
    const covers = new URL("../ugly-sweater-theorem/",location.href);
    if (location.protocol === "file:") covers.pathname += "index.html";
    covers.searchParams.set("m",game.field.m);
    el("covers-link").href = el("covers-example").href = covers.href;
  }

  const nav = el("algorithm-nav"), toggle = el("algorithms"), links = el("algorithm-links");
  function expandAlgorithms(open) {
    toggle.setAttribute("aria-expanded",String(open));
    links.hidden = !open;
  }
  toggle.onclick = () => expandAlgorithms(links.hidden);
  links.onclick = () => expandAlgorithms(false);
  nav.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      expandAlgorithms(false);
      toggle.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      expandAlgorithms(true);
      const items = [...links.querySelectorAll("a")];
      const down = event.key === "ArrowDown";
      const index = items.indexOf(document.activeElement);
      items[index < 0 ? (down ? 0 : items.length-1) :
        (index + (down ? 1 : -1) + items.length) % items.length].focus();
    }
  });
  for (const type of ["click","focusin"]) document.addEventListener(type,event => {
    if (!nav.contains(event.target)) expandAlgorithms(false);
  });

  function navigate() {
    Replay.stop();
    const key = location.hash.slice(1);
    const item = fresh && key === "compare" ? examples[0] : examples.find(e => e.id === key);
    mode = item ? "compare" : ["euclidean","bianchi","dh","compare","euclidean-solution","bianchi-solution","dh-solution"].includes(key) ? key : "home";
    const algorithm = mode === "compare" || mode === "home" ? "bianchi" : mode.replace("-solution","");
    const single = mode === algorithm;
    el("home").hidden = mode !== "home";
    el("single").hidden = !single;
    el("viewer").hidden = single || mode === "home";
    for (const link of el("modes").querySelectorAll("a")) {
      if (link.hash.slice(1) === mode.replace("-solution","")) link.setAttribute("aria-current","page");
      else link.removeAttribute("aria-current");
    }
    expandAlgorithms(false);
    toggle.classList.toggle("active",!!links.querySelector("[aria-current]"));
    window.scrollTo(0,0);
    updateRelatedLinks();
    if (mode === "home") return;
    const classical = algorithm === "euclidean";
    if (fresh && classical) {
      game = new M.Game(M.fieldFor(-1n),gaussianSeed,algorithm);
      updateRelatedLinks();
    }
    fresh = false;
    el("euclidean-rule").hidden = !classical;
    el("integer-note").hidden = !classical;
    el("fraction-note").hidden = classical;
    el("denominator").closest("label").hidden = classical;
    el("quotient-symbol").textContent = classical ? "q" : "q/p";
    el("division-label").textContent = classical ? "Euclidean divisions" : "Generalized divisions";
    el("algorithm-title").textContent = Replay.names[algorithm];
    el("algorithm-detail").innerHTML = classical
      ? "Use only unit disks. A gap can stop the algorithm." : algorithm === "dh"
      ? "Carry <i class=math>b</i> forward and preserve the ideal class." : "Use <i class=math>sq + tp = 1</i> to preserve the ideal.";
    el("bianchi-rule").hidden = algorithm !== "bianchi";
    el("dh-rule").hidden = algorithm !== "dh";
    if (classical) el("trap-options").replaceChildren(Replay.trapLinks(game));
    if (classical && example?.paper) setExample(null);
    if (item) {
      if (["gap","exact"].includes(item.id)) el("comparison").value = "euclidean,bianchi,dh";
      setExample(item);
      resetRun(M.fieldFor(BigInt(item.m)),null,inputPair(item),algorithm);
    } else if (mode.endsWith("-solution")) {
      if (game.algorithm !== algorithm) {
        game = new M.Game(game.field,null,algorithm,game);
        solutions = new Map();
      }
      showReplay(true);
    } else if (single && game.algorithm === algorithm && !edit && !placing) {
      el("field").value = game.field.m;
      setInputs(game.seed);
      createLegend();
      refreshRun();
      resetView();
    } else resetRun(game.field,game.seed,game,algorithm);
  }
  for (const list of document.querySelectorAll(".examples")) {
    for (const item of examples) {
      const link = document.createElement("a");
      link.href = "#" + item.id;
      link.innerHTML = '<span class="ring-tag"></span><span><strong></strong><small></small></span><span aria-hidden="true">→</span>';
      link.querySelector("strong").textContent = item.title;
      link.onclick = () => {
        el("examples-dialog").close();
        if (location.hash === link.hash) navigate();
      };
      setNotation(link.querySelector(".ring-tag"),"R₋"+M.sub(-item.m));
      setNotation(link.querySelector("small"), item.detail);
      list.append(link);
    }
  }
  el("open-rings").onclick = () => {
    Replay.pause();
    RingGallery.open(game.field.m,mode,(m,algorithm) => {
      const field = M.fieldFor(BigInt(m));
      const chosen = mode === "compare" ? game.algorithm : algorithm;
      const seed = chosen === "euclidean" && m === -1 ? gaussianSeed : M.defaultSeed(field);
      fresh = false;
      resetRun(field,seed,null,chosen);
      if (mode === "home" || mode.endsWith("-solution")) location.hash = chosen;
    });
  };
  el("examples-menu").onclick = () => el("examples-dialog").showModal();
  el("solve").onclick = () => { location.hash = game.algorithm + "-solution"; };
  el("return-game").onclick = () => { location.hash = game.algorithm; };
  el("generate").onclick = () => el("new-challenge").click();
  el("comparison").onchange = () => showReplay(false);
  el("strategy").onchange = () => showReplay(false);
  for (const select of [el("pair-field"),el("replay-field")]) select.innerHTML = el("field").innerHTML;
  el("replay-field").onchange = event => {
    const field = M.fieldFor(BigInt(event.target.value));
    resetRun(field,defaultSeed(field));
  };
  for (const button of document.querySelectorAll("[data-pair]")) button.onclick = () => {
    el("pair-field").value = game.field.m;
    for (const key of ["au","av","bu","bv"]) el(key).value = game[key[0]][key[1]];
    el("pair-error").textContent = "";
    el("pair-dialog").showModal();
  };
  el("pair-form").onsubmit = event => {
    event.preventDefault();
    try {
      const read = key => {
        const z = M.parseCoordinates(el(key+"u").value,el(key+"v").value);
        if (z.d !== 1n) throw new Error("Use integer coefficients for a₀ and b₀.");
        return z;
      };
      const a = read("a"), b = read("b");
      if (!b.u && !b.v) throw new Error("The denominator b₀ must be nonzero.");
      el("pair-dialog").close();
      setExample(null);
      resetRun(M.fieldFor(BigInt(el("pair-field").value)),null,{a,b});
    } catch (error) { setNotation(el("pair-error"),error.message); }
  };

  for (const button of document.querySelectorAll("[data-build]")) button.onclick = () => {
    Replay.pause();
    SeedBuilder.open(game,(field,algorithm,pair,play) => {
      const compare = mode === "compare" && play;
      if (compare && !el("comparison").value.split(",").includes(algorithm))
        el("comparison").value = "euclidean,bianchi,dh";
      setExample(null);
      const custom = el("strategy").querySelector('[value="built"]');
      custom.disabled = custom.hidden = false;
      el("strategy").value = "built";
      const target = compare ? "compare" : algorithm + (play ? "-solution" : "");
      if (target === mode) {
        resetRun(field,null,pair,algorithm,0,play);
      } else {
        game = new M.Game(field,null,algorithm,pair);
        solutions = new Map();
        placing = false;
        edit = review = null;
        location.hash = target;
      }
    });
  };

  // The home illustrations use actual paths on the same lattice as the game.
  const classicalArt = M.solution(new M.Game(M.fieldFor(-1n),gaussianSeed,"euclidean"));
  let art;
  do { art = classicalArt.next(); } while (!art.done);
  Replay.drawArt("euclidean-art",art.value);
  const illustrations = [["bianchi",2],["dh",0],["bianchi",0]];
  for (const [i,id] of ["bianchi","dh","compare"].entries()) {
    const [alg,index] = illustrations[i], item = examples[index];
    const seed = new M.Game(initialField,null,alg,inputPair(item));
    const route = M.solution(seed);
    let r;
    do { r = route.next(); } while (!r.done);
    Replay.drawArt(id+"-art",r.value);
  }
  setExample(null);
  window.addEventListener("hashchange",navigate);
  navigate();
})();
