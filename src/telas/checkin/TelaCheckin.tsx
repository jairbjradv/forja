import { useEffect, useState } from 'react';
import { iniciarSessao } from '../../sessao/sessao';
import type { Nota } from '../../dados/tipos';
import {
  TEXTO_MANTER,
  TEXTO_REDUZIR,
  deveOferecerReducao,
  escolhaParaReduzir5,
  type EscolhaEnergia,
} from '../../regras';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  MensagemStatus,
  OpcoesRadio,
  type Opcao,
  mensagemDoErro,
  navegar,
  segmento,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { lerCheckin } from './dados';
import './checkin.css';

const NOTAS: readonly Opcao<Nota>[] = [
  { valor: 1, rotulo: '1' },
  { valor: 2, rotulo: '2' },
  { valor: 3, rotulo: '3' },
  { valor: 4, rotulo: '4' },
  { valor: 5, rotulo: '5' },
];

const ESCOLHAS: readonly Opcao<EscolhaEnergia>[] = [
  { valor: 'reduzir', rotulo: TEXTO_REDUZIR },
  { valor: 'manter', rotulo: TEXTO_MANTER },
];

function FormularioCheckin({ treinoId }: { readonly treinoId: string }) {
  const agora = useAgora();
  const gravar = useGravar();
  const [energia, setEnergia] = useState<Nota | null>(null);
  const [escolha, setEscolha] = useState<EscolhaEnergia | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const perguntaReducao = deveOferecerReducao(energia);
  const pronto = energia !== null && (!perguntaReducao || escolha !== null);

  async function comecar(dados: { energia: Nota | null; reduzir_5: boolean; pulou_checkin: boolean }): Promise<void> {
    setOcupado(true);
    setErro('');
    try {
      await gravar((db) => iniciarSessao(db, { treinoId, ...dados }, agora()));
      navegar(`/treino/${segmento(treinoId)}`, { substituir: true });
    } catch (falha) {
      // A escolha continua na tela: a pessoa só toca de novo.
      setErro(mensagemDoErro(falha, 'começar o treino'));
      setOcupado(false);
    }
  }

  return (
    <div className="checkin">
      <Cartao>
        <OpcoesRadio
          legenda="Energia"
          dica="1 = muito baixa, 5 = muito alta"
          opcoes={NOTAS}
          valor={energia}
          onChange={(nota) => {
            setEnergia(nota);
            if (!deveOferecerReducao(nota)) setEscolha(null);
          }}
        />
      </Cartao>

      {perguntaReducao && (
        <Cartao variante="aviso">
          <p className="checkin__aviso">Energia baixa hoje. Reduzir a carga das séries válidas em 5%?</p>
          <OpcoesRadio legenda="Reduzir 5% ou manter" opcoes={ESCOLHAS} valor={escolha} onChange={setEscolha} />
        </Cartao>
      )}

      <MensagemStatus mensagem={erro} erro />

      <div className="checkin__acoes">
        <Botao
          variante="primario"
          bloco
          disabled={!pronto || ocupado}
          onClick={() => {
            if (energia === null) return;
            void comecar({
              energia,
              reduzir_5: escolhaParaReduzir5(energia, escolha ?? 'manter'),
              pulou_checkin: false,
            });
          }}
        >
          Começar treino
        </Botao>
        {/* Pular e "começar sem responder" são a mesma coisa nesta fase (só há a energia). */}
        <Botao
          variante="texto"
          bloco
          disabled={ocupado}
          onClick={() => {
            void comecar({ energia: null, reduzir_5: false, pulou_checkin: true });
          }}
        >
          Pular por hoje
        </Botao>
      </div>
    </div>
  );
}

/** Check-in antes do treino: só a energia (1 a 5) e, se baixa, "Reduzir 5% ou Manter". */
export function TelaCheckin({ treinoId }: { readonly treinoId: string }) {
  const agora = useAgora();
  const leitura = useLeitura(`checkin:${treinoId}`, (db) => lerCheckin(db, treinoId, agora()));
  const dados = leitura.estado === 'pronto' ? leitura.dados : null;
  const temSessao = dados !== null && dados.sessao !== null;

  // Treino já em andamento: não pergunta de novo, vai direto para ele.
  useEffect(() => {
    if (temSessao) navegar(`/treino/${segmento(treinoId)}`, { substituir: true });
  }, [temSessao, treinoId]);

  const treino = dados?.treino ?? null;
  return (
    <>
      <CabecalhoTela
        titulo={dados !== null && treino === null ? 'Treino não encontrado' : 'Como você está hoje?'}
        voltarPara={`/treino/${segmento(treinoId)}`}
        voltarRotulo="Treino"
        {...(treino === null ? {} : { sobretitulo: `Treino de hoje · ${treino.nome}` })}
        {...(treino === null ? {} : { subtitulo: 'Responda a energia ou pule por hoje. Pular começa o treino sem registrar como você está.' })}
      />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {dados !== null && treino === null && (
        <p className="texto-suave">Este treino não existe mais. Volte ao início e escolha outro.</p>
      )}
      {dados !== null && treino !== null && !temSessao && <FormularioCheckin treinoId={treinoId} />}
    </>
  );
}
