// Gera os ícones PNG do PWA a partir de public/favicon.svg (desenho próprio).
// Uso: `npm run icons`. Os PNGs gerados ficam em public/ e são versionados.
import { defineConfig, type Preset } from '@vite-pwa/assets-generator/config';

/** Mesma cor do fundo do ícone e do manifesto. */
const FUNDO = '#14161b';

const preset: Preset = {
  transparent: {
    sizes: [192, 512],
    padding: 0,
  },
  maskable: {
    sizes: [512],
    // Zona segura de ícones maskable: o desenho precisa caber no círculo central (80%).
    padding: 0.3,
    resizeOptions: { background: FUNDO },
  },
  apple: {
    sizes: [180],
    padding: 0.1,
    resizeOptions: { background: FUNDO },
  },
};

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset,
  images: ['public/favicon.svg'],
});
