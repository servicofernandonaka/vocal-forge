const P = require('../src/pitch.js');
const sr = 48000, W = 2048;
function voice(f0, phase0=0, noise=0.02, cents=0) {
  const b = new Float32Array(W);
  const amps=[1,0.6,0.45,0.3,0.2,0.12,0.08];
  for (let i=0;i<W;i++){ let v=0; for(let h=0;h<amps.length;h++) v+=amps[h]*Math.sin(2*Math.PI*f0*(h+1)*i/sr+phase0*(h+1)); b[i]=0.2*v+noise*(Math.random()*2-1); }
  return b;
}
const c = (a,b)=>1200*Math.log2(a/b);
let worst=0, fails=0;
for (let midi=36; midi<=88; midi++){
  for (const d of [-37,-12,0,7,23]){
    const f = 440*2**((midi-69+d/100)/12);
    const r = P.detectPitch(voice(f, Math.random()*6), sr);
    if(!r){fails++;console.log('null',midi,d);continue;}
    const e=Math.abs(c(r.freq,f)); if(e>worst) worst=e;
    if(e>5) console.log('err',midi,d,f.toFixed(1),r.freq.toFixed(1),e.toFixed(2));
  }
}
console.log('worst cents error', worst.toFixed(3), 'fails', fails);
// weak fundamental (missing fundamental-ish)
const b=new Float32Array(W); const f0=110; for(let i=0;i<W;i++) b[i]=0.05*Math.sin(2*Math.PI*f0*i/sr)+0.3*Math.sin(2*Math.PI*2*f0*i/sr)+0.25*Math.sin(2*Math.PI*3*f0*i/sr);
console.log('weak fundamental 110 ->', P.detectPitch(b,sr).freq.toFixed(2));
// silence/noise
const n=new Float32Array(W).map(()=>Math.random()*0.1-0.05); const rn=P.detectPitch(n,sr); console.log('noise', rn && rn.clarity.toFixed(2));
// vibrato analysis
function vib(rate, ext, dur, sd=1.5, fps=60){ const t=[],y=[]; for(let i=0;i<dur*fps;i++){const tt=i/fps+ (Math.random()-0.5)*0.003; t.push(tt); y.push(5700+ 20*tt + ext*Math.sin(2*Math.PI*rate*tt)+ sd*(Math.random()*2-1)); } return [t,y]; }
for (const [r,e] of [[5.5,40],[6.5,25],[4,60],[8,30],[0,0]]){ const [t,y]=vib(r,e,2); const v=P.analyzeVibrato(t,y); console.log('vib',r,e,'->',v.rate&&v.rate.toFixed(2),v.extent.toFixed(1),v.regularity.toFixed(2),v.isVibrato,P.classifyVibrato(v).label); }
// perf
let t0=Date.now(); const bb=voice(220); for(let i=0;i<500;i++)P.detectPitch(bb,sr); console.log('ms/frame',(Date.now()-t0)/500);
