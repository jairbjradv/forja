import { useState } from 'react';
import { comecarTreino } from '../../sessao/sessao';
import {
  Botao,
  MensagemStatus,
  mensagemDoErro,
  navegar,
  useAgora,
  useGravar,
  type VarianteBotao,
} from '../../ui';

interface Props {
  readonly treinoId: string;
  readonly rotulo?: string;
  readonly variante?: VarianteBotao;
  /** Para onde ir depois de começar (omitido: fica na tela). */
  readonly destino?: string;
  readonly aoComecar?: () => void;
}

/** Abre a sessão direto, sem perguntas (elas vêm ao finalizar). */
export function BotaoComecar({ treinoId, rotulo = 'Começar treino', variante = 'primario', destino, aoComecar }: Props) {
  const agora = useAgora();
  const gravar = useGravar();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function comecar(): Promise<void> {
    setOcupado(true);
    setErro('');
    try {
      await gravar((db) => comecarTreino(db, treinoId, agora()));
      aoComecar?.();
      if (destino !== undefined) navegar(destino);
    } catch (falha) {
      setErro(mensagemDoErro(falha, 'começar o treino'));
    }
    setOcupado(false);
  }

  return (
    <>
      <Botao
        variante={variante}
        bloco
        disabled={ocupado}
        onClick={() => {
          void comecar();
        }}
      >
        {rotulo}
      </Botao>
      {erro !== '' && <MensagemStatus erro mensagem={erro} />}
    </>
  );
}
