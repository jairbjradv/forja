import { useId, useState } from 'react';
import { SecaoBackup } from '../../backup/SecaoBackup';
import { DESCANSO_MAX_S, DESCANSO_MIN_S, gravarDescansoS } from '../../dados/estadoLocal';
import { atualizarConfig } from '../../dados/repositorio';
import {
  Botao,
  CabecalhoTela,
  Carregando,
  Cartao,
  MensagemStatus,
  Stepper,
  mensagemDoErro,
  useAgora,
  useGravar,
  useLeitura,
} from '../../ui';
import { situacaoDoBackup } from '../inicio/dados';
import { lerAjustes, type DadosAjustes } from './dados';
import { Sobre } from './Sobre';

const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const formatoNumero = new Intl.NumberFormat('pt-BR');

function textoUltimoBackup(dados: DadosAjustes): { texto: string; atrasado: boolean } {
  const backup = situacaoDoBackup(dados.ultimoBackupEm, dados.lembreteDias, dados.agora);
  if (dados.ultimoBackupEm === null || backup.dias === null) return { texto: 'nunca', atrasado: true };
  const quando = backup.dias === 0 ? 'hoje' : `há ${String(backup.dias)} ${backup.dias === 1 ? 'dia' : 'dias'}`;
  return {
    texto: `${formatoData.format(new Date(dados.ultimoBackupEm))} (${quando})`,
    atrasado: backup.atrasado,
  };
}

/** Lembrete de backup (antes ficava no Início): aparece no topo dos Ajustes enquanto o backup está atrasado. */
function AvisoBackup({ dados }: { readonly dados: DadosAjustes }) {
  const backup = situacaoDoBackup(dados.ultimoBackupEm, dados.lembreteDias, dados.agora);
  if (!backup.atrasado) return null;
  const texto =
    backup.dias === null
      ? 'Você ainda não fez backup. Se o celular for perdido, os treinos se perdem junto.'
      : `Faz ${String(backup.dias)} ${backup.dias === 1 ? 'dia' : 'dias'} sem backup. Se o celular for perdido, os treinos desde então se perdem junto.`;
  return (
    <Cartao variante="aviso" como="section" aria-label="Lembrete de backup">
      <p className="cartao__texto">{texto}</p>
    </Cartao>
  );
}

function DadosDoAparelho({ dados }: { readonly dados: DadosAjustes }) {
  const idTitulo = useId();
  const ultimo = textoUltimoBackup(dados);
  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Dados salvos neste celular
      </h2>
      <p className="cartao__texto">Funciona sem internet e sem conta.</p>
      <dl className="dados-lista">
        <div className="dados-lista__linha">
          <dt>Sessões</dt>
          <dd>{formatoNumero.format(dados.sessoes)}</dd>
        </div>
        <div className="dados-lista__linha">
          <dt>Séries registradas</dt>
          <dd>{formatoNumero.format(dados.series)}</dd>
        </div>
        <div className="dados-lista__linha">
          <dt>Último backup</dt>
          <dd className={ultimo.atrasado ? 'texto-aviso' : undefined}>
            {ultimo.texto}
            {ultimo.atrasado && ' · atrasado'}
          </dd>
        </div>
      </dl>
    </Cartao>
  );
}

function Preferencias({ dados }: { readonly dados: DadosAjustes }) {
  const idTitulo = useId();
  const agora = useAgora();
  const gravar = useGravar();
  const [lembrete, setLembrete] = useState<number | null>(null);
  const [descanso, setDescanso] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState({ texto: '', erro: false });

  const lembreteAtual = lembrete ?? dados.lembreteDias;
  const descansoAtual = descanso ?? dados.descansoS;
  const alterado = lembreteAtual !== dados.lembreteDias || descansoAtual !== dados.descansoS;

  async function salvar(): Promise<void> {
    setOcupado(true);
    try {
      await gravar(async (db) => {
        if (lembreteAtual !== dados.lembreteDias) await atualizarConfig(db, { lembrete_dias: lembreteAtual }, agora());
        if (descansoAtual !== dados.descansoS) await gravarDescansoS(db, descansoAtual);
      });
      setMensagem({ texto: 'Preferências salvas.', erro: false });
    } catch (erro) {
      setMensagem({ texto: mensagemDoErro(erro, 'salvar as preferências'), erro: true });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Cartao como="section" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="cartao__titulo">
        Preferências
      </h2>
      <div className="pilha">
        <Stepper
          rotulo="Lembrar do backup a cada"
          unidade="dias"
          valor={lembreteAtual}
          onChange={setLembrete}
          passo={1}
          minimo={1}
          maximo={365}
        />
        <Stepper
          rotulo="Descanso entre séries"
          unidade="segundos"
          valor={descansoAtual}
          onChange={setDescanso}
          passo={15}
          minimo={DESCANSO_MIN_S}
          maximo={DESCANSO_MAX_S}
        />
        <Botao
          variante="primario"
          bloco
          disabled={!alterado || ocupado}
          onClick={() => {
            void salvar();
          }}
        >
          Salvar preferências
        </Botao>
        <MensagemStatus mensagem={mensagem.texto} erro={mensagem.erro} />
      </div>
    </Cartao>
  );
}

/** Ajustes · Backup · Sobre. */
export function TelaAjustes() {
  const agora = useAgora();
  const gravar = useGravar();
  const leitura = useLeitura('ajustes', (db) => lerAjustes(db, agora()));

  return (
    <>
      <CabecalhoTela titulo="Ajustes" />
      <div className="pilha">
        {leitura.estado === 'carregando' && <Carregando />}
        {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
        {leitura.estado === 'pronto' && <AvisoBackup dados={leitura.dados} />}
        {leitura.estado === 'pronto' && <DadosDoAparelho dados={leitura.dados} />}
        {/* `gravar` avisa as telas depois de cada ação do backup (o "último backup" atualiza). */}
        <SecaoBackup usar={gravar} />
        {leitura.estado === 'pronto' && <Preferencias dados={leitura.dados} />}
        <Sobre />
      </div>
    </>
  );
}
