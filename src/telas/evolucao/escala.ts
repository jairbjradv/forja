/** Geometria do gráfico de linha: onde cai cada ponto e cada marca do eixo (coordenadas do viewBox). */

export const AREA = { largura: 320, altura: 180, esquerda: 48, direita: 308, topo: 14, base: 150 } as const;

export interface PontoDeDados {
  /** Epoch em ms: o eixo x é o tempo de verdade. */
  readonly instante: number;
  readonly valor: number;
}

export interface Grafico {
  /** Na mesma ordem dos pontos recebidos. */
  readonly pontos: readonly { readonly x: number; readonly y: number }[];
  readonly marcas: readonly { readonly valor: number; readonly y: number }[];
}

const limpar = (n: number): number => Math.round(n * 1e6) / 1e6;

/** O próximo "número redondo" (1, 2, 2,5 ou 5 vezes uma potência de 10) a partir de `bruto`. */
function passoRedondo(bruto: number): number {
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const fator = [1, 2, 2.5, 5].find((f) => f * potencia >= bruto - potencia * 1e-9) ?? 10;
  return limpar(fator * potencia);
}

function marcasDoEixo(minimo: number, maximo: number, inteiro: boolean): number[] {
  // Os rótulos têm no máximo 2 casas (passo menor que 0,1 repetiria números); repetições são inteiras.
  const ajustar = (passo: number): number => (inteiro ? Math.ceil(passo) : Math.max(0.1, passo));
  if (minimo === maximo) {
    if (minimo === 0) return [0, 1];
    const folga = ajustar(passoRedondo(Math.max(minimo * 0.1, 1)));
    // Valores de treino e medidas nunca são negativos: a escala também não.
    return [...new Set([Math.max(0, limpar(minimo - folga)), minimo, limpar(minimo + folga)])];
  }
  const passo = ajustar(passoRedondo((maximo - minimo) / 4));
  const primeiro = Math.floor(minimo / passo + 1e-9);
  const ultimo = Math.ceil(maximo / passo - 1e-9);
  return Array.from({ length: ultimo - primeiro + 1 }, (_, i) => limpar((primeiro + i) * passo));
}

/** null quando não há o que desenhar. `inteiro`: marcas do eixo sem casa decimal. */
export function montarGrafico(dados: readonly PontoDeDados[], inteiro = false): Grafico | null {
  if (dados.length === 0) return null;
  const valores = dados.map((d) => d.valor);
  const instantes = dados.map((d) => d.instante);
  const marcas = marcasDoEixo(Math.min(...valores), Math.max(...valores), inteiro);
  const inicio = Math.min(...instantes);
  const duracao = Math.max(...instantes) - inicio;
  const piso = marcas[0] ?? 0;
  const altura = (marcas.at(-1) ?? 1) - piso;
  const x = (instante: number): number =>
    duracao === 0
      ? (AREA.esquerda + AREA.direita) / 2
      : AREA.esquerda + ((instante - inicio) / duracao) * (AREA.direita - AREA.esquerda);
  const y = (valor: number): number => AREA.base - ((valor - piso) / altura) * (AREA.base - AREA.topo);
  return {
    pontos: dados.map((d) => ({ x: x(d.instante), y: y(d.valor) })),
    marcas: marcas.map((valor) => ({ valor, y: y(valor) })),
  };
}
