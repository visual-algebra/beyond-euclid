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
    plot.view = extents.bound ? {x:0,y:0,spanX:2*extents.bound,spanY:2*extents.bound} : {x:stats.x,y:stats.y,spanY};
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
      ideal:"(" + M.format(run.principal(a,b)) + ")", pair:pair(a,b), norm:M.normNumerator(run.field,b),
      point:move ? move.after : run.seed,
      coefficients:move?.s ? "s = " + M.format(move.s) + ", t = " + M.format(move.t) : ""
    };
  }

  function trapLinks(run) {
    const links = document.createElement("div");
    links.className = "trap-links";
    for (const [label,url] of [["Try Bianchi","#bianchi"],["Try Dedekind–Hasse","#dh"],
        ["Explore Euclid’s Trap ↗",SeedLink.href("euclids-trap",run)]]) {
      const link = document.createElement("a");
      link.href = url;
      link.textContent = label;
      links.append(link);
    }
    return links;
  }

  function panel(run) {
    const card = document.createElement("section");
    card.className = "panel trajectory";
    card.innerHTML = '<header><h2></h2><button>Try it yourself →</button></header>' +
      '<div class="summary"></div><canvas></canvas><div class="current"></div>' +
      '<div class="ledger"><table><thead><tr><th><i>k</i></th><th><i>q/p</i> used</th><th><i>(a<sub>k</sub>, b<sub>k</sub>)</i></th><th><i>N(b<sub>k</sub>)</i></th><th>Ideal <i>I<sub>k</sub></i></th></tr></thead><tbody></tbody></table></div>';
    el("runs").append(card);
    const track = trackFor(run,card.querySelector("canvas"));
    const title = names[run.algorithm];
    track.plot.canvas.setAttribute("aria-label", title + " solution path");
    card.querySelector("h2").textContent = title;
    card.querySelector("button").hidden = !el("return-game").hidden;
    card.querySelector("button").onclick = () => { location.hash = run.algorithm; };
    const summary = card.querySelector(".summary");
    if (run.algorithm === "euclidean") {
      card.querySelector("th:nth-child(2)").innerHTML = "<i>q</i> used";
    }
    if (!run.final) {
      summary.classList.add("blocked");
      summary.textContent = blocked(run);
      const note = document.createElement("div");
      note.className = "gap-message";
      const headline = document.createElement("strong");
      headline.textContent = "You’re caught in Euclid’s trap!";
      note.append(headline,run.noReducingRoute
        ? "No strictly norm-decreasing route reaches a quadratic integer."
        : "No reducing quotient exists at the end of this route.");
      note.append(" At the last point, no quadratic integer is strictly less than one unit away.",trapLinks(run));
      card.querySelector(".current").after(note);
    } else summary.textContent = run.moves.length + (run.moves.length === 1 ? " inversion" : " inversions") +
      "  ·  Distance " + fixed(track.stats.distance) + "  ·  Largest jump " + fixed(track.stats.largest);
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
      for (const value of [e.center,e.pair,e.norm,e.ideal]) Notation.write(row.insertCell(),value);
      row.onclick = () => seek(n);
      return row;
    });
    return track;
  }

  let playLabel = "▶ Play solution";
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
      track.selected = n;
      const e = track.entries[n];
      Notation.write(track.caption,e.title + "  ·  I" + M.sub(n) + " = " + e.ideal + "  ·  " + (e.point ? "z" + M.sub(n) + " = " + fraction(e.point) :
        "b" + M.sub(n) + " = 0") + (e.coefficients ? "  ·  " + e.coefficients : ""));
    }
    el("step").value = time;
    el("progress").textContent = Math.floor(time) + " / " + length;
    el("previous").disabled = el("rewind").disabled = !time;
    el("next").disabled = time >= length;
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
    el("play").textContent = !time ? playLabel : time >= length ? "↻ Replay" : "▶ Resume";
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
    el("viewer-heading").textContent = both ? "Find your own path" : "Explore the route";
    el("viewer-tip").innerHTML = both
      ? "Choose <b>Try it yourself</b> to play from the same starting pair. Can you find a shorter path?"
      : "Use the arrows to inspect each division, or go back to the game to try another path.";
    const algorithms = both ? el("comparison").value.split(",") : [game.algorithm];
    el("runs").classList.toggle("triple", algorithms.length === 3);
    const searches = algorithms.map(alg => M.solution(new M.Game(game.field,null,alg,game),el("strategy").value));
    const runs = [];
    el("replay-title").textContent = both ? "Compare algorithms" : names[game.algorithm] + " solution";
    el("replay-field").value = game.field.m;
    el("return-game").hidden = both;
    el("replay-status").textContent = "Finding routes…";
    const controls = el("viewer").querySelectorAll("#play,.player :is(button,input)");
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
      const bound = runs.every(r=>r.fits) ? game.bound : 0;
      if (game.bound) el("replay-status").textContent = bound
        ? "Fixed window · ±" + bound + " on both axes"
        : "This selection exceeds the requested window. Showing the full route. Generate a new challenge to fit these algorithms.";
      extents = {bound,width:Math.max(...tracks.map(t=>t.stats.width)),height:Math.max(...tracks.map(t=>t.stats.height))};
      length = Math.max(...runs.map(steps));
      el("step").max = length;
      const stalled = !both && !runs[0].final;
      playLabel = !length ? "No moves" : stalled ? "▶ Play route" : "▶ Play solution";
      el("play-instructions").hidden = stalled;
      if (stalled) {
        el("replay-title").textContent = "Euclidean route";
        el("viewer-heading").textContent = length ? "A path into a gap" : "The starting seed is in a gap";
        el("viewer-tip").textContent = length ? "Follow the steps to see where the unit disks stop covering the path."
          : "There is no first inversion. Try the original pair with a generalized algorithm below.";
      }
      controls.forEach(c => c.disabled = !length);
      seek(0);
      if (auto && length) play();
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
          const heading = names[run.algorithm]+"   ·   ";
          ctx.fillText(heading,x,32,width-110);
          const ringX = x + Math.min(ctx.measureText(heading).width,width-110);
          Notation.indexed(ctx,ring(field),23).draw(ringX,32);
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
          ctx.fillText("I = "+e.ideal+"    N(b) = "+e.norm,x,520,width-35);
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
  return {start,stop,pause,drawArt,names,trapLinks};
})();
