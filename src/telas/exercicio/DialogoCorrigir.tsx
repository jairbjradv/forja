import { useState } from 'react';
import { atualizar } from '../../dados/repositorio';
import type { Exercicio, Serie } from '../../dados/tipos';
import { DialogoConfirmacao, MensagemStatus, OpcoesRadio, Stepper, mensagemDoErro, useAgora, useGravar } from '../../ui';
import { OPCOES_RIR, descreverTipoSerie } from './dados';

interface Props {
  readonly serie: Serie;
  readonly exercicio: Pick<Exercicio, 'nome' | 'incremento_kg'>;
  readonly onFechar: () => void;
  /** Chamado depois de gravar a correção. */
  readonly onCorrigida: (serie: Serie) => void;
}

/** Corrige peso, repetições (e RIR, nas válidas) de uma série já registrada. */
export function DialogoCorrigir({ serie, exercicio, onFechar, onCorrigida }: Props) {
  const agora = useAgora();
  const gravar = useGravar();
  const [peso, setPeso] = useState(serie.peso_kg);
  const [reps, setReps] = useState(serie.reps);
  const [rir, setRir] = useState<number | null>(serie.rir);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function salvar(): Promise<void> {
    if (serie.tipo === 'valida' && rir === null) {
      setErro('Escolha o esforço (RIR) da série válida.');
      return;
    }
    setOcupado(true);
    setErro('');
    try {
      const nova = await gravar((db) =>
        atualizar(db, 'serie', serie.id, { peso_kg: peso, reps, rir: serie.tipo === 'valida' ? rir : null }, agora()),
      );
      onCorrigida(nova);
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'corrigir a série'));
      setOcupado(false);
    }
  }

  return (
    <DialogoConfirmacao
      titulo="Corrigir série"
      rotuloConfirmar="Salvar correção"
      ocupado={ocupado}
      onConfirmar={() => {
        void salvar();
      }}
      onCancelar={onFechar}
    >
      <p>
        {exercicio.nome}: {descreverTipoSerie(serie.tipo).toLocaleLowerCase('pt-BR')}.
      </p>
      <div className="corrigir">
        <Stepper rotulo="Peso" unidade="kg" decimal passo={exercicio.incremento_kg} maximo={1000} valor={peso} onChange={setPeso} />
        <Stepper rotulo="Repetições" passo={1} minimo={1} maximo={500} valor={reps} onChange={setReps} />
        {serie.tipo === 'valida' && (
          <OpcoesRadio legenda="Esforço (RIR)" opcoes={OPCOES_RIR} valor={rir} onChange={setRir} />
        )}
      </div>
      <MensagemStatus mensagem={erro} erro />
    </DialogoConfirmacao>
  );
}
