import { createElement, lazy } from 'react';
import { TelaAjustes } from './telas/ajustes/TelaAjustes';
import { TelaInicio } from './telas/inicio/TelaInicio';
import { TelaTreino } from './telas/treino/TelaTreino';
import type { Rota } from './ui';

// Telas de outras etapas carregam sob demanda (arquivos separados no build).
const TelaCheckin = lazy(() => import('./telas/checkin/TelaCheckin').then((m) => ({ default: m.TelaCheckin })));
const TelaExercicio = lazy(() => import('./telas/exercicio/TelaExercicio').then((m) => ({ default: m.TelaExercicio })));
const TelaAdicionar = lazy(() => import('./telas/catalogo/TelaAdicionar').then((m) => ({ default: m.TelaAdicionar })));
const TelaNovoTreino = lazy(() => import('./telas/treino/TelaNovoTreino').then((m) => ({ default: m.TelaNovoTreino })));
const TelaNovoExercicio = lazy(() =>
  import('./telas/catalogo/TelaNovoExercicio').then((m) => ({ default: m.TelaNovoExercicio })),
);

const TelaPlano = lazy(() => import('./telas/treino/TelaPlano').then((m) => ({ default: m.TelaPlano })));
const TelaVolume = lazy(() => import('./telas/volume/TelaVolume').then((m) => ({ default: m.TelaVolume })));

/** Tabela de rotas do app (a primeira que casar vale). `abas`: mostra a barra de abas. */
export const ROTAS: readonly Rota[] = [
  { padrao: '/', abas: true, elemento: () => createElement(TelaInicio) },
  // `/treino/novo` vem antes de `/treino/:treinoId`: a primeira rota que casa vale.
  { padrao: '/treino/novo', elemento: () => createElement(TelaNovoTreino) },
  { padrao: '/treino/:treinoId', abas: true, elemento: ({ treinoId = '' }) => createElement(TelaTreino, { treinoId }) },
  { padrao: '/treino/:treinoId/editar', elemento: ({ treinoId = '' }) => createElement(TelaNovoTreino, { treinoId }) },
  { padrao: '/treino/:treinoId/checkin', elemento: ({ treinoId = '' }) => createElement(TelaCheckin, { treinoId }) },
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
  { padrao: '/volume', abas: true, elemento: () => createElement(TelaVolume) },
  { padrao: '/ajustes', abas: true, elemento: () => createElement(TelaAjustes) },
];
