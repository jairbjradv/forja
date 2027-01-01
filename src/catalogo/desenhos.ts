/**
 * Desenhos dos exercícios: do Everkinetic (CC BY-SA 4.0, ver `public/desenhos/LICENSE`), em
 * `public/desenhos/<origem>-<posição>`, mostrados só com `<img>` (nada de SVG dentro da página).
 * Sem imports: o gerador e o check:dist rodam este arquivo no Node.
 */

/**
 * id do Forja → número do exercício no Everkinetic. Só entra par com o mesmo movimento e o mesmo
 * equipamento, conferido no desenho (o título da fonte não basta: há arquivos trocados lá, como o
 * 0098, que se chama "pullover na bola" e desenha a puxada frontal). Na dúvida, fica sem.
 * Aqui estão os SVG da pasta `dist/` da fonte.
 */
const PARES: Readonly<Record<string, string>> = {
  f001: '0042', f003: '0051', f004: '0055', f006: '0078', f008: '0066', f010: '0056',
  f013: '0048', f016: '0057', f017: '0077', f018: '0075', f020: '0054', f021: '0046',
  f022: '0098', f023: '0096', f024: '0095', f027: '0092', f028: '0087', f033: '0026',
  f036: '0029', f038: '0025', f045: '0086', f046: '0030', f047: '0005', f049: '0041',
  f050: '0009', f052: '0004', f058: '0018', f062: '0033', f063: '0008', f068: '0014',
  f069: '0016', f070: '0015', f071: '0211', f072: '0226', f073: '0223', f074: '0224',
  f075: '0227', f076: '0216', f077: '0239', f078: '0237', f079: '0236', f080: '0220',
  f082: '0212', f083: '0247', f084: '0245', f085: '0238', f086: '0205', f087: '0206',
  f088: '0207', f089: '0189', f090: '0166', f091: '0180', f092: '0184', f093: '0194',
  f094: '0173', f096: '0204', f097: '0049', f098: '0172', f099: '0162', f100: '0210',
  f101: '0171', f108: '0021', f111: '0287', f114: '0289', f115: '0292', f116: '0284',
  f118: '0113', f123: '0294', f124: '0103', f127: '0122', f128: '0138', f129: '0124',
  f130: '0123', f131: '0127', f133: '0142', f136: '0130', f140: '0115', f141: '0114',
  f142: '0114', f143: '0137', f144: '0143', f147: '0121', f149: '0101', f150: '0117',
  f151: '0119', f152: '0120', f155: '0099', f166: '0129', f167: '0152', f173: '0109',
  f176: '0112', f183: '0282', f184: '0279', f185: '0273', f189: '0275', f191: '0157',
  f192: '0135', f195: '0156',
};

/**
 * O que só existe na pasta `src/` da fonte, como PNG reduzido. O nome diz de onde veio:
 * `ai` (images-ai, mesmo número do exercício), `png` (images-png), `web` (images-web) e `unk`
 * (images-png-unknown, sem título na fonte: identificado só pelo desenho).
 */
const PARES_PNG: Readonly<Record<string, string>> = {
  f009: 'ai-0084', f012: 'ai-0047', f029: 'ai-0089', f030: 'png-f90', f032: 'unk-809',
  f051: 'unk-767', f053: 'ai-0012', f055: 'ai-0006', f056: 'ai-0003', f067: 'unk-327',
  f095: 'web-standing-triceps-extension', f109: 'unk-753', f113: 'unk-732', f117: 'unk-848',
  f119: 'unk-728', f121: 'unk-949', f178: 'ai-0110',
};

/** Isométricos com um desenho só (a posição mantida). */
const UMA_POSICAO: ReadonlySet<string> = new Set(['unk-848']);

// `hasOwn`: o id pode vir de um backup importado ("constructor", "__proto__").
const procurar = (pares: Readonly<Record<string, string>>, id: string): string | undefined =>
  Object.hasOwn(pares, id) ? pares[id] : undefined;

/**
 * Caminhos das posições, na ordem do movimento (início e fim; só uma nos isométricos), relativos
 * à base do app; `null` = sem desenho (ou fora do catálogo).
 */
export function arquivosDoDesenho(catalogoId: string | null): readonly string[] | null {
  if (catalogoId === null) return null;
  const svg = procurar(PARES, catalogoId);
  const origem = svg ?? procurar(PARES_PNG, catalogoId);
  if (origem === undefined) return null;
  const posicoes = UMA_POSICAO.has(origem) ? ['tension'] : ['relaxation', 'tension'];
  return posicoes.map((posicao) => `desenhos/${origem}-${posicao}.${svg === undefined ? 'png' : 'svg'}`);
}

/**
 * Tira a camada branca de fundo da fonte (metade de cada arquivo). O traço são formas escuras por
 * cima dela; com o fundo branco dado pelo CSS, o resultado na tela é o mesmo.
 */
export function semFundoBranco(svg: string): string {
  return svg.replace(/(<svg\b[^>]*>)\s*<g fill="#fff">[\s\S]*?<\/g>/i, '$1');
}

/** O que um desenho não pode ter: código, estilo ou qualquer referência para fora dele. */
const PROIBIDOS: readonly (readonly [RegExp, string])[] = [
  [/<!DOCTYPE|<!ENTITY/i, 'DOCTYPE ou entidade'],
  [/<\s*(?:[\w-]+:)?(?:script|style|foreignObject|image|use|a|iframe|animate\w*|set)\b/i, 'elemento proibido'],
  [/\son[a-z]+\s*=/i, 'atributo de evento'],
  [/\sstyle\s*=/i, 'estilo inline'],
  [/\s(?:[\w-]+:)?(?:href|src)\s*=/i, 'referência (href/src)'],
  [/url\(\s*(?!#)/i, 'url() externa'],
  [/javascript:|data:/i, 'URL javascript: ou data:'],
];

/** Problemas de um arquivo de desenho (lista vazia = pode publicar). */
export function problemasDoSvg(svg: string): string[] {
  const problemas = PROIBIDOS.filter(([padrao]) => padrao.test(svg)).map(([, nome]) => nome);
  if (!/^<svg\s[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg)) problemas.push('não começa com <svg> com xmlns');
  return problemas;
}
