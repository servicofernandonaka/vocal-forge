# VOCAL FORGE

Estúdio de treino vocal gamificado num único arquivo HTML. Funciona offline: nenhuma fonte, ícone ou biblioteca vem da internet (só os vídeos do YouTube precisam de conexão).

**Abrir:** https://servicofernandonaka.github.io/vocal-forge/ (depois de ativar o GitHub Pages, veja abaixo)

![Treino de hoje](docs/treino-de-hoje.png)

## O que tem

- **Cabine:** afinador em cents, gráfico de afinação ao vivo, análise de vibrato (velocidade, amplitude, regularidade), Sessão de Precisão, Desafio da Nota Sustentada, teclado C2–C6 com tipos de voz, drone, vocalizes guiados e Diário de Gravações (salvo no próprio aparelho).
- **Testes & Ouvido:** teste de extensão com sugestão de tipo de voz, Tempo Máximo de Fonação (TMF), relação s/z, treino de ouvido medido (intervalos e eco de melodias) e Frases das Músicas (monte a melodia, cante por cima e compare a primeira tentativa com a atual).
- **Treino de hoje:** etapas do dia com cronômetro, atalho para a ferramenta certa e contagem de dias seguidos.
- **Evolução:** gráfico do progresso, XP por qualidade (não só por tempo) e conquistas.
- Backup do progresso por código, para levar de um aparelho a outro.

![Testes de saúde vocal](docs/testes-saude.png)

> Os testes de saúde vocal são uma triagem, não diagnóstico. Rouquidão persistente ou mudanças grandes pedem avaliação com fonoaudiólogo ou otorrino.

## Usar

- **Celular ou computador:** abra o link do GitHub Pages e permita o microfone. O microfone exige https, por isso o link funciona melhor que abrir o arquivo direto no celular.
- **Sem internet:** baixe `index.html` (ou use o botão "Baixar App Offline" dentro do app) e abra no Chrome, Edge ou Safari.
- Para cantar com o guia tocando, use fones; nos outros exercícios não precisa.

## Ativar o GitHub Pages

Settings → Pages → Source: **Deploy from a branch** → Branch: **main** / **(root)** → Save. Em um ou dois minutos o link acima passa a funcionar.

## Desenvolvimento

O `index.html` é gerado. Edite os arquivos em `src/` e reconstrua:

```bash
npm install
npm run build
```

- `original.html`: versão inicial do app, base da montagem.
- `src/`: peças novas (cabine, testes, treino guiado) e `pitch.js` (detecção de altura pelo método McLeod, análise de vibrato, segmentação e alinhamento de notas).
- `build/assemble.py`: junta o original com as peças em `src/app.html`.
- `build/build.py`: compila o Tailwind, embute fontes, ícones e scripts e gera `index.html`.

Testes do núcleo de análise:

```bash
npm test
```
