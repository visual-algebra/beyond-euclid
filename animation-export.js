// Canvas adaptation of the Visual Algebra MP4 and GIF writers.
"use strict";
const AnimationExport = (() => {
  // H.264 access units from WebCodecs go in one video track with one chunk.
  // Baseline AVC has no B frames, so decoding and display order coincide.
  const bytes=(...n)=>Uint8Array.of(...n),zeros=n=>new Uint8Array(n);
  const u16=n=>bytes(n>>>8,n),u32=n=>bytes(n>>>24,n>>>16,n>>>8,n);
  const ascii=s=>new TextEncoder().encode(s);
  const box=(name,...parts)=>new Blob([u32(8+parts.reduce((sum,p)=>sum+(p.size??p.byteLength),0)),ascii(name),...parts]);
  function mp4(samples,config,width,height,fps){
    const count=samples.length,zero=u32(0),one=u32(1),unit=u32(65536);
    const matrix=[unit,zero,zero,zero,unit,zero,zero,zero,u32(0x40000000)];
    const times=[zeros(8),u32(fps*1000),u32(count*1000)];
    const ftyp=box('ftyp',ascii('isom'),u32(512),ascii('isomiso2avc1mp41'));
    const mdat=box('mdat',...samples.map(s=>s.data));
    const video=box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),
      u32(72<<16),u32(72<<16),zero,u16(1),zeros(32),u16(24),u16(65535),box('avcC',config));
    const keys=samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]);
    const table=box('stbl',box('stsd',zero,one,video),box('stts',zero,one,u32(count),u32(1000)),
      box('stsc',zero,one,one,u32(count),one),box('stsz',zero,zero,u32(count),...samples.map(s=>u32(s.data.length))),
      box('stco',zero,one,u32(ftyp.size+8)),box('stss',zero,u32(keys.length),...keys));
    const mdia=box('mdia',box('mdhd',zero,...times,u16(0x55c4),u16(0)),
      box('hdlr',zero,zero,ascii('vide'),zeros(12),ascii('Visual Algebra\0')),
      box('minf',box('vmhd',one,zeros(8)),box('dinf',box('dref',zero,one,box('url ',one))),table));
    const track=box('trak',box('tkhd',u32(7),zeros(8),one,zero,times[2],zeros(16),...matrix,u32(width<<16),u32(height<<16)),mdia);
    const moov=box('moov',box('mvhd',zero,...times,unit,u16(256),zeros(10),...matrix,zeros(24),u32(2)),track);
    return new Blob([ftyp,mdat,moov],{type:'video/mp4'});
  }
  const videoConfig={codec:'avc1.420028',width:1920,height:1080,bitrate:6500000,framerate:24,latencyMode:'realtime',avc:{format:'avc'}};
  async function canVideo(){
    try{return (await VideoEncoder.isConfigSupported(videoConfig)).supported}catch{return false}
  }
  function videoWriter(canvas){
    const samples=[],fps=videoConfig.framerate;
    let config,error;
    const encoder=new VideoEncoder({output(chunk,meta){
      if(meta?.decoderConfig?.description)config=new Uint8Array(meta.decoderConfig.description);
      const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
      samples.push({data,key:chunk.type==='key'});
    },error:e=>error=e});
    encoder.configure(videoConfig);
    return {fps,async add(i){
      if(error)throw error;
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
      try{encoder.encode(frame,{keyFrame:i%(2*fps)===0})}finally{frame.close()}
      if(encoder.encodeQueueSize>8)await encoder.flush();
    },async result(){
      await encoder.flush();
      if(error||!config||!samples.length)throw error||Error('No AVC frames');
      return mp4(samples,config,canvas.width,canvas.height,fps);
    },close(){if(encoder.state!=='closed')encoder.close()}};
  }

  // A shared palette keeps flat fills stable between GIF frames. The first
  // 216 entries form a color cube. Reserve extra entries for inks and pastels.
  function gifWriter(canvas,ctx){
    const le=n=>bytes(n,n>>8),w=canvas.width,h=canvas.height;
    const palette=[];
    for(let r=0;r<=255;r+=51)for(let g=0;g<=255;g+=51)for(let b=0;b<=255;b+=51)palette.push(r,g,b);
    for(const hex of ('192f3b 1d3645 096b60 526471 095aff 00a347 c1dcff b5f5cc 003ec9 006f30 e4b7ff ffd4b7 ffdf92 3cac13 d287ff e7d9fa fbdedc d1e6fb dfe1e3 bde8d8 ffd3b1 c6dbff e2cef8 fff1ab ffcada b8e5ef e0e2be e5c9df c9dcde fadece e1e4e8 c2ddeb eed7c2 d8e8d8 e5d0d0 888888 aaaaaa bbbbbb dddddd eeeeee').split(' ')){
      const v=parseInt(hex,16);palette.push(v>>16,v>>8&255,v&255);
    }
    const cache=new Int16Array(32768).fill(-1);
    function index(r,g,b){
      const key=(r>>3)<<10|(g>>3)<<5|(b>>3);
      if(cache[key]>=0)return cache[key];
      let d=Infinity,best;
      for(let i=0;i<768;i+=3){
        const dist=(r-palette[i])**2+(g-palette[i+1])**2+(b-palette[i+2])**2;
        if(dist<d){best=i/3;d=dist;if(!dist)break}
      }
      return cache[key]=best;
    }
    const chunks=[ascii('GIF89a'),le(w),le(h),bytes(247,0,0),new Uint8Array(palette),bytes(33,255,11),
      ascii('NETSCAPE2.0'),bytes(3,1,0,0,0)];
    const pixels=new Uint8Array(w*h),dict=new Int32Array(4096*256);
    let first=true,delay;
    function add(){
      const data=ctx.getImageData(0,0,w,h).data;
      let l=w,t=h,r=-1,b=-1;
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
        const v=index(data[4*i],data[4*i+1],data[4*i+2]);
        if(v===pixels[i])continue;
        pixels[i]=v;
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      }
      if(first){l=t=0;r=w-1;b=h-1;first=false}
      if(r<l){const n=delay[0]+256*delay[1]+10;delay.set(le(n));return}
      delay=le(10);
      chunks.push(bytes(33,249,4,4),delay,bytes(0,0,44),le(l),le(t),le(r-l+1),le(b-t+1),bytes(0,8));
      // LZW with a 12-bit dictionary and GIF sub-blocks.
      let bits=9,next=258,buffer=0,used=0,prefix=-1;
      const stream=[];
      function emit(c){
        buffer|=c<<used;used+=bits;
        while(used>=8){stream.push(buffer&255);buffer>>>=8;used-=8}
        if(next===1<<bits&&bits<12)bits++;
      }
      dict.fill(0);emit(256);
      for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
        const v=pixels[y*w+x];
        if(prefix<0){prefix=v;continue}
        const key=prefix*256+v;
        if(dict[key]){prefix=dict[key];continue}
        emit(prefix);
        if(next<4096)dict[key]=next++;
        else{emit(256);dict.fill(0);bits=9;next=258}
        prefix=v;
      }
      emit(prefix);emit(257);
      if(used)stream.push(buffer&255);
      const blocks=[];
      for(let j=0;j<stream.length;j+=255)blocks.push(Math.min(255,stream.length-j),...stream.slice(j,j+255));
      chunks.push(new Uint8Array(blocks),bytes(0));
    }
    return {fps:10,add,result:()=>new Blob([...chunks,bytes(59)],{type:'image/gif'}),close(){}};
  }
  async function encode(source,format,signal,progress){
    const canvas=document.createElement('canvas'),video=format==='mp4';
    canvas.width=video?1920:960;canvas.height=video?1080:540;
    const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:!video});
    const writer=video?videoWriter(canvas):gifWriter(canvas,ctx);
    const count=Math.ceil(source.duration*writer.fps/1000),lead=Math.round(.45*writer.fps);
    const total=lead+count+Math.round(1.7*writer.fps);
    let lastYield=performance.now();
    try{
      for(let i=0;i<total;i++){
        if(signal.aborted)return;
        const t=Math.min(1,Math.max(0,(i-lead)/count));
        source.draw(ctx,t);
        await writer.add(i);
        if(performance.now()-lastYield>85){
          progress(i/total);
          await new Promise(r=>setTimeout(r,0));lastYield=performance.now();
        }
      }
      return await writer.result();
    }finally{writer.close();canvas.width=0}
  }
  let active=null;
  async function open(source){
    if(active)return;
    const host=document.createElement('div');
    active=host;
    const shadow=host.attachShadow({mode:'open'});
    shadow.innerHTML=`<style>
      dialog{width:min(380px,calc(100vw - 64px));border-radius:14px;border:1px solid #c7dad7;padding:22px 24px;background:#fff;color:#192f3b;font:15px/1.5 system-ui;box-shadow:0 14px 50px #19363626}
      dialog::backdrop{background:#122d3b54}
      h2{margin:0 0 8px;font:24px Georgia,serif}
      p{margin:8px 0 16px;color:#49616d;overflow-wrap:anywhere}
      button,a{font:inherit;color:#095f53;cursor:pointer;border:1px solid #c6d5d4;border-radius:9px;background:white;display:block;text-align:left;text-decoration:none}
      button:focus-visible,a:focus-visible{outline:3px solid #5dbea7}
      button:hover,a:hover{background:#edf9f5}
      button[data-type],a{box-sizing:border-box;width:100%;padding:10px 14px;margin-top:9px;font-weight:620}
      small{font-weight:400;color:#49616d;display:block;margin-top:2px}
      [hidden]{display:none!important}progress{width:100%;accent-color:#096b60}
      #close{padding:6px 13px;margin:16px 0 0 auto}
    </style><dialog aria-labelledby="title"><h2 id="title">Export animation</h2><p id="description"></p>
      <div id="choices"><button data-type="mp4" hidden>MP4 video<small>Full HD · Play once in a slide or video player</small></button>
      <button data-type="gif">Animated GIF<small>960 × 540 · Loop continuously in a slide or webpage</small></button></div>
      <progress hidden max="1" aria-label="Export progress"></progress>
      <p id="status" role="status"></p><a hidden>Save again</a><button id="close">Close</button></dialog>`;
    (document.fullscreenElement||document.body).append(host);
    const $=sel=>shadow.querySelector(sel),dialog=$('dialog'),status=$('#status'),choices=$('#choices'),link=$('a'),close=$('#close'),meter=$('progress');
    const abort=new AbortController();
    let restored=false;
    function restore(){if(!restored){restored=true;source?.restore?.()}}
    choices.hidden=true;
    dialog.addEventListener('close',()=>{
      abort.abort();
      restore();
      if(link.href)setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      host.remove();active=null;
    });
    close.onclick=()=>dialog.close();
    dialog.onclick=e=>{
      const r=dialog.getBoundingClientRect();
      if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
    };
    dialog.showModal();
    $('#description').textContent=source?source.name+' · About '+Math.round(source.duration/1000+2.15)+' seconds, with a brief pause at each end.':'Play an animation first, then choose Export to save the most recent motion.';
    if(!source)return;
    choices.hidden=false;
    choices.onclick=async e=>{
      const format=e.target.closest('button')?.dataset.type;
      if(!format||choices.hidden)return;
      choices.hidden=true;meter.hidden=false;meter.value=0;close.textContent='Cancel';close.focus();
      const update=p=>{meter.value=p;status.textContent='Preparing '+format.toUpperCase()+'… '+Math.round(p*100)+'%'};
      try{
        update(0);
        const blob=await encode(source,format,abort.signal,update);
        if(abort.signal.aborted)return;
        const name=source.name.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,90);
        link.href=URL.createObjectURL(blob);link.download=(name||'Visual-Algebra')+'.'+format;
        link.textContent='Save '+format.toUpperCase()+' again';link.hidden=false;
        status.textContent='Your '+format.toUpperCase()+' is ready. If the download didn’t start, save it below.';
        link.click();
      }catch(error){
        if(!abort.signal.aborted){
          console.error('Animation export',error);
          status.textContent='Could not create the '+format.toUpperCase()+'. Try '+(format==='mp4'?'the animated GIF':'a shorter animation or another browser')+'.';
          choices.hidden=false;
        }
      }finally{
        if(!abort.signal.aborted){meter.hidden=true;close.textContent='Close'}
      }
    };
    if(await canVideo())$('[data-type=mp4]').hidden=false;
    else status.textContent='MP4 encoding is unavailable in this browser. You can save a looping GIF here.';
  }
  return { open };
})();
