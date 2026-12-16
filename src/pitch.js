// =========================================================================
// VOCAL FORGE // NÚCLEO DE ANÁLISE DE AFINAÇÃO (puro, sem dependências)
//  - Detector de altura McLeod (MPM / NSDF) calculado via FFT
//  - Interpolação parabólica => resolução bem abaixo de 1 cent
//  - Analisador de vibrato: taxa (Hz), extensão (± cents), regularidade
// =========================================================================
(function (root) {
    'use strict';

    // ---------- FFT radix-2 iterativa (in-place) ----------
    const fftCache = {};
    function getTables(n) {
        if (fftCache[n]) return fftCache[n];
        const rev = new Uint32Array(n);
        const bits = Math.log2(n);
        for (let i = 0; i < n; i++) {
            let r = 0;
            for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
            rev[i] = r;
        }
        const cos = new Float64Array(n / 2);
        const sin = new Float64Array(n / 2);
        for (let i = 0; i < n / 2; i++) {
            cos[i] = Math.cos((2 * Math.PI * i) / n);
            sin[i] = Math.sin((2 * Math.PI * i) / n);
        }
        return (fftCache[n] = { rev, cos, sin });
    }

    function fft(re, im, inverse) {
        const n = re.length;
        const { rev, cos, sin } = getTables(n);
        for (let i = 0; i < n; i++) {
            const j = rev[i];
            if (j > i) {
                let t = re[i]; re[i] = re[j]; re[j] = t;
                t = im[i]; im[i] = im[j]; im[j] = t;
            }
        }
        const sign = inverse ? 1 : -1;
        for (let size = 2; size <= n; size <<= 1) {
            const half = size >> 1;
            const step = n / size;
            for (let start = 0; start < n; start += size) {
                for (let k = 0; k < half; k++) {
                    const wr = cos[k * step];
                    const wi = sign * sin[k * step];
                    const a = start + k;
                    const b = a + half;
                    const tr = wr * re[b] - wi * im[b];
                    const ti = wr * im[b] + wi * re[b];
                    re[b] = re[a] - tr; im[b] = im[a] - ti;
                    re[a] += tr; im[a] += ti;
                }
            }
        }
    }

    // ---------- Detector McLeod (MPM) ----------
    const work = {};
    function detectPitch(buf, sampleRate, opts) {
        const o = opts || {};
        const minFreq = o.minFreq || 55;
        const maxFreq = o.maxFreq || 1400;
        const k = o.k || 0.9;
        const W = buf.length;

        let n = 1;
        while (n < 2 * W) n <<= 1;
        if (!work[n]) work[n] = { re: new Float64Array(n), im: new Float64Array(n), x: new Float64Array(W), nsdf: new Float64Array(W) };
        const { re, im } = work[n];
        let x = work[n].x;
        if (x.length !== W) x = work[n].x = new Float64Array(W);
        let nsdf = work[n].nsdf;
        if (nsdf.length !== W) nsdf = work[n].nsdf = new Float64Array(W);

        let mean = 0;
        for (let i = 0; i < W; i++) mean += buf[i];
        mean /= W;
        for (let i = 0; i < W; i++) x[i] = buf[i] - mean;

        re.fill(0); im.fill(0);
        for (let i = 0; i < W; i++) re[i] = x[i];
        fft(re, im, false);
        for (let i = 0; i < n; i++) {
            re[i] = re[i] * re[i] + im[i] * im[i];
            im[i] = 0;
        }
        fft(re, im, true); // re[τ]·(1/n) = autocorrelação r'(τ)

        const tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
        const tauMax = Math.min(W - 2, Math.ceil(sampleRate / minFreq));

        let m = 2 * (re[0] / n);
        if (m <= 1e-12) return null;
        nsdf[0] = 1;
        for (let tau = 1; tau <= tauMax + 1; tau++) {
            m -= x[tau - 1] * x[tau - 1] + x[W - tau] * x[W - tau];
            nsdf[tau] = m > 1e-12 ? (2 * (re[tau] / n)) / m : 0;
        }

        // Escolha de picos: máximos-chave entre cruzamentos de zero positivos
        const peaks = [];
        let tau = 1;
        while (tau < tauMax && nsdf[tau] > 0) tau++; // sai do lóbulo central
        let inPos = false, bestTau = -1, bestVal = -Infinity;
        for (; tau <= tauMax; tau++) {
            if (nsdf[tau] > 0 && nsdf[tau - 1] <= 0) { inPos = true; bestTau = -1; bestVal = -Infinity; }
            if (inPos && nsdf[tau] > bestVal && nsdf[tau] >= nsdf[tau - 1] && nsdf[tau] >= nsdf[tau + 1]) {
                bestVal = nsdf[tau]; bestTau = tau;
            }
            if (inPos && nsdf[tau] <= 0 && nsdf[tau - 1] > 0) {
                if (bestTau > 0) peaks.push(bestTau);
                inPos = false;
            }
        }
        if (inPos && bestTau > 0) peaks.push(bestTau);
        if (!peaks.length) return null;

        let globalMax = 0;
        for (const p of peaks) if (nsdf[p] > globalMax) globalMax = nsdf[p];
        const thr = k * globalMax;
        let chosen = -1;
        for (const p of peaks) {
            if (p >= tauMin && nsdf[p] >= thr) { chosen = p; break; }
        }
        if (chosen < 0) return null;

        const a = nsdf[chosen - 1], b = nsdf[chosen], c = nsdf[chosen + 1];
        const den = a - 2 * b + c;
        let shift = 0, clarity = b;
        if (Math.abs(den) > 1e-12) {
            shift = (0.5 * (a - c)) / den;
            if (shift > 0.5) shift = 0.5;
            if (shift < -0.5) shift = -0.5;
            clarity = b - 0.25 * (a - c) * shift;
        }
        const period = chosen + shift;
        const freq = sampleRate / period;
        if (freq < minFreq || freq > maxFreq) return null;
        return { freq, clarity: Math.min(1, clarity) };
    }

    // ---------- Utilidades estatísticas ----------
    function resampleUniform(times, values, rate) {
        const t0 = times[0], t1 = times[times.length - 1];
        const count = Math.floor((t1 - t0) * rate) + 1;
        const out = new Float64Array(count);
        let j = 0;
        for (let i = 0; i < count; i++) {
            const t = t0 + i / rate;
            while (j < times.length - 2 && times[j + 1] < t) j++;
            const ta = times[j], tb = times[j + 1];
            const f = tb > ta ? (t - ta) / (tb - ta) : 0;
            out[i] = values[j] + (values[j + 1] - values[j]) * Math.max(0, Math.min(1, f));
        }
        return out;
    }

    function quadraticDetrend(y) {
        const N = y.length;
        let s0 = N, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
        for (let i = 0; i < N; i++) {
            const x = i / N, x2 = x * x;
            s1 += x; s2 += x2; s3 += x2 * x; s4 += x2 * x2;
            t0 += y[i]; t1 += y[i] * x; t2 += y[i] * x2;
        }
        // resolve [[s0 s1 s2][s1 s2 s3][s2 s3 s4]]·[a b c] = [t0 t1 t2]
        const M = [[s0, s1, s2, t0], [s1, s2, s3, t1], [s2, s3, s4, t2]];
        for (let col = 0; col < 3; col++) {
            let piv = col;
            for (let r = col + 1; r < 3; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
            [M[col], M[piv]] = [M[piv], M[col]];
            if (Math.abs(M[col][col]) < 1e-12) return y.map(v => v - t0 / N);
            for (let r = 0; r < 3; r++) {
                if (r === col) continue;
                const f = M[r][col] / M[col][col];
                for (let cc = col; cc < 4; cc++) M[r][cc] -= f * M[col][cc];
            }
        }
        const A = M[0][3] / M[0][0], B = M[1][3] / M[1][1], C = M[2][3] / M[2][2];
        const out = new Float64Array(N);
        for (let i = 0; i < N; i++) { const x = i / N; out[i] = y[i] - (A + B * x + C * x * x); }
        return out;
    }

    // ---------- Analisador de vibrato ----------
    // times: segundos; cents: altura absoluta em cents (midi × 100). Trecho contínuo.
    function analyzeVibrato(times, cents, opts) {
        const o = opts || {};
        const rate = 100; // Hz de reamostragem
        const minDur = o.minDur || 1.0;
        if (times.length < 8) return null;
        const dur = times[times.length - 1] - times[0];
        if (dur < minDur) return null;

        const y = resampleUniform(times, cents, rate);
        const r = quadraticDetrend(y);
        const N = r.length;

        let ss = 0;
        for (let i = 0; i < N; i++) ss += r[i] * r[i];
        const sd = Math.sqrt(ss / N);

        // Autocorrelação normalizada nas defasagens de 3 a 9 Hz
        const lagMin = Math.floor(rate / 9), lagMax = Math.min(Math.ceil(rate / 3), Math.floor(N / 2));
        const ac = new Float64Array(lagMax + 2);
        for (let L = lagMin - 1; L <= lagMax + 1; L++) {
            let num = 0, e1 = 0, e2 = 0;
            for (let i = 0; i + L < N; i++) {
                num += r[i] * r[i + L]; e1 += r[i] * r[i]; e2 += r[i + L] * r[i + L];
            }
            ac[L] = e1 > 0 && e2 > 0 ? num / Math.sqrt(e1 * e2) : 0;
        }
        // primeiro máximo local próximo do maior (evita pegar o 2º ciclo)
        const localMax = [];
        let topV = -Infinity;
        for (let L = lagMin; L <= lagMax; L++) {
            if (ac[L] > 0 && ac[L] >= ac[L - 1] && ac[L] >= ac[L + 1]) {
                localMax.push(L);
                if (ac[L] > topV) topV = ac[L];
            }
        }
        let bestL = -1;
        for (const L of localMax) { if (ac[L] >= 0.85 * topV) { bestL = L; break; } }

        let vibRate = null, regularity = 0;
        if (bestL > 0) {
            const a = ac[bestL - 1], b = ac[bestL], c = ac[bestL + 1];
            const den = a - 2 * b + c;
            const shift = Math.abs(den) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
            vibRate = rate / (bestL + shift);
            regularity = Math.max(0, Math.min(1, b));
        }
        // semi-extensão de uma senoide; compensa a média imposta pela janela de análise (sinc)
        let extent = sd * Math.SQRT2;
        if (vibRate && o.windowSec) {
            const x = Math.PI * vibRate * o.windowSec;
            const sinc = Math.sin(x) / x;
            if (sinc > 0.5) extent /= sinc;
        }
        const isVibrato = !!vibRate && regularity >= 0.5 && extent >= 10 && dur * vibRate >= 2.5;
        return { duration: dur, sd, extent, rate: vibRate, regularity, isVibrato };
    }

    function classifyVibrato(v) {
        if (!v) return { key: 'none', label: 'Aguardando nota sustentada', detail: 'Sustente uma vogal por pelo menos 1,5 s.' };
        if (!v.isVibrato) {
            if (v.sd <= 6) return { key: 'straight-stable', label: 'Nota reta estável', detail: `Oscilação de apenas ${v.sd.toFixed(1)} ¢: ótimo controle de nota reta.` };
            if (v.sd <= 15) return { key: 'straight-ok', label: 'Nota reta com leve instabilidade', detail: `Oscilação irregular de ${v.sd.toFixed(1)} ¢. Mantenha o fluxo de ar constante.` };
            return { key: 'unstable', label: 'Instável / tremida', detail: `Oscilação irregular de ${v.sd.toFixed(0)} ¢, sem padrão de vibrato. Verifique apoio e tensão.` };
        }
        const rate = v.rate, ext = v.extent;
        if (rate < 4.5) return { key: 'slow', label: 'Vibrato lento (wobble)', detail: `${rate.toFixed(1)} Hz: geralmente falta de apoio ou excesso de peso na voz.` };
        if (rate > 7.5) return { key: 'fast', label: 'Vibrato rápido (tremolo)', detail: `${rate.toFixed(1)} Hz: possível constrição. Solte língua e mandíbula.` };
        if (ext > 110) return { key: 'wide', label: 'Vibrato largo demais', detail: `±${ext.toFixed(0)} ¢: a afinação percebida fica difusa. Reduza a amplitude.` };
        if (ext < 18) return { key: 'narrow', label: 'Vibrato estreito', detail: `±${ext.toFixed(0)} ¢: discreto e regular. Ótimo para pop; pode soltar mais se quiser.` };
        return { key: 'healthy', label: 'Vibrato saudável', detail: `${rate.toFixed(1)} Hz, ±${ext.toFixed(0)} ¢, regularidade ${(v.regularity * 100).toFixed(0)}%.` };
    }

    // ---------- Segmentação de notas cantadas ----------
    // samples: [{ t (s), m (midi float) }] apenas quadros com voz, em ordem.
    function segmentNotes(samples, opts) {
        const o = opts || {};
        const tol = o.tol || 0.6, minDur = o.minDur || 0.12, maxGap = o.maxGap || 0.15;
        const segs = [];
        let cur = null;
        const close = () => {
            if (!cur) return;
            const dur = cur.t1 - cur.t0;
            if (dur >= minDur) {
                const sorted = cur.vals.slice().sort((a, b) => a - b);
                segs.push({ midi: sorted[Math.floor(sorted.length / 2)], t0: cur.t0, t1: cur.t1 });
            }
            cur = null;
        };
        for (const s of samples) {
            if (cur && (s.t - cur.t1 > maxGap || Math.abs(s.m - cur.sum / cur.vals.length) > tol)) close();
            if (!cur) cur = { t0: s.t, t1: s.t, vals: [], sum: 0 };
            cur.vals.push(s.m); cur.sum += s.m; cur.t1 = s.t;
        }
        close();
        // une segmentos vizinhos da mesma nota (respiração curta, consoante)
        const merged = [];
        for (const sg of segs) {
            const prev = merged[merged.length - 1];
            if (prev && Math.round(prev.midi) === Math.round(sg.midi) && sg.t0 - prev.t1 < 0.25) {
                const d1 = prev.t1 - prev.t0, d2 = sg.t1 - sg.t0;
                prev.midi = (prev.midi * d1 + sg.midi * d2) / (d1 + d2);
                prev.t1 = sg.t1;
            } else merged.push({ ...sg });
        }
        return merged;
    }

    // Maior subsequência comum entre a melodia-alvo e as notas cantadas (inteiros midi)
    function alignNotes(target, sung) {
        const n = target.length, m = sung.length;
        const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
        for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= m; j++) {
                dp[i][j] = target[i - 1] === sung[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
        const pairs = [];
        let i = n, j = m;
        while (i > 0 && j > 0) {
            if (target[i - 1] === sung[j - 1]) { pairs.unshift([i - 1, j - 1]); i--; j--; }
            else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
            else j--;
        }
        return { matches: dp[n][m], pairs };
    }

    const api = { fft, detectPitch, analyzeVibrato, classifyVibrato, resampleUniform, quadraticDetrend, segmentNotes, alignNotes };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PitchCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
