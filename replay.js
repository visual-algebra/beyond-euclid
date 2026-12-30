"use strict";

const Replay = (() => {
  const M = DHMath, el = id => document.getElementById(id);
  const names = { euclidean:"Euclidean", bianchi: "Bianchi", dh: "Dedekind–Hasse" };
  const pair = (a,b) => "(" + M.format(a) + ", " + M.format(b) + ")";
  const ring = f => "R₋" + M.sub(-f.m);
  const fixed = n => n.toFixed(2);
  const steps = run => run.moves.length + (run.final ? 1 : 0);
  const blocked = run => run.moves.length ? "Stuck after " + run.moves.length +
    (run.moves.length === 1 ? " inversion" : " inversions") : "No reducing quotient at the seed";
  const fraction = z => z.d === 1n ? M.format(z) : "(" + M.format(M.element(z.u,z.v)) + ")/" + z.d;

  function metrics(run) {
    const points = [run.seed, ...run.moves.map(m => m.after)].map(z => M.cartesian(run.field,z));
    const jumps = run.moves.map(m => {
      const v = M.cartesian(run.field,M.subtract(m.after,m.before));
      return Math.hypot(v.x,v.y);
    });
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    return { x:(minX + maxX)/2, y:(minY + maxY)/2, width:maxX-minX, height:maxY-minY,
      distance:jumps.reduce((a,b) => a+b,0), largest:Math.max(0,...jumps) };
  }

  // Share the scale between panels. Each trajectory is centered in its
  // own window so a large translation doesn't push a path off the plot.
  function drawPlot(track, time, extents, art = false, motion = el("motion").value) {
    const {plot, run, stats} = track, size = plot.size ?? plot.canvas;
    const w = size.clientWidth, h = size.clientHeight;
    // At this scale adjacent lattice points are below floating-point
    // resolution. Do not iterate indistinguishable tick positions.
    if (![stats.x,stats.y,extents.width,extents.height].every(x => Math.abs(x) <= 1e12)) {
      plot.canvas.width = w;
      plot.canvas.height = h;
      plot.ctx.font = "15px system-ui";
      plot.ctx.fillText("Path outside plotting range. See the exact values below.",12,40,w-24);
      return;
    }
    if (!w || !h) return;
    const n = Math.min(Math.floor(time), steps(run));
    const k = Math.min(n,run.moves.length);
    const point = k ? run.moves[k-1].after : run.seed;
    const move = run.moves[n], t = Math.max(0, Math.min(1,(time - n - .1)/.84));
    const current = n === steps(run);
    const game = {field:run.field, seed:run.seed, point, moves:run.moves.slice(0,k), final:current && run.final};
    plot.state = {game, review:null, showArrows:true, fadeMoves:!art, art,
      transit:move && motion !== "step" && t > 0 ? {move, curved:motion === "curve", t:t*t*(3-2*t)} : null};
    plot.hover = move && time > n ? {value:move.center,endCenter:move.endCenter} : null;
    const ratio = art ? w/h : Math.max(.1,(w-62)/(h-52));
    const spanY = Math.max(art ? 2.7 : 3.1, (extents.width+1.25)/ratio, extents.height+1.25);
    plot.view = {x:stats.x,y:stats.y,spanY};
    plot.draw();
  }

  function trackFor(run,canvas) {
    return {run,stats:metrics(run),plot:new DHPlot(canvas,{game:run})};
  }

  function drawArt(id,run) {
    const canvas = el(id), track = trackFor(run,canvas);
    new ResizeObserver(() => drawPlot(track,steps(run),track.stats,true)).observe(canvas);
  }

  function entry(run,n) {
    const move = n ? run.moves[n-1] ?? run.final : null;
    const a = move?.nextA ?? run.a, b = move?.nextB ?? run.b;
    return {
      title:!n ? "Seed" : move.norm ? "Inversion " + n : "Exact division",
      center:move ? fraction(move.center) : "—",
      ideal:"(" + M.format(run.principal(a,b)) + ")", pair:pair(a,b), norm:M.normNumerator(run.field,b), index:M.idealIndex(run.field,a,b),
      point:move ? move.after : run.seed,
      coefficients:move?.s ? "s = " + M.format(move.s) + ", t = " + M.format(move.t) : ""
    };
  }

  function panel(run) {
    const card = document.createElement("section");
    card.className = "panel trajectory";
    card.innerHTML = '<header><h2></h2><button>Play this seed →</button></header>' +
      '<div class="summary"></div><canvas></canvas><div class="current"></div>' +
      '<div class="ledger"><table><thead><tr><th>k</th><th>q/p used</th><th>(aₖ, bₖ)</th><th>N(bₖ)</th><th>N(Iₖ)</th></tr></thead><tbody></tbody></table></div>';
    el("runs").append(card);
    const track = trackFor(run,card.querySelector("canvas"));
    const title = names[run.algorithm];
    track.plot.canvas.setAttribute("aria-label", title + " solution path");
    card.querySelector("h2").textContent = title;
    card.querySelector("button").hidden = !el("return-game").hidden;
    card.querySelector("button").onclick = () => { location.hash = run.algorithm; };
    const summary = card.querySelector(".summary");
    if (run.algorithm === "euclidean") {
      const link = document.createElement("a");
      link.href = SeedLink.href("euclids-trap",run);
      link.textContent = "Explore this seed in Euclid’s trap ↗";
      card.querySelector("button").replaceWith(link);
      card.querySelector("th:nth-child(2)").textContent = "q used";
    }
    if (!run.final) {
      summary.classList.add("blocked");
      summary.textContent = blocked(run);
      const note = document.createElement("div");
      note.className = "gap-message";
      note.textContent = run.noReducingRoute
        ? "No strictly norm-decreasing route reaches a quadratic integer."
        : "No reducing quotient exists at the end of this route.";
      note.append(" Can you escape by allowing the norm to increase?");
      card.querySelector(".current").after(note);
    } else summary.textContent = run.moves.length + (run.moves.length === 1 ? " inversion" : " inversions") +
      "  ·  Distance " + fixed(track.stats.distance) + "  ·  Largest jump " + fixed(track.stats.largest);
    track.ledger = card.querySelector(".ledger");
    track.caption = card.querySelector(".current");
    track.entries = Array.from({length:steps(run)+1}, (_,n) => entry(run,n));
    const body = card.querySelector("tbody");
    track.rows = track.entries.map((e,n) => {
      const row = body.insertRow();
      row.hidden = n > 0;
      const jump = document.createElement("button");
      jump.textContent = n;
      jump.setAttribute("aria-label", "Show " + title + " " + e.title.toLowerCase());
      row.insertCell().append(jump);
      for (const value of [e.center,e.pair,e.norm,e.index]) row.insertCell().textContent = value;
      const principal = document.createElement("span");
      principal.className = "principal";
      principal.textContent = "I" + M.sub(n) + " = " + e.ideal;
      row.cells[2].append(principal);
      row.onclick = () => seek(n);
      return row;
    });
    return track;
  }

  let tracks = [], extents, time = 0, length = 0, frame, previous, version = 0;
  const speed = () => Number(el("speed").value) / 1550;
  function paint() {
    for (const track of tracks) {
      drawPlot(track,time,extents);
      const n = Math.min(Math.floor(time),steps(track.run));
      if (track.selected === n) continue;
      track.rows[track.selected]?.classList.remove("selected");
      track.rows.forEach((row,i) => { row.hidden = i > n; });
      track.rows[n].classList.add("selected");
      const rect = track.rows[n].getBoundingClientRect(), box = track.ledger.getBoundingClientRect();
      if (rect.top < box.top+32 || rect.bottom > box.bottom) {
        track.ledger.scrollTop += rect.top - box.top - box.height/2;
      }
      track.selected = n;
      const e = track.entries[n];
      track.caption.textContent = e.title + "  ·  I" + M.sub(n) + " = " + e.ideal + "  ·  " + (e.point ? "z" + M.sub(n) + " = " + fraction(e.point) :
        "b" + M.sub(n) + " = 0") + (e.coefficients ? "  ·  " + e.coefficients : "");
    }
    el("step").value = time;
    el("progress").textContent = Math.floor(time) + " / " + length;
    el("previous").disabled = el("rewind").disabled = !time;
    el("next").disabled = time >= length;
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
    el("play").textContent = !time ? "▶ Play solution" : time >= length ? "↻ Replay" : "▶ Resume";
  }
  function seek(t) {
    time = Math.max(0,Math.min(length,t));
    pause();
    paint();
  }
  function play() {
    if (frame) return pause();
    if (time >= length) time = 0;
    previous = null;
    el("play").textContent = "Ⅱ Pause";
    paint();
    function tick(now) {
      time = Math.min(length,time + Math.max(0, Math.min(120,now - (previous ?? now)))*speed());
      previous = now;
      paint();
      if (time >= length) pause();
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    version++;
    pause();
    tracks = [];
    el("runs").replaceChildren();
  }
  function start(game, both, auto) {
    stop();
    const token = version;
    el("comparison").hidden = !both;
    const algorithms = both ? el("comparison").value.split(",") : [game.algorithm];
    el("runs").classList.toggle("triple", algorithms.length === 3);
    const searches = algorithms.map(alg => M.solution(new M.Game(game.field,null,alg,game),el("strategy").value));
    const runs = [];
    el("replay-title").textContent = both ? "Compare algorithms" : names[game.algorithm] + " solution";
    el("replay-seed").textContent = ring(game.field) + "   ·   (a₀, b₀) = " + pair(game.a,game.b) + "   ·   z₀ = " + fraction(game.seed);
    el("replay-field").value = game.field.m;
    el("return-game").hidden = both;
    el("replay-status").textContent = "Finding routes…";
    const controls = el("viewer").querySelectorAll(".player :is(button,input)");
    controls.forEach(c => c.disabled = true);
    const started = performance.now();
    function resume() {
      if (token !== version) return;
      const start = performance.now();
      if (start-started > 1800 && el("strategy").value === "shortest") {
        el("replay-status").textContent = "Still checking for shorter routes. Choose Smallest remainder to skip this search.";
      }
      while (searches.length) {
        const next = searches[0].next();
        if (next.done) { runs.push(next.value); searches.shift(); }
        if (performance.now()-start > 10) return setTimeout(resume,0);
      }
      el("replay-status").textContent = "";
      tracks = runs.map(panel);
      extents = {width:Math.max(...tracks.map(t=>t.stats.width)),height:Math.max(...tracks.map(t=>t.stats.height))};
      length = Math.max(...runs.map(steps));
      el("step").max = length;
      controls.forEach(c => c.disabled = false);
      seek(0);
      if (auto) play();
    }
    resume();
  }

  function exportAnimation() {
    pause();
    const motion = el("motion").value;
    const clips = tracks.map(({run}) => trackFor(run,document.createElement("canvas")));
    const title = clips.map(c => names[c.run.algorithm]).join(" and ");
    const field = clips[0].run.field;
    AnimationExport.open({
      name:title + " · " + ring(field), duration:length/speed(),
      draw(ctx, t) {
        const scale = ctx.canvas.width/960, width = 960/clips.length;
        ctx.setTransform(scale,0,0,scale,0,0);
        ctx.fillStyle = "#fcfcf6";
        ctx.fillRect(0,0,960,540);
        for (const [i,clip] of clips.entries()) {
          const {plot,run,stats} = clip;
          const n = Math.min(steps(run),Math.floor(length*t)), e = entry(run,n);
          plot.size = {clientWidth:width-12,clientHeight:392,dpr:scale};
          drawPlot(clip,length*t,extents,false,motion);
          ctx.drawImage(plot.canvas,i*width+6,57,width-12,392);
          const x = i*width+20;
          ctx.fillStyle = "#224f40";
          ctx.font = "bold 23px Georgia";
          ctx.fillText(names[run.algorithm]+"   ·   "+ring(field),x,32,width-35);
          ctx.font = "15px system-ui";
          if (!run.final) {
            ctx.fillStyle = "#9a3e2b";
            ctx.fillText(blocked(run),x,54,width-35);
            ctx.fillStyle = "#224f40";
          } else ctx.fillText(run.moves.length+(run.moves.length===1?" inversion":" inversions")+"   ·   Distance "+fixed(stats.distance)+"   ·   Largest jump "+fixed(stats.largest),x,54,width-35);
          const label = !run.final && n === steps(run) ? "No reducing quotient" : e.title;
          ctx.fillText(label+(n ? (run.algorithm === "euclidean" ? "    q = " : "    q/p = ")+e.center : ""),x,470,width-35);
          ctx.font = "19px Georgia";
          ctx.fillText("(a, b) = "+e.pair,x,495,width-35);
          ctx.fillText("I = "+e.ideal+"    N(b) = "+e.norm+"    N(I) = "+e.index,x,520,width-35);
        }
        ctx.fillStyle="#224f40";
        ctx.fillRect(0,535,960*t,5);
      }
    });
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) el("motion").value = "step";
  el("motion").onchange = paint;
  el("play").onclick = play;
  el("rewind").onclick = () => seek(0);
  el("previous").onclick = () => seek(Math.ceil(time)-1);
  el("next").onclick = () => seek(Math.floor(time)+1);
  el("step").oninput = event => seek(event.target.valueAsNumber);
  el("export").onclick = exportAnimation;
  new ResizeObserver(() => { if (tracks.length) paint(); }).observe(el("runs"));
  return {start,stop,drawArt,names};
})();
