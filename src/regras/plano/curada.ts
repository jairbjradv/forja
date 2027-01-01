/**
 * Lista curada do gerador de treinos: só estes exercícios do catálogo entram num
 * treino montado pelo app, organizados por padrão de movimento.
 *
 * Em cada padrão há uma lista de ids por nível do treino (1, 2 e 3): o nível 1
 * prioriza aparelhos estáveis, o 3 barra, halteres e variações mais exigentes.
 * Dentro do nível, a ordem é a preferência quando o equipamento tanto faz.
 * Um id aparece em um padrão só (é assim que a troca de nível acha o padrão).
 */
import type { GrupoMuscular } from '../../dados/tipos';

export interface Padrao {
  readonly nome: string;
  readonly niveis: readonly [readonly string[], readonly string[], readonly string[]];
}

export const PADROES: Readonly<Record<GrupoMuscular, readonly Padrao[]>> = {
  peito: [
    { nome: 'supino reto', niveis: [['f008'], ['f004', 'f006', 'f017'], ['f001', 'f020', 'f003']] },
    { nome: 'supino inclinado', niveis: [['f009', 'f019'], ['f005', 'f007'], ['f002', 'f018']] },
    { nome: 'crucifixo', niveis: [['f012', 'f015'], ['f014', 'f013', 'f010'], ['f011', 'f016']] },
  ],
  costas: [
    { nome: 'puxada vertical', niveis: [['f022', 'f042', 'f031'], ['f023', 'f024', 'f203', 'f026'], ['f028', 'f030', 'f029']] },
    { nome: 'remada', niveis: [['f041', 'f037', 'f040'], ['f038', 'f034', 'f044', 'f039'], ['f032', 'f036', 'f033']] },
    { nome: 'costas complemento', niveis: [['f027', 'f202'], ['f035', 'f045'], ['f043']] },
  ],
  quadriceps: [
    { nome: 'agachamento', niveis: [['f131', 'f129', 'f135'], ['f130', 'f136'], ['f127', 'f128']] },
    { nome: 'extensão de joelho', niveis: [['f133'], ['f134'], []] },
    { nome: 'pressão de pernas', niveis: [['f132'], ['f145', 'f146'], ['f144']] },
    { nome: 'afundo', niveis: [['f148', 'f143'], ['f140', 'f147'], ['f138', 'f141', 'f139', 'f142']] },
  ],
  posteriores: [
    { nome: 'dobradiça de quadril', niveis: [['f162', 'f159'], ['f158', 'f161', 'f163'], ['f160', 'f155', 'f157', 'f149', 'f156']] },
    { nome: 'flexão de joelho deitado', niveis: [['f150'], ['f153'], ['f165']] },
    { nome: 'flexão de joelho sentado', niveis: [['f151'], ['f154', 'f152'], ['f164']] },
  ],
  gluteos: [
    { nome: 'elevação pélvica', niveis: [['f170', 'f173'], ['f169', 'f171', 'f172'], ['f168', 'f174', 'f175']] },
    { nome: 'coice', niveis: [['f177', 'f178'], ['f176'], ['f179']] },
    { nome: 'passada para glúteo', niveis: [['f180', 'f166'], ['f181', 'f182'], ['f167']] },
  ],
  ombros: [
    { nome: 'desenvolvimento', niveis: [['f056', 'f057'], ['f053', 'f055'], ['f051', 'f052', 'f054']] },
    { nome: 'elevação lateral', niveis: [['f061'], ['f060', 'f059'], ['f058']] },
    { nome: 'ombro posterior', niveis: [['f065'], ['f066', 'f067'], ['f064']] },
  ],
  biceps: [
    { nome: 'rosca', niveis: [['f079', 'f082'], ['f072', 'f073', 'f074'], ['f071', 'f081']] },
    { nome: 'rosca complemento', niveis: [['f083', 'f080'], ['f075', 'f076', 'f201'], ['f077', 'f084', 'f078']] },
  ],
  triceps: [
    { nome: 'tríceps na polia', niveis: [['f087', 'f099'], ['f088', 'f092', 'f090'], ['f086', 'f091']] },
    { nome: 'tríceps acima da cabeça', niveis: [['f100', 'f095', 'f093'], ['f094', 'f101'], ['f097', 'f098']] },
  ],
  panturrilha: [
    { nome: 'panturrilha em pé', niveis: [['f183', 'f190'], ['f187'], ['f188']] },
    { nome: 'panturrilha sentado', niveis: [['f184'], ['f185'], ['f186']] },
  ],
  abdomen: [
    { nome: 'flexão de tronco', niveis: [['f112', 'f107'], ['f113', 'f114'], ['f115']] },
    { nome: 'elevação de pernas', niveis: [['f108', 'f111'], ['f110'], ['f109']] },
  ],
  trapezio: [{ nome: 'encolhimento', niveis: [['f048', 'f047'], ['f049', 'f050'], ['f046']] }],
  antebraco: [{ nome: 'punho', niveis: [['f105'], ['f103', 'f104'], ['f102']] }],
  lombar: [{ nome: 'extensão lombar', niveis: [['f125'], ['f124'], ['f126']] }],
  adutores: [{ nome: 'adução', niveis: [['f191', 'f194'], ['f192'], []] }],
  abdutores: [{ nome: 'abdução', niveis: [['f195', 'f200'], ['f196', 'f199'], ['f197']] }],
};
