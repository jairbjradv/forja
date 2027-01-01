/**
 * Conferência do pré-cache do service worker (usada por `scripts/check-dist.ts`).
 *
 * O Workbox ignora SEM ERRO os arquivos maiores que `maximumFileSizeToCacheInBytes`
 * (2 MiB por padrão). Se o chunk do catálogo (~1 MB) crescesse além disso, o app
 * funcionaria online e a busca de exercícios quebraria offline sem nenhum aviso no
 * build. Por isso o check:dist exige o chunk no `sw.js`.
 *
 * Só funções puras (sem leitura de disco): o script lê `dist/` e passa os textos.
 * Arquivos escritos como o Vite os publica (`assets/catalogo-HASH.js`, barras normais).
 */

/** Tipos de arquivo que o `globPatterns` do vite.config.ts pré-armazena. */
export const EXTENSOES_PRECACHE: readonly string[] = ['js', 'css', 'html', 'svg', 'png', 'ico'];

/** Chunks do catálogo (`assets/catalogo-HASH.js`, nome vindo de `catalogo.json`). */
export function chunksDoCatalogo(arquivos: readonly string[]): string[] {
  return arquivos.filter((arquivo) => /^assets\/catalogo-[^/]+\.js$/.test(arquivo));
}

/**
 * Problemas dos desenhos no build: cada caminho esperado (`desenhos/f001.svg`…) precisa existir
 * em `dist/` e estar no pré-cache, senão a imagem falta offline sem nenhum aviso.
 */
export function problemasDosDesenhos(sw: string, arquivos: readonly string[], esperados: readonly string[]): string[] {
  return esperados.flatMap((caminho) => {
    if (!arquivos.includes(caminho)) return [`desenho ausente em dist/: ${caminho}`];
    return estaNoPrecache(sw, caminho) ? [] : [`desenho fora do pré-cache do sw.js: ${caminho}`];
  });
}

/** O `sw.js` lista este arquivo na lista de pré-cache (`{url:"assets/x.js",revision:…}`)? */
export function estaNoPrecache(sw: string, arquivo: string): boolean {
  return sw.includes(`url:"${arquivo}"`) || sw.includes(`url:'${arquivo}'`);
}

/**
 * Arquivos de `dist/` que deveriam estar no pré-cache e não estão (ex.: grandes demais).
 * O próprio `sw.js` e o `workbox-*.js` que ele importa ficam de fora.
 */
export function foraDoPrecache(sw: string, arquivos: readonly string[]): string[] {
  return arquivos.filter((arquivo) => {
    const extensao = arquivo.slice(arquivo.lastIndexOf('.') + 1);
    if (!EXTENSOES_PRECACHE.includes(extensao)) return false;
    if (arquivo === 'sw.js' || /^workbox-[^/]+\.js$/.test(arquivo)) return false;
    return !estaNoPrecache(sw, arquivo);
  });
}

/**
 * Regras de quem controla a página (ver `workbox` no vite.config.ts):
 * - `clientsClaim`: o service worker assume já a primeira visita. Sem isso, a página só é
 *   controlada depois de recarregar e, sem rede, as telas carregadas sob demanda quebram.
 * - `skipWaiting` só a pedido (botão "Atualizar"): a versão nova não troca no meio do treino.
 */
export function problemasDoControle(sw: string): string[] {
  const problemas: string[] = [];
  if (!sw.includes('clientsClaim()')) problemas.push('sw.js sem clientsClaim(): a primeira visita não fica controlada');
  const chamadas = sw.match(/skipWaiting\(\)/g)?.length ?? 0;
  if (chamadas !== 1 || !/SKIP_WAITING[^;{}]*&&\s*self\.skipWaiting\(\)/.test(sw)) {
    problemas.push('sw.js: skipWaiting() deve existir só na resposta à mensagem SKIP_WAITING');
  }
  return problemas;
}
