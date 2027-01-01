/**
 * Conversão da lista de exercícios do Forja (`catalogo-200.json`) para o catálogo do app.
 *
 * Funções puras, sem leitura de disco: quem lê o arquivo é `scripts/gerar-catalogo.ts`.
 * Aqui entra só `import type` da pasta de dados, porque o script roda direto no Node
 * (que apaga os tipos, mas não resolve imports relativos sem extensão).
 *
 * Só passam para a saída os campos de `EntradaCatalogo`; qualquer valor fora das tabelas
 * de mapeamento derruba a geração (nada de padrão silencioso).
 */
import type { Equipamento, Estabilidade, MusculoExercicio } from '../dados/tipos';

/**
 * Entrada do catálogo (`catalogo.json`). Chaves curtas para o arquivo ficar pequeno:
 * - `i`: id (`f001`…; ver `idDoCatalogo`)
 * - `p`: nome em português do Brasil
 * - `e`: nome em inglês (só para a busca)
 * - `q`: equipamento
 * - `s`: estabilidade
 * - `m`: músculo principal
 * - `x`: músculos secundários (sem repetição e sem o principal), na ordem da fonte
 */
export interface EntradaCatalogo {
  readonly i: string;
  readonly p: string;
  readonly e: string;
  readonly q: Equipamento;
  readonly s: Estabilidade;
  readonly m: MusculoExercicio;
  readonly x: readonly MusculoExercicio[];
}

/** Exercício como está em `catalogo-200.json` (os outros campos da fonte são ignorados). */
export interface ExercicioFonte {
  readonly n: number;
  readonly nome: string;
  readonly nome_en: string;
  readonly equipamento: string;
  readonly principal: string;
  readonly secundarios: readonly string[];
}

/** Exercícios que entraram depois da lista de 200. */
export const EXERCICIOS_EXTRAS: readonly ExercicioFonte[] = [
  { n: 201, nome: 'Rosca Bayesian', nome_en: 'Bayesian Cable Curl', equipamento: 'Polia', principal: 'Bíceps', secundarios: [] },
  {
    n: 202,
    nome: 'Remada unilateral na máquina',
    nome_en: 'Single-Arm Machine Row',
    equipamento: 'Máquina',
    principal: 'Costas',
    secundarios: ['Bíceps'],
  },
  {
    n: 203,
    nome: 'Puxada articulada unilateral supinada',
    nome_en: 'Single-Arm Underhand Plate-Loaded Pulldown',
    equipamento: 'Máquina',
    principal: 'Costas',
    secundarios: ['Bíceps'],
  },
];

const MUSCULOS: Readonly<Record<string, MusculoExercicio>> = {
  Peito: 'peito',
  Costas: 'costas',
  'Trapézio': 'trapezio',
  Ombros: 'ombros',
  'Bíceps': 'biceps',
  'Tríceps': 'triceps',
  'Antebraço': 'antebraco',
  'Abdômen': 'abdomen',
  Lombar: 'lombar',
  'Quadríceps': 'quadriceps',
  Posteriores: 'posteriores',
  'Glúteos': 'gluteos',
  Panturrilha: 'panturrilha',
  Adutores: 'adutores',
  Abdutores: 'abdutores',
};

/** Equipamento da fonte → equipamento e estabilidade do app (ESCOPO 4.5). */
const EQUIPAMENTOS_FONTE: Readonly<Record<string, readonly [Equipamento, Estabilidade]>> = {
  'Máquina': ['maquina', 'alta'],
  Polia: ['polia', 'alta'],
  Smith: ['smith', 'alta'],
  Barra: ['barra', 'media'],
  Halter: ['halter', 'media'],
  'Peso do corpo': ['peso_corporal', 'media'],
  Outros: ['outros', 'media'],
};

/** Tabelas expostas só para os testes do mapeamento. */
export const MAPA_MUSCULOS = MUSCULOS;
export const MAPA_EQUIPAMENTOS = EQUIPAMENTOS_FONTE;

/** Id no catálogo pelo número da lista: 1 → `f001`. O número nunca muda nem é reaproveitado. */
export function idDoCatalogo(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error(`número de exercício inválido: ${String(n)}`);
  return `f${String(n).padStart(3, '0')}`;
}

type Registro = Readonly<Record<string, unknown>>;

function ehRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function texto(valor: unknown, campo: string, onde: string): string {
  if (typeof valor !== 'string' || valor.trim() === '') throw new Error(`${onde}: campo "${campo}" ausente ou vazio`);
  if (valor !== valor.trim()) throw new Error(`${onde}: campo "${campo}" com espaços nas pontas`);
  return valor.normalize('NFC');
}

function doMapa<T>(mapa: Readonly<Record<string, T>>, chave: string, campo: string, onde: string): T {
  const valor = Object.hasOwn(mapa, chave) ? mapa[chave] : undefined;
  if (valor === undefined) throw new Error(`${onde}: ${campo} desconhecido "${chave}"`);
  return valor;
}

/** Converte um exercício da fonte; `posicao` só aparece na mensagem de erro. */
export function converterExercicio(bruto: unknown, posicao: number): EntradaCatalogo {
  if (!ehRegistro(bruto)) throw new Error(`item ${String(posicao)}: não é um objeto`);
  if (typeof bruto.n !== 'number') throw new Error(`item ${String(posicao)}: campo "n" ausente`);
  const onde = `exercício ${String(bruto.n)}`;
  const [equipamento, estabilidade] = doMapa(EQUIPAMENTOS_FONTE, texto(bruto.equipamento, 'equipamento', onde), 'equipamento', onde);
  const principal = doMapa(MUSCULOS, texto(bruto.principal, 'principal', onde), 'músculo', onde);
  const nome = texto(bruto.nome, 'nome', onde);
  if (!Array.isArray(bruto.secundarios)) throw new Error(`${onde}: "secundarios" precisa ser uma lista`);
  const secundarios: MusculoExercicio[] = [];
  for (const item of bruto.secundarios) {
    const musculo = doMapa(MUSCULOS, texto(item, 'secundarios', onde), 'músculo', onde);
    if (musculo !== principal && !secundarios.includes(musculo)) secundarios.push(musculo);
  }
  return {
    i: idDoCatalogo(bruto.n),
    p: nome,
    e: texto(bruto.nome_en, 'nome_en', onde),
    q: equipamento,
    // Elástico não dá apoio nenhum: estabilidade baixa, mesmo estando em "Outros".
    s: equipamento === 'outros' && nome.includes('elástico') ? 'baixa' : estabilidade,
    m: principal,
    x: secundarios,
  };
}

/** Converte a lista toda (fonte + extras), na ordem do número, sem id nem nome repetido. */
export function converterCatalogo(fonte: unknown, extras: readonly ExercicioFonte[] = EXERCICIOS_EXTRAS): EntradaCatalogo[] {
  if (!Array.isArray(fonte) || fonte.length === 0) throw new Error('a lista de exercícios precisa ser um array não vazio');
  const catalogo = [...(fonte as readonly unknown[]), ...extras].map(converterExercicio).sort((a, b) => a.i.localeCompare(b.i));
  const ids = new Set<string>();
  const nomes = new Set<string>();
  for (const { i, p } of catalogo) {
    if (ids.has(i)) throw new Error(`id repetido: ${i}`);
    if (nomes.has(p.toLowerCase())) throw new Error(`nome repetido: ${p}`);
    ids.add(i);
    nomes.add(p.toLowerCase());
  }
  return catalogo;
}
