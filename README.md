# TONALIDADEZ

Aplicação web de análise de tonalidade musical em tempo real, construída com Next.js, TypeScript e Web Audio API.

## Requisitos
- Node.js 22+
- npm 10+

## Desenvolvimento
```bash
npm install
npm run dev
```
Abra http://localhost:3000.

## Verificações
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Estrutura
- `src/lib/audioEngine.ts`: FFT, chromagrama, análise Krumhansl–Schmuckler, detecção de pitch e estabilização temporal.
- `src/app`: aplicação Next.js (App Router).
- `.github/workflows/deploy.yml`: validações e deploy opcional na Vercel.

## Deploy na Vercel
Importe este repositório na Vercel. Para habilitar deploy pelo GitHub Actions, configure as variáveis `VERCEL_DEPLOY_ENABLED=true` e os secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

Repositório: https://github.com/LfragaBr/projetotonalidadez

## Observações técnicas
A confiança retornada pelo estimador é uma métrica heurística de separação entre perfis, não uma probabilidade calibrada. O filtro vocal inicial é uma cascata IIR simples e deverá ser refinado com filtros biquad e testes em gravações reais.
