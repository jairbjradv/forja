/** Textos em português para valores guardados no banco. */
import type { DiaSemana, Equipamento, MusculoExercicio } from '../dados/tipos';

export const ROTULO_MUSCULO: Readonly<Record<MusculoExercicio, string>> = {
  peito: 'Peito',
  costas: 'Costas',
  trapezio: 'Trapézio',
  ombros: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebraco: 'Antebraço',
  abdomen: 'Abdômen',
  lombar: 'Lombar',
  quadriceps: 'Quadríceps',
  posteriores: 'Posteriores',
  gluteos: 'Glúteos',
  panturrilha: 'Panturrilha',
  adutores: 'Adutores',
  abdutores: 'Abdutores',
  outros: 'Outros',
};

export const ROTULO_EQUIPAMENTO: Readonly<Record<Equipamento, string>> = {
  maquina: 'Máquina',
  polia: 'Polia',
  smith: 'Smith',
  barra: 'Barra',
  halter: 'Halter',
  peso_corporal: 'Peso do corpo',
  outros: 'Outros',
};

/** Índice = `Date.getDay()` (0 = domingo). */
export const DIA_SEMANA_ABREV: readonly string[] = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DIA_SEMANA_LONGO: readonly string[] = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

/** "Seg", "Seg, Qui" (segunda primeiro, domingo por último). */
export function rotuloDias(dias: readonly DiaSemana[]): string {
  const ordenados = [...dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return ordenados.map((d) => DIA_SEMANA_ABREV[d] ?? '').join(', ');
}

/** "Upper A" vira "UA"; uma palavra só vira as duas primeiras letras. */
export function iniciais(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter(Boolean);
  const letras =
    palavras.length > 1
      ? palavras.slice(0, 2).map((p) => Array.from(p)[0] ?? '')
      : Array.from(palavras[0] ?? '').slice(0, 2);
  return letras.join('').toLocaleUpperCase('pt-BR');
}

/** "14/12". */
export const dataCurta = (iso: string): string =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
