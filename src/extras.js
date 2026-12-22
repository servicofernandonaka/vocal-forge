        // =========================================================================
        // 5B. TESTES, OUVIDO, FRASES, TREINO GUIADO E SEQUÊNCIA DE DIAS
        // =========================================================================
        const frameHooks = new Set();
        function runFrameHooks(info) { frameHooks.forEach(fn => { try { fn(info); } catch (e) { console.error(e); } }); }

        function ensureExtrasState() {
            if (!appState.vocalRange || typeof appState.vocalRange !== 'object') appState.vocalRange = {};
            if (!Array.isArray(appState.rangeHistory)) appState.rangeHistory = [];
            if (!appState.healthTests || typeof appState.healthTests !== 'object') appState.healthTests = {};
            if (!Array.isArray(appState.healthTests.tmf)) appState.healthTests.tmf = [];
            if (!Array.isArray(appState.healthTests.sz)) appState.healthTests.sz = [];
            if (!Array.isArray(appState.earHistory)) appState.earHistory = [];
            if (!appState.earIntervalStats || typeof appState.earIntervalStats !== 'object') appState.earIntervalStats = {};
            if (!Array.isArray(appState.phrases)) appState.phrases = [];
            if (!Array.isArray(appState.practiceDays)) appState.practiceDays = [];
        }

        // ---------- utilidades compartilhadas ----------
        let activeTest = null; // { name, cancel }
        function beginActivity(name, cancel) { activeTest = { name, cancel }; }
        function endActivity(name) { if (activeTest && activeTest.name === name) activeTest = null; }
        function requireIdle() {
            if (!activeTest) return true;
            showToast('Exercício em andamento', `Termine ou cancele "${activeTest.name}" antes de começar outro.`, 'amber');
            return false;
        }
        function requireMic() {
            if (isMicActive) return true;
            showToast('Ative o microfone', 'Toque em "Ativar Microfone" no topo desta aba (ou na Cabine).', 'amber');
            return false;
        }
        async function ensureMic() {
            if (!isMicActive) await toggleMicrophone();
            return isMicActive;
        }
        function syncMicButtons() {
            document.querySelectorAll('.mic-mirror').forEach(btn => {
                btn.innerHTML = isMicActive ? '<i class="fa-solid fa-stop"></i><span>Desligar Microfone</span>' : '<i class="fa-solid fa-microphone"></i><span>Ativar Microfone</span>';
                btn.className = 'mic-mirror shrink-0 min-h-[44px] px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-2 cursor-pointer ' +
                    (isMicActive ? 'bg-rose-500 active:bg-rose-400 text-white' : 'bg-cyan-500 active:bg-cyan-400 text-forge-950');
            });
        }
        const median = arr => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
        const fmtDateShort = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        const dec = (x, d = 1) => x.toFixed(d).replace('.', ',');
        function scrollToEl(id) {
            setTimeout(() => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 380);
        }
        const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

        // ---------- Sequência de dias (streak) ----------
        function dayKey(d = new Date()) {
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }
        function markPracticeToday() {
            ensureExtrasState();
            const k = dayKey();
            if (!appState.practiceDays.includes(k)) {
                appState.practiceDays.push(k);
                if (appState.practiceDays.length > 500) appState.practiceDays.shift();
                setTimeout(renderStreak, 0);
            }
        }
        function streakInfo(state) {
            const days = new Set(state.practiceDays || []);
            const d = new Date();
            if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // ainda vale se treinou ontem
            let current = 0;
            while (days.has(dayKey(d))) { current++; d.setDate(d.getDate() - 1); }
            const sorted = [...days].sort();
            let best = 0, run = 0, prev = null;
            sorted.forEach(k => {
                const dt = new Date(k + 'T12:00:00');
                run = prev && (dt - prev) / 86400000 < 1.5 ? run + 1 : 1;
                best = Math.max(best, run);
                prev = dt;
            });
            return { current, best: Math.max(best, current), today: days.has(dayKey()) };
        }
        function renderStreak() {
            const el = document.getElementById('streak-text');
            if (!el) return;
            const s = streakInfo(appState);
            el.textContent = `${s.current} dia${s.current === 1 ? '' : 's'} seguido${s.current === 1 ? '' : 's'}` + (s.today ? ' • hoje ✓' : s.current ? ' • treine hoje para manter' : '');
            document.getElementById('streak-best').textContent = `recorde: ${s.best} dia${s.best === 1 ? '' : 's'}`;
            const days = new Set(appState.practiceDays || []);
            let html = '';
            for (let i = 13; i >= 0; i--) {
                const d = new Date(); d.setDate(d.getDate() - i);
                const on = days.has(dayKey(d));
                html += `<div title="${d.toLocaleDateString('pt-BR')}${on ? ': treinou' : ''}" class="h-6 rounded-md flex items-center justify-center text-[9px] font-mono ${on ? 'bg-emerald-500/70 text-forge-950 font-bold' : 'bg-forge-900 text-zinc-600'} ${i === 0 ? 'ring-1 ring-amber-400' : ''}">${d.getDate()}</div>`;
            }
            document.getElementById('streak-days').innerHTML = html;
        }

        // ---------- Treino do dia guiado ----------
        const WEEKDAY_IDS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
        const guide = { active: false, day: null, steps: [], idx: 0, remaining: 0, total: 0, paused: false, timer: null };

        function detectGuideTool(text) {
            const vocal = (mode, tempo) => () => {
                switchTab('studio');
                if (tempo) document.getElementById('vocalize-tempo-select').value = tempo;
                scrollToEl('vocalize-range-title');
                startFiveNoteVocalize(mode);
            };
            if (/drive/i.test(text)) return { label: 'Desafio da nota limpa', icon: 'fa-bullseye', fn: async () => { switchTab('studio'); scrollToEl('btn-challenge'); if (await ensureMic()) startChallenge(); } };
            if (/SOVTE|vibração/i.test(text)) return { label: 'Vocalize SOVTE', icon: 'fa-wind', fn: vocal('sovte') };
            if (/mum|gug/i.test(text)) return { label: 'Vocalize "MUM"', icon: 'fa-volume-low', fn: vocal('mum') };
            if (/cry|twang/i.test(text)) return { label: 'Vocalize Cry', icon: 'fa-bolt', fn: vocal('cry') };
            if (/melisma|agilidade/i.test(text)) return { label: 'Vocalize ágil', icon: 'fa-gauge-high', fn: vocal('mum', '300') };
            if (/vibrato/i.test(text)) return { label: 'Analisador de vibrato', icon: 'fa-wave-square', fn: async () => { switchTab('studio'); scrollToEl('vib-verdict'); await ensureMic(); } };
            if (/afina|sustenta/i.test(text)) return { label: 'Sessão de Precisão', icon: 'fa-crosshairs', fn: async () => { switchTab('studio'); scrollToEl('btn-session'); if (await ensureMic() && !session.active) toggleSession(); } };
            if (/frase|repert|lose control|war machine/i.test(text)) return { label: 'Frases das músicas', icon: 'fa-music', fn: () => { switchTab('exercises'); scrollToEl('phrase-roll'); } };
            if (/aula|ajuste/i.test(text)) return { label: 'Gravar para revisar', icon: 'fa-circle', fn: async () => { switchTab('studio'); scrollToEl('rec-list'); if (await ensureMic() && !(mediaRecorder && mediaRecorder.state === 'recording')) toggleRecording(); } };
            if (/checklist/i.test(text)) return { label: 'Abrir checklist', icon: 'fa-list-check', fn: () => { switchTab('schedule'); scrollToEl('view-schedule'); } };
            if (/humming|hidrata/i.test(text)) return { label: 'Humming leve', icon: 'fa-feather', fn: () => { switchTab('studio'); scrollToEl('vocalize-range-title'); startCooldownHum(); } };
            return null;
        }

        function renderGuidedCard() {
            const sel = document.getElementById('guided-day-select');
            if (!sel) return;
            if (!sel.options.length) {
                sel.innerHTML = DEFAULT_SCHEDULE.map(d => `<option value="${d.id}">${d.dayName}</option>`).join('');
                sel.value = WEEKDAY_IDS[new Date().getDay()];
            }
            const day = DEFAULT_SCHEDULE.find(d => d.id === sel.value) || DEFAULT_SCHEDULE[0];
            const isToday = day.id === WEEKDAY_IDS[new Date().getDay()];
            document.getElementById('guided-day-title').textContent = `${isToday ? 'Hoje' : day.dayName}: ${day.tag}`;
            document.getElementById('guided-day-focus').textContent = `${day.focus} • ${day.duration}`;
            const done = day.tasks.filter(t => appState.completedTasks[t.id]).length;
            document.getElementById('guided-steps-count').textContent = `${day.tasks.length} etapas • ${done} já concluída${done === 1 ? '' : 's'}`;
            renderStreak();
        }

        function startGuidedWorkout() {
            const day = DEFAULT_SCHEDULE.find(d => d.id === document.getElementById('guided-day-select').value);
            if (!day) return;
            guide.active = true;
            guide.day = day;
            guide.steps = day.tasks.map(t => {
                const mm = /^(\d+)\s*min/i.exec(t.text);
                return { task: t, minutes: mm ? parseInt(mm[1], 10) : 5, text: t.text.replace(/^\d+\s*min:\s*/i, ''), tool: detectGuideTool(t.text) };
            });
            document.getElementById('guide-bar').classList.remove('hidden');
            document.body.classList.add('guide-on');
            startGuideStep(0);
            showToast('Treino guiado iniciado', `${day.dayName}: ${guide.steps.length} etapas. A barra de baixo acompanha você em qualquer aba.`, 'emerald');
        }

        function startGuideStep(i) {
            guide.idx = i;
            const st = guide.steps[i];
            guide.total = guide.remaining = st.minutes * 60;
            guide.paused = false;
            clearInterval(guide.timer);
            guide.timer = setInterval(() => {
                if (guide.paused || guide.remaining <= 0) return;
                guide.remaining--;
                if (guide.remaining === 0) {
                    playSfx('timer');
                    setTimeout(() => playSfx('timer'), 600);
                    showToast('Tempo da etapa concluído', 'Toque em "Concluir etapa" para ganhar o XP e seguir.', 'emerald');
                }
                renderGuideBar();
            }, 1000);
            renderGuideBar();
        }

        function renderGuideBar() {
            const st = guide.steps[guide.idx];
            if (!st) return;
            document.getElementById('guide-step-label').textContent = `${guide.day.dayName} • etapa ${guide.idx + 1}/${guide.steps.length}${appState.completedTasks[st.task.id] ? ' • já feita' : ''}`;
            document.getElementById('guide-step-text').textContent = st.text;
            const m = Math.floor(guide.remaining / 60), s = guide.remaining % 60;
            const timerEl = document.getElementById('guide-timer');
            timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            timerEl.style.color = guide.remaining === 0 ? '#34d399' : guide.paused ? '#71717a' : '';
            document.getElementById('guide-progress').style.width = `${Math.round((1 - guide.remaining / guide.total) * 100)}%`;
            const tb = document.getElementById('guide-tool-btn');
            if (st.tool) {
                tb.classList.remove('hidden');
                tb.innerHTML = `<i class="fa-solid ${st.tool.icon} mr-1"></i>${st.tool.label}`;
            } else tb.classList.add('hidden');
            document.getElementById('guide-pause-btn').innerHTML = guide.paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
        }

        function runGuideTool() { const st = guide.steps[guide.idx]; if (st && st.tool) st.tool.fn(); }
        function toggleGuidePause() { guide.paused = !guide.paused; renderGuideBar(); }

        function completeGuideStep() {
            const st = guide.steps[guide.idx];
            if (st && !appState.completedTasks[st.task.id]) {
                appState.completedTasks[st.task.id] = true;
                grantXP(st.task.xp, document.getElementById('guide-bar'));
                renderSchedule();
            }
            nextGuideStep();
        }
        function skipGuideStep() { nextGuideStep(); }
        function nextGuideStep() {
            if (guide.idx + 1 < guide.steps.length) startGuideStep(guide.idx + 1);
            else finishGuidedWorkout(true);
        }
        function stopGuidedWorkout() { finishGuidedWorkout(false); }
        function finishGuidedWorkout(completed) {
            clearInterval(guide.timer);
            guide.active = false;
            document.getElementById('guide-bar').classList.add('hidden');
            document.body.classList.remove('guide-on');
            renderGuidedCard();
            if (completed) {
                const done = guide.day.tasks.filter(t => appState.completedTasks[t.id]).length;
                const s = streakInfo(appState);
                showToast('Treino do dia concluído!', `${done}/${guide.day.tasks.length} etapas feitas. Sequência atual: ${s.current} dia${s.current === 1 ? '' : 's'}.`, 'emerald');
            }
        }

        // ---------- Teste de extensão vocal ----------
        const rangeTest = { mode: null, run: null, best: null, startT: 0 };

        function startRangeTest(mode) {
            if (!requireMic() || !requireIdle()) return;
            Object.assign(rangeTest, { mode, run: null, best: null, startT: audioCtx.currentTime });
            beginActivity('Teste de extensão', cancelRangeTest);
            document.getElementById('range-live').classList.remove('hidden');
            document.getElementById('range-live-text').textContent = mode === 'low'
                ? 'Cante notas descendo devagar, segurando cada uma. Vá até a mais grave que soar estável.'
                : 'Cante notas subindo devagar, segurando cada uma. Falsete vale. Não force.';
            frameHooks.add(rangeHook);
        }

        function rangeHook({ now, center }) {
            if (center === null) { rangeTest.run = null; return; }
            if (!rangeTest.run || Math.abs(center - rangeTest.run.ref) > 0.5) rangeTest.run = { ref: center, start: now, sum: 0, n: 0 };
            rangeTest.run.sum += center; rangeTest.run.n++;
            if (now - rangeTest.run.start >= 0.5) {
                const note = Math.round(rangeTest.run.sum / rangeTest.run.n);
                if (rangeTest.best === null || (rangeTest.mode === 'low' ? note < rangeTest.best : note > rangeTest.best)) rangeTest.best = note;
            }
            const cur = Math.round(center);
            document.getElementById('range-live-text').innerHTML = `Cantando <strong class="text-white font-mono">${midiName(cur)}</strong> • ${rangeTest.mode === 'low' ? 'mais grave' : 'mais aguda'} estável até agora: <strong class="text-violet-300 font-mono">${rangeTest.best === null ? '--' : midiName(rangeTest.best)}</strong>. Toque em Concluir quando terminar.`;
            if (now - rangeTest.startT > 60) finishRangeTest();
        }

        function cancelRangeTest() {
            frameHooks.delete(rangeHook);
            document.getElementById('range-live').classList.add('hidden');
            endActivity('Teste de extensão');
        }

        function finishRangeTest() {
            const { mode, best } = rangeTest;
            cancelRangeTest();
            if (best === null) { showToast('Nenhuma nota estável', 'Segure cada nota por meio segundo para ela contar.', 'amber'); return; }
            appState.vocalRange[mode] = best;
            appState.vocalRange[mode + 'Date'] = new Date().toISOString();
            appState.rangeHistory.push({ date: new Date().toISOString(), mode, note: best });
            if (appState.rangeHistory.length > 60) appState.rangeHistory.shift();
            grantXP(10, document.getElementById('range-' + mode));
            renderRange();
        }

        function suggestVoiceType(low, high) {
            let bestKey = null, bestD = Infinity;
            Object.entries(VOICE_TYPES).forEach(([k, v]) => {
                const d = Math.abs(low - nameToMidi(v.low)) + 0.5 * Math.abs(high - nameToMidi(v.high));
                if (d < bestD) { bestD = d; bestKey = k; }
            });
            return bestKey;
        }

        function renderRange() {
            const r = appState.vocalRange || {};
            document.getElementById('range-low').textContent = r.low !== undefined ? midiName(r.low) : '--';
            document.getElementById('range-high').textContent = r.high !== undefined ? midiName(r.high) : '--';
            const applyBtn = document.getElementById('btn-range-apply');
            if (r.low !== undefined && r.high !== undefined && r.high > r.low) {
                const span = r.high - r.low;
                const oct = Math.floor(span / 12), rest = span % 12;
                document.getElementById('range-span').textContent = `${oct} oit.${rest ? ` + ${rest} st` : ''}`;
                const key = suggestVoiceType(r.low, r.high);
                document.getElementById('range-type').textContent = VOICE_TYPES[key].label;
                applyBtn.dataset.voice = key;
                applyBtn.classList.toggle('hidden', S().voice === key);
            } else {
                document.getElementById('range-span').textContent = '--';
                document.getElementById('range-type').textContent = '--';
                applyBtn.classList.add('hidden');
            }
            const hist = (appState.rangeHistory || []).slice(-6).reverse();
            document.getElementById('range-history').innerHTML = hist.length
                ? '<span class="text-zinc-500">Histórico: </span>' + hist.map(h => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-950 border border-white/10">${fmtDateShort(h.date)} ${h.mode === 'low' ? '↓' : '↑'} ${midiName(h.note)}</span>`).join('')
                : '';
        }

        function applySuggestedVoice() {
            const key = document.getElementById('btn-range-apply').dataset.voice;
            if (!key) return;
            S().voice = key;
            saveState();
            applyStudioSettingsToUI();
            renderKeyboard();
            renderGuidedButtons();
            renderPhraseKeyboard();
            renderRange();
            showToast('Tipo de voz atualizado', `Teclado, escalas e vocalizes agora usam a faixa de ${VOICE_TYPES[key].label}.`, 'violet');
        }

        // ---------- Saúde vocal: TMF e relação s/z ----------
        const health = { type: null, queue: [], step: null, phase: 'idle', floorAcc: [], floorDb: -90, thr: -58, t0: 0, onset: null, start: 0, lastActive: 0, results: {}, timer: null };
        const HEALTH_PROMPTS = { tmf: 'Inspire fundo e sustente "Ááá" o máximo que puder', s: 'Inspire fundo e sustente "Ssss" (sem voz) o máximo que puder', z: 'Agora inspire fundo e sustente "Zzzz" (com voz) o máximo que puder' };

        function startHealthTest(type) {
            if (!requireMic() || !requireIdle()) return;
            beginActivity(type === 'tmf' ? 'Teste de TMF' : 'Teste s/z', cancelHealthTest);
            health.type = type;
            health.queue = type === 'tmf' ? ['tmf'] : ['s', 'z'];
            health.results = {};
            document.getElementById('health-live').classList.remove('hidden');
            frameHooks.add(healthHook);
            nextHealthStep();
            scrollToEl('health-live');
        }

        function nextHealthStep() {
            health.step = health.queue.shift();
            health.phase = 'calib'; health.calibStart = null;
            health.floorAcc = [];
            health.onset = null;
            health.sawSilence = false;
            health.t0 = audioCtx.currentTime;
            document.getElementById('health-live-text').textContent = 'Silêncio por 1 segundo: medindo o ruído do ambiente…';
            document.getElementById('health-live-time').textContent = '0,0 s';
        }

        function healthHook({ now, center, db }) {
            const levelEl = document.getElementById('health-live-level');
            if (health.phase === 'calib') {
                if (health.calibStart == null) health.calibStart = now;
                if (center !== null && now - health.calibStart < 6) { // havia voz: recomeça a calibração
                    health.floorAcc = [];
                    health.t0 = now;
                    document.getElementById('health-live-text').textContent = 'Fique em silêncio por 1 segundo…';
                    return;
                }
                health.floorAcc.push(db);
                if (now - health.t0 >= 1.0) {
                    // após 6 s sem silêncio, segue com um limiar padrão
                    health.floorDb = health.floorAcc.length ? Math.min(median(health.floorAcc), -45) : -60;
                    health.calibStart = null;
                    health.thr = Math.max(health.floorDb + 12, -58);
                    health.phase = 'wait';
                    health.t0 = now;
                    health.silenceSince = null;
                    playTone(880, 0.12, 0.12);
                    document.getElementById('health-live-text').textContent = HEALTH_PROMPTS[health.step] + '…';
                }
                return;
            }
            levelEl.style.width = `${Math.max(0, Math.min(100, ((db - health.floorDb) / 40) * 100))}%`;
            const active = health.step === 'tmf' ? center !== null : db > health.thr;
            if (health.phase === 'wait') {
                // só vale um início novo de som (depois de pelo menos 0,3 s de silêncio)
                if (!active) { if (health.silenceSince === null) health.silenceSince = now; if (now - health.silenceSince >= 0.3) health.sawSilence = true; }
                else health.silenceSince = null;
                if (active && health.sawSilence) {
                    if (health.onset === null) health.onset = now;
                    if (now - health.onset >= 0.1) { health.phase = 'measure'; health.start = health.onset; health.lastActive = now; }
                } else health.onset = null;
                if (health.phase === 'wait' && now - health.t0 > 10) { cancelHealthTest(); showToast('Não detectei o som', 'Aproxime o celular (~20 cm) e tente de novo em ambiente silencioso.', 'amber'); }
                return;
            }
            if (health.phase === 'measure') {
                if (active) health.lastActive = now;
                document.getElementById('health-live-time').textContent = `${dec(Math.max(0, health.lastActive - health.start))} s`;
                if (now - health.lastActive > (health.step === 'tmf' ? 0.35 : 0.4) || now - health.start > 90) endHealthStep();
            }
        }

        function endHealthStep() {
            health.results[health.step] = Math.max(0, health.lastActive - health.start);
            health.phase = 'pause';
            if (health.queue.length) {
                document.getElementById('health-live-text').textContent = `"${health.step}" = ${dec(health.results[health.step])} s. Respire um pouco…`;
                health.timer = setTimeout(nextHealthStep, 2500);
            } else finishHealthTest();
        }

        function cancelHealthTest() {
            clearTimeout(health.timer);
            frameHooks.delete(healthHook);
            health.phase = 'idle';
            document.getElementById('health-live').classList.add('hidden');
            endActivity('Teste de TMF');
            endActivity('Teste s/z');
        }

        function finishHealthTest() {
            const res = health.results, type = health.type, date = new Date().toISOString();
            cancelHealthTest();
            if (type === 'tmf') {
                if (res.tmf < 2) { showToast('Muito curto', 'O som durou menos de 2 s. Tente de novo.', 'amber'); return; }
                appState.healthTests.tmf.push({ date, sec: +res.tmf.toFixed(1) });
                grantXP(5, document.getElementById('tmf-value'));
            } else {
                if (res.s < 2 || res.z < 2) { showToast('Muito curto', 'Algum dos sons durou menos de 2 s. Tente de novo.', 'amber'); return; }
                appState.healthTests.sz.push({ date, s: +res.s.toFixed(1), z: +res.z.toFixed(1), ratio: +(res.s / res.z).toFixed(2) });
                grantXP(5, document.getElementById('sz-value'));
            }
            ['tmf', 'sz'].forEach(k => { if (appState.healthTests[k].length > 100) appState.healthTests[k].shift(); });
            saveState();
            renderHealth();
        }

        function renderHealth() {
            const tmf = appState.healthTests.tmf, sz = appState.healthTests.sz;
            const today = dayKey();
            const isToday = h => dayKey(new Date(h.date)) === today;
            if (tmf.length) {
                const todays = tmf.filter(isToday);
                const best = (todays.length ? todays : [tmf[tmf.length - 1]]).reduce((a, h) => h.sec > a.sec ? h : a);
                document.getElementById('tmf-value').textContent = `${dec(best.sec)} s`;
                const st = document.getElementById('tmf-status');
                st.textContent = (todays.length ? `melhor de hoje (${todays.length} tentativa${todays.length > 1 ? 's' : ''})` : `última medição (${fmtDateShort(best.date)})`) + (best.sec < 10 ? ' • abaixo de 10 s: reduzido' : '');
                st.style.color = best.sec < 10 ? STATUS_COLORS.bad : '';
            }
            document.getElementById('tmf-history').innerHTML = tmf.length ? '<span class="text-zinc-500">Histórico: </span>' + tmf.slice(-8).reverse().map(h => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-900 border border-white/10">${fmtDateShort(h.date)} ${dec(h.sec)} s</span>`).join('') : '';
            if (sz.length) {
                const last = sz[sz.length - 1];
                const r = last.ratio;
                const el = document.getElementById('sz-value');
                el.textContent = dec(r, 2);
                el.style.color = r <= 1.2 ? STATUS_COLORS.ok : r <= 1.4 ? STATUS_COLORS.warn : STATUS_COLORS.bad;
                document.getElementById('sz-status').textContent = `s: ${dec(last.s)} s • z: ${dec(last.z)} s • ` + (r <= 1.2 ? 'dentro do esperado' : r <= 1.4 ? 'limítrofe: repita descansado' : 'acima do esperado: vale avaliação');
            }
            document.getElementById('sz-history').innerHTML = sz.length ? '<span class="text-zinc-500">Histórico: </span>' + sz.slice(-8).reverse().map(h => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-900 border border-white/10">${fmtDateShort(h.date)} ${dec(h.ratio, 2)}</span>`).join('') : '';
        }

        // ---------- Treino de ouvido medido ----------
        const INTERVALS = [
            { st: 1, name: '2ª menor', lvl: 3 }, { st: 2, name: '2ª maior', lvl: 1 }, { st: 3, name: '3ª menor', lvl: 2 },
            { st: 4, name: '3ª maior', lvl: 1 }, { st: 5, name: '4ª justa', lvl: 2 }, { st: 6, name: 'trítono', lvl: 3 },
            { st: 7, name: '5ª justa', lvl: 1 }, { st: 8, name: '6ª menor', lvl: 3 }, { st: 9, name: '6ª maior', lvl: 2 },
            { st: 10, name: '7ª menor', lvl: 3 }, { st: 11, name: '7ª maior', lvl: 3 }, { st: 12, name: 'oitava', lvl: 1 }
        ];
        const EAR_TOTAL = 8;
        const ear = { active: false, mode: 'interval', level: 1, q: 0, results: [], phase: 'idle', item: null, samples: [], onset: null, t0: 0, lastVoiced: 0, timers: [] };

        function earTimeout(fn, ms) { const id = setTimeout(fn, ms); ear.timers.push(id); return id; }

        function startEarRound() {
            if (ear.active) { stopEarRound(); return; }
            if (!requireMic() || !requireIdle()) return;
            ear.active = true;
            ear.mode = document.getElementById('ear-mode').value;
            ear.level = parseInt(document.getElementById('ear-level').value, 10);
            ear.q = 0;
            ear.results = [];
            beginActivity('Treino de ouvido', stopEarRound);
            frameHooks.add(earHook);
            document.getElementById('ear-live').classList.remove('hidden');
            document.getElementById('btn-ear').innerHTML = '<i class="fa-solid fa-stop mr-1"></i>Parar';
            nextEarQuestion();
        }

        function stopEarRound() {
            ear.timers.forEach(clearTimeout);
            ear.timers = [];
            ear.active = false;
            ear.phase = 'idle';
            frameHooks.delete(earHook);
            document.getElementById('ear-live').classList.add('hidden');
            document.getElementById('btn-ear').innerHTML = '<i class="fa-solid fa-play mr-1"></i>Começar rodada';
            endActivity('Treino de ouvido');
        }

        function comfortableRange() {
            const v = voiceInfo();
            return { lo: v.lowM + 2, hi: v.highM - 2 };
        }

        function makeEchoMelody(len) {
            const { lo, hi } = comfortableRange();
            const MAJOR = [0, 2, 4, 5, 7, 9, 11];
            const tonic = randInt(lo, Math.max(lo, hi - 7));
            const deg2midi = d => tonic + Math.floor(d / 7) * 12 + MAJOR[((d % 7) + 7) % 7];
            let deg = randInt(0, 4);
            const out = [deg2midi(deg)];
            while (out.length < len) {
                const step = [-2, -1, 1, 2][randInt(0, 3)] * (ear.level >= 3 && Math.random() < 0.3 ? 2 : 1);
                const nd = deg + step;
                const m = deg2midi(nd);
                if (m < lo || m > hi || m === out[out.length - 1]) continue;
                deg = nd;
                out.push(m);
            }
            return out;
        }

        function nextEarQuestion() {
            if (!ear.active) return;
            if (ear.q >= EAR_TOTAL) { finishEarRound(); return; }
            ear.q++;
            ear.samples = [];
            ear.onset = null;
            document.getElementById('ear-q').textContent = `Pergunta ${ear.q}/${EAR_TOTAL}`;
            document.getElementById('ear-feedback').innerHTML = '';
            const { lo, hi } = comfortableRange();
            let playMs = 0;
            if (ear.mode === 'interval') {
                const pool = INTERVALS.filter(i => i.lvl <= ear.level);
                const iv = pool[randInt(0, pool.length - 1)];
                const dirSel = document.getElementById('ear-direction').value;
                const dir = dirSel === 'mix' ? (Math.random() < 0.5 ? 1 : -1) : dirSel === 'down' ? -1 : 1;
                const rootLo = dir > 0 ? lo : lo + iv.st, rootHi = dir > 0 ? hi - iv.st : hi;
                const root = randInt(rootLo, Math.max(rootLo, rootHi));
                const target = root + dir * iv.st;
                ear.item = { kind: 'interval', root, target, iv, dir };
                document.getElementById('ear-prompt').textContent = `Cante a ${iv.name} ${dir > 0 ? 'acima' : 'abaixo'} de ${midiName(root)}`;
                playMidi(root, 1.0, 0.3);
                playMs = 1100;
                if (document.getElementById('ear-demo').checked) {
                    earTimeout(() => playMidi(target, 1.0, 0.3), 1000);
                    playMs = 2100;
                }
            } else {
                const mel = makeEchoMelody(ear.level + 2);
                ear.item = { kind: 'echo', notes: mel };
                document.getElementById('ear-prompt').textContent = `Ouça e repita as ${mel.length} notas`;
                mel.forEach((m, i) => earTimeout(() => playMidi(m, 0.5, 0.3), i * 560));
                playMs = mel.length * 560 + 150;
            }
            ear.phase = 'listening-ref';
            document.getElementById('ear-status').textContent = 'Ouça…';
            earTimeout(() => {
                if (!ear.active) return;
                ear.phase = 'wait';
                ear.t0 = audioCtx.currentTime;
                document.getElementById('ear-status').textContent = 'Cante agora!';
            }, playMs);
        }

        function earHook({ now, midi, center }) {
            if (ear.phase === 'wait') {
                if (center !== null) {
                    if (ear.onset === null) ear.onset = now;
                    if (now - ear.onset >= 0.1) { ear.phase = 'record'; ear.lastVoiced = now; }
                } else ear.onset = null;
                if (ear.phase === 'wait' && now - ear.t0 > 7) evaluateEar(true);
                return;
            }
            if (ear.phase !== 'record') return;
            if (midi !== null) { ear.samples.push({ t: now, m: midi }); ear.lastVoiced = now; }
            const el = now - ear.onset;
            if (ear.item.kind === 'interval') {
                document.getElementById('ear-status').textContent = `Medindo… ${dec(Math.max(0, 2.2 - el))} s`;
                if (el >= 2.2) evaluateEar(false);
            } else {
                const maxDur = ear.item.notes.length * 1.1 + 2.5;
                document.getElementById('ear-status').textContent = 'Gravando sua resposta… (pare de cantar para avaliar)';
                if ((now - ear.lastVoiced > 0.9 && el > 0.6) || el > maxDur) evaluateEar(false);
            }
        }

        function evaluateEar(noAnswer) {
            ear.phase = 'feedback';
            const it = ear.item;
            const fb = document.getElementById('ear-feedback');
            let result;
            if (it.kind === 'interval') {
                const vals = ear.samples.filter(s => s.t - ear.onset >= 0.35).map(s => s.m);
                if (noAnswer || vals.length < 5) {
                    result = { ok: false, dev: null, noAnswer: true };
                    fb.innerHTML = `<span class="text-zinc-400">Sem resposta detectada. Alvo: <strong class="text-white">${midiName(it.target)}</strong> (${it.iv.name}).</span>`;
                } else {
                    const sung = median(vals);
                    const dev = (sung - it.target) * 100;
                    const ok = Math.abs(dev) < 50;
                    const octave = !ok && Math.abs(((dev % 1200) + 1800) % 1200 - 600) > 550;
                    result = { ok, dev };
                    fb.innerHTML = ok
                        ? `<span class="text-emerald-400 font-bold">✓ Certo!</span> <span class="text-zinc-300">Você cantou ${midiName(Math.round(sung))} com ${fmtCents(dev)} (${Math.abs(dev) <= S().tolerance ? 'afinado' : 'nota certa, ajuste a afinação'}).</span>`
                        : `<span class="text-rose-400 font-bold">✗</span> <span class="text-zinc-300">Você cantou ${midiName(Math.round(sung))}; o alvo era <strong class="text-white">${midiName(it.target)}</strong> (${it.iv.name} ${it.dir > 0 ? 'acima' : 'abaixo'}).${octave ? ' Nota certa, mas na oitava errada.' : ''}</span>`;
                }
                const st = appState.earIntervalStats[it.iv.name] || [0, 0];
                appState.earIntervalStats[it.iv.name] = [st[0] + (result.ok ? 1 : 0), st[1] + 1];
                playMidi(it.target, 0.8, 0.25);
            } else {
                const segs = PitchCore.segmentNotes(ear.samples);
                const sungNotes = segs.map(s => Math.round(s.midi));
                const { matches, pairs } = PitchCore.alignNotes(it.notes, sungNotes);
                const devs = pairs.map(([, j]) => (segs[j].midi - sungNotes[j]) * 100);
                const score = matches / it.notes.length;
                result = { ok: matches === it.notes.length, score, dev: devs.length ? devs.reduce((a, d) => a + Math.abs(d), 0) / devs.length : null, noAnswer: noAnswer || !segs.length };
                const hit = new Set(pairs.map(([i]) => i));
                fb.innerHTML = `<p class="text-zinc-300">Melodia: ${it.notes.map((m, i) => `<span class="font-mono font-bold ${hit.has(i) ? 'text-emerald-400' : 'text-rose-400'}">${midiName(m)}</span>`).join(' ')}</p>` +
                    `<p class="text-zinc-400 mt-0.5">Você: ${sungNotes.length ? sungNotes.map(m => `<span class="font-mono">${midiName(m)}</span>`).join(' ') : 'nada detectado'} → <strong class="text-white">${matches}/${it.notes.length}</strong>${result.dev !== null ? ` • desvio médio ${dec(result.dev)} ¢` : ''}</p>`;
            }
            ear.results.push(result);
            document.getElementById('ear-status').textContent = ear.q < EAR_TOTAL ? 'Próxima em instantes…' : 'Fim da rodada!';
            earTimeout(nextEarQuestion, it.kind === 'echo' ? 3200 : 2400);
        }

        function finishEarRound() {
            const res = ear.results;
            const mode = ear.mode, level = ear.level;
            stopEarRound();
            if (!res.length) return;
            const points = res.reduce((a, r) => a + (r.score !== undefined ? r.score : (r.ok ? 1 : 0)), 0);
            const devs = res.filter(r => r.dev !== null && r.dev !== undefined && (r.ok || r.score > 0)).map(r => Math.abs(r.dev));
            const mad = devs.length ? devs.reduce((a, d) => a + d, 0) / devs.length : null;
            const pct = points / res.length;
            const xp = Math.round(points * 3 * (1 + (level - 1) * 0.5) + (pct === 1 ? 8 : 0));
            appState.earHistory.push({ date: new Date().toISOString(), mode, level, pct: Math.round(pct * 100), mad: mad === null ? null : +mad.toFixed(1), n: res.length });
            if (appState.earHistory.length > 200) appState.earHistory.shift();
            grantXP(xp, document.getElementById('btn-ear'));
            showToast(`Rodada concluída: ${Math.round(pct * 100)}%`, `${mode === 'interval' ? 'Intervalos' : 'Eco'} nível ${level}${mad !== null ? `, desvio médio ${dec(mad)} ¢` : ''}. +${xp} XP.`, pct >= 0.75 ? 'emerald' : 'amber');
            renderEarStats();
        }

        function renderEarStats() {
            const el = document.getElementById('ear-stats');
            const hist = appState.earHistory || [];
            const stats = Object.entries(appState.earIntervalStats || {}).filter(([, v]) => v[1] >= 2).map(([k, v]) => ({ k, rate: v[0] / v[1], n: v[1], ok: v[0] }));
            stats.sort((a, b) => a.rate - b.rate);
            let html = '';
            if (hist.length) {
                html += '<p><span class="text-zinc-500">Últimas rodadas: </span>' + hist.slice(-6).reverse().map(h => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-950 border border-white/10">${fmtDateShort(h.date)} ${h.mode === 'interval' ? 'int' : 'eco'} N${h.level} <strong class="text-white">${h.pct}%</strong></span>`).join('') + '</p>';
            }
            if (stats.length) {
                html += '<p class="mt-1"><span class="text-zinc-500">Acerto por intervalo: </span>' + stats.map(s => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-950 border border-white/10" style="color:${s.rate >= 0.75 ? STATUS_COLORS.ok : s.rate >= 0.5 ? STATUS_COLORS.warn : STATUS_COLORS.bad}">${s.k} ${s.ok}/${s.n}</span>`).join('') + '</p>';
            }
            el.innerHTML = html;
        }

        // ---------- Frases das músicas ----------
        const PHRASE_DURS = [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2'], [4, '4']];
        let phraseDur = 1;
        const take = { active: false, phrase: null, T0: 0, total: 0, samples: [], withGuide: false, timers: [], recording: false };

        function currentPhrase() {
            return appState.phrases.find(p => p.id === appState.currentPhraseId) || appState.phrases[0] || null;
        }
        function exampleNotes() {
            const v = voiceInfo();
            const r = v.lowM + 5;
            return [[r, 1], [r + 4, 1], [r + 7, 1], [r + 12, 2], [r + 7, 1], [r + 4, 1], [r, 2]].map(([m, b]) => ({ m, b }));
        }
        function ensurePhrases() {
            if (!appState.phrases.length) {
                appState.phrases.push({ id: 'ph_' + Date.now(), name: 'Exemplo: arpejo (troque pela sua música)', bpm: 80, notes: exampleNotes(), attempts: [], first: null, last: null });
            }
            if (!currentPhrase()) appState.currentPhraseId = appState.phrases[0].id;
            if (!appState.currentPhraseId) appState.currentPhraseId = appState.phrases[0].id;
        }
        function phraseTimeline(p) {
            const beat = 60 / p.bpm;
            let t = 0;
            return p.notes.map(n => { const o = { m: n.m, start: t, end: t + n.b * beat, b: n.b }; t = o.end; return o; });
        }
        const phraseLength = p => p.notes.reduce((a, n) => a + n.b, 0) * 60 / p.bpm;

        function renderPhraseUI() {
            ensurePhrases();
            const p = currentPhrase();
            document.getElementById('phrase-select').innerHTML = appState.phrases.map(x => `<option value="${x.id}">${escHtml(x.name)}</option>`).join('');
            document.getElementById('phrase-select').value = p.id;
            document.getElementById('phrase-bpm').value = p.bpm;
            document.getElementById('phrase-dur-buttons').innerHTML = PHRASE_DURS.map(([b, l]) =>
                `<button onclick="setPhraseDur(${b})" class="min-h-[34px] min-w-[38px] px-2 rounded-lg text-[11px] font-mono font-bold cursor-pointer border ${b === phraseDur ? 'bg-rose-500 text-white border-rose-400' : 'bg-forge-800 text-zinc-300 border-white/10'}">${l}</button>`).join('');
            document.getElementById('phrase-notes').innerHTML = p.notes.length
                ? p.notes.map((n, i) => `<button onclick="removePhraseNote(${i})" title="Toque para remover" class="px-2 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${n.m === null ? 'bg-forge-900 text-zinc-500 border-white/10' : 'bg-forge-800 text-zinc-100 border-white/15'}">${n.m === null ? 'pausa' : midiName(n.m)}<span class="text-zinc-500">·${String(n.b).replace('.', ',')}</span></button>`).join('')
                : '<span class="text-[11px] italic text-zinc-500">Frase vazia. Escolha a duração e toque as notas no teclado acima.</span>';
            document.getElementById('phrase-text').value = phraseToText(p);
            const hist = p.attempts || [];
            document.getElementById('phrase-history').innerHTML = hist.length
                ? `<span class="text-zinc-500">Tentativas (${hist.length}): </span>` + hist.slice(-10).map(a => `<span class="inline-block font-mono mr-1.5 mb-1 px-1.5 py-0.5 rounded bg-forge-950 border border-white/10" style="color:${a.score >= 0.75 ? STATUS_COLORS.ok : a.score >= 0.5 ? STATUS_COLORS.warn : STATUS_COLORS.bad}">${fmtDateShort(a.date)} ${Math.round(a.score * 100)}%</span>`).join('') +
                  (p.first ? `<span class="text-zinc-500">• primeira: ${Math.round(p.first.score * 100)}% → melhor: ${Math.round(Math.max(...hist.map(a => a.score)) * 100)}%</span>` : '')
                : '';
            if (!take.active) document.getElementById('phrase-status').textContent = p.notes.some(n => n.m !== null)
                ? `${p.notes.filter(n => n.m !== null).length} notas • ${dec(phraseLength(p))} s a ${p.bpm} BPM. "Cantar (só contagem)" dispensa fones.`
                : 'Monte a frase para começar.';
            drawPhraseRoll();
        }

        function renderPhraseKeyboard() {
            const board = document.getElementById('phrase-keys');
            if (!board) return;
            const WW = 34, BW = 20;
            const whites = [];
            for (let m = KB_LOW; m <= KB_HIGH; m++) if (!isBlack(m)) whites.push(m);
            board.style.width = `${whites.length * WW}px`;
            let html = '';
            whites.forEach((m, i) => {
                const z = voiceZone(m);
                html += `<button id="pkey-${m}" onclick="addPhraseNote(${m})" class="wkey ${z.key === 'out' ? 'out' : ''}" style="left:${i * WW}px;width:${WW}px" title="${midiName(m)}"><span class="${pc(m) === 0 ? 'font-extrabold' : 'opacity-60'}">${pc(m) === 0 ? midiName(m) : NOTE_NAMES[pc(m)]}</span></button>`;
            });
            for (let m = KB_LOW; m <= KB_HIGH; m++) {
                if (!isBlack(m)) continue;
                html += `<button id="pkey-${m}" onclick="addPhraseNote(${m})" class="bkey ${voiceZone(m).key === 'out' ? 'out' : ''}" style="left:${(whites.indexOf(m - 1) + 1) * WW - BW / 2}px;width:${BW}px" title="${midiName(m)}"></button>`;
            }
            board.innerHTML = html;
        }
        function scrollPhraseKeyboard() {
            const el = document.getElementById(`pkey-${voiceInfo().lowM - (isBlack(voiceInfo().lowM) ? 1 : 0)}`);
            const sc = el && el.parentElement.parentElement;
            if (sc && sc.clientWidth) sc.scrollLeft = Math.max(0, el.offsetLeft - 8);
        }

        function setPhraseDur(b) { phraseDur = b; renderPhraseUI(); }
        function addPhraseNote(m) {
            const p = currentPhrase();
            playMidi(m, Math.min(1.2, phraseDur * 60 / p.bpm), 0.28);
            const el = document.getElementById(`pkey-${m}`);
            if (el) { el.classList.add('playing'); setTimeout(() => el.classList.remove('playing'), 250); }
            if (p.notes.length >= 64) return;
            p.notes.push({ m, b: phraseDur });
            phraseChanged(p);
        }
        function addPhraseRest() { const p = currentPhrase(); p.notes.push({ m: null, b: phraseDur }); phraseChanged(p); }
        function undoPhraseNote() { const p = currentPhrase(); p.notes.pop(); phraseChanged(p); }
        function removePhraseNote(i) { const p = currentPhrase(); p.notes.splice(i, 1); phraseChanged(p); }
        function setPhraseBpm(v) { const p = currentPhrase(); p.bpm = Math.max(40, Math.min(200, parseInt(v, 10) || 80)); phraseChanged(p); }
        function phraseChanged(p) {
            // melodia mudou: as tentativas antigas não são mais comparáveis
            if (p.attempts.length || p.first) { p.attempts = []; p.first = null; p.last = null; }
            saveState();
            renderPhraseUI();
        }
        function phraseToText(p) { return p.notes.map(n => `${n.m === null ? '-' : midiName(n.m)}:${n.b}`).join(' '); }
        function applyPhraseText() {
            const raw = document.getElementById('phrase-text').value.trim();
            const notes = [];
            for (const tok of raw.split(/\s+/).filter(Boolean)) {
                const mm = /^(-|[A-Ga-g]#?-?\d):(\d+(?:[.,]\d+)?)$/.exec(tok);
                if (!mm) { showToast('Texto inválido', `Não entendi "${tok}". Use nota:tempos, ex.: A3:1 ou -:0,5`, 'rose'); return; }
                const b = parseFloat(mm[2].replace(',', '.'));
                const m = mm[1] === '-' ? null : nameToMidi(mm[1][0].toUpperCase() + mm[1].slice(1));
                if (m !== null && (m < KB_LOW || m > KB_HIGH)) { showToast('Fora do teclado', `${tok}: use notas de C2 a C6.`, 'rose'); return; }
                notes.push({ m, b });
            }
            const p = currentPhrase();
            p.notes = notes.slice(0, 64);
            phraseChanged(p);
        }
        function selectPhrase(id) { appState.currentPhraseId = id; saveState(); renderPhraseUI(); }
        async function newPhrase() {
            const name = await uiPrompt('Nova frase', '', 'Ex.: "Lose Control – refrão, 1ª frase"');
            if (name === null) return;
            const p = { id: 'ph_' + Date.now(), name: (name.trim() || 'Nova frase').slice(0, 60), bpm: 80, notes: [], attempts: [], first: null, last: null };
            appState.phrases.push(p);
            appState.currentPhraseId = p.id;
            saveState();
            renderPhraseUI();
        }
        async function renamePhrase() {
            const p = currentPhrase();
            const name = await uiPrompt('Renomear frase', p.name);
            if (name === null || !name.trim()) return;
            p.name = name.trim().slice(0, 60);
            saveState();
            renderPhraseUI();
        }
        async function deletePhrase() {
            const p = currentPhrase();
            if (!(await uiConfirm('Excluir frase?', `"${p.name}" e todas as tentativas serão apagadas.`))) return;
            appState.phrases = appState.phrases.filter(x => x.id !== p.id);
            appState.currentPhraseId = null;
            ensurePhrases();
            saveState();
            renderPhraseUI();
        }

        function schedulePhraseAudio(p, startAt, withMelody, countIn) {
            const ctx = getAudioCtx();
            const beat = 60 / p.bpm;
            const base = startAt - ctx.currentTime;
            for (let i = 0; i < countIn; i++) playTone(i === 0 ? 1568 : 1175, 0.08, 0.14, base - (countIn - i) * beat);
            if (withMelody) phraseTimeline(p).forEach(n => { if (n.m !== null) playTone(midiToFreq(n.m), Math.max(0.2, (n.end - n.start) * 0.95), 0.26, base + n.start); });
        }

        function playPhrase() {
            const p = currentPhrase();
            if (!p.notes.some(n => n.m !== null)) return;
            const ctx = getAudioCtx();
            schedulePhraseAudio(p, ctx.currentTime + 0.1, true, 0);
        }

        function singPhrase(withGuide) {
            const p = currentPhrase();
            if (!p.notes.some(n => n.m !== null)) { showToast('Frase vazia', 'Monte a melodia antes de cantar.', 'amber'); return; }
            if (!requireMic() || !requireIdle()) return;
            const ctx = getAudioCtx();
            const beat = 60 / p.bpm;
            const countIn = 4;
            Object.assign(take, { active: true, phrase: p, withGuide, samples: [], total: phraseLength(p), T0: ctx.currentTime + 0.2 + countIn * beat, recording: false });
            schedulePhraseAudio(p, take.T0, withGuide, countIn);
            beginActivity('Frase', cancelTake);
            frameHooks.add(takeHook);
            if (document.getElementById('phrase-save-audio').checked && !(mediaRecorder && mediaRecorder.state === 'recording')) {
                take.recording = toggleRecording(`Frase: ${p.name}`) !== false;
            }
            document.getElementById('phrase-status').textContent = `Contagem: 4 tempos… depois cante${withGuide ? ' junto com o guia' : ''}.`;
            take.timers.push(setTimeout(() => { document.getElementById('phrase-status').textContent = 'Cante!'; }, (take.T0 - ctx.currentTime) * 1000));
            take.timers.push(setTimeout(finishTake, (take.T0 - ctx.currentTime + take.total + 0.8) * 1000));
        }

        function takeHook({ now, midi }) {
            const rel = now - take.T0;
            if (rel < -0.3 || rel > take.total + 0.8) return;
            if (midi !== null) take.samples.push({ t: rel, m: midi });
            drawPhraseRoll(rel);
        }

        function cancelTake() {
            take.timers.forEach(clearTimeout);
            take.timers = [];
            frameHooks.delete(takeHook);
            if (take.recording && mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
            take.recording = false;
            take.active = false;
            endActivity('Frase');
        }

        function scorePhraseTake(p, samples) {
            const tol = Math.max(S().tolerance, 25) / 100;
            const shifts = [-0.15, -0.08, 0, 0.08, 0.15];
            return phraseTimeline(p).map(n => {
                if (n.m === null) return null;
                const d = n.end - n.start;
                let best = { score: 0, dev: null };
                shifts.forEach(sh => {
                    const a = n.start + 0.2 * d + sh, b = n.end - 0.2 * d + sh;
                    const win = samples.filter(s => s.t >= a && s.t <= b);
                    if (!win.length) return;
                    const inT = win.filter(s => Math.abs(s.m - n.m) <= tol).length / win.length;
                    if (inT > best.score || best.dev === null) best = { score: inT, dev: (median(win.map(s => s.m)) - n.m) * 100 };
                });
                return { m: n.m, ...best };
            });
        }

        function finishTake() {
            const p = take.phrase;
            const samples = take.samples.slice();
            cancelTake();
            if (samples.length < 5) { document.getElementById('phrase-status').textContent = 'Não detectei voz. Tente de novo mais perto do microfone.'; return; }
            const per = scorePhraseTake(p, samples).filter(Boolean);
            const score = per.reduce((a, n) => a + n.score, 0) / Math.max(1, per.length);
            const trace = [];
            samples.forEach(s => { trace.push(Math.round(s.t * 100), Math.round(s.m * 100)); });
            const attempt = { date: new Date().toISOString(), score: +score.toFixed(3), guide: take.withGuide };
            p.attempts.push(attempt);
            if (p.attempts.length > 60) p.attempts.shift();
            const full = { ...attempt, trace, notes: per.map(n => +n.score.toFixed(2)) };
            if (!p.first) p.first = full;
            p.last = full;
            const uniq = a => [...new Set(a)].join(', ');
            const weak = uniq(per.filter(n => n.score < 0.5).map(n => midiName(n.m)));
            const almost = uniq(per.filter(n => n.score >= 0.5 && n.score < 0.8).map(n => midiName(n.m)));
            const xp = Math.round(4 + 16 * score);
            grantXP(xp, document.getElementById('phrase-roll'));
            document.getElementById('phrase-status').innerHTML = `<strong class="text-white">Precisão ${Math.round(score * 100)}%</strong> (±${Math.max(S().tolerance, 25)} ¢ por nota, com folga de ritmo de 0,15 s). ` +
                (weak ? `Revise: <span class="font-mono text-rose-300">${weak}</span>. ` : '') +
                (almost ? `Quase lá: <span class="font-mono text-amber-300">${almost}</span>. ` : '') +
                (!weak && !almost ? 'Todas as notas dentro! ' : '') + `+${xp} XP.`;
            saveState();
            const statusHtml = document.getElementById('phrase-status').innerHTML;
            renderPhraseUI();
            document.getElementById('phrase-status').innerHTML = statusHtml;
        }

        function drawPhraseRoll(liveT) {
            const canvas = document.getElementById('phrase-roll');
            if (!canvas || canvas.clientWidth === 0) return;
            const p = currentPhrase();
            if (!p) return;
            const { ctx, w, h, dpr } = fitCanvas(canvas);
            ctx.clearRect(0, 0, w, h);
            const tl = phraseTimeline(p);
            const notes = tl.filter(n => n.m !== null);
            if (!notes.length) {
                ctx.fillStyle = '#71717a'; ctx.textAlign = 'center'; ctx.font = `${12 * dpr}px Inter, sans-serif`;
                ctx.fillText('A melodia aparece aqui', w / 2, h / 2); ctx.textAlign = 'start';
                return;
            }
            const total = Math.max(0.5, phraseLength(p));
            const lo = Math.min(...notes.map(n => n.m)) - 2, hi = Math.max(...notes.map(n => n.m)) + 2;
            const padL = 34 * dpr, padR = 8 * dpr;
            const X = t => padL + (t / (total + 0.4)) * (w - padL - padR);
            const Y = m => h - ((m - lo + 0.5) / (hi - lo + 1)) * h;
            const rowH = h / (hi - lo + 1);
            ctx.font = `${10 * dpr}px 'JetBrains Mono', monospace`;
            ctx.textBaseline = 'middle';
            for (let s = lo; s <= hi; s++) {
                ctx.strokeStyle = pc(s) === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)';
                ctx.lineWidth = dpr;
                ctx.beginPath(); ctx.moveTo(padL, Y(s)); ctx.lineTo(w, Y(s)); ctx.stroke();
                if (rowH >= 11 * dpr || !isBlack(s)) { ctx.fillStyle = '#71717a'; ctx.fillText(midiName(s), 3 * dpr, Y(s)); }
            }
            const lastScores = !take.active && p.last ? p.last.notes : null;
            let k = 0;
            tl.forEach(n => {
                if (n.m === null) return;
                const sc = lastScores ? lastScores[k] : null;
                k++;
                const x0 = X(n.start) + 1.5 * dpr, x1 = X(n.end) - 1.5 * dpr;
                const yc = Y(n.m), bh = Math.max(6 * dpr, rowH * 0.7);
                ctx.fillStyle = 'rgba(82,82,91,0.75)';
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(x0, yc - bh / 2, Math.max(2, x1 - x0), bh, 4 * dpr); else ctx.rect(x0, yc - bh / 2, Math.max(2, x1 - x0), bh);
                ctx.fill();
                if (sc !== null && sc !== undefined) {
                    ctx.strokeStyle = sc >= 0.75 ? STATUS_COLORS.ok : sc >= 0.4 ? STATUS_COLORS.warn : STATUS_COLORS.bad;
                    ctx.lineWidth = 2 * dpr;
                    ctx.stroke();
                }
            });
            const drawTrace = (pts, color, width) => {
                ctx.strokeStyle = color; ctx.lineWidth = width * dpr; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                for (let i = 1; i < pts.length; i++) {
                    const a = pts[i - 1], b = pts[i];
                    if (b.t - a.t > 0.15) continue;
                    ctx.beginPath(); ctx.moveTo(X(a.t), Y(a.m)); ctx.lineTo(X(b.t), Y(b.m)); ctx.stroke();
                }
            };
            const fromTrace = tr => { const o = []; for (let i = 0; i < tr.length; i += 2) o.push({ t: tr[i] / 100, m: tr[i + 1] / 100 }); return o; };
            if (p.first && p.first.trace && (take.active || p.first !== p.last)) drawTrace(fromTrace(p.first.trace), 'rgba(167,139,250,0.55)', 2);
            if (take.active) drawTrace(take.samples, '#22d3ee', 2.5);
            else if (p.last && p.last.trace) drawTrace(fromTrace(p.last.trace), '#22d3ee', 2.5);
            if (take.active && liveT !== undefined) {
                const x = X(Math.max(0, liveT));
                ctx.strokeStyle = liveT < 0 ? 'rgba(251,191,36,0.8)' : 'rgba(255,255,255,0.8)';
                ctx.lineWidth = 1.5 * dpr;
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
            }
        }

        // ---------- inicialização ----------

        // ---------------- Diálogos internos (substituem prompt/confirm, que alguns visualizadores bloqueiam) ----------------
        function uiDialog({ title, message = '', input = null, okLabel = 'OK', danger = false }) {
            return new Promise(resolve => {
                const wrap = document.createElement('div');
                wrap.className = 'fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4';
                wrap.innerHTML = `
                    <div role="dialog" aria-modal="true" class="w-full max-w-sm rounded-2xl bg-forge-900 border border-white/10 p-5 shadow-2xl">
                        <h3 class="text-base font-extrabold text-white mb-1"></h3>
                        <p class="text-sm text-zinc-400 mb-3"></p>
                        ${input !== null ? '<input type="text" maxlength="80" class="w-full min-h-[42px] px-3 py-2 rounded-xl bg-forge-950 border border-white/10 text-sm text-zinc-100 focus:outline-none focus:border-cyan-400 mb-3">' : ''}
                        <div class="flex justify-end gap-2">
                            <button data-act="cancel" class="min-h-[40px] px-4 rounded-xl bg-white/5 active:bg-white/10 text-zinc-300 text-sm font-bold cursor-pointer">Cancelar</button>
                            <button data-act="ok" class="min-h-[40px] px-4 rounded-xl ${danger ? 'bg-rose-500 active:bg-rose-400' : 'bg-cyan-500 active:bg-cyan-400'} text-white text-sm font-extrabold cursor-pointer"></button>
                        </div>
                    </div>`;
                wrap.querySelector('h3').textContent = title;
                wrap.querySelector('p').textContent = message;
                wrap.querySelector('[data-act="ok"]').textContent = okLabel;
                const field = wrap.querySelector('input');
                if (field) field.value = input;
                const done = (ok) => {
                    wrap.remove();
                    document.removeEventListener('keydown', onKey, true);
                    resolve(field ? (ok ? field.value : null) : ok);
                };
                const onKey = (e) => {
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
                    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
                };
                wrap.addEventListener('click', e => {
                    if (e.target === wrap) done(false);
                    const act = e.target.closest('[data-act]');
                    if (act) done(act.dataset.act === 'ok');
                });
                document.addEventListener('keydown', onKey, true);
                document.body.appendChild(wrap);
                (field || wrap.querySelector('[data-act="ok"]')).focus();
                if (field) field.select();
            });
        }
        const uiPrompt = (title, value = '', message = '') => uiDialog({ title, message, input: value, okLabel: 'Salvar' });
        const uiConfirm = (title, message = '', okLabel = 'Excluir') => uiDialog({ title, message, okLabel, danger: true });

        // Atualiza todas as telas extras (usado após importar backup)
        function refreshExtrasUI() {
            ensureExtrasState();
            renderStreak(); renderGuidedCard(); renderRange(); renderHealth(); renderEarStats(); renderPhraseUI();
        }

        // Humming descendente leve (desaquecimento): boca fechada, padrão 5-4-3-2-1, região confortável, lento
        function startCooldownHum() {
            const v = voiceInfo();
            const steps = [];
            for (let root = v.lowM + 9; root >= v.lowM + 3; root -= 2) {
                [7, 5, 4, 2, 0].forEach((off, i) => steps.push({ midi: root + off, ms: 600, gapAfter: i === 4 ? 900 : 0, title: `Humming descendente • ${midiName(root + 7)} → ${midiName(root)}` }));
            }
            runSequence(steps, { name: 'Humming descendente', cue: '"Mmm" de boca fechada, volume baixo, sem empurrar. Deixe a voz descer relaxada; se cansar, pare.', flatXP: 10 });
        }


        // ---------------- Cronômetro de Bloco: botões vêm das etapas do dia ----------------
        const TASK_SHORT = [[/sovte/i, 'SOVTE'], [/humming/i, 'Humming'], [/frase/i, 'Frases'], [/mum|gug/i, 'Mum/Gug'],
            [/revis|aula/i, 'Revisão'], [/cry|twang/i, 'Cry/Twang'], [/drive|nota limpa/i, 'Drive'], [/vibrato/i, 'Vibrato'],
            [/melisma|agilidade/i, 'Melismas'], [/checklist/i, 'Checklist'], [/sustenta/i, 'Sustentação']];
        const TIMER_COLORS = ['text-emerald-400', 'text-amber-400', 'text-rose-400', 'text-cyan-400'];
        let timerTaskId = null;
        function taskMinutes(t) { const m = t.text.match(/(\d+)\s*min/i); return m ? +m[1] : 5; }
        function taskShort(t) {
            for (const [re, label] of TASK_SHORT) if (re.test(t.text)) return label;
            return t.text.replace(/^\d+\s*min:\s*/i, '').split(/[\s,—(]/)[0];
        }
        function timerPresetDay() {
            const id = activeDayFilter !== 'all' ? activeDayFilter : WEEKDAY_IDS[new Date().getDay()];
            return DEFAULT_SCHEDULE.find(d => d.id === id) || DEFAULT_SCHEDULE[0];
        }
        function findTask(id) {
            for (const d of DEFAULT_SCHEDULE) { const t = d.tasks.find(x => x.id === id); if (t) return { day: d, task: t }; }
            return null;
        }
        function setTimerTask(id) {
            const f = findTask(id);
            if (!f) return;
            timerTaskId = id;
            const i = f.day.tasks.indexOf(f.task);
            setTimer(taskMinutes(f.task), `${f.day.dayName} • etapa ${i + 1}/${f.day.tasks.length}: ${taskShort(f.task)}`);
            renderTimerPresets();
        }
        function renderTimerPresets() {
            const box = document.getElementById('timer-presets');
            if (!box) return;
            const day = timerPresetDay();
            const untouched = !isTimerRunning && timerSeconds === timerInitialSeconds;
            // com o cronômetro parado e zerado, deixa pronta a primeira etapa pendente do dia mostrado
            if (untouched && !day.tasks.some(t => t.id === timerTaskId)) {
                const next = day.tasks.find(t => !appState.completedTasks[t.id]) || day.tasks[0];
                timerTaskId = next.id;
                const i = day.tasks.indexOf(next);
                setTimer(taskMinutes(next), `${day.dayName} • etapa ${i + 1}/${day.tasks.length}: ${taskShort(next)}`);
            }
            const isToday = day.id === WEEKDAY_IDS[new Date().getDay()];
            document.getElementById('timer-day').textContent = isToday ? `Etapas de hoje (${day.dayName})` : `Etapas de ${day.dayName}`;
            box.innerHTML = day.tasks.map((t, i) => {
                const done = !!appState.completedTasks[t.id];
                const sel = t.id === timerTaskId;
                return `<button onclick="setTimerTask('${t.id}')" title="${t.text.replace(/"/g, '&quot;')}" class="min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-mono font-bold border cursor-pointer ${TIMER_COLORS[i % TIMER_COLORS.length]} ${sel ? 'bg-forge-700 border-cyan-400' : 'bg-forge-800 active:bg-forge-700 border-white/10'} ${done ? 'opacity-60' : ''}">${done ? '<i class="fa-solid fa-check mr-1"></i>' : ''}${taskMinutes(t)}m ${taskShort(t)}</button>`;
            }).join('');
        }
        function onTimerBlockDone() {
            const f = timerTaskId && findTask(timerTaskId);
            const next = f ? f.day.tasks.slice(f.day.tasks.indexOf(f.task) + 1).find(t => !appState.completedTasks[t.id]) : null;
            const msg = f ? `Etapa "${taskShort(f.task)}" cumprida no tempo. Marque-a no card de ${f.day.dayName} se fez o exercício completo.` : 'Excelente disciplina!';
            if (next) setTimerTask(next.id); else renderTimerPresets();
            showToast('Bloco Concluído! +40 XP', msg + (next ? ` Próximo bloco pronto: ${taskMinutes(next)} min de ${taskShort(next)}.` : ' Hidrate-se e cheque seu conforto laríngeo.'), 'emerald');
        }

        function initExtras() {
            ensureExtrasState();
            renderGuidedCard();
            renderStreak();
            renderRange();
            renderHealth();
            renderEarStats();
            renderPhraseKeyboard();
            renderPhraseUI();
            syncMicButtons();
            window.addEventListener('resize', () => drawPhraseRoll());
        }
        function onExercisesShown() {
            scrollPhraseKeyboard();
            drawPhraseRoll();
        }
