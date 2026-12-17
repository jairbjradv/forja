/**
 * Conversão do catálogo de exercícios (arquivos da fonte → catálogo do Forja).
 *
 * Funções puras, sem leitura de disco: quem lê os arquivos é `scripts/gerar-catalogo.ts`.
 * Aqui entra só `import type` da pasta de dados, porque o script roda direto no Node
 * (que apaga os tipos, mas não resolve imports relativos sem extensão).
 *
 * Os arquivos da fonte são entrada não confiável: tudo é validado antes de usar, e
 * qualquer valor fora das tabelas de mapeamento derruba a geração (nada de padrão
 * silencioso). Nenhum campo de mídia passa para a saída.
 */
import type { Equipamento, Estabilidade, MusculoExercicio } from '../dados/tipos';

/** De onde vem o texto da entrada (campo `textSource` da fonte). */
export type OrigemCatalogo = 'exercisedb' | 'opengym';

/**
 * Entrada do catálogo (`catalogo.json`). Chaves curtas para o arquivo ficar pequeno:
 * - `i`: id (o mesmo da fonte, string)
 * - `p`: nome em português do Brasil
 * - `e`: nome em inglês
 * - `q`: equipamento; `null` = fora da lista (mobilidade e cardio)
 * - `s`: estabilidade; `null` quando `q` é `null`
 * - `m`: músculo principal; `null` = cardio (fora da contagem de séries)
 * - `x`: músculos secundários (sem repetição e sem o principal), na ordem da fonte
 * - `o`: origem do texto
 */
export interface EntradaCatalogo {
  readonly i: string;
  readonly p: string;
  readonly e: string;
  readonly q: Equipamento | null;
  readonly s: Estabilidade | null;
  readonly m: MusculoExercicio | null;
  readonly x: readonly MusculoExercicio[];
  readonly o: OrigemCatalogo;
}

/** Instruções de um exercício: idioma dos passos e os passos. */
export type InstrucoesCatalogo = readonly ['pt' | 'en', readonly string[]];

/** Conteúdo de `instrucoes.json`: por id. */
export type MapaInstrucoes = Readonly<Record<string, InstrucoesCatalogo>>;

export interface CatalogoGerado {
  readonly catalogo: readonly EntradaCatalogo[];
  readonly instrucoes: MapaInstrucoes;
}

/** Músculo (alvo ou secundário) da fonte → músculo do app; `null` = cardio. */
const MUSCULOS: Readonly<Record<string, MusculoExercicio | null>> = {
  pectorals: 'peito',
  chest: 'peito',
  'upper chest': 'peito',
  'serratus anterior': 'peito',
  lats: 'costas',
  'latissimus dorsi': 'costas',
  'upper back': 'costas',
  rhomboids: 'costas',
  back: 'costas',
  traps: 'trapezio',
  trapezius: 'trapezio',
  'levator scapulae': 'trapezio',
  'front delts': 'ombros',
  'side delts': 'ombros',
  'rear delts': 'ombros',
  shoulders: 'ombros',
  'rotator cuff': 'ombros',
  biceps: 'biceps',
  brachialis: 'biceps',
  triceps: 'triceps',
  forearms: 'antebraco',
  'grip muscles': 'antebraco',
  'wrist flexors': 'antebraco',
  'wrist extensors': 'antebraco',
  abs: 'abdomen',
  abdominals: 'abdomen',
  'lower abs': 'abdomen',
  obliques: 'abdomen',
  core: 'abdomen',
  spine: 'lombar',
  'lower back': 'lombar',
  quads: 'quadriceps',
  quadriceps: 'quadriceps',
  hamstrings: 'posteriores',
  glutes: 'gluteos',
  calves: 'panturrilha',
  soleus: 'panturrilha',
  adductors: 'adutores',
  'inner thighs': 'adutores',
  groin: 'adutores',
  abductors: 'abdutores',
  // Fora das metas: aparecem no exercício, mas não contam série.
  'hip flexors': 'outros',
  shins: 'outros',
  ankles: 'outros',
  'ankle stabilizers': 'outros',
  feet: 'outros',
  hands: 'outros',
  wrists: 'outros',
  sternocleidomastoid: 'outros',
  // Cardio: sem músculo principal; como secundário não é músculo e é descartado.
  'cardiovascular system': null,
};

/** Equipamento da fonte → equipamento e estabilidade do app; `null` = fora da lista. */
const EQUIPAMENTOS_FONTE: Readonly<Record<string, readonly [Equipamento, Estabilidade] | null>> = {
  'leverage machine': ['maquina', 'alta'],
  'sled machine': ['maquina', 'alta'],
  assisted: ['maquina', 'alta'],
  cable: ['polia', 'alta'],
  rope: ['polia', 'alta'],
  'smith machine': ['smith', 'alta'],
  barbell: ['barra', 'media'],
  'ez barbell': ['barra', 'media'],
  'olympic barbell': ['barra', 'media'],
  'trap bar': ['barra', 'media'],
  dumbbell: ['halter', 'media'],
  kettlebell: ['halter', 'media'],
  'body weight': ['peso_corporal', 'media'],
  weighted: ['peso_corporal', 'media'],
  band: ['outros', 'baixa'],
  'resistance band': ['outros', 'baixa'],
  'suspension trainer': ['outros', 'baixa'],
  'stability ball': ['outros', 'baixa'],
  'bosu ball': ['outros', 'baixa'],
  'weight plate': ['outros', 'media'],
  'medicine ball': ['outros', 'media'],
  sandbag: ['outros', 'media'],
  landmine: ['outros', 'media'],
  // Decisão do projeto (não está no ESCOPO): implementos raros, tratados como "outros" estáveis.
  macebell: ['outros', 'media'],
  tire: ['outros', 'media'],
  hammer: ['outros', 'media'],
  // Fora da lista: mobilidade e cardio.
  roller: null,
  'massage ball': null,
  'wheel roller': null,
  'stationary bike': null,
  'elliptical machine': null,
  'upper body ergometer': null,
  'skierg machine': null,
  'stepmill machine': null,
};

/** Tabelas expostas só para os testes de cobertura do mapeamento. */
export const MAPA_MUSCULOS = MUSCULOS;
export const MAPA_EQUIPAMENTOS = EQUIPAMENTOS_FONTE;

type Registro = Readonly<Record<string, unknown>>;

function ehRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoObrigatorio(registro: Registro, campo: string, onde: string): string {
  const valor = registro[campo];
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new Error(`${onde}: campo "${campo}" ausente ou vazio`);
  }
  if (valor !== valor.trim()) throw new Error(`${onde}: campo "${campo}" com espaços nas pontas`);
  return valor;
}

function listaDeTextos(valor: unknown, campo: string, onde: string, exigirUm: boolean): string[] {
  if (!Array.isArray(valor) || (exigirUm && valor.length === 0) || valor.some((item) => typeof item !== 'string' || item.trim() === '')) {
    throw new Error(`${onde}: "${campo}" precisa ser uma lista de textos não vazios${exigirUm ? ' (ao menos um)' : ''}`);
  }
  return valor as string[];
}

function mapearMusculo(valor: string, onde: string): MusculoExercicio | null {
  const mapeado = Object.hasOwn(MUSCULOS, valor) ? MUSCULOS[valor] : undefined;
  if (mapeado === undefined) throw new Error(`${onde}: músculo desconhecido "${valor}"`);
  return mapeado;
}

function mapearEquipamento(valor: string, onde: string): readonly [Equipamento, Estabilidade] | null {
  const mapeado = Object.hasOwn(EQUIPAMENTOS_FONTE, valor) ? EQUIPAMENTOS_FONTE[valor] : undefined;
  if (mapeado === undefined) throw new Error(`${onde}: equipamento desconhecido "${valor}"`);
  return mapeado;
}

/** Arquivo que é só apelido de variante: `{ id, variantOf }`, sem nome. */
function ehApelido(bruto: Registro): boolean {
  return bruto.variantOf !== undefined && bruto.name === undefined;
}

/** Apelido válido: exatamente as chaves `id` e `variantOf`, esta com texto não vazio. */
function validarApelido(bruto: Registro, onde: string): void {
  const chaves = Object.keys(bruto).sort().join(',');
  if (chaves !== 'id,variantOf') throw new Error(`${onde}: apelido de variante só pode ter "id" e "variantOf"`);
  textoObrigatorio(bruto, 'variantOf', onde);
}

/**
 * Converte um arquivo da fonte. Devolve `null` para apelido de variante (descartado).
 * `traducao` é a entrada do pt-BR para o mesmo id (obrigatória para exercícios reais).
 */
export function converterExercicio(
  id: string,
  bruto: unknown,
  traducao: unknown,
): { entrada: EntradaCatalogo; instrucoes: InstrucoesCatalogo } | null {
  const onde = `exercício ${id}`;
  if (id === '') throw new Error('exercício sem id');
  if (!ehRegistro(bruto)) throw new Error(`${onde}: o arquivo não é um objeto`);
  if (bruto.id !== id) throw new Error(`${onde}: o campo "id" difere do nome do arquivo`);
  if (ehApelido(bruto)) {
    validarApelido(bruto, onde);
    return null;
  }

  const nomeEn = textoObrigatorio(bruto, 'name', onde);
  const equipamento = mapearEquipamento(textoObrigatorio(bruto, 'equipment', onde), onde);
  const principal = mapearMusculo(textoObrigatorio(bruto, 'target', onde), onde);
  const origem = textoObrigatorio(bruto, 'textSource', onde);
  if (origem !== 'exercisedb' && origem !== 'opengym') throw new Error(`${onde}: textSource desconhecido "${origem}"`);
  const passosEn = listaDeTextos(bruto.instructions, 'instructions', onde, true);

  const secundarios: MusculoExercicio[] = [];
  for (const nome of listaDeTextos(bruto.secondaryMuscles, 'secondaryMuscles', onde, false)) {
    const musculo = mapearMusculo(nome, onde);
    if (musculo !== null && musculo !== principal && !secundarios.includes(musculo)) secundarios.push(musculo);
  }

  if (!ehRegistro(traducao)) throw new Error(`${onde}: sem tradução em pt-BR`);
  const nomePt = textoObrigatorio(traducao, 'name', `${onde} (pt-BR)`);
  // A fonte só traduziu parte das instruções: o resto fica em inglês, com o idioma marcado.
  const instrucoes: InstrucoesCatalogo =
    traducao.instructions === undefined
      ? ['en', passosEn]
      : ['pt', listaDeTextos(traducao.instructions, 'instructions', `${onde} (pt-BR)`, true)];

  return {
    entrada: {
      i: id,
      p: nomePt,
      e: nomeEn,
      q: equipamento?.[0] ?? null,
      s: equipamento?.[1] ?? null,
      m: principal,
      x: secundarios,
      o: origem,
    },
    instrucoes,
  };
}

/** Converte o conjunto: `arquivos` = id → conteúdo bruto; `traducoes` = conteúdo do pt-BR.json. */
export function converterCatalogo(arquivos: ReadonlyMap<string, unknown>, traducoes: unknown): CatalogoGerado {
  if (!ehRegistro(traducoes)) throw new Error('pt-BR.json: precisa ser um objeto');
  const catalogo: EntradaCatalogo[] = [];
  // Sem protótipo: um id como "__proto__" vira chave comum, não troca o protótipo.
  const instrucoes: Record<string, InstrucoesCatalogo> = Object.create(null) as Record<string, InstrucoesCatalogo>;
  for (const id of [...arquivos.keys()].sort()) {
    const convertido = converterExercicio(id, arquivos.get(id), Object.hasOwn(traducoes, id) ? traducoes[id] : undefined);
    if (convertido === null) continue;
    catalogo.push(convertido.entrada);
    instrucoes[id] = convertido.instrucoes;
  }
  return { catalogo, instrucoes };
}
