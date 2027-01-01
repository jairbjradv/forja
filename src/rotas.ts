import { createElement, lazy } from 'react';
import { TelaAjustes } from './telas/ajustes/TelaAjustes';
import { TelaInicio } from './telas/inicio/TelaInicio';
import { TelaTreino } from './telas/treino/TelaTreino';
import type { Rota } from './ui';

// Telas de outras etapas carregam sob demanda (arquivos separados no build).
const TelaFinalizar = lazy(() => import('./telas/finalizar/TelaFinalizar').then((m) => ({ default: m.TelaFinalizar })));
const TelaExercicio = lazy(() => import('./telas/exercicio/TelaExercicio').then((m) => ({ default: m.TelaExercicio })));
const TelaAdicionar = lazy(() => import('./telas/catalogo/TelaAdicionar').then((m) => ({ default: m.TelaAdicionar })));
const TelaNovoTreino = lazy(() => import('./telas/treino/TelaNovoTreino').then((m) => ({ default: m.TelaNovoTreino })));
const TelaNovoExercicio = lazy(() =>
  import('./telas/catalogo/TelaNovoExercicio').then((m) => ({ default: m.TelaNovoExercicio })),
);

const TelaMontar = lazy(() => import('./telas/montar/TelaMontar').then((m) => ({ default: m.TelaMontar })));
const TelaPlano = lazy(() => import('./telas/treino/TelaPlano').then((m) => ({ default: m.TelaPlano })));
const TelaVolume = lazy(() => import('./telas/volume/TelaVolume').then((m) => ({ default: m.TelaVolume })));
const TelaCargas = lazy(() => import('./telas/evolucao/TelaCargas').then((m) => ({ default: m.TelaCargas })));
const TelaCargaExercicio = lazy(() =>
  import('./telas/evolucao/TelaCargaExercicio').then((m) => ({ default: m.TelaCargaExercicio })),
);
const TelaPeso = lazy(() => import('./telas/evolucao/TelaPeso').then((m) => ({ default: m.TelaPeso })));
const TelaMedidas = lazy(() => import('./telas/evolucao/TelaMedidas').then((m) => ({ default: m.TelaMedidas })));
const TelaMusculos = lazy(() => import('./telas/recuperacao/TelaMusculos').then((m) => ({ default: m.TelaMusculos })));
const TelaPrioridade = lazy(() =>
  import('./telas/recuperacao/TelaPrioridade').then((m) => ({ default: m.TelaPrioridade })),
);

/** Tabela de rotas do app (a primeira que casar vale). `abas`: mostra a barra de abas. */
export const ROTAS: readonly Rota[] = [
  { padrao: '/', abas: true, elemento: () => createElement(TelaInicio) },
  // `/treino/novo` vem antes de `/treino/:treinoId`: a primeira rota que casa vale.
  { padrao: '/treino/novo', elemento: () => createElement(TelaNovoTreino) },
  { padrao: '/treino/:treinoId', abas: true, elemento: ({ treinoId = '' }) => createElement(TelaTreino, { treinoId }) },
  { padrao: '/treino/:treinoId/editar', elemento: ({ treinoId = '' }) => createElement(TelaNovoTreino, { treinoId }) },
  { padrao: '/treino/:treinoId/finalizar', elemento: ({ treinoId = '' }) => createElement(TelaFinalizar, { treinoId }) },
  {
    padrao: '/treino/:treinoId/exercicio/:exercicioId',
    elemento: ({ treinoId = '', exercicioId = '' }) => createElement(TelaExercicio, { treinoId, exercicioId }),
  },
  {
    padrao: '/treino/:treinoId/exercicio/:exercicioId/plano',
    elemento: ({ treinoId = '', exercicioId = '' }) => createElement(TelaPlano, { treinoId, exercicioId }),
  },
  {
    padrao: '/treino/:treinoId/exercicio/:exercicioId/alternativa',
    elemento: ({ treinoId = '', exercicioId = '' }) =>
      createElement(TelaAdicionar, { treinoId, alternativaDe: exercicioId }),
  },
  { padrao: '/treino/:treinoId/adicionar', elemento: ({ treinoId = '' }) => createElement(TelaAdicionar, { treinoId }) },
  { padrao: '/treino/:treinoId/novo', elemento: ({ treinoId = '' }) => createElement(TelaNovoExercicio, { treinoId }) },
  {
    padrao: '/treino/:treinoId/exercicio/:exercicioId/editar',
    elemento: ({ treinoId = '', exercicioId = '' }) => createElement(TelaNovoExercicio, { treinoId, exercicioId }),
  },
  {
    padrao: '/exercicio/:exercicioId/editar',
    elemento: ({ exercicioId = '' }) => createElement(TelaNovoExercicio, { exercicioId }),
  },
  { padrao: '/montar', elemento: () => createElement(TelaMontar) },
  { padrao: '/volume', abas: true, elemento: () => createElement(TelaVolume) },
  { padrao: '/evolucao', abas: true, elemento: () => createElement(TelaCargas) },
  {
    padrao: '/evolucao/exercicio/:exercicioId',
    abas: true,
    elemento: ({ exercicioId = '' }) => createElement(TelaCargaExercicio, { exercicioId }),
  },
  { padrao: '/evolucao/peso', abas: true, elemento: () => createElement(TelaPeso) },
  { padrao: '/evolucao/medidas', abas: true, elemento: () => createElement(TelaMedidas) },
  { padrao: '/musculos', abas: true, elemento: () => createElement(TelaMusculos) },
  { padrao: '/prioridade', abas: true, elemento: () => createElement(TelaPrioridade) },
  { padrao: '/ajustes', abas: true, elemento: () => createElement(TelaAjustes) },
];
