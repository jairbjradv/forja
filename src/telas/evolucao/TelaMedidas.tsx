import { useEffect, useId, useRef, useState } from 'react';
import type { Medida } from '../../dados/tipos';
import { CabecalhoTela, Carregando, MensagemStatus, useLeitura } from '../../ui';
import { AbasEvolucao } from './AbasEvolucao';
import { MEDIDA, chaveDoTipo, tiposDeMedida, type TipoDeMedida } from './contas';
import { lerMedidas } from './dados';
import { Historico, NovoRegistro } from './Registros';

const SUGESTOES = ['Cintura', 'Quadril', 'Peito', 'Braço direito', 'Braço esquerdo', 'Coxa direita', 'Coxa esquerda', 'Panturrilha'];

function Conteudo({ medidas }: { readonly medidas: readonly Medida[] }) {
  const tipos = tiposDeMedida(medidas);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const idSelecao = useId();
  // Muda quando a pessoa troca de lista (seletor ou registro novo): aí a lista recomeça.
  // Uma correção que muda o tipo não mexe nisto, para o aviso e o foco continuarem.
  const [lista, setLista] = useState(0);
  const [esvaziado, setEsvaziado] = useState<TipoDeMedida | null>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  // Sem escolha (ou se o tipo escolhido ficou sem registros): o primeiro da lista.
  const atual = tipos.find((t) => t.chave === escolhido) ?? tipos[0];
  // Já existe com outra escrita? A sugestão usa a escrita da pessoa.
  const sugestoes = [...new Set([...tipos.map((t) => t.rotulo), ...SUGESTOES.map((s) => tipos.find((t) => t.chave === chaveDoTipo(s))?.rotulo ?? s)])];

  function mostrar(tipo: string | null): void {
    setEsvaziado(null);
    if (tipo !== null) setEscolhido(chaveDoTipo(tipo));
  }

  // O tipo some junto com o último registro (e com o botão que tinha o foco): avisa e leva o foco ao aviso.
  const sumiu = esvaziado !== null && !tipos.some((t) => t.chave === esvaziado.chave);
  useEffect(() => {
    if (sumiu) avisoRef.current?.focus();
  }, [sumiu]);

  return (
    <>
      <NovoRegistro
        grandeza={MEDIDA}
        tipo={{ inicial: '', sugestoes }}
        aoRegistrar={(tipo) => {
          if (tipo !== null && chaveDoTipo(tipo) !== atual?.chave) setLista((n) => n + 1);
          mostrar(tipo);
        }}
      />
      <div ref={avisoRef} tabIndex={-1}>
        <MensagemStatus mensagem={sumiu ? `${esvaziado.rotulo}: último registro excluído.` : ''} />
      </div>
      {atual === undefined ? (
        <p className="texto-suave">Nenhuma medida registrada ainda.</p>
      ) : (
        <>
          <div className="evo-campo">
            <label htmlFor={idSelecao}>Mostrar o histórico de</label>
            <select
              id={idSelecao}
              className="evo-entrada"
              value={atual.chave}
              onChange={(evento) => {
                setEscolhido(evento.currentTarget.value);
                setLista((n) => n + 1);
              }}
            >
              {tipos.map((t) => (
                <option key={t.chave} value={t.chave}>
                  {t.rotulo}
                </option>
              ))}
            </select>
          </div>
          <Historico
            key={lista}
            grandeza={MEDIDA}
            titulo={atual.rotulo}
            registros={medidas
              .filter((m) => chaveDoTipo(m.tipo) === atual.chave)
              .map((m) => ({ id: m.id, data: m.data, valor: m.valor, tipo: m.tipo }))}
            aoCorrigir={mostrar}
            aoEsvaziar={() => {
              setEsvaziado(atual);
            }}
          />
        </>
      )}
    </>
  );
}

/** Evolução · Medidas do corpo, por tipo. */
export function TelaMedidas() {
  const leitura = useLeitura('evolucao-medidas', lerMedidas);
  return (
    <>
      <CabecalhoTela titulo="Medidas" sobretitulo="Evolução" voltarPara="/" voltarRotulo="Início" />
      <AbasEvolucao />
      {leitura.estado === 'carregando' && <Carregando />}
      {leitura.estado === 'erro' && <MensagemStatus erro mensagem={leitura.mensagem} />}
      {leitura.estado === 'pronto' && <Conteudo medidas={leitura.dados} />}
    </>
  );
}
