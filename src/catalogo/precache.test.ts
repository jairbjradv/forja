import { describe, expect, it } from 'vitest';
import {
  chunksDoCatalogo,
  estaNoPrecache,
  foraDoPrecache,
  problemasDoControle,
  problemasDosDesenhos,
} from './precache';

const SW =
  'precacheAndRoute([{url:"index.html",revision:"a"},{url:"assets/catalogo-BQ40Io1I.js",revision:null},' +
  '{url:"assets/index-Tbcvpx1A.js",revision:null},{url:"pwa-192x192.png",revision:"b"}])';

describe('chunksDoCatalogo', () => {
  it('acha só o chunk assets/catalogo-HASH.js', () => {
    const arquivos = ['index.html', 'assets/catalogo-BQ40Io1I.js', 'assets/index-X.js', 'assets/TelaAdicionar-Y.js', 'catalogo-Z.js'];
    expect(chunksDoCatalogo(arquivos)).toEqual(['assets/catalogo-BQ40Io1I.js']);
  });

  it('devolve lista vazia sem chunk (o script trata como falha)', () => {
    expect(chunksDoCatalogo(['index.html', 'assets/index-X.js'])).toEqual([]);
  });
});

describe('estaNoPrecache', () => {
  it('reconhece o arquivo listado no sw.js, com aspas duplas ou simples', () => {
    expect(estaNoPrecache(SW, 'assets/catalogo-BQ40Io1I.js')).toBe(true);
    expect(estaNoPrecache("[{url:'assets/a.js',revision:null}]", 'assets/a.js')).toBe(true);
  });

  it('não confunde nomes parecidos (prefixo ou outro hash)', () => {
    expect(estaNoPrecache(SW, 'assets/catalogo-BQ40Io1I.js.map')).toBe(false);
    expect(estaNoPrecache(SW, 'assets/catalogo-OUTRO.js')).toBe(false);
    expect(estaNoPrecache(SW, 'catalogo-BQ40Io1I.js')).toBe(false);
  });
});

describe('foraDoPrecache', () => {
  it('lista o que o Workbox deixou de fora e ignora sw.js, workbox e tipos não pré-armazenados', () => {
    const arquivos = [
      'index.html',
      'assets/catalogo-BQ40Io1I.js',
      'assets/grande-ABC.js',
      'pwa-192x192.png',
      'sw.js',
      'workbox-2fbc6a65.js',
      'manifest.webmanifest',
    ];
    expect(foraDoPrecache(SW, arquivos)).toEqual(['assets/grande-ABC.js']);
  });

  it('com o chunk do catálogo ausente do sw.js, ele aparece como falta', () => {
    const swSemCatalogo = SW.replace('{url:"assets/catalogo-BQ40Io1I.js",revision:null},', '');
    expect(foraDoPrecache(swSemCatalogo, ['assets/catalogo-BQ40Io1I.js'])).toEqual(['assets/catalogo-BQ40Io1I.js']);
  });
});

describe('problemasDoControle', () => {
  const PEDIDO = 'self.addEventListener("message",e=>{e.data&&"SKIP_WAITING"===e.data.type&&self.skipWaiting()});';

  it('aceita o sw.js que assume a primeira visita e só troca de versão a pedido', () => {
    expect(problemasDoControle(`${PEDIDO}s.clientsClaim(),s.precacheAndRoute([])`)).toEqual([]);
  });

  it('acusa a falta do clientsClaim (offline logo após a 1ª visita quebraria as telas)', () => {
    expect(problemasDoControle(PEDIDO)).toEqual([expect.stringContaining('clientsClaim')]);
  });

  it('acusa skipWaiting sem pedido (a versão nova assumiria no meio do treino)', () => {
    expect(problemasDoControle(`self.skipWaiting(),s.clientsClaim();${PEDIDO}`)).toEqual([
      expect.stringContaining('skipWaiting'),
    ]);
    expect(problemasDoControle('self.skipWaiting(),s.clientsClaim()')).toEqual([expect.stringContaining('skipWaiting')]);
  });
});

describe('problemasDosDesenhos', () => {
  const sw = 'precacheAndRoute([{url:"desenhos/f001.svg",revision:"a"}])';

  it('nada a dizer quando o desenho está em dist/ e no pré-cache', () => {
    expect(problemasDosDesenhos(sw, ['desenhos/f001.svg'], ['desenhos/f001.svg'])).toEqual([]);
  });

  it('acusa o que falta em dist/ e o que ficou fora do pré-cache', () => {
    expect(problemasDosDesenhos(sw, ['desenhos/f002.svg'], ['desenhos/f002.svg', 'desenhos/f003.svg'])).toEqual([
      'desenho fora do pré-cache do sw.js: desenhos/f002.svg',
      'desenho ausente em dist/: desenhos/f003.svg',
    ]);
  });
});
