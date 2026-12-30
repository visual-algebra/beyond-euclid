"use strict";

const RingGallery = (() => {
  const el = id => document.getElementById(id);
  const rings = [-1,-2,-3,-7,-11,-19,-43,-67,-163];
  function preview(m,extended) {
    const f = DHMath.fieldFor(BigInt(m));
    const ps = extended ? Array.from({length:Number(f.limit)},(_,i)=>i+1) : [1];
    const canvas = document.createElement("canvas");
    canvas.width=600; canvas.height=300;
    canvas.setAttribute("aria-hidden","true");
    const ctx = canvas.getContext("2d");
    ctx.translate(300,150);
    ctx.scale(40,-40);
    const markers = [];
    for (const p of ps) {
      const disks = new Path2D(), dots = new Path2D();
      const r = 1/p, rows = Math.ceil(4.8*p/f.height)+p;
      for (let j=-rows;j<=rows;j++) {
        if (!f.rows[p][Math.abs(j%p)]) continue;
        const y = f.height*(j/p-.5);
        if (Math.abs(y)>3.75+r) continue;
        const shift = (f.shift*j)%1;
        for (let i=-Math.ceil(7.5*p)-2;i<=Math.ceil(7.5*p)+2;i++) {
          const x = (i+shift)/p;
          disks.moveTo(x+r,y);
          disks.arc(x,y,r,0,Math.PI*2);
          const dot = p === 1 ? .126 : .066;
          dots.moveTo(x+dot,y);
          dots.arc(x,y,dot,0,Math.PI*2);
        }
      }
      const hue = [0,164,15,225,42,300,190,340][p];
      ctx.fillStyle = 'hsl('+hue+' 42% 43% / .12)';
      ctx.fill(disks);
      ctx.lineWidth=.038;
      ctx.strokeStyle = 'hsl('+hue+' 43% 34% / .78)';
      ctx.stroke(disks);
      markers.push({dots,color:p === 1 ? '#103f34' : 'hsl('+hue+' 56% 32%)'});
    }
    for (const {dots,color} of markers.reverse()) {
      ctx.fillStyle = color;
      ctx.fill(dots);
    }
    return {canvas,ps};
  }

  function open(current,mode,apply) {
    const dialog = el("ring-gallery"), grid = el("ring-grid");
    const switches = [...dialog.querySelectorAll("#ring-switch button")];
    function render(extended) {
      switches.forEach((button,i)=>button.setAttribute("aria-pressed",String(!!i===extended)));
      grid.replaceChildren();
      for (const m of rings) {
        const button = document.createElement("button");
        const {canvas,ps} = preview(m,extended);
        const label = document.createElement("span");
        label.innerHTML = '<i>R</i><sub>−'+(-m)+'</sub>';
        const detail = document.createElement("small");
        detail.textContent = extended ? "p = "+ps.join(", ") : m < -11 ? "Gaps" : "Full coverage";
        if (m===Number(current)) button.setAttribute("aria-current","true");
        button.append(canvas,label,detail);
        button.onclick = () => {
          dialog.close();
          apply(m,algorithm);
        };
        grid.append(button);
      }
    }
    switches.forEach((button,i)=>button.onclick=()=>render(!!i));
    const home = mode === "home";
    el("ring-switch").hidden = mode !== "compare";
    el("ring-algorithms").hidden = !home;
    let algorithm;
    const names = Object.keys(Replay.names);
    function select(id) {
      algorithm = id;
      const extended = id !== "euclidean";
      el("ring-note").textContent = mode === "compare"
        ? "Switch between unit disks and Minkowski covers. Choose a ring to compare the algorithms there."
        : (extended ? "Minkowski covers" : "Unit disks") + " · Choose a ring to play " + Replay.names[id] + ".";
      [...el("ring-algorithms").children].forEach((b,i)=>{
        b.setAttribute("aria-pressed",String(names[i]===id));
        b.onclick = () => select(names[i]);
      });
      render(extended);
    }
    select(home ? "euclidean" : mode === "compare" ? "bianchi" : mode.replace("-solution",""));
    dialog.showModal();
    dialog.scrollTop=0;
  }
  return {open};
})();
