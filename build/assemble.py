"""Monta src/app.html a partir do original + peças novas (studio, evolução, lógica)."""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
orig = (ROOT / 'original.html').read_text(encoding='utf-8')
studio_html = (ROOT / 'src/studio.html').read_text(encoding='utf-8')
evo_html = (ROOT / 'src/evolution.html').read_text(encoding='utf-8')
studio_js = (ROOT / 'src/studio.js').read_text(encoding='utf-8')
extras_js = (ROOT / 'src/extras.js').read_text(encoding='utf-8')
guided_html = (ROOT / 'src/guided.html').read_text(encoding='utf-8')
guidebar_html = (ROOT / 'src/guidebar.html').read_text(encoding='utf-8')
tests_html = (ROOT / 'src/tests.html').read_text(encoding='utf-8')

s = orig


def cut(text, start_marker, end_marker, replacement, include_end=False):
    a = text.index(start_marker)
    b = text.index(end_marker, a)
    if include_end:
        b += len(end_marker)
    return text[:a] + replacement + text[b:]


def sub(text, old, new, count=1):
    n = text.count(old)
    if n != count:
        sys.exit(f'marcador encontrado {n}x (esperado {count}): {old[:70]!r}')
    return text.replace(old, new)


# 1. Cabeçalho: remove CDNs (Tailwind, Google Fonts, Font Awesome, Tone.js)
a = s.index('    <!-- Tailwind CSS -->')
b = s.index('</script>', s.index('tailwind.config')) + len('</script>')
s = s[:a] + '    <!--BUILD:HEAD-->' + s[b:]

# 2. CSS do teclado realista
s = sub(s, '        @keyframes floatUp {', '''        .piano-board { min-width: 100%; }
        .wkey {
            position: absolute; top: 0; bottom: 0;
            background: linear-gradient(180deg, #d4d4d8 0%, #fafafa 18%, #f4f4f5 100%);
            border: 1px solid #27272a; border-radius: 0 0 9px 9px;
            color: #27272a; font-family: 'JetBrains Mono', monospace; font-size: 10px;
            display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
            padding-bottom: 7px; cursor: pointer; transition: background .08s, box-shadow .1s;
        }
        .bkey {
            position: absolute; top: 0; height: 60%; z-index: 2;
            background: linear-gradient(180deg, #3f3f46 0%, #09090b 100%);
            border: 1px solid #000; border-radius: 0 0 6px 6px; cursor: pointer;
            transition: background .08s, box-shadow .1s;
        }
        .wkey .zone, .bkey .zone { position: absolute; left: 6px; right: 6px; height: 4px; border-radius: 4px; }
        .wkey .zone { bottom: 24px; }
        .bkey .zone { bottom: 6px; left: 5px; right: 5px; }
        .wkey.out { background: linear-gradient(180deg, #a1a1aa 0%, #d4d4d8 100%); color: #52525b; }
        .bkey.out { background: linear-gradient(180deg, #27272a 0%, #18181b 100%); }
        .wkey.target::before, .bkey.target::before {
            content: ''; position: absolute; top: 8px; left: 50%; width: 9px; height: 9px; margin-left: -4.5px;
            border-radius: 50%; background: #f59e0b; box-shadow: 0 0 8px rgba(245,158,11,.9);
        }
        .wkey.sung { background: linear-gradient(180deg, #a5f3fc 0%, #22d3ee 100%); box-shadow: 0 0 18px rgba(34,211,238,.8); }
        .bkey.sung { background: linear-gradient(180deg, #0891b2 0%, #164e63 100%); box-shadow: 0 0 18px rgba(34,211,238,.8); }
        .wkey.playing, .bkey.playing { background: linear-gradient(180deg, #fbbf24 0%, #d97706 100%) !important; }
        @keyframes floatUp {''')

# 3. Aba Cabine nova
a = s.index('        <section id="view-studio"')
b = s.index('</section>', a) + len('</section>\n')
s = s[:a] + studio_html + '\n' + tests_html + s[b:]

# 3b. Treino guiado no topo da aba Treinos + barra flutuante
s = sub(s, '        <section id="view-schedule" class="space-y-5 sm:space-y-6">\n',
        '        <section id="view-schedule" class="space-y-5 sm:space-y-6">\n' + guided_html)
s = sub(s, '        <!-- ========================================================= -->\n        <!-- TAB 1: CRONOGRAMA',
        guidebar_html + '        <!-- ========================================================= -->\n        <!-- TAB 1: CRONOGRAMA')

# 3c. Nova aba "Testes" (desktop e barra inferior do celular)
s = sub(s, '''                <button id="tab-btn-videos" onclick="switchTab('videos')"''',
        '''                <button id="tab-btn-exercises" onclick="switchTab('exercises')" class="tab-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer bg-forge-900 text-zinc-400 hover:text-white border border-white/5">
                    <i class="fa-solid fa-ear-listen text-amber-400"></i>
                    <span>Testes & Ouvido</span>
                </button>
                <button id="tab-btn-videos" onclick="switchTab('videos')"''')
s = sub(s, 'mobile-bottom-nav grid grid-cols-4 gap-1', 'mobile-bottom-nav grid grid-cols-5 gap-1')
s = sub(s, '''        <button id="mob-tab-videos" onclick="switchTab('videos')"''',
        '''        <button id="mob-tab-exercises" onclick="switchTab('exercises')" class="mob-tab-btn flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-zinc-400 transition">
            <i class="fa-solid fa-ear-listen text-base mb-0.5"></i>
            <span class="text-[10px] font-semibold">Testes</span>
        </button>
        <button id="mob-tab-videos" onclick="switchTab('videos')"''')
s = sub(s, "            ['schedule', 'studio', 'videos', 'achievements'].forEach(name => {",
        "            ['schedule', 'studio', 'exercises', 'videos', 'achievements'].forEach(name => {")
s = sub(s, '''        .xp-float {''', '''        body.guide-on { padding-bottom: calc(15rem + env(safe-area-inset-bottom)); }
        body.guide-on #toast-notification { bottom: 15.5rem !important; }
        @media (min-width: 768px) {
            body.guide-on { padding-bottom: 12rem; }
            body.guide-on #toast-notification { bottom: 12.5rem !important; }
        }
        .xp-float {''')

# 4. Evolução na aba Conquistas
s = sub(s, '        <section id="view-achievements" class="hidden space-y-5 sm:space-y-6">\n',
        '        <section id="view-achievements" class="hidden space-y-5 sm:space-y-6">\n' + evo_html)

# 5. Aviso honesto sobre vídeos (precisam de internet)
s = sub(s, 'Aulas separadas por fundamento vocal. Marque os vídeos estudados para ganhar <strong>+30 XP</strong>.',
        'Aulas separadas por fundamento vocal. Marque os vídeos estudados para ganhar <strong>+30 XP</strong>. '
        '<span class="text-zinc-500">Os vídeos abrem no YouTube e precisam de internet; o resto do app funciona offline.</span>')

# 6. Modal: microfone no celular
s = sub(s, '''                <div class="bg-forge-950/90 border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                    <p class="font-bold text-emerald-400"><i class="fa-solid fa-arrows-rotate mr-1.5"></i>''',
        '''                <div class="bg-forge-950/90 border border-amber-500/30 rounded-2xl p-3.5 space-y-1.5">
                    <p class="font-bold text-amber-400"><i class="fa-solid fa-microphone mr-1.5"></i>Microfone no celular:</p>
                    <p>Alguns navegadores de celular bloqueiam o microfone em arquivos abertos direto do aparelho. Se o afinador não pedir permissão, hospede o arquivo num endereço <strong>https://</strong> (ex.: GitHub Pages) e abra por ele. Depois de aberto, tudo funciona sem internet, inclusive em modo avião.</p>
                </div>

                <div class="bg-forge-950/90 border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                    <p class="font-bold text-emerald-400"><i class="fa-solid fa-arrows-rotate mr-1.5"></i>''')
s = sub(s, 'Como os dados ficam salvos localmente em cada aparelho, você pode copiar seu código de progresso abaixo para transferir seu XP e checklists:',
        'Como os dados ficam salvos localmente em cada aparelho, você pode copiar seu código de progresso abaixo para transferir seu XP, checklists e histórico de sessões (as gravações de áudio não entram no código; baixe-as pela lista de gravações):')

# 7. Rodapé
s = sub(s, '<p>VOCAL FORGE // Progresso, checklist semanal e vídeos salvos localmente neste dispositivo (100% Offline).</p>',
        '<p>VOCAL FORGE // Progresso, sessões medidas e gravações salvos só neste dispositivo. Tudo embutido no arquivo: funciona offline (exceto os vídeos do YouTube).</p>')
s = sub(s, '<i class="fa-solid fa-bolt mr-1"></i>OFFLINE\n', '<i class="fa-solid fa-plane mr-1"></i>FUNCIONA OFFLINE\n')

# 8. Tarefas do cronograma apontando para as ferramentas medidas (ids preservados)
s = sub(s, "'8 min: Sustentação controlada em intensidade média-alta monitorando precisão da afinação.'",
        "'8 min: Sustentação controlada em intensidade média-alta medindo a afinação na Sessão de Precisão (Cabine).'")
s = sub(s, "'8 min: Transição de nota reta para vibrato natural nos últimos 2 tempos da frase.'",
        "'8 min: Transição de nota reta para vibrato natural nos últimos 2 tempos; confira velocidade e amplitude no Analisador de Vibrato.'")

# 9. Scripts: núcleo de análise + captura do HTML original para a cópia offline
main_script_start = '    <script>\n        // =========================================================================\n        // 1. DATA'
s = sub(s, main_script_start,
        '    <script>/*BUILD:PITCH*/</script>\n    <script>\n        const PRISTINE_HTML = \'<!DOCTYPE html>\\n\' + document.documentElement.outerHTML;\n'
        '        // =========================================================================\n        // 1. DATA')

# 10. Remove a síntese via Tone.js (substituída pela nativa em studio.js)
s = cut(s, '        function playSfx(type) {',
        '        // =========================================================================\n        // 4. SCHEDULE', '')

# 11. Substitui toda a seção 5 antiga
s = cut(s, '        // =========================================================================\n        // 5. INTERACTIVE ACOUSTIC STUDIO',
        '        // =========================================================================\n        // 6. VIDEO LIBRARY', studio_js + '\n' + extras_js + '\n')

# 12. Emblemas medidos
s = sub(s, "            { id: 'b8', icon: 'fa-crown', title: 'Domínio de Palco', desc: 'Alcance 500 XP acumulados', check: (s) => s.xp >= 500 }\n",
        """            { id: 'b8', icon: 'fa-crown', title: 'Domínio de Palco', desc: 'Alcance 500 XP acumulados', check: (s) => s.xp >= 500 },
            { id: 'b9', icon: 'fa-crosshairs', title: 'Ouvido Cirúrgico', desc: 'Sessão de 30 s+ com 80% afinado em ±10 ¢ ou mais rígido', check: (s) => (s.pitchSessions || []).some(x => x.voiced >= 30 && x.tol <= 10 && x.pct >= 80) },
            { id: 'b10', icon: 'fa-water', title: 'Onda Medida', desc: 'Vibrato saudável (4,5–7,5 Hz, regular) detectado', check: (s) => !!s.healthyVibrato },
            { id: 'b11', icon: 'fa-gem', title: 'Nota de Aço', desc: 'Tire nota S no Desafio da Nota Sustentada', check: (s) => Object.values(s.challengeBest || {}).some(r => r.grade === 'S') },
            { id: 'b12', icon: 'fa-microphone-lines', title: 'Diário de Voz', desc: 'Faça 5 gravações para comparar sua evolução', check: (s) => (s.recordingsMade || 0) >= 5 },
            { id: 'b13', icon: 'fa-calendar-check', title: 'Constância de Aço', desc: 'Treine 7 dias seguidos', check: (s) => streakInfo(s).best >= 7 },
            { id: 'b14', icon: 'fa-ear-listen', title: 'Ouvido Afiado', desc: 'Acerte 100% numa rodada de ouvido de nível 2+', check: (s) => (s.earHistory || []).some(h => h.level >= 2 && h.pct === 100) },
            { id: 'b15', icon: 'fa-heart-pulse', title: 'Check-up Vocal', desc: 'Meça seu TMF e a relação s/z', check: (s) => !!(s.healthTests && s.healthTests.tmf && s.healthTests.tmf.length && s.healthTests.sz && s.healthTests.sz.length) },
            { id: 'b16', icon: 'fa-music', title: 'Frase Dominada', desc: '85%+ de precisão numa frase de música (sem guia)', check: (s) => (s.phrases || []).some(p => (p.attempts || []).some(a => a.score >= 0.85 && !a.guide)) }
""")

# 13. Inicialização, importação e navegação
s = sub(s, '            loadState();\n            updateHUD();', '            loadState();\n            ensureStudioState();\n            updateHUD();')
s = sub(s, '            initPiano();\n', '            initStudio();\n            initExtras();\n')
a = s.index('            const updateNetworkBadge = () => {')
b = s.index('            updateNetworkBadge();\n', a) + len('            updateNetworkBadge();\n')
s = s[:a] + s[b:]
s = sub(s, '                    appState = { ...appState, ...decoded };\n',
        '                    appState = { ...appState, ...decoded };\n                    ensureStudioState();\n'
        '                    applyStudioSettingsToUI(); renderKeyboard(); renderGuidedButtons(); renderChallengeBest(); renderEvolution(); refreshExtrasUI();\n')
s = sub(s, "            window.scrollTo({ top: 0, behavior: 'smooth' });\n        }\n\n        function openMobileHelpModal",
        "            window.scrollTo({ top: 0, behavior: 'smooth' });\n"
        "            if (tabName === 'achievements') renderEvolution();\n"
        "            if (tabName === 'studio') onStudioShown();\n"
        "            if (tabName === 'exercises') onExercisesShown();\n        }\n\n        function openMobileHelpModal")

# 13b. Prática do dia conta ao ganhar XP; cartão guiado acompanha o HUD
s = sub(s, "            if (amount > 0) {\n                playSfx('xp');", "            if (amount > 0) {\n                markPracticeToday();\n                playSfx('xp');")
s = sub(s, "            renderBadges();\n        }\n\n        function spawnFloatingXP", "            renderBadges();\n            renderGuidedCard();\n        }\n\n        function spawnFloatingXP")

# 14. Cópia offline: usa o HTML original capturado (sem estado da tela)
s = sub(s, "                const htmlContent = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;",
        "                const htmlContent = PRISTINE_HTML;")

# 15. Toast com tempo proporcional ao texto
s = sub(s, '            toastTimeout = setTimeout(hideToast, 4500);',
        '            toastTimeout = setTimeout(hideToast, Math.max(4500, (title.length + message.length) * 55));')

# 16. Cronômetro de Bloco: botões gerados a partir das etapas do dia mostrado
a = s.index('                    <div class="grid grid-cols-3 gap-1.5 w-full sm:w-auto">\n                        <button onclick="setTimer(5,')
b = s.index('</div>', s.index("12m Drive</button>", a)) + len('</div>')
s = s[:a] + ('                    <div class="w-full sm:w-auto">\n'
             '                        <p id="timer-day" class="text-[10px] font-mono text-zinc-500 mb-1"></p>\n'
             '                        <div id="timer-presets" class="flex flex-wrap gap-1.5"></div>\n'
             '                    </div>') + s[b:]
s = sub(s, '                        <p id="timer-label" class="text-xs text-zinc-400 truncate">Toque no tempo do bloco e inicie</p>',
        '                        <p id="timer-label" class="text-xs text-zinc-400 truncate">Escolha uma etapa do dia e inicie</p>')
s = sub(s, "                    showToast('Bloco Concluído! +40 XP', 'Excelente disciplina! Hidrate-se e cheque seu conforto laríngeo.', 'emerald');",
        "                    onTimerBlockDone();")
s = sub(s, "        function renderSchedule() {\n            const container = document.getElementById('schedule-cards-container');\n            container.innerHTML = '';\n",
        "        function renderSchedule() {\n            const container = document.getElementById('schedule-cards-container');\n            container.innerHTML = '';\n            renderTimerPresets();\n")

# sanidade: nada do código antigo deve sobrar
for gone in ['Tone.', 'PIANO_NOTES', 'initPiano', 'autoCorrelate', 'drawVisualizer', 'cdn.tailwindcss', 'cdnjs', 'fonts.googleapis', 'live-db-label']:
    if gone in s:
        sys.exit(f'resquício encontrado: {gone}')

(ROOT / 'src/app.html').write_text(s, encoding='utf-8')
print('ok', len(s))
