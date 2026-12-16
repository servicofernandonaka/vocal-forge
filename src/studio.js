        // =========================================================================
        // 5. ESTÚDIO ACÚSTICO: AFINADOR EM CENTS, VIBRATO, SESSÕES, DESAFIO,
        //    GRAVAÇÕES, TECLADO DÓ2–DÓ6 E SÍNTESE NATIVA (100% OFFLINE)
        // =========================================================================
        const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const NOTE_NAMES_PT = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
        const KB_LOW = 36;  // C2
        const KB_HIGH = 84; // C6

        const VOICE_TYPES = {
            baixo:     { label: 'Baixo',         low: 'E2', high: 'E4',  p1: 'A3', p2: 'C4' },
            baritono:  { label: 'Barítono',      low: 'G2', high: 'G4',  p1: 'B3', p2: 'E4' },
            tenor:     { label: 'Tenor',         low: 'C3', high: 'C5',  p1: 'D4', p2: 'G4' },
            contralto: { label: 'Contralto',     low: 'F3', high: 'F5',  p1: 'E4', p2: 'D5' },
            mezzo:     { label: 'Mezzo-soprano', low: 'A3', high: 'A5',  p1: 'E4', p2: 'E5' },
            soprano:   { label: 'Soprano',       low: 'C4', high: 'C6',  p1: 'E4', p2: 'F#5' }
        };

        const DEFAULT_STUDIO = { mode: 'nearest', target: 57, tolerance: 10, a4: 440, voice: 'baritono', windowSec: 10, zoom: 3 };

        function ensureStudioState() {
            appState.studioSettings = { ...DEFAULT_STUDIO, ...(appState.studioSettings || {}) };
            if (!Array.isArray(appState.pitchSessions)) appState.pitchSessions = [];
            ensureExtrasState();
            if (!appState.challengeBest || typeof appState.challengeBest !== 'object') appState.challengeBest = {};
            if (typeof appState.recordingsMade !== 'number') appState.recordingsMade = 0;
        }
        function S() { return appState.studioSettings; }

        const pc = m => ((m % 12) + 12) % 12;
        const midiName = m => NOTE_NAMES[pc(m)] + (Math.floor(m / 12) - 1);
        const midiNamePt = m => NOTE_NAMES_PT[pc(m)] + (Math.floor(m / 12) - 1);
        const isBlack = m => [1, 3, 6, 8, 10].includes(pc(m));
        function nameToMidi(n) {
            const mm = /^([A-G]#?)(-?\d)$/.exec(n);
            return NOTE_NAMES.indexOf(mm[1]) + (parseInt(mm[2], 10) + 1) * 12;
        }
        const midiToFreq = m => S().a4 * Math.pow(2, (m - 69) / 12);
        const freqToMidi = f => 69 + 12 * Math.log2(f / S().a4);
        const fmtSec = s => s.toFixed(1).replace('.', ',') + ' s';
        const fmtCents = c => (c > 0 ? '+' : c < 0 ? '−' : '±') + Math.abs(Math.round(c)) + ' ¢';
        const escHtml = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

        function voiceInfo() {
            const v = VOICE_TYPES[S().voice] || VOICE_TYPES.baritono;
            return { ...v, lowM: nameToMidi(v.low), highM: nameToMidi(v.high), p1M: nameToMidi(v.p1), p2M: nameToMidi(v.p2) };
        }
        function voiceZone(m) {
            const v = voiceInfo();
            if (m < v.lowM || m > v.highM) return { key: 'out', label: 'Fora da extensão', color: '' };
            if (m < v.p1M) {
                return m < v.lowM + (v.p1M - v.lowM) / 2
                    ? { key: 'grave', label: 'Grave', color: '#22d3ee' }
                    : { key: 'medio', label: 'Médio', color: '#34d399' };
            }
            if (m <= v.p2M) return { key: 'pass', label: 'Passagem', color: '#fbbf24' };
            return { key: 'agudo', label: 'Agudo', color: '#f43f5e' };
        }

        // ---------------- Síntese nativa (sem bibliotecas externas) ----------------
        let audioCtx = null;
        let masterGain = null;
        let pianoWave = null;

        function getAudioCtx() {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            return audioCtx;
        }
        function getMaster() {
            const ctx = getAudioCtx();
            if (!masterGain) {
                masterGain = ctx.createGain();
                masterGain.gain.value = 0.9;
                const comp = ctx.createDynamicsCompressor();
                masterGain.connect(comp);
                comp.connect(ctx.destination);
            }
            return masterGain;
        }
        function getPianoWave(ctx) {
            if (!pianoWave) {
                const amps = [0, 1, 0.55, 0.32, 0.22, 0.12, 0.08, 0.05, 0.03];
                pianoWave = ctx.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
            }
            return pianoWave;
        }
        function playTone(freq, dur = 1.0, vol = 0.28, delay = 0) {
            try {
                const ctx = getAudioCtx();
                const t = ctx.currentTime + 0.01 + delay;
                const osc = ctx.createOscillator();
                osc.setPeriodicWave(getPianoWave(ctx));
                osc.frequency.value = freq;
                const osc2 = ctx.createOscillator();
                osc2.type = 'sine';
                osc2.frequency.value = freq;
                osc2.detune.value = 4;
                const g2 = ctx.createGain();
                g2.gain.value = 0.35;
                const filt = ctx.createBiquadFilter();
                filt.type = 'lowpass';
                filt.frequency.setValueAtTime(Math.min(9000, freq * 10), t);
                filt.frequency.exponentialRampToValueAtTime(Math.min(4000, freq * 4), t + dur);
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
                g.gain.exponentialRampToValueAtTime(vol * 0.4, t + 0.25);
                g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                osc.connect(filt); osc2.connect(g2); g2.connect(filt); filt.connect(g); g.connect(getMaster());
                osc.start(t); osc2.start(t);
                osc.stop(t + dur + 0.05); osc2.stop(t + dur + 0.05);
            } catch (e) { /* áudio bloqueado antes de um toque do usuário */ }
        }
        function playMidi(m, dur = 1.0, vol = 0.28) {
            playTone(midiToFreq(m), dur, vol);
            const el = document.getElementById(`key-${m}`);
            if (el) {
                el.classList.add('playing');
                setTimeout(() => el.classList.remove('playing'), 320);
            }
        }
        function playSfx(type) {
            const seqs = {
                xp: [[88, 0], [95, 0.07]],
                levelup: [[84, 0], [88, 0], [91, 0], [86, 0.14], [90, 0.14], [93, 0.14], [88, 0.28], [92, 0.28], [95, 0.28], [100, 0.28]],
                timer: [[91, 0], [96, 0.16]]
            };
            (seqs[type] || seqs.xp).forEach(([m, d]) => playTone(440 * Math.pow(2, (m - 69) / 12), 0.25, 0.08, d));
        }

        // ---------------- Drone (nota-alvo contínua) ----------------
        let drone = null;
        function toggleDrone() {
            const btn = document.getElementById('btn-drone');
            if (drone) {
                const { oscs, gain } = drone;
                const ctx = getAudioCtx();
                gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
                oscs.forEach(o => o.stop(ctx.currentTime + 0.5));
                drone = null;
                btn.className = 'self-end min-h-[40px] px-3 py-2 rounded-xl bg-forge-800 text-zinc-300 border border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer';
                return;
            }
            const ctx = getAudioCtx();
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.0001, ctx.currentTime);
            gain.gain.setTargetAtTime(0.07, ctx.currentTime, 0.15);
            gain.connect(getMaster());
            const f = midiToFreq(S().target);
            const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
            const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
            const g2 = ctx.createGain(); g2.gain.value = 0.18;
            o1.connect(gain); o2.connect(g2); g2.connect(gain);
            o1.start(); o2.start();
            drone = { oscs: [o1, o2], gain };
            btn.className = 'self-end min-h-[40px] px-3 py-2 rounded-xl bg-violet-500 text-white border border-violet-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer';
            showToast('Drone ligado', `Sustentando ${midiName(S().target)}. Cante contra ele com fones de ouvido para treinar intervalos e afinação fina.`, 'violet');
        }
        function updateDroneFreq() {
            if (!drone) return;
            const ctx = getAudioCtx();
            const f = midiToFreq(S().target);
            drone.oscs[0].frequency.setTargetAtTime(f, ctx.currentTime, 0.03);
            drone.oscs[1].frequency.setTargetAtTime(f * 2, ctx.currentTime, 0.03);
        }

        // ---------------- Microfone & laço de análise ----------------
        let micStream = null;
        let analyser = null;
        let micSource = null;
        let isMicActive = false;
        let animFrameId = null;
        let timeBuf = null;
        let byteBuf = null;
        let pitchHistory = [];      // { t, midi|null, dev|null }
        let pendingJump = null;     // salto suspeito aguardando confirmação
        let lastBufSig = null;      // assinatura do último bloco de áudio analisado
        let lastFrameT = 0;
        let lastUiT = 0;
        let lastVibT = 0;
        let graphCenter = null;
        let liveCenter = null;
        let liveDev = null;
        let liveRaw = null;
        let liveFreq = null;
        let liveLevel = { db: -90, peak: 0 };
        let lastSungKey = null;
        let healthyVibStreak = 0;
        const HISTORY_MAX_SEC = 22;

        async function toggleMicrophone() {
            if (isMicActive) { stopMicrophone(); return; }
            try {
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    showToast('Microfone indisponível', 'Este navegador bloqueou o microfone. Abra por um endereço https:// (ou localhost) no Chrome ou Safari.', 'amber');
                    return;
                }
                micStream = await navigator.mediaDevices.getUserMedia({
                    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
                });
                const ctx = getAudioCtx();
                await ctx.resume();
                micSource = ctx.createMediaStreamSource(micStream);
                analyser = ctx.createAnalyser();
                analyser.fftSize = 2048;
                analyser.smoothingTimeConstant = 0;
                micSource.connect(analyser);
                timeBuf = new Float32Array(analyser.fftSize);
                byteBuf = new Uint8Array(analyser.fftSize);
                pitchHistory = [];
                pendingJump = null;
                lastBufSig = null;
                lastFrameT = ctx.currentTime;
                isMicActive = true;

                const btn = document.getElementById('btn-mic-toggle');
                btn.innerHTML = '<i class="fa-solid fa-stop"></i><span>Desligar Microfone</span>';
                btn.className = 'flex-1 min-h-[48px] px-4 py-3 rounded-2xl bg-rose-500 active:bg-rose-400 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer';
                const st = document.getElementById('mic-status-text');
                st.textContent = 'AO VIVO';
                st.className = 'text-[10px] font-mono text-emerald-400 font-bold';
                setRecordButton('idle');
                syncMicButtons();
                animFrameId = requestAnimationFrame(analysisFrame);
            } catch (err) {
                showToast('Permissão de microfone', 'Permita o acesso ao microfone no navegador para usar o afinador.', 'rose');
            }
        }

        function stopMicrophone() {
            if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
            if (session.active) finishSession();
            if (challenge.phase !== 'idle') cancelChallenge('Microfone desligado.');
            if (activeTest) activeTest.cancel();
            isMicActive = false;
            if (animFrameId) cancelAnimationFrame(animFrameId);
            if (micStream) micStream.getTracks().forEach(t => t.stop());
            if (micSource) micSource.disconnect();
            micStream = null; micSource = null; analyser = null;
            liveCenter = liveDev = liveRaw = liveFreq = null;

            const btn = document.getElementById('btn-mic-toggle');
            btn.innerHTML = '<i class="fa-solid fa-microphone"></i><span>Ativar Microfone</span>';
            btn.className = 'flex-1 min-h-[48px] px-4 py-3 rounded-2xl bg-cyan-500 active:bg-cyan-400 text-forge-950 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-cyan-500/20';
            const st = document.getElementById('mic-status-text');
            st.textContent = 'MIC DESLIGADO';
            st.className = 'text-[10px] font-mono text-zinc-500';
            document.getElementById('live-volume-bar').style.width = '0%';
            document.getElementById('mic-level-label').textContent = 'desligado';
            setRecordButton('disabled');
            setSungKey(null);
            syncMicButtons();
            updateTunerUI();
        }

        function readMicBuffer() {
            if (analyser.getFloatTimeDomainData) {
                analyser.getFloatTimeDomainData(timeBuf);
            } else {
                analyser.getByteTimeDomainData(byteBuf);
                for (let i = 0; i < byteBuf.length; i++) timeBuf[i] = (byteBuf[i] - 128) / 128;
            }
        }

        // Referência em vigor: vocalize > desafio > nota-alvo > nota mais próxima
        function fixedReference() {
            if (vocalizeState.current) return vocalizeState.current.midi;
            if (challenge.phase !== 'idle') return challenge.target;
            if (S().mode === 'target') return S().target;
            return null;
        }
        function referenceFor(center) {
            const fixed = fixedReference();
            if (fixed !== null) return fixed;
            return center === null ? null : Math.round(center);
        }

        function analysisFrame() {
            if (!isMicActive || !analyser) return;
            animFrameId = requestAnimationFrame(analysisFrame);
            const ctx = audioCtx;
            const now = ctx.currentTime;

            readMicBuffer();
            // o navegador pode entregar o mesmo bloco em quadros seguidos: analisa só blocos novos
            const sig = timeBuf[0] + timeBuf[517] * 3 + timeBuf[1031] * 5 + timeBuf[1499] * 7 + timeBuf[2047] * 11;
            if (sig === lastBufSig) { drawPitchGraph(now); return; }
            lastBufSig = sig;
            const dt = Math.min(0.1, Math.max(0, now - lastFrameT));
            lastFrameT = now;

            let ss = 0, peak = 0;
            for (let i = 0; i < timeBuf.length; i++) {
                const v = timeBuf[i];
                ss += v * v;
                const a = v < 0 ? -v : v;
                if (a > peak) peak = a;
            }
            const rms = Math.sqrt(ss / timeBuf.length);
            liveLevel = { db: 20 * Math.log10(rms + 1e-9), peak };

            let raw = null, freq = null;
            if (rms > 0.005) {
                const r = PitchCore.detectPitch(timeBuf, ctx.sampleRate, { minFreq: 60, maxFreq: 1300 });
                if (r && r.clarity >= 0.82) { freq = r.freq; raw = freqToMidi(freq); }
            }
            // guarda contra saltos isolados (erros de oitava): um salto > 1,5 semitom
            // só é aceito se o bloco seguinte confirmar a nova altura
            let midi = raw;
            const last = pitchHistory.length ? pitchHistory[pitchHistory.length - 1].midi : null;
            if (raw !== null && last !== null && Math.abs(raw - last) > 1.5) {
                if (pendingJump === null || Math.abs(raw - pendingJump) > 1.0) {
                    pendingJump = raw;
                    runFrameHooks({ now, dt, midi: null, center: null, db: liveLevel.db });
                    drawPitchGraph(now);
                    return;
                }
            }
            pendingJump = null;

            // centro = média dos últimos 0,22 s contínuos (nota percebida, neutraliza o vibrato)
            let center = null;
            if (midi !== null) {
                let sum = midi, n = 1;
                for (let i = pitchHistory.length - 1; i >= 0; i--) {
                    const h = pitchHistory[i];
                    if (now - h.t > 0.22 || h.midi === null) break;
                    sum += h.midi; n++;
                }
                center = sum / n;
            }
            const ref = referenceFor(center);
            const dev = center !== null && ref !== null ? (center - ref) * 100 : null;

            pitchHistory.push({ t: now, midi, dev });
            while (pitchHistory.length && now - pitchHistory[0].t > HISTORY_MAX_SEC) pitchHistory.shift();
            liveCenter = center; liveDev = dev; liveRaw = midi; liveFreq = midi !== null ? freq : null;

            accumulateSession(dt, dev);
            accumulateChallenge(now, dt, center);
            accumulateVocalize(now, dt, midi);
            accumulateRecording(now, dt, midi, dev);
            runFrameHooks({ now, dt, midi, center, db: liveLevel.db });

            drawPitchGraph(now);
            if (now - lastUiT > 0.066) { lastUiT = now; updateTunerUI(); updateSessionUI(); }
            if (now - lastVibT > 0.15) { lastVibT = now; updateVibratoUI(now); }
        }

        // ---------------- Interface do afinador ----------------
        const STATUS_COLORS = { ok: '#34d399', warn: '#fbbf24', bad: '#f43f5e', idle: '#71717a' };
        function statusOf(dev, tol) {
            if (dev === null || dev === undefined) return 'idle';
            const a = Math.abs(dev);
            return a <= tol ? 'ok' : a <= 2 * tol ? 'warn' : 'bad';
        }

        function updateGaugeZones() {
            const tol = S().tolerance;
            const ok = document.getElementById('gauge-ok-zone');
            const warn = document.getElementById('gauge-warn-zone');
            ok.style.left = `${50 - tol}%`; ok.style.width = `${2 * tol}%`;
            warn.style.left = `${50 - Math.min(50, 2 * tol)}%`; warn.style.width = `${Math.min(100, 4 * tol)}%`;
        }

        function updateTunerUI() {
            const tol = S().tolerance;
            const noteEl = document.getElementById('tuner-note');
            const notePt = document.getElementById('tuner-note-pt');
            const centsEl = document.getElementById('tuner-cents');
            const hintEl = document.getElementById('tuner-hint');
            const refLabel = document.getElementById('tuner-ref-label');
            const needle = document.getElementById('gauge-needle');
            const fixed = fixedReference();

            if (vocalizeState.current) refLabel.textContent = 'Alvo do vocalize';
            else if (challenge.phase !== 'idle') refLabel.textContent = 'Alvo do desafio';
            else refLabel.textContent = S().mode === 'target' ? 'Nota-alvo fixa' : 'Nota mais próxima';

            const st = statusOf(liveDev, tol);
            if (fixed !== null) {
                noteEl.textContent = midiName(fixed);
                notePt.textContent = liveCenter !== null ? `cantando ${midiName(Math.round(liveCenter))}` : midiNamePt(fixed);
            } else if (liveCenter !== null) {
                const n = Math.round(liveCenter);
                noteEl.textContent = midiName(n);
                notePt.textContent = midiNamePt(n);
            } else {
                noteEl.textContent = '--';
                notePt.textContent = '';
            }

            if (liveDev === null) {
                centsEl.textContent = '±0 ¢';
                centsEl.style.color = STATUS_COLORS.idle;
                hintEl.textContent = isMicActive ? 'aguardando voz' : 'microfone desligado';
                needle.style.left = '50%';
                needle.style.background = STATUS_COLORS.idle;
            } else {
                centsEl.textContent = fmtCents(liveDev);
                centsEl.style.color = STATUS_COLORS[st];
                const a = Math.abs(liveDev);
                if (a <= tol) hintEl.textContent = '✓ afinado';
                else if (a >= 50) {
                    const semis = Math.round(a / 100);
                    hintEl.textContent = liveDev < 0 ? `▲ ${semis || 1} semitom(ns) abaixo` : `▼ ${semis || 1} semitom(ns) acima`;
                } else hintEl.textContent = liveDev < 0 ? '▲ calante: suba um pouco' : '▼ sustenido: desça um pouco';
                needle.style.left = `${50 + Math.max(-50, Math.min(50, liveDev))}%`;
                needle.style.background = STATUS_COLORS[st];
            }

            document.getElementById('tuner-freq').textContent = liveFreq ? `${liveFreq.toFixed(1).replace('.', ',')} Hz` : '-- Hz';
            const zone = liveCenter !== null ? voiceZone(Math.round(liveCenter)) : null;
            const zoneEl = document.getElementById('tuner-zone');
            zoneEl.textContent = zone ? zone.label : '--';
            zoneEl.style.color = zone && zone.color ? zone.color : '';

            if (isMicActive) {
                const pct = Math.max(0, Math.min(100, ((liveLevel.db + 60) / 60) * 100));
                const bar = document.getElementById('live-volume-bar');
                bar.style.width = `${pct}%`;
                const lbl = document.getElementById('mic-level-label');
                if (liveLevel.peak > 0.98) { lbl.textContent = 'saturando: afaste o celular'; lbl.style.color = STATUS_COLORS.bad; bar.style.background = STATUS_COLORS.bad; }
                else if (liveLevel.db < -45) { lbl.textContent = 'baixo/silêncio'; lbl.style.color = ''; bar.style.background = '#22d3ee'; }
                else { lbl.textContent = 'bom'; lbl.style.color = STATUS_COLORS.ok; bar.style.background = '#22d3ee'; }
            }
            setSungKey(liveCenter !== null ? Math.round(liveCenter) : null);
            const mini = document.getElementById('mini-tuner');
            if (mini) {
                if (!isMicActive) { mini.textContent = 'microfone desligado'; mini.style.color = ''; }
                else if (liveCenter === null) { mini.textContent = '--'; mini.style.color = ''; }
                else {
                    const n = Math.round(liveCenter), d = (liveCenter - n) * 100;
                    mini.textContent = `${midiName(n)} ${fmtCents(d)}`;
                    mini.style.color = STATUS_COLORS[statusOf(d, tol)];
                }
            }
        }

        function setSungKey(m) {
            if (m === lastSungKey) return;
            if (lastSungKey !== null) {
                const old = document.getElementById(`key-${lastSungKey}`);
                if (old) old.classList.remove('sung');
            }
            lastSungKey = m;
            if (m !== null) {
                const el = document.getElementById(`key-${m}`);
                if (el) el.classList.add('sung');
            }
        }

        function fitCanvas(canvas) {
            const dpr = window.devicePixelRatio || 1;
            const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
            const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            return { ctx: canvas.getContext('2d'), w, h, dpr };
        }

        function drawPitchGraph(now) {
            const canvas = document.getElementById('pitch-graph');
            if (!canvas || canvas.clientWidth === 0) return;
            const { ctx, w, h, dpr } = fitCanvas(canvas);
            const win = S().windowSec;
            const zoom = S().zoom;
            const tol = S().tolerance;
            const fixed = fixedReference();

            let desired = fixed;
            if (desired === null) {
                const vals = pitchHistory.filter(p => p.midi !== null && now - p.t < win).map(p => p.midi).sort((a, b) => a - b);
                desired = vals.length ? Math.round(vals[Math.floor(vals.length / 2)]) : (graphCenter !== null ? graphCenter : S().target);
            }
            if (graphCenter === null || Math.abs(desired - graphCenter) > zoom * 2) graphCenter = desired;
            else graphCenter += (desired - graphCenter) * 0.08;

            const yMin = graphCenter - zoom - 0.5, yMax = graphCenter + zoom + 0.5;
            const padL = 34 * dpr;
            const plotW = w - padL;
            const Y = m => h - ((m - yMin) / (yMax - yMin)) * h;
            const X = t => padL + (1 - (now - t) / win) * plotW;
            ctx.clearRect(0, 0, w, h);

            // faixa de tolerância
            const bandH = Math.abs(Y(0) - Y(tol / 100));
            ctx.fillStyle = fixed !== null ? 'rgba(16,185,129,0.20)' : 'rgba(16,185,129,0.08)';
            for (let s = Math.ceil(yMin); s <= Math.floor(yMax); s++) {
                if (fixed !== null && s !== fixed) continue;
                ctx.fillRect(padL, Y(s) - bandH, plotW, 2 * bandH);
            }

            // grade de semitons + rótulos
            const pxPerSemi = h / (yMax - yMin);
            ctx.font = `${10 * dpr}px 'JetBrains Mono', monospace`;
            ctx.textBaseline = 'middle';
            for (let s = Math.ceil(yMin); s <= Math.floor(yMax); s++) {
                const y = Y(s);
                const isRef = fixed !== null && s === fixed;
                ctx.strokeStyle = isRef ? 'rgba(52,211,153,0.9)' : pc(s) === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)';
                ctx.lineWidth = (isRef ? 1.5 : 1) * dpr;
                ctx.setLineDash(isRef ? [5 * dpr, 4 * dpr] : []);
                ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w, y); ctx.stroke();
                if (pxPerSemi >= 13 * dpr || !isBlack(s)) {
                    ctx.fillStyle = isRef ? '#6ee7b7' : '#71717a';
                    ctx.fillText(midiName(s), 3 * dpr, y);
                }
            }
            ctx.setLineDash([]);

            // marcas de tempo
            const step = win <= 5 ? 1 : win <= 10 ? 2 : 5;
            ctx.fillStyle = '#52525b';
            ctx.textBaseline = 'bottom';
            for (let s = step; s < win; s += step) {
                const x = padL + (1 - s / win) * plotW;
                ctx.strokeStyle = 'rgba(255,255,255,0.04)';
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
                ctx.fillText(`-${s}s`, x + 2 * dpr, h - 2 * dpr);
            }

            // curva de afinação, colorida pelo status
            ctx.lineWidth = 2 * dpr;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            let prev = null;
            for (const p of pitchHistory) {
                if (now - p.t > win) { prev = null; continue; }
                if (p.midi === null) { prev = null; continue; }
                if (prev && p.t - prev.t < 0.12) {
                    ctx.strokeStyle = STATUS_COLORS[statusOf(p.dev, tol)];
                    ctx.beginPath();
                    ctx.moveTo(X(prev.t), Y(prev.midi));
                    ctx.lineTo(X(p.t), Y(p.midi));
                    ctx.stroke();
                }
                prev = p;
            }
            if (!isMicActive) {
                ctx.fillStyle = '#71717a';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = `${12 * dpr}px Inter, sans-serif`;
                ctx.fillText('Ative o microfone para ver sua afinação', padL + plotW / 2, h / 2);
                ctx.textAlign = 'start';
            }
        }

        function lastVoicedRun(now, maxSec) {
            const times = [], cents = [];
            for (let i = pitchHistory.length - 1; i >= 0; i--) {
                const p = pitchHistory[i];
                if (p.midi === null) {
                    if (times.length === 0 && now - p.t < 0.15) continue; // tolera um quadro solto no fim
                    break;
                }
                if (now - p.t > maxSec) break;
                if (times.length && times[0] - p.t > 0.12) break;
                times.unshift(p.t);
                cents.unshift(p.midi * 100);
            }
            return { times, cents };
        }

        function updateVibratoUI(now) {
            const { times, cents } = lastVoicedRun(now, 2.0);
            const v = times.length > 8 && (times[times.length - 1] - times[0]) >= 1.2
                ? PitchCore.analyzeVibrato(times, cents, { windowSec: analyser ? analyser.fftSize / audioCtx.sampleRate : 0 }) : null;
            const cls = PitchCore.classifyVibrato(v);
            const set = (id, txt) => { document.getElementById(id).textContent = txt; };
            if (v) {
                set('vib-rate', v.isVibrato ? `${v.rate.toFixed(1).replace('.', ',')} Hz` : 'reta');
                set('vib-extent', v.isVibrato ? `±${Math.round(v.extent)} ¢` : '--');
                set('vib-regularity', v.rate ? `${Math.round(v.regularity * 100)}%` : '--');
                set('vib-sd', `${v.sd.toFixed(1).replace('.', ',')} ¢`);
            }
            // sem voz: mantém a última análise na tela para leitura após a nota
            if (v) {
                set('vib-verdict-label', cls.label);
                set('vib-verdict-detail', cls.detail);
                const box = document.getElementById('vib-verdict');
                const colors = { healthy: '#34d399', 'straight-stable': '#34d399', narrow: '#22d3ee', 'straight-ok': '#fbbf24', slow: '#fbbf24', fast: '#fbbf24', wide: '#fbbf24', unstable: '#f43f5e' };
                box.style.borderColor = colors[cls.key] ? colors[cls.key] + '80' : '';
            }

            if (cls.key === 'healthy' && v.regularity >= 0.6) healthyVibStreak++;
            else healthyVibStreak = 0;
            if (healthyVibStreak >= 8 && !appState.healthyVibrato) {
                appState.healthyVibrato = true;
                grantXP(25, document.getElementById('vib-verdict'));
                showToast('Vibrato saudável detectado!', `${v.rate.toFixed(1).replace('.', ',')} Hz, ±${Math.round(v.extent)} ¢, regular. Emblema "Onda Medida" desbloqueado (+25 XP).`, 'emerald');
            }
        }

        // ---------------- Sessão de Precisão ----------------
        const session = { active: false, voiced: 0, inTune: 0, sumAbs: 0, sumSigned: 0, curHold: 0, bestHold: 0, tol: 10 };
        const RIGOR = { 5: 2, 10: 1.5, 20: 1, 30: 0.6 };

        function sessionXP(s) {
            if (s.voiced < 15) return 0;
            const pct = s.inTune / s.voiced;
            return Math.round(Math.min(80, (s.voiced / 60) * 25 * (RIGOR[s.tol] || 1) * Math.pow(pct, 1.5)));
        }
        function biasText(b) {
            if (Math.abs(b) < 3) return 'centrada';
            return b < 0 ? `↓ calante ${Math.round(-b)} ¢` : `↑ sustenida ${Math.round(b)} ¢`;
        }

        function toggleSession() {
            if (session.active) { finishSession(); return; }
            if (!isMicActive) { showToast('Ative o microfone', 'A Sessão de Precisão mede sua voz em tempo real.', 'amber'); return; }
            Object.assign(session, { active: true, voiced: 0, inTune: 0, sumAbs: 0, sumSigned: 0, curHold: 0, bestHold: 0, tol: S().tolerance, mode: S().mode });
            const btn = document.getElementById('btn-session');
            btn.innerHTML = '<i class="fa-solid fa-flag-checkered"></i><span>Encerrar</span>';
            btn.className = 'shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-500 active:bg-rose-400 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer';
            updateSessionUI();
        }

        function accumulateSession(dt, dev) {
            if (!session.active || dev === null) { if (session.active) session.curHold = 0; return; }
            session.voiced += dt;
            session.sumAbs += Math.abs(dev) * dt;
            session.sumSigned += dev * dt;
            if (Math.abs(dev) <= session.tol) {
                session.inTune += dt;
                session.curHold += dt;
                if (session.curHold > session.bestHold) session.bestHold = session.curHold;
            } else session.curHold = 0;
        }

        function updateSessionUI() {
            const s = session;
            const set = (id, txt) => { document.getElementById(id).textContent = txt; };
            set('sess-time', fmtSec(s.voiced));
            set('sess-pct', s.voiced > 0 ? `${Math.round((s.inTune / s.voiced) * 100)}%` : '--');
            set('sess-mad', s.voiced > 0 ? `${(s.sumAbs / s.voiced).toFixed(1).replace('.', ',')} ¢` : '--');
            set('sess-bias', s.voiced > 0 ? biasText(s.sumSigned / s.voiced) : '--');
            set('sess-hold', fmtSec(s.bestHold));
            set('sess-xp', s.active ? (s.voiced < 15 ? `faltam ${Math.ceil(15 - s.voiced)} s` : `+${sessionXP(s)}`) : '0');
        }

        function finishSession() {
            const s = session;
            s.active = false;
            const btn = document.getElementById('btn-session');
            btn.innerHTML = '<i class="fa-solid fa-play"></i><span>Iniciar</span>';
            btn.className = 'shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 active:bg-emerald-400 text-forge-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer';
            if (s.voiced < 15) {
                showToast('Sessão curta demais', `Você cantou ${fmtSec(s.voiced)}. São necessários 15 s cantados para registrar e pontuar.`, 'amber');
                return;
            }
            const pct = s.inTune / s.voiced;
            const mad = s.sumAbs / s.voiced;
            const bias = s.sumSigned / s.voiced;
            const xp = sessionXP(s);
            appState.pitchSessions.push({
                date: new Date().toISOString(), week: appState.currentWeek, voiced: +s.voiced.toFixed(1),
                pct: +(pct * 100).toFixed(1), mad: +mad.toFixed(1), bias: +bias.toFixed(1), hold: +s.bestHold.toFixed(1), tol: s.tol, mode: s.mode, xp
            });
            if (appState.pitchSessions.length > 300) appState.pitchSessions.shift();
            grantXP(xp, document.getElementById('btn-session'));
            let tip = '';
            if (bias <= -5) tip = ' Tendência calante: apoie mais e pense a nota "por cima" antes de atacar.';
            else if (bias >= 5) tip = ' Tendência sustenida: alivie a pressão de ar e a tensão na laringe.';
            showToast('Sessão registrada', `${Math.round(pct * 100)}% afinado (±${s.tol} ¢), desvio médio ${mad.toFixed(1).replace('.', ',')} ¢. +${xp} XP.${tip}`, 'emerald');
            renderEvolution();
        }

        // ---------------- Desafio da Nota Sustentada ----------------
        const challenge = { phase: 'idle', target: null, waitStart: 0, onsetT: null, mStart: 0, inTune: 0, sumAbs: 0, measured: 0, timer: null };
        const CH_MEASURE = 5.0, CH_ATTACK = 0.5;

        function setChallengeUI(status, detail, progress) {
            document.getElementById('challenge-target').textContent = challenge.target !== null ? `${midiName(challenge.target)} (${midiNamePt(challenge.target)})` : `${midiName(S().target)} (${midiNamePt(S().target)})`;
            if (status !== undefined) document.getElementById('challenge-detail').textContent = status + (detail ? ` ${detail}` : '');
            if (progress !== undefined) document.getElementById('challenge-progress').style.width = `${Math.round(progress * 100)}%`;
        }

        function startChallenge() {
            if (challenge.phase !== 'idle') { cancelChallenge('Desafio cancelado.'); return; }
            if (!isMicActive) { showToast('Ative o microfone', 'O desafio mede a sua voz pelo microfone.', 'amber'); return; }
            Object.assign(challenge, { phase: 'listen', target: S().target, inTune: 0, sumAbs: 0, measured: 0, onsetT: null });
            const btn = document.getElementById('btn-challenge');
            btn.innerHTML = '<i class="fa-solid fa-xmark"></i><span>Cancelar</span>';
            const gradeEl = document.getElementById('challenge-grade');
            gradeEl.textContent = '…';
            gradeEl.style.color = '';
            playMidi(challenge.target, 1.5, 0.32);
            setChallengeUI('Ouça a nota…', '', 0);
            challenge.timer = setTimeout(() => {
                if (challenge.phase !== 'listen') return;
                challenge.phase = 'wait';
                challenge.waitStart = audioCtx.currentTime;
                setChallengeUI('Cante agora e sustente!', '', 0);
            }, 1700);
        }

        function cancelChallenge(msg) {
            clearTimeout(challenge.timer);
            challenge.phase = 'idle';
            challenge.target = null;
            document.getElementById('btn-challenge').innerHTML = '<i class="fa-solid fa-bullseye"></i><span>Desafiar</span>';
            document.getElementById('challenge-grade').textContent = '–';
            setChallengeUI(msg || '', '', 0);
        }

        function accumulateChallenge(now, dt, center) {
            if (challenge.phase === 'wait') {
                if (center !== null) {
                    if (challenge.onsetT === null) challenge.onsetT = now;
                    if (now - challenge.onsetT >= 0.15) {
                        challenge.phase = 'measure';
                        challenge.mStart = challenge.onsetT;
                    }
                } else challenge.onsetT = null;
                if (challenge.phase === 'wait' && now - challenge.waitStart > 7) cancelChallenge('Não detectei sua voz. Tente de novo mais perto do microfone.');
                return;
            }
            if (challenge.phase !== 'measure') return;
            const el = now - challenge.mStart;
            const tol = S().tolerance;
            if (el > CH_ATTACK && center !== null) {
                const dev = (center - challenge.target) * 100;
                challenge.measured += dt;
                challenge.sumAbs += Math.abs(dev) * dt;
                if (Math.abs(dev) <= tol) challenge.inTune += dt;
            }
            setChallengeUI('Medindo…', fmtSec(Math.max(0, CH_ATTACK + CH_MEASURE - el)) + ' restantes', el / (CH_ATTACK + CH_MEASURE));
            if (el >= CH_ATTACK + CH_MEASURE) finishChallenge();
        }

        function finishChallenge() {
            const tol = S().tolerance;
            const pct = Math.min(1, challenge.inTune / CH_MEASURE);
            const mad = challenge.measured > 0 ? challenge.sumAbs / challenge.measured : 99;
            let grade = 'C';
            if (pct >= 0.9 && mad <= tol / 2) grade = 'S';
            else if (pct >= 0.75) grade = 'A';
            else if (pct >= 0.55) grade = 'B';
            const xp = { S: 40, A: 25, B: 15, C: 5 }[grade];
            const target = challenge.target;
            const gradeColors = { S: '#34d399', A: '#22d3ee', B: '#fbbf24', C: '#f43f5e' };
            challenge.phase = 'idle';
            challenge.target = null;
            document.getElementById('btn-challenge').innerHTML = '<i class="fa-solid fa-rotate-right"></i><span>De novo</span>';
            const gradeEl = document.getElementById('challenge-grade');
            gradeEl.textContent = grade;
            gradeEl.style.color = gradeColors[grade];
            setChallengeUI(`Nota ${grade}: ${Math.round(pct * 100)}% afinado (±${tol} ¢), desvio médio ${mad.toFixed(1).replace('.', ',')} ¢.`, '', 1);

            const order = { S: 4, A: 3, B: 2, C: 1 };
            const prev = appState.challengeBest[target];
            if (!prev || order[grade] > order[prev.grade] || (order[grade] === order[prev.grade] && pct * 100 > prev.pct)) {
                appState.challengeBest[target] = { grade, pct: +(pct * 100).toFixed(0), tol, date: new Date().toISOString() };
            }
            grantXP(xp, gradeEl);
            renderChallengeBest();
        }

        function renderChallengeBest() {
            const el = document.getElementById('challenge-best');
            const entries = Object.entries(appState.challengeBest || {}).sort((a, b) => a[0] - b[0]);
            if (!entries.length) { el.innerHTML = ''; return; }
            el.innerHTML = '<span class="text-zinc-500">Melhores notas: </span>' + entries.map(([m, r]) =>
                `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-950 border border-white/10">${midiName(+m)} <strong class="text-white">${r.grade}</strong> <span class="text-zinc-500">±${r.tol}</span></span>`
            ).join('');
        }

        // ---------------- Vocalizes & escalas guiadas (com avaliação) ----------------
        let vocalizeTimeouts = [];
        let isVocalizePlaying = false;
        const vocalizeState = { current: null, notes: [], evaluate: false };

        function stopVocalizeSequence() {
            vocalizeTimeouts.forEach(id => clearTimeout(id));
            vocalizeTimeouts = [];
            isVocalizePlaying = false;
            vocalizeState.current = null;
            const stopBtn = document.getElementById('btn-stop-vocalize');
            const banner = document.getElementById('vocalize-live-banner');
            if (stopBtn) { stopBtn.classList.add('hidden'); stopBtn.classList.remove('flex'); }
            if (banner) banner.classList.add('hidden');
        }

        // avalia a metade final de cada nota (o cantor costuma atacar um pouco depois da referência)
        function accumulateVocalize(now, dt, midi) {
            const c = vocalizeState.current;
            if (!c || !vocalizeState.evaluate) return;
            if (now - c.start < c.dur * 0.5 || now - c.start > c.dur) return;
            if (midi === null) return;
            c.voiced += dt;
            if (Math.abs(midi - c.midi) * 100 <= Math.max(S().tolerance, 25)) c.inTune += dt;
        }

        // steps: [{ midi, ms (duração), cue: bool, title?, label? }]
        function runSequence(steps, cfg) {
            stopVocalizeSequence();
            isVocalizePlaying = true;
            vocalizeState.evaluate = isMicActive;
            vocalizeState.notes = [];
            const stopBtn = document.getElementById('btn-stop-vocalize');
            const banner = document.getElementById('vocalize-live-banner');
            const titleEl = document.getElementById('vocalize-active-title');
            const syllableEl = document.getElementById('vocalize-active-syllable');
            const noteEl = document.getElementById('vocalize-active-note');
            const scoreEl = document.getElementById('vocalize-live-score');
            stopBtn.classList.remove('hidden'); stopBtn.classList.add('flex');
            banner.classList.remove('hidden');
            syllableEl.textContent = cfg.cue;
            scoreEl.textContent = vocalizeState.evaluate ? 'avaliando' : 'sem avaliação (mic desligado)';

            let t = 0;
            steps.forEach(step => {
                const id = setTimeout(() => {
                    if (!isVocalizePlaying) return;
                    if (step.title) titleEl.textContent = step.title;
                    noteEl.textContent = step.cue ? `Base ${midiName(step.midi)}` : midiName(step.midi);
                    playMidi(step.midi, Math.max(0.25, (step.ms / 1000) * 0.95), step.cue ? 0.3 : 0.24);
                    if (!step.cue) {
                        const note = { midi: step.midi, start: audioCtx ? audioCtx.currentTime : 0, dur: step.ms / 1000, voiced: 0, inTune: 0 };
                        vocalizeState.notes.push(note);
                        vocalizeState.current = note;
                        if (vocalizeState.evaluate) {
                            const done = vocalizeState.notes.filter(n => n !== note);
                            if (done.length) {
                                const acc = done.reduce((a, n) => a + (n.voiced > 0.04 ? n.inTune / n.voiced : 0), 0) / done.length;
                                scoreEl.textContent = `precisão ${Math.round(acc * 100)}%`;
                            }
                        }
                    } else vocalizeState.current = null;
                }, t);
                vocalizeTimeouts.push(id);
                t += step.ms + (step.gapAfter || 0);
            });

            const fin = setTimeout(() => {
                if (!isVocalizePlaying) return;
                const notes = vocalizeState.notes;
                const evaluated = vocalizeState.evaluate;
                stopVocalizeSequence();
                if (!evaluated) {
                    grantXP(cfg.flatXP, banner);
                    showToast(`${cfg.name} concluído`, `+${cfg.flatXP} XP. Ligue o microfone (com fones) para receber nota de precisão e XP por qualidade.`, 'emerald');
                    return;
                }
                const scores = notes.map(n => ({ midi: n.midi, s: n.voiced > 0.04 ? n.inTune / n.voiced : 0 }));
                const acc = scores.reduce((a, n) => a + n.s, 0) / Math.max(1, scores.length);
                const weak = {};
                scores.filter(n => n.s < 0.5).forEach(n => { weak[n.midi] = (weak[n.midi] || 0) + 1; });
                const weakList = Object.keys(weak).sort((a, b) => a - b).slice(0, 6).map(m => midiName(+m));
                const xp = Math.round(cfg.flatXP * 0.4 + cfg.flatXP * 1.6 * acc);
                grantXP(xp, banner);
                showToast(`${cfg.name}: ${Math.round(acc * 100)}% de precisão`,
                    `Tolerância ±${Math.max(S().tolerance, 25)} ¢ por nota. +${xp} XP.` + (weakList.length ? ` Revise: ${weakList.join(', ')}.` : ' Todas as notas dentro!'), acc >= 0.75 ? 'emerald' : 'amber');
            }, t);
            vocalizeTimeouts.push(fin);
        }

        const VOCALIZE_MODES = {
            sovte: { name: 'SOVTE', cue: 'Vibração de lábios/língua ou "Vvvv" contínuo sem empurrar o ar' },
            mum: { name: 'Vocalize "MUM"', cue: 'Cante "Mum - mum - mum" mantendo a laringe baixa e relaxada' },
            gug: { name: 'Vocalize "GUG"', cue: 'Cante "Gug - gug - gug" com vogal "U" coberta na passagem' },
            cry: { name: 'Vocalize "NÊ / I" Cry', cue: 'Cante "Nê - nê - nê" com leve choro (cry) e brilho de twang' }
        };
        const FIVE_NOTE = [0, 2, 4, 5, 7, 5, 4, 2, 0];

        function vocalizeRoots() {
            const v = voiceInfo();
            const first = v.lowM + 2;
            const last = Math.max(first, v.highM - 7);
            return { first, last };
        }

        function startFiveNoteVocalize(mode) {
            const cfg = VOCALIZE_MODES[mode] || VOCALIZE_MODES.sovte;
            const stepMs = parseInt(document.getElementById('vocalize-tempo-select').value, 10) || 400;
            const { first, last } = vocalizeRoots();
            const steps = [];
            for (let root = first; root <= last; root++) {
                steps.push({ midi: root, ms: stepMs * 1.4, cue: true, title: `${cfg.name} • Tônica ${midiName(root)} (${midiNamePt(root)})` });
                FIVE_NOTE.forEach((off, i) => steps.push({ midi: root + off, ms: stepMs, gapAfter: i === FIVE_NOTE.length - 1 ? stepMs * 1.3 : 0 }));
            }
            runSequence(steps, { name: cfg.name, cue: cfg.cue, flatXP: 20 });
        }

        function playGuidedScale(root) {
            const steps = FIVE_NOTE.map(off => ({ midi: root + off, ms: 450, title: `Escala guiada • ${midiName(root)}` }));
            runSequence(steps, { name: `Escala em ${midiName(root)}`, cue: 'Acompanhe com SOVTE ("V/Z") ou vogal fechada ("Ô/I") com a laringe estável.', flatXP: 5 });
        }

        function renderGuidedButtons() {
            const v = voiceInfo();
            const roots = [
                { label: 'Grave', root: v.lowM + 2, cls: 'bg-cyan-500/15 active:bg-cyan-500/30 text-cyan-300 border-cyan-500/30' },
                { label: 'Passagem', root: v.p1M - 4, cls: 'bg-amber-500/15 active:bg-amber-500/30 text-amber-300 border-amber-500/30' },
                { label: 'Agudo', root: Math.min(v.p2M - 2, v.highM - 7), cls: 'bg-rose-500/15 active:bg-rose-500/30 text-rose-300 border-rose-500/30' }
            ];
            document.getElementById('guided-scale-buttons').innerHTML = roots.map(r =>
                `<button onclick="playGuidedScale(${r.root})" class="min-h-[42px] px-2.5 py-2 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer ${r.cls}"><i class="fa-solid fa-play mr-1"></i>${r.label} (${midiName(r.root)})</button>`
            ).join('');
            const { first, last } = vocalizeRoots();
            document.getElementById('vocalize-range-title').textContent = `${v.label}: tônica ${midiName(first)} → ${midiName(last)} (nota mais aguda ${midiName(last + 7)})`;
            document.getElementById('voice-range-text').textContent = `• ${v.label}: ${midiName(v.lowM)}–${midiName(v.highM)}, passagem ≈ ${midiName(v.p1M)}–${midiName(v.p2M)} (confirme com sua professora)`;
        }

        // ---------------- Teclado Dó2–Dó6 ----------------
        function renderKeyboard() {
            const board = document.getElementById('piano-keys-container');
            const WW = 44, BW = 28;
            const whites = [];
            for (let m = KB_LOW; m <= KB_HIGH; m++) if (!isBlack(m)) whites.push(m);
            board.style.width = `${whites.length * WW}px`;
            let html = '';
            whites.forEach((m, i) => {
                const z = voiceZone(m);
                html += `<button id="key-${m}" onclick="onKeyPress(${m})" class="wkey ${z.key === 'out' ? 'out' : ''} ${m === S().target ? 'target' : ''}" style="left:${i * WW}px;width:${WW}px" title="${midiName(m)} (${midiNamePt(m)})">
                    ${z.color ? `<span class="zone" style="background:${z.color}"></span>` : ''}
                    <span class="${pc(m) === 0 ? 'font-extrabold' : 'opacity-60'}">${pc(m) === 0 ? midiName(m) : NOTE_NAMES[pc(m)]}</span>
                </button>`;
            });
            for (let m = KB_LOW; m <= KB_HIGH; m++) {
                if (!isBlack(m)) continue;
                const leftWhite = whites.indexOf(m - 1);
                const z = voiceZone(m);
                html += `<button id="key-${m}" onclick="onKeyPress(${m})" class="bkey ${z.key === 'out' ? 'out' : ''} ${m === S().target ? 'target' : ''}" style="left:${(leftWhite + 1) * WW - BW / 2}px;width:${BW}px" title="${midiName(m)} (${midiNamePt(m)})">
                    ${z.color ? `<span class="zone" style="background:${z.color}"></span>` : ''}
                </button>`;
            }
            board.innerHTML = html;
            lastSungKey = null;
        }

        function scrollKeyboardToVoice() {
            const scroller = document.getElementById('piano-scroll');
            const el = document.getElementById(`key-${voiceInfo().lowM - (isBlack(voiceInfo().lowM) ? 1 : 0)}`);
            if (scroller && el && scroller.clientWidth > 0) scroller.scrollLeft = Math.max(0, el.offsetLeft - 12);
        }

        function onKeyPress(m) {
            playMidi(m, 1.2, 0.3);
            if (S().target !== m) {
                const old = document.getElementById(`key-${S().target}`);
                if (old) old.classList.remove('target');
                S().target = m;
                const el = document.getElementById(`key-${m}`);
                if (el) el.classList.add('target');
                document.getElementById('set-target').value = String(m);
                updateDroneFreq();
                setChallengeUI();
                saveState();
            }
        }

        // ---------------- Configurações ----------------
        function populateStudioSelects() {
            const tSel = document.getElementById('set-target');
            let opts = '';
            for (let m = KB_LOW; m <= KB_HIGH; m++) opts += `<option value="${m}">${midiName(m)} • ${midiNamePt(m)}</option>`;
            tSel.innerHTML = opts;
            document.getElementById('set-voice').innerHTML = Object.entries(VOICE_TYPES).map(([k, v]) => `<option value="${k}">${v.label} (${v.low}–${v.high})</option>`).join('');
        }

        function applyStudioSettingsToUI() {
            const s = S();
            document.getElementById('set-mode').value = s.mode;
            document.getElementById('set-target').value = String(s.target);
            document.getElementById('set-tolerance').value = String(s.tolerance);
            document.getElementById('set-a4').value = String(s.a4);
            document.getElementById('set-voice').value = s.voice;
            document.getElementById('set-window').value = String(s.windowSec);
            document.getElementById('set-zoom').value = String(s.zoom);
            updateGaugeZones();
            setChallengeUI();
        }

        function onStudioSettingChange() {
            const s = S();
            const prevVoice = s.voice;
            s.mode = document.getElementById('set-mode').value;
            s.target = parseInt(document.getElementById('set-target').value, 10);
            s.tolerance = parseInt(document.getElementById('set-tolerance').value, 10);
            s.a4 = parseInt(document.getElementById('set-a4').value, 10);
            s.voice = document.getElementById('set-voice').value;
            s.windowSec = parseInt(document.getElementById('set-window').value, 10);
            s.zoom = parseInt(document.getElementById('set-zoom').value, 10);
            if (session.active && session.tol !== s.tolerance) {
                showToast('Tolerância alterada', 'A sessão em andamento continua com a tolerância com que começou.', 'zinc');
            }
            saveState();
            renderKeyboard();
            renderGuidedButtons();
            updateGaugeZones();
            updateDroneFreq();
            setChallengeUI();
            if (prevVoice !== s.voice) scrollKeyboardToVoice();
            if (!isMicActive) { drawPitchGraph(lastFrameT); updateTunerUI(); }
        }

        // ---------------- Gravações (IndexedDB, só neste aparelho) ----------------
        const DB_NAME = 'vocal_forge_db';
        const DB_STORE = 'recordings';
        const REC_MAX_SEC = 300;
        let mediaRecorder = null;
        let recChunks = [];
        let rec = null; // { start, trace: [], lastPush, voiced, inTune, sumAbs, tol }
        let playerUrl = null;
        let playerRec = null;
        let playerAnim = null;

        function openDB() {
            return new Promise((resolve, reject) => {
                if (!window.indexedDB) { reject(new Error('IndexedDB indisponível')); return; }
                const r = indexedDB.open(DB_NAME, 1);
                r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE, { keyPath: 'id' });
                r.onsuccess = () => resolve(r.result);
                r.onerror = () => reject(r.error);
            });
        }
        async function dbTx(mode, fn) {
            const db = await openDB();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(DB_STORE, mode);
                const store = tx.objectStore(DB_STORE);
                const req = fn(store);
                tx.oncomplete = () => { resolve(req ? req.result : undefined); db.close(); };
                tx.onerror = () => { reject(tx.error); db.close(); };
            });
        }
        const dbPut = obj => dbTx('readwrite', s => s.put(obj));
        const dbGet = id => dbTx('readonly', s => s.get(id));
        const dbAll = () => dbTx('readonly', s => s.getAll());
        const dbDel = id => dbTx('readwrite', s => s.delete(id));

        function setRecordButton(state, text) {
            const btn = document.getElementById('btn-record');
            const label = document.getElementById('record-label');
            if (state === 'disabled') {
                btn.disabled = true;
                btn.className = 'min-h-[48px] px-4 py-3 rounded-2xl bg-forge-800 text-zinc-500 border border-white/10 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
                label.textContent = 'Gravar';
            } else if (state === 'idle') {
                btn.disabled = false;
                btn.className = 'min-h-[48px] px-4 py-3 rounded-2xl bg-forge-800 active:bg-forge-700 text-rose-400 border border-rose-500/40 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer';
                label.textContent = 'Gravar';
            } else {
                btn.disabled = false;
                btn.className = 'min-h-[48px] px-4 py-3 rounded-2xl bg-rose-500 text-white border border-rose-400 font-extrabold text-xs flex items-center justify-center gap-2 transition cursor-pointer animate-pulse';
                label.textContent = text || 'Parar';
            }
        }

        function pickMime() {
            const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
            if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
            return types.find(t => MediaRecorder.isTypeSupported(t)) || '';
        }

        function toggleRecording(label) {
            if (!isMicActive) return false;
            if (mediaRecorder && mediaRecorder.state === 'recording') { mediaRecorder.stop(); return; }
            if (typeof MediaRecorder === 'undefined') {
                showToast('Gravação indisponível', 'Este navegador não suporta gravação de áudio. Atualize o Chrome/Safari.', 'rose');
                return false;
            }
            const mime = pickMime();
            try {
                mediaRecorder = mime ? new MediaRecorder(micStream, { mimeType: mime }) : new MediaRecorder(micStream);
            } catch (e) {
                showToast('Gravação indisponível', 'Não foi possível iniciar o gravador neste navegador.', 'rose');
                return false;
            }
            recChunks = [];
            rec = { start: audioCtx.currentTime, trace: [], lastPush: 0, voiced: 0, inTune: 0, sumAbs: 0, tol: S().tolerance, label: typeof label === 'string' ? label : null };
            mediaRecorder.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
            mediaRecorder.onstop = saveCurrentRecording;
            mediaRecorder.start(1000);
            setRecordButton('rec', 'Parar 0:00');
            if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
            return true;
        }

        function accumulateRecording(now, dt, midi, dev) {
            if (!rec || !mediaRecorder || mediaRecorder.state !== 'recording') return;
            const el = now - rec.start;
            if (now - rec.lastPush >= 0.03) {
                rec.lastPush = now;
                rec.trace.push(Math.round(el * 100), midi === null ? -1 : Math.round(midi * 100));
            }
            if (dev !== null) {
                rec.voiced += dt;
                rec.sumAbs += Math.abs(dev) * dt;
                if (Math.abs(dev) <= rec.tol) rec.inTune += dt;
            }
            const sec = Math.floor(el);
            const txt = `Parar ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
            const label = document.getElementById('record-label');
            if (label.textContent !== txt) label.textContent = txt;
            if (el >= REC_MAX_SEC) mediaRecorder.stop();
        }

        async function saveCurrentRecording() {
            const r = rec;
            rec = null;
            setRecordButton(isMicActive ? 'idle' : 'disabled');
            if (!r || !recChunks.length) return;
            const mime = (mediaRecorder && mediaRecorder.mimeType) || recChunks[0].type || 'audio/webm';
            const blob = new Blob(recChunks, { type: mime });
            const duration = r.trace.length ? r.trace[r.trace.length - 2] / 100 : 0;
            const now = new Date();
            const obj = {
                id: `rec_${now.getTime()}`,
                createdAt: now.toISOString(),
                label: (r.label ? r.label + ' • ' : `Semana ${appState.currentWeek} • `) + `${now.toLocaleDateString('pt-BR')} ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
                duration,
                mime,
                data: await blob.arrayBuffer(),
                trace: r.trace,
                stats: r.voiced > 1 ? { pct: Math.round((r.inTune / r.voiced) * 100), mad: +(r.sumAbs / r.voiced).toFixed(1), tol: r.tol, voiced: +r.voiced.toFixed(1) } : null
            };
            try {
                await dbPut(obj);
                appState.recordingsMade = (appState.recordingsMade || 0) + 1;
                saveState();
                showToast('Gravação salva', `${fmtSec(duration)} guardados neste aparelho.` + (obj.stats ? ` ${obj.stats.pct}% afinado (±${obj.stats.tol} ¢).` : ''), 'emerald');
                renderRecordings();
            } catch (e) {
                showToast('Falha ao salvar', 'O navegador recusou o armazenamento (modo anônimo ou espaço cheio?).', 'rose');
            }
        }

        async function renderRecordings() {
            const list = document.getElementById('rec-list');
            let items = [];
            try { items = await dbAll(); } catch (e) {
                list.innerHTML = '<p class="text-xs text-zinc-500">Armazenamento local indisponível neste navegador.</p>';
                return;
            }
            items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            if (!items.length) {
                list.innerHTML = '<p class="text-xs italic text-zinc-500">Nenhuma gravação ainda. Ative o microfone e toque em <strong>Gravar</strong>.</p>';
            } else {
                list.innerHTML = items.map(it => `
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-forge-950/80 border border-white/10 rounded-xl p-2.5">
                        <div class="min-w-0">
                            <p class="text-xs font-bold text-white truncate">${escHtml(it.label)}</p>
                            <p class="text-[11px] font-mono text-zinc-400">${fmtSec(it.duration)}${it.stats ? ` • ${it.stats.pct}% afinado ±${it.stats.tol} ¢ • desvio ${String(it.stats.mad).replace('.', ',')} ¢` : ''}</p>
                        </div>
                        <div class="flex gap-1.5 shrink-0">
                            <button onclick="openRecordingPlayer('${it.id}')" class="min-h-[40px] px-3 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-xs font-bold cursor-pointer"><i class="fa-solid fa-play mr-1"></i>Ouvir</button>
                            <button onclick="renameRecording('${it.id}')" title="Renomear" class="min-h-[40px] min-w-[40px] rounded-lg bg-forge-800 text-zinc-300 border border-white/10 text-xs cursor-pointer"><i class="fa-solid fa-pen"></i></button>
                            <button onclick="downloadRecording('${it.id}')" title="Baixar" class="min-h-[40px] min-w-[40px] rounded-lg bg-forge-800 text-zinc-300 border border-white/10 text-xs cursor-pointer"><i class="fa-solid fa-download"></i></button>
                            <button onclick="deleteRecording('${it.id}')" title="Excluir" class="min-h-[40px] min-w-[40px] rounded-lg bg-forge-800 text-zinc-400 hover:text-rose-400 border border-white/10 text-xs cursor-pointer"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>`).join('');
            }
            const st = document.getElementById('rec-storage');
            if (navigator.storage && navigator.storage.estimate) {
                try {
                    const e = await navigator.storage.estimate();
                    st.textContent = `${items.length} gravação(ões) • ${(e.usage / 1048576).toFixed(1).replace('.', ',')} MB usados`;
                } catch (e) { st.textContent = `${items.length} gravação(ões)`; }
            } else st.textContent = `${items.length} gravação(ões)`;
        }

        function recBlob(it) { return new Blob([it.data], { type: it.mime }); }

        async function openRecordingPlayer(id) {
            const it = await dbGet(id);
            if (!it) return;
            playerRec = it;
            if (playerUrl) URL.revokeObjectURL(playerUrl);
            playerUrl = URL.createObjectURL(recBlob(it));
            const audio = document.getElementById('rec-audio');
            audio.src = playerUrl;
            document.getElementById('rec-player-title').textContent = it.label;
            document.getElementById('rec-player').classList.remove('hidden');
            drawRecordingTrace();
            audio.onplay = () => { cancelAnimationFrame(playerAnim); const tick = () => { drawRecordingTrace(); if (!audio.paused) playerAnim = requestAnimationFrame(tick); }; tick(); };
            audio.onseeked = drawRecordingTrace;
            audio.onpause = drawRecordingTrace;
            audio.play().catch(() => {});
        }

        function closeRecordingPlayer() {
            const audio = document.getElementById('rec-audio');
            audio.pause();
            cancelAnimationFrame(playerAnim);
            document.getElementById('rec-player').classList.add('hidden');
            if (playerUrl) { URL.revokeObjectURL(playerUrl); playerUrl = null; }
            playerRec = null;
        }

        function drawRecordingTrace() {
            const canvas = document.getElementById('rec-trace');
            if (!playerRec || !canvas || canvas.clientWidth === 0) return;
            const { ctx, w, h, dpr } = fitCanvas(canvas);
            const tr = playerRec.trace;
            const pts = [];
            for (let i = 0; i < tr.length; i += 2) pts.push({ t: tr[i] / 100, m: tr[i + 1] < 0 ? null : tr[i + 1] / 100 });
            const voiced = pts.filter(p => p.m !== null).map(p => p.m).sort((a, b) => a - b);
            ctx.clearRect(0, 0, w, h);
            if (!voiced.length) return;
            const lo = Math.floor(voiced[Math.floor(voiced.length * 0.02)]) - 1;
            const hi = Math.ceil(voiced[Math.floor(voiced.length * 0.98)]) + 1;
            const dur = Math.max(0.5, playerRec.duration || pts[pts.length - 1].t);
            const padL = 34 * dpr;
            const X = t => padL + (t / dur) * (w - padL);
            const Y = m => h - ((m - lo) / (hi - lo)) * h;
            const tol = playerRec.stats ? playerRec.stats.tol : S().tolerance;
            ctx.font = `${10 * dpr}px 'JetBrains Mono', monospace`;
            ctx.textBaseline = 'middle';
            const pxPerSemi = h / (hi - lo);
            for (let s = lo; s <= hi; s++) {
                ctx.strokeStyle = pc(s) === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)';
                ctx.lineWidth = dpr;
                ctx.beginPath(); ctx.moveTo(padL, Y(s)); ctx.lineTo(w, Y(s)); ctx.stroke();
                if (pxPerSemi >= 12 * dpr || !isBlack(s)) { ctx.fillStyle = '#71717a'; ctx.fillText(midiName(s), 3 * dpr, Y(s)); }
            }
            ctx.lineWidth = 2 * dpr;
            ctx.lineCap = 'round';
            for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1], b = pts[i];
                if (a.m === null || b.m === null || b.t - a.t > 0.15) continue;
                // centro local (0,2 s) para colorir pela nota percebida
                let sum = 0, n = 0;
                for (let j = i; j >= 0 && b.t - pts[j].t <= 0.2 && pts[j].m !== null; j--) { sum += pts[j].m; n++; }
                const c = sum / n;
                ctx.strokeStyle = STATUS_COLORS[statusOf((c - Math.round(c)) * 100, tol)];
                ctx.beginPath(); ctx.moveTo(X(a.t), Y(a.m)); ctx.lineTo(X(b.t), Y(b.m)); ctx.stroke();
            }
            const audio = document.getElementById('rec-audio');
            if (audio && audio.currentTime > 0) {
                const x = X(Math.min(dur, audio.currentTime));
                ctx.strokeStyle = 'rgba(255,255,255,0.8)';
                ctx.lineWidth = 1.5 * dpr;
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
            }
        }

        async function renameRecording(id) {
            const it = await dbGet(id);
            if (!it) return;
            const name = await uiPrompt('Renomear gravação', it.label);
            if (name === null || !name.trim()) return;
            it.label = name.trim().slice(0, 80);
            await dbPut(it);
            renderRecordings();
        }

        async function downloadRecording(id) {
            const it = await dbGet(id);
            if (!it) return;
            const ext = it.mime.includes('mp4') ? 'm4a' : it.mime.includes('ogg') ? 'ogg' : 'webm';
            const url = URL.createObjectURL(recBlob(it));
            const a = document.createElement('a');
            a.href = url;
            a.download = `vocal_forge_${it.createdAt.slice(0, 16).replace(/[:T]/g, '-')}.${ext}`;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
        }

        async function deleteRecording(id) {
            if (!(await uiConfirm('Excluir gravação?', 'Não dá para desfazer.'))) return;
            if (playerRec && playerRec.id === id) closeRecordingPlayer();
            await dbDel(id);
            renderRecordings();
        }

        // ---------------- Evolução (aba Conquistas) ----------------
        let evoPoints = [];
        function toggleEvolutionTable() {
            const wrap = document.getElementById('evo-table-wrap');
            wrap.classList.toggle('hidden');
            document.getElementById('btn-evo-table').innerHTML = wrap.classList.contains('hidden')
                ? '<i class="fa-solid fa-table mr-1"></i>Ver tabela' : '<i class="fa-solid fa-chart-line mr-1"></i>Esconder tabela';
        }

        function renderEvolution() {
            const all = appState.pitchSessions || [];
            const data = all.slice(-30);
            const fmtD = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

            const totalSec = all.reduce((a, s) => a + s.voiced, 0);
            const best = all.length ? Math.max(...all.map(s => s.pct)) : null;
            const last5 = all.slice(-5);
            const avg5 = last5.length ? last5.reduce((a, s) => a + s.pct, 0) / last5.length : null;
            const tile = (label, value) => `<div class="bg-forge-950 rounded-xl p-2.5 border border-white/5"><p class="text-[10px] font-mono uppercase text-zinc-500">${label}</p><p class="font-mono text-lg font-extrabold text-white">${value}</p></div>`;
            document.getElementById('evo-summary').innerHTML =
                tile('Sessões', all.length) +
                tile('Tempo cantado', `${Math.round(totalSec / 60)} min`) +
                tile('Média (últimas 5)', avg5 === null ? '--' : `${Math.round(avg5)}%`) +
                tile('Melhor sessão', best === null ? '--' : `${Math.round(best)}%`);

            document.getElementById('evo-table-body').innerHTML = data.slice().reverse().map(s => `
                <tr class="border-t border-white/5"><td class="py-1.5 pr-3">${new Date(s.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td><td class="pr-3">${s.week}</td><td class="pr-3">${Math.round(s.voiced)} s</td><td class="pr-3">±${s.tol} ¢</td><td class="pr-3">${Math.round(s.pct)}%</td><td class="pr-3">${String(s.mad).replace('.', ',')} ¢</td><td class="pr-3">${biasText(s.bias)}</td><td>+${s.xp}</td></tr>`).join('')
                || '<tr><td colspan="8" class="py-2 text-zinc-500">Nenhuma sessão registrada.</td></tr>';

            const canvas = document.getElementById('evo-chart');
            if (!canvas || canvas.clientWidth === 0) return;
            const { ctx, w, h, dpr } = fitCanvas(canvas);
            ctx.clearRect(0, 0, w, h);
            const padL = 40 * dpr, padR = 14 * dpr, padT = 12 * dpr, padB = 24 * dpr;
            const X = i => padL + (data.length <= 1 ? (w - padL - padR) / 2 : (i / (data.length - 1)) * (w - padL - padR));
            const Y = v => padT + (1 - v / 100) * (h - padT - padB);
            ctx.font = `${10 * dpr}px 'JetBrains Mono', monospace`;
            ctx.textBaseline = 'middle';
            [0, 25, 50, 75, 100].forEach(v => {
                ctx.strokeStyle = v === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
                ctx.lineWidth = dpr;
                ctx.beginPath(); ctx.moveTo(padL, Y(v)); ctx.lineTo(w - padR, Y(v)); ctx.stroke();
                ctx.fillStyle = '#71717a';
                ctx.fillText(`${v}%`, 4 * dpr, Y(v));
            });
            evoPoints = [];
            if (!data.length) {
                ctx.fillStyle = '#71717a';
                ctx.textAlign = 'center';
                ctx.font = `${12 * dpr}px Inter, sans-serif`;
                ctx.fillText('Faça uma Sessão de Precisão na Cabine para começar o gráfico', w / 2, h / 2);
                ctx.textAlign = 'start';
                return;
            }
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 2 * dpr;
            ctx.lineJoin = 'round';
            ctx.beginPath();
            data.forEach((s, i) => { const x = X(i), y = Y(s.pct); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
            ctx.stroke();
            data.forEach((s, i) => {
                const x = X(i), y = Y(s.pct);
                ctx.fillStyle = '#0d0e14';
                ctx.beginPath(); ctx.arc(x, y, 6 * dpr, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#22d3ee';
                ctx.beginPath(); ctx.arc(x, y, 4 * dpr, 0, Math.PI * 2); ctx.fill();
                evoPoints.push({ x: x / dpr, y: y / dpr, s });
            });
            const last = data[data.length - 1];
            ctx.fillStyle = '#e4e4e7';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`${Math.round(last.pct)}%`, X(data.length - 1) - 8 * dpr, Y(last.pct) - 6 * dpr);
            ctx.fillStyle = '#71717a';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(fmtD(last.date), w - padR, h - 6 * dpr);
            ctx.textAlign = 'left';
            if (data.length > 1) ctx.fillText(fmtD(data[0].date), padL, h - 6 * dpr);
        }

        function setupEvolutionHover() {
            const canvas = document.getElementById('evo-chart');
            const tip = document.getElementById('evo-tooltip');
            const show = (clientX) => {
                if (!evoPoints.length) return;
                const r = canvas.getBoundingClientRect();
                const x = clientX - r.left;
                let best = evoPoints[0];
                evoPoints.forEach(p => { if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
                const s = best.s;
                tip.innerHTML = `${new Date(s.date).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}<br><strong class="text-white">${Math.round(s.pct)}% afinado</strong> (±${s.tol} ¢)<br>desvio ${String(s.mad).replace('.', ',')} ¢ • ${Math.round(s.voiced)} s • ${biasText(s.bias)}`;
                tip.classList.remove('hidden');
                const tw = tip.offsetWidth;
                tip.style.left = `${Math.min(r.width - tw - 4, Math.max(4, best.x - tw / 2))}px`;
                const above = best.y - tip.offsetHeight - 12;
                tip.style.top = `${above >= 4 ? above : best.y + 14}px`;
            };
            canvas.addEventListener('mousemove', e => show(e.clientX));
            canvas.addEventListener('touchstart', e => show(e.touches[0].clientX), { passive: true });
            canvas.addEventListener('touchmove', e => show(e.touches[0].clientX), { passive: true });
            canvas.addEventListener('mouseleave', () => tip.classList.add('hidden'));
        }

        function initStudio() {
            populateStudioSelects();
            applyStudioSettingsToUI();
            renderKeyboard();
            renderGuidedButtons();
            renderChallengeBest();
            updateTunerUI();
            renderRecordings();
            setupEvolutionHover();
            window.addEventListener('resize', () => {
                renderEvolution();
                if (!isMicActive) drawPitchGraph(lastFrameT);
                drawRecordingTrace();
            });
        }

        function onStudioShown() {
            scrollKeyboardToVoice();
            if (!isMicActive) drawPitchGraph(lastFrameT);
        }
