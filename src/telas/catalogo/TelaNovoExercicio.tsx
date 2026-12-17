import { CabecalhoTela, navegar, segmento } from '../../ui';
import { FormularioExercicio } from './FormularioExercicio';
import { irAoTreinoSemExcluido, voltarPara } from './historico';

interface Props {
  /** Treino de onde veio: cadastro marca o exercício nele; edição volta para o exercício dentro dele. */
  readonly treinoId?: string | undefined;
  /** Presente = editar este exercício; ausente = criar. */
  readonly exercicioId?: string | undefined;
}

/**
 * Cadastro de exercício fora da lista (`#/treino/:id/novo`) e edição
 * (`#/treino/:t/exercicio/:e/editar`, vinda da tela do exercício, ou `#/exercicio/:e/editar`, sem treino).
 *
 * Destinos: cadastro volta à lista e, ao salvar, vai ao treino. Edição com treino volta e salva na
 * tela do exercício (um passo atrás no histórico, sem entrada repetida); ao excluir vai ao treino
 * trocando a entrada do exercício excluído (ver `historico.ts`). Sem treino, tudo termina no Início.
 */
export function TelaNovoExercicio({ treinoId, exercicioId }: Props) {
  const editando = exercicioId !== undefined;
  const caminhoTreino = treinoId === undefined ? '/' : `/treino/${segmento(treinoId)}`;
  const caminhoExercicio =
    treinoId === undefined || exercicioId === undefined ? '/' : `${caminhoTreino}/exercicio/${segmento(exercicioId)}`;

  return (
    <>
      <CabecalhoTela
        titulo={editando ? 'Editar exercício' : 'Novo exercício'}
        {...(editando
          ? treinoId === undefined
            ? { voltarPara: '/', voltarRotulo: 'Início' }
            : { voltarPara: caminhoExercicio, voltarRotulo: 'Exercício' }
          : treinoId === undefined
            ? { voltarPara: '/', voltarRotulo: 'Início' }
            : { voltarPara: `${caminhoTreino}/adicionar`, voltarRotulo: 'Lista' })}
        {...(editando ? {} : { subtitulo: 'Não está na lista: preencha nome e músculos.' })}
      />
      <FormularioExercicio
        exercicioId={exercicioId}
        treinoId={treinoId}
        aoSalvar={() => {
          if (editando && treinoId !== undefined) voltarPara(caminhoExercicio);
          else navegar(caminhoTreino, { substituir: true });
        }}
        aoExcluir={() => {
          if (editando && treinoId !== undefined) irAoTreinoSemExcluido(caminhoExercicio, caminhoTreino);
          else navegar(caminhoTreino, { substituir: true });
        }}
      />
    </>
  );
}
