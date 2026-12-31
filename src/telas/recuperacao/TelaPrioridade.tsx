import { useId, useState } from 'react';
import { gravarDoMusculo, listarAtivos } from '../../dados/repositorio';
import { GRUPOS_MUSCULARES, NIVEIS_PRIORIDADE, type NivelPrioridade } from '../../dados/tipos';
import {
  MAX_GRUPOS_EM_FOCO,
  METAS,
  avisarFocoDemais,
  dadosParaNivel,
  prioridadeDe,
  type DadosPrioridade,
} from '../../regras/fadiga';
import {
  CabecalhoTela,
  Carregando,
  Cartao,
  MensagemStatus,
  ROTULO_MUSCULO,
  mensagemDoErro,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { NavRecuperacao } from './NavRecuperacao';
import { ROTULO_NIVEL, faixaDoNivel } from './textos';
import './recuperacao.css';

function Musculo({
  prioridade,
  onMudar,
}: {
  readonly prioridade: DadosPrioridade;
  readonly onMudar: (nivel: NivelPrioridade) => void;
}) {
  const id = useId();
  const { musculo, nivel, meta_semanal, mvr } = prioridade;
  const vezes = METAS[nivel].frequencia;
  return (
    <li className="recuperacao__item">
      <div className="recuperacao__linha">
        <label htmlFor={id} className="recuperacao__subtitulo">
          {ROTULO_MUSCULO[musculo]}
        </label>
        <select
          id={id}
          className="recuperacao__selecao"
          value={nivel}
          aria-describedby={`${id}-meta`}
          onChange={(evento) => {
            onMudar(evento.target.value as NivelPrioridade);
          }}
        >
          {NIVEIS_PRIORIDADE.map((n) => (
            <option key={n} value={n}>
              {ROTULO_NIVEL[n]}
            </option>
          ))}
        </select>
      </div>
      <p id={`${id}-meta`} className="recuperacao__texto">
        Meta: {meta_semanal} séries úteis por semana (faixa {faixaDoNivel(nivel)}), em {vezes}{' '}
        {vezes === 1 ? 'treino ou mais' : 'treinos ou mais'}.
        {mvr !== null && ` Maior volume em que você progrediu: ${String(mvr)}.`}
      </p>
    </li>
  );
}

/** Prioridade de cada músculo: define a meta semanal. */
export function TelaPrioridade() {
  const agora = useAgora();
  const gravar = useGravar();
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });
  const leitura = useLeitura('prioridade', (db) => listarAtivos(db, 'musculo_prioridade'));

  async function mudar(atual: DadosPrioridade, nivel: NivelPrioridade): Promise<void> {
    const nome = ROTULO_MUSCULO[atual.musculo];
    try {
      await gravar((db) => gravarDoMusculo(db, 'musculo_prioridade', dadosParaNivel(atual, nivel), agora()));
      setMensagem({ texto: `${nome} agora é ${ROTULO_NIVEL[nivel]}.`, erro: false });
    } catch (falha) {
      setMensagem({ texto: mensagemDoErro(falha, 'mudar a prioridade'), erro: true });
    }
  }

  return (
    <>
      <CabecalhoTela
        titulo="Prioridade"
        voltarPara="/"
        subtitulo="Foco para os pontos fracos, Manutenção para os fortes."
      />
      <NavRecuperacao atual="/prioridade" />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' && (
        <>
          {avisarFocoDemais(leitura.dados) && (
            <p className="texto-aviso">
              Há mais de {MAX_GRUPOS_EM_FOCO} músculos em Foco. O corpo não recupera tudo ao mesmo tempo: escolha poucos.
            </p>
          )}
          <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
          <Cartao>
            <ul className="recuperacao__lista">
              {GRUPOS_MUSCULARES.map((musculo) => {
                const prioridade = prioridadeDe(musculo, leitura.dados);
                return (
                  <Musculo
                    key={musculo}
                    prioridade={prioridade}
                    onMudar={(nivel) => {
                      void mudar(prioridade, nivel);
                    }}
                  />
                );
              })}
            </ul>
          </Cartao>
        </>
      )}
    </>
  );
}
