/** Leitura simples do markdown do NOTICE.md (só os elementos que ele usa). */

export type Bloco =
  | { readonly tipo: 'titulo'; readonly texto: string }
  | { readonly tipo: 'paragrafo'; readonly texto: string }
  | { readonly tipo: 'licenca'; readonly texto: string };

/** Quebra o markdown do NOTICE em títulos (##), parágrafos e blocos de licença (```). O `# ` do topo é ignorado. */
export function lerBlocos(markdown: string): Bloco[] {
  const blocos: Bloco[] = [];
  let paragrafo: string[] = [];
  let licenca: string[] | null = null;
  const fecharParagrafo = (): void => {
    if (paragrafo.length > 0) blocos.push({ tipo: 'paragrafo', texto: paragrafo.join(' ') });
    paragrafo = [];
  };
  for (const linha of markdown.split(/\r?\n/)) {
    if (licenca !== null) {
      if (linha.startsWith('```')) {
        blocos.push({ tipo: 'licenca', texto: licenca.join('\n').trim() });
        licenca = null;
      } else {
        licenca.push(linha);
      }
    } else if (linha.startsWith('```')) {
      fecharParagrafo();
      licenca = [];
    } else if (linha.startsWith('## ')) {
      fecharParagrafo();
      blocos.push({ tipo: 'titulo', texto: linha.slice(3).trim() });
    } else if (linha.startsWith('# ')) {
      fecharParagrafo();
    } else if (linha.trim() === '') {
      fecharParagrafo();
    } else {
      paragrafo.push(linha.trim());
    }
  }
  fecharParagrafo();
  return blocos;
}
