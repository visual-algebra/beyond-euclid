"use strict";

const SeedBuilder = (() => {
  const M = DHMath, el = id => document.getElementById("build-"+id);
  const dialog = document.getElementById("builder");
  const alg = el("alg"), field = el("field"), canvas = el("plane");
  field.innerHTML = document.getElementById("field").innerHTML;
  let plot, centers = [], result, accept, selected = null;
  function displayCenter(target,c) {
    if (c.d === 1n) return Notation.write(target,M.format(c));
    const math = document.createElementNS("http://www.w3.org/1998/Math/MathML","math");
    const terms = M.format(M.element(c.u,c.v)).match(/\d+|[ω+−]/g);
    const top = terms.map(t=>t === "ω" ? "<mi>ω</mi>" : /\d/.test(t) ? "<mn>"+t+"</mn>" : "<mo>"+t+"</mo>").join("");
    math.innerHTML = "<mfrac><mrow>"+top+"</mrow><mn>"+c.d+"</mn></mfrac>";
    target.replaceChildren(math);
  }

  function drawSelection(board,box) {
    const ctx = board.ctx;
    if (board.hover?.kind === "center")
      board.disk(board.hover.value,box,"#b93528","#be332418",2,true);
    const marks = new Map();
    centers.forEach((c,i) => {
      const key = [c.u,c.v,c.d].join("/");
      if (!marks.has(key)) {
        const active = selected === null || M.equal(c,selected.center);
        board.disk(c,box,active ? "#ae382e" : "#bd9187",active ? "#c9342118" : null,active ? 2.5 : 1);
        marks.set(key,{point:board.screen(c,box),indices:[]});
      }
      marks.get(key).indices.push(i+1);
    });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 13px system-ui";
    for (const {point:{x,y},indices} of marks.values()) {
      const text = indices.join(",");
      const w = Math.max(24,ctx.measureText(text).width+12);
      ctx.beginPath();
      ctx.roundRect(x-w/2,y-12,w,24,12);
      ctx.fillStyle = "#ae382e";
      ctx.fill();
      ctx.strokeStyle = "#fffef9";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fffef9";
      ctx.fillText(text,x,y);
    }
    if (selected) {
      const pt = board.screen(selected.point,box);
      if (board.within(pt,box)) {
        ctx.beginPath();
        ctx.arc(pt.x,pt.y,selected.point === selected.center ? 15 : 6,0,Math.PI*2);
        ctx.lineWidth = selected.point === selected.center ? 3 : 2;
        ctx.strokeStyle = selected.point === selected.center ? "#1857a1" : "#fff";
        ctx.fillStyle = "#1857a1";
        if (selected.point !== selected.center) ctx.fill();
        ctx.stroke();
      }
    }
  }

  function calculation() {
    selected = null;
    el("calculation").hidden = !result;
    const body = el("steps");
    body.replaceChildren();
    if (!result) return;
    const classical = alg.value === "euclidean";
    const formula = classical ? "(qa − b, a)" : alg.value === "dh" ? "(qa − b, pa)" : "(qa − tb, pa + sb)";
    el("rule").innerHTML = "Start at the last center " +
      (classical ? "<i>q</i> with the pair <i>(q, 1)</i>." : "<i>q/p</i> with the pair <i>(q, p)</i>.") +
      " For each earlier disk, replace <i>(a, b)</i> by <i>" + formula + "</i>." +
      (alg.value === "bianchi" ? " Here <i>sq + tp = 1</i>." : "");
    el("scale").hidden = alg.value !== "dh" || centers.slice(0,-1).every(c=>c.d===1n);
    result.backwards.forEach((step,i) => {
      const row = body.insertRow();
      const k = centers.length-i-1;
      const button = document.createElement("button");
      button.textContent = String(k+1);
      button.setAttribute("aria-label","Show disk "+(k+1));
      button.setAttribute("aria-pressed","false");
      row.insertCell().append(button);
      const center = row.insertCell();
      displayCenter(center,step.center);
      if (step.s && alg.value === "bianchi") {
        const coeffs = document.createElement("small");
        Notation.write(coeffs,"s = "+M.format(step.s)+", t = "+M.format(step.t));
        center.append(coeffs);
      }
      Notation.write(row.insertCell(),"("+M.format(step.a)+", "+M.format(step.b)+")");
      Notation.write(row.insertCell(),"z"+M.sub(k)+" = "+M.format(step.point));
      row.onclick = () => {
        selected = selected === step ? null : step;
        for (const r of body.rows) {
          const on = r === row && !!selected;
          r.classList.toggle("selected",on);
          r.querySelector("button").setAttribute("aria-pressed",String(on));
        }
        if (selected) {
          plot.showPoint(selected.point);
          const rect = canvas.getBoundingClientRect();
          if (rect.bottom < 130 || rect.top > window.innerHeight) canvas.scrollIntoView({block:"center"});
        }
        plot.invalidate();
      };
    });
  }

  function update() {
    plot.invalidate();
    const list = el("list"), output = el("output");
    list.replaceChildren();
    centers.forEach((c,i) => {
      const row = document.createElement("li");
      const value = document.createElement("span");
      displayCenter(value,c);
      row.append(value);
      if (i === centers.length-1) {
        const tag = document.createElement("small");
        tag.textContent = "Exact";
        row.append(tag);
      }
      const remove = document.createElement("button");
      remove.setAttribute("aria-label","Remove center "+(i+1));
      remove.textContent = "×";
      remove.onclick = () => { centers.splice(i,1); update(); };
      row.append(remove);
      list.append(row);
    });
    el("undo").disabled = el("clear").disabled = !centers.length;
    output.replaceChildren();
    result = null;
    if (!centers.length) output.textContent = "Choose the first disk center on the plot.";
    else {
      try {
        result = M.buildSeed(plot.state.game.field,alg.value,centers);
        const title = document.createElement("strong");
        const n = centers.length-1;
        title.textContent = n + (n === 1 ? " inversion" : " inversions") + " + exact division";
        output.append(title);
        for (const [symbol,z] of [["a₀",result.a],["b₀",result.b],["z₀",result.seed]]) {
          const line = document.createElement("div");
          Notation.write(line,symbol+" = "+M.format(z));
          output.append(line);
        }
      } catch (error) { output.textContent = error.message; }
    }
    calculation();
    output.classList.toggle("invalid",!!centers.length && !result);
    el("play").disabled = el("use").disabled = !result;
  }

  function add(center) {
    centers.push(center);
    update();
  }
  function hover(hit) {
    if (hit?.kind === "center") {
      displayCenter(el("readout"),hit.value);
      el("readout").prepend("Center  ");
    }
    else el("readout").textContent = "Drag to pan · Scroll to zoom";
  }
  function resetView() {
    plot.resetView();
    const f = plot.state.game.field;
    plot.view.x = f.limit === 2n ? 1.25 : .25;
    plot.view.y = f.height/2;
    if (f.limit === 2n) plot.view.spanY = Math.max(plot.view.spanY,3.2*(canvas.clientHeight-52)/Math.max(1,canvas.clientWidth-62));
    plot.invalidate();
  }
  function configure() {
    const f = M.fieldFor(BigInt(field.value));
    const game = new M.Game(f,M.element(0n),alg.value);
    const state = {game,review:null,restricted:false,canPlay:true};
    if (!plot) plot = new DHPlot(canvas,state,{
      drawSelection,hover,
      pick(hit) {
        if (hit?.kind === "center") add(hit.value);
        else el("readout").textContent = "Click the dot at the center of a disk.";
      },
      enter() {
        if (plot.hover?.kind === "center") add(plot.hover.value);
        else { dialog.querySelector("details").open = true; el("u").focus(); }
      }
    });
    else plot.setState(state);
    el("p").replaceChildren();
    for (let i=1; i<=Number(game.field.limit); i++) el("p").add(new Option(String(i),String(i)));
    resetView();
    update();
  }
  alg.onchange = configure;
  field.onchange = configure;
  el("undo").onclick = () => { centers.pop(); update(); };
  el("clear").onclick = () => { centers = []; update(); };
  el("in").onclick = () => plot.zoom(1.5);
  el("out").onclick = () => plot.zoom(1/1.5);
  el("fit").onclick = resetView;
  el("example").onclick = () => {
    alg.value = "dh";
    field.value = "-19";
    centers = [0n,4n,2n].map(u=>M.element(u,1n,2n));
    configure();
  };
  el("form").onsubmit = event => {
    event.preventDefault();
    try {
      const p = BigInt(el("p").value);
      const q = M.parseCoordinates(el("u").value,el("v").value);
      if (q.d !== 1n) throw new Error("Both coefficients must be integers.");
      const c = M.element(q.u,q.v,p);
      if (c.d !== p || !M.isCenter(plot.state.game.field,c)) throw new Error("Choose v relatively prime to p.");
      plot.showPoint(c);
      add(c);
      hover({kind:"center",value:c});
    } catch (error) { el("readout").textContent = error.message; }
  };
  for (const action of ["use","play"]) el(action).onclick = () => {
    if (!result) return;
    dialog.close();
    accept(M.fieldFor(BigInt(field.value)),alg.value,result,action === "play");
  };
  function open(game,onAccept) {
    accept = onAccept;
    alg.value = game.built?.algorithm ?? game.algorithm;
    field.value = game.field.m;
    centers = game.built?.centers.slice() ?? [];
    dialog.querySelector("details").open = false;
    hover(null);
    dialog.showModal();
    configure();
    dialog.scrollTop = 0;
  }
  return {open};
})();
