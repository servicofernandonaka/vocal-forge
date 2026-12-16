"""Gera index.html: um único arquivo, sem nenhuma requisição de rede.
Uso: python3 build/build.py <pasta node_modules>"""
import base64, json, pathlib, re, subprocess, sys, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
NM = pathlib.Path(sys.argv[1])
src = (ROOT / 'src/app.html').read_text(encoding='utf-8')
pitch_js = (ROOT / 'src/pitch.js').read_text(encoding='utf-8')

# ---------- 1. Tailwind compilado (no lugar do CDN que compilava no navegador) ----------
tmp = ROOT / 'build/.tmp'
tmp.mkdir(exist_ok=True)
(tmp / 'content.html').write_text(src, encoding='utf-8')
(tmp / 'in.css').write_text('@tailwind base;\n@tailwind components;\n@tailwind utilities;\n')
colors = ['amber', 'cyan', 'emerald', 'rose', 'zinc', 'violet', 'indigo']
config = {
    'content': [str(tmp / 'content.html')],
    # showToast monta "border-${cor}-500" em tempo de execução
    'safelist': [f'border-{c}-500' for c in colors],
    'theme': {'extend': {
        'fontFamily': {'sans': ['Inter', 'sans-serif'], 'display': ['Space Grotesk', 'sans-serif'], 'mono': ['JetBrains Mono', 'monospace']},
        'colors': {'forge': {'950': '#060609', '900': '#0d0e14', '800': '#151722', '700': '#222536',
                             'amber': '#f59e0b', 'cyan': '#06b6d4', 'emerald': '#10b981', 'rose': '#f43f5e', 'violet': '#8b5cf6'}},
        'animation': {'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite', 'glow': 'glow 2s ease-in-out infinite alternate'},
        'keyframes': {'glow': {'0%': {'boxShadow': '0 0 12px rgba(245, 158, 11, 0.25)'}, '100%': {'boxShadow': '0 0 28px rgba(245, 158, 11, 0.6)'}}},
    }},
}
(tmp / 'tailwind.config.js').write_text('module.exports = ' + json.dumps(config, indent=1) + ';\n')
subprocess.run([str(NM / '.bin/tailwindcss'), '-c', str(tmp / 'tailwind.config.js'), '-i', str(tmp / 'in.css'),
                '-o', str(tmp / 'out.css'), '--minify'], check=True, capture_output=True)
tw_css = (tmp / 'out.css').read_text(encoding='utf-8')

# ---------- 2. Fontes embutidas (latin, variáveis) ----------
def font_face(family, pkg, file):
    data = base64.b64encode((NM / pkg / 'files' / file).read_bytes()).decode()
    return (f"@font-face{{font-family:'{family}';font-style:normal;font-display:swap;font-weight:100 900;"
            f"src:url(data:font/woff2;base64,{data}) format('woff2')}}")

fonts_css = '\n'.join([
    font_face('Inter', '@fontsource-variable/inter', 'inter-latin-wght-normal.woff2'),
    font_face('Space Grotesk', '@fontsource-variable/space-grotesk', 'space-grotesk-latin-wght-normal.woff2'),
    font_face('JetBrains Mono', '@fontsource-variable/jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2'),
])

# ---------- 3. Ícones: só os usados, como SVG em máscara CSS ----------
svgdir = NM / '@fortawesome/fontawesome-free/svgs'
skip = {'fa-solid', 'fa-regular', 'fa-brands'}
names = sorted(set(re.findall(r'\bfa-[a-z0-9]+(?:-[a-z0-9]+)*', src)) - skip)
used_regular = set(re.findall(r'fa-regular (fa-[a-z0-9-]+)', src))


def svg_uri(path):
    svg = path.read_text(encoding='utf-8')
    svg = re.sub(r'<!--.*?-->', '', svg, flags=re.S)
    return 'data:image/svg+xml,' + urllib.parse.quote(svg, safe=" =:/;,'")


rules, missing = [], []
for n in names:
    base = n[3:]
    p = next((svgdir / fam / f'{base}.svg' for fam in ('solid', 'brands') if (svgdir / fam / f'{base}.svg').exists()), None)
    if not p:
        missing.append(n)
        continue
    rules.append(f'.{n}{{--fa:url("{svg_uri(p)}")}}')
for n in used_regular:
    p = svgdir / 'regular' / f'{n[3:]}.svg'
    if p.exists():
        rules.append(f'.fa-regular.{n}{{--fa:url("{svg_uri(p)}")}}')
real_missing = [m for m in missing if m not in ('fa-')]
icons_css = ('.fa-solid,.fa-regular,.fa-brands{display:inline-block;width:1.25em;height:1em;vertical-align:-0.125em;'
             'background-color:currentColor;-webkit-mask:var(--fa) center/contain no-repeat;mask:var(--fa) center/contain no-repeat}\n'
             + '\n'.join(rules))

head = f'''    <style>
{fonts_css}
{icons_css}
{tw_css}
    </style>'''

out = src.replace('    <!--BUILD:HEAD-->', head, 1)
out = out.replace('<script>/*BUILD:PITCH*/</script>', '<script>\n' + pitch_js + '\n    </script>', 1)
assert 'BUILD:' not in out
(ROOT / 'index.html').write_text(out, encoding='utf-8')
print(f'icones: {len(rules)} | sem svg: {real_missing} | tamanho: {len(out) / 1024:.0f} KB')
