const P = require('../src/pitch.js');
// melodia C4 D4 E4 cantada com deslizes, vibrato leve, pequena respiração
const notes = [[60, 0.0, 0.55], [62, 0.62, 1.15], [64, 1.2, 1.9]];
const s = [];
for (let t = 0; t < 1.9; t += 1 / 40) {
  const n = notes.find(([m, a, b]) => t >= a && t <= b); if (!n) continue;
  const glide = t - n[1] < 0.06 ? -0.5 * (1 - (t - n[1]) / 0.06) : 0;
  s.push({ t, m: n[0] + 0.08 + glide + 0.2 * Math.sin(2 * Math.PI * 5.5 * t) + (Math.random() - 0.5) * 0.05 });
}
const segs = P.segmentNotes(s);
console.log(segs.map(x => [Math.round(x.midi), x.midi.toFixed(2), (x.t1 - x.t0).toFixed(2)]));
console.log(P.alignNotes([60, 62, 64], segs.map(x => Math.round(x.midi))));
console.log(P.alignNotes([60, 62, 64, 65], [60, 64, 65]));
console.log(P.alignNotes([60, 62, 64], [59, 60, 62, 63, 64]));
