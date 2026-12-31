import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { BASE } from './config/base.ts';
import { CSP, REFERRER_POLICY } from './src/seguranca/csp.ts';

/** Mesmas cores do ícone (public/favicon.svg) e do CSS. */
const COR_FUNDO = '#f4f5f7';

/**
 * Injeta a CSP e a política de referrer logo após o <meta charset>, apenas no
 * build de produção (o dev server usa scripts inline de HMR). Ver src/seguranca/csp.ts.
 */
function cspDeProducao(): Plugin {
  return {
    name: 'forja:csp-producao',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        // Logo depois do <meta charset> (que deve vir primeiro), antes de qualquer
        // script, estilo ou link: a CSP só vale para o que vem depois dela.
        const charset = /<meta charset="UTF-8"\s*\/?>/i;
        if (!charset.test(html)) {
          throw new Error('forja:csp-producao: <meta charset="UTF-8"> não encontrado no index.html');
        }
        const metas =
          `<meta http-equiv="Content-Security-Policy" content="${CSP}" />\n` +
          `    <meta name="referrer" content="${REFERRER_POLICY}" />`;
        return html.replace(charset, (tag) => `${tag}\n    ${metas}`);
      },
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    cspDeProducao(),
    VitePWA({
      strategies: 'generateSW',
      // 'prompt': o app não recarrega sozinho (ruim no meio de um treino);
      // o componente AvisoAtualizacao pergunta antes de atualizar.
      registerType: 'prompt',
      // O registro é feito pelo módulo virtual `virtual:pwa-register/react`,
      // empacotado no bundle: nenhum script inline nem registerSW.js extra.
      injectRegister: false,
      // Os ícones já estão em public/ (gerados por `npm run icons`) e entram no
      // pré-cache pelo globPatterns abaixo; evita entradas duplicadas.
      includeManifestIcons: false,
      manifest: {
        id: BASE,
        name: 'Forja',
        short_name: 'Forja',
        description: 'Forja — cada série conta',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        theme_color: COR_FUNDO,
        background_color: COR_FUNDO,
        categories: ['health', 'fitness', 'sports'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Pré-cache de todo o app: funciona offline depois da primeira visita.
        // (O manifest.webmanifest é adicionado pelo próprio plugin.)
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // Qualquer navegação dentro do escopo cai no index.html em cache.
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // clientsClaim: já na primeira visita o service worker passa a atender a página
        // aberta; sem isso, ficar sem rede antes de recarregar quebrava as telas sob demanda.
        // Sem skipWaiting: a nova versão só assume quando o usuário tocar em "Atualizar"
        // (registerType 'prompt').
        clientsClaim: true,
        skipWaiting: false,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
    // Nunca embutir assets como data URI: a CSP não libera `data:` (img-src 'self').
    assetsInlineLimit: 0,
  },
});
