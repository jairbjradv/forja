import { CabecalhoTela, navegar, segmento } from '../../ui';
import { FormularioTreino } from './FormularioTreino';

/**
 * Criar treino (`#/treino/novo`) e editar nome e dias (`#/treino/:id/editar`).
 * Criar leva ao treino novo, para já adicionar exercícios; editar volta ao treino; excluir vai ao Início.
 */
export function TelaNovoTreino({ treinoId }: { readonly treinoId?: string | undefined }) {
  const editando = treinoId !== undefined;
  return (
    <>
      <CabecalhoTela
        titulo={editando ? 'Editar treino' : 'Novo treino'}
        voltarPara={editando ? `/treino/${segmento(treinoId)}` : '/'}
        voltarRotulo={editando ? 'Treino' : 'Início'}
        {...(editando ? {} : { subtitulo: 'Monte a sua divisão: A, B, C, Upper, Lower, o que fizer sentido.' })}
      />
      <FormularioTreino
        treinoId={treinoId}
        aoSalvar={(id) => {
          navegar(`/treino/${segmento(id)}`, { substituir: true });
        }}
        aoExcluir={() => {
          navegar('/', { substituir: true });
        }}
      />
    </>
  );
}
