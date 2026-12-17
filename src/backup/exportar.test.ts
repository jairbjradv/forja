import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { AGORA, amostra, bancoDeTeste, id, primeiro } from '../test/dados';
import { aguardar, emTransacao } from '../dados/banco';
import { ErroValidacao } from '../dados/esquema';
import { atualizar, atualizarConfig, lerConfig } from '../dados/repositorio';
import { FORMATO_BACKUP, MAX_REGISTROS, TAMANHO_MAXIMO_BYTES, VERSAO_BACKUP } from './formato';
import { substituirTudo } from './importar';
import {
  REVOGAR_URL_APOS_MS,
  entregarArquivo,
  montarBackup,
  nomeArquivo,
  podeCompartilhar,
  prepararBackup,
  registrarBackup,
} from './exportar';
import { analisarBackup } from './validar';

/** Instala (ou remove, com undefined) uma propriedade no navigator do jsdom. */
function definirNavigator(nome: 'share' | 'canShare', valor: unknown): void {
  if (valor === undefined) Reflect.deleteProperty(navigator, nome);
  else Object.defineProperty(navigator, nome, { value: valor, configurable: true });
}

function erro(nome: string): Error {
  const e = new Error(nome);
  e.name = nome;
  return e;
}

let criarUrl: ReturnType<typeof vi.fn<(b: Blob) => string>>;
let revogarUrl: ReturnType<typeof vi.fn<(u: string) => void>>;
let clicar: MockInstance<(this: HTMLAnchorElement) => void>;

beforeEach(() => {
  criarUrl = vi.fn(() => 'blob:forja/1');
  revogarUrl = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { value: criarUrl, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revogarUrl, configurable: true });
  clicar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(() => {
  definirNavigator('share', undefined);
  definirNavigator('canShare', undefined);
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
  vi.useRealTimers();
});

const obterTreino = (db: IDBDatabase) =>
  emTransacao(db, 'treino', 'readonly', (tx) => aguardar(tx.objectStore('treino').get(id(3)) as IDBRequest<unknown>));
const arquivo = () => new File(['{}'], 'gym-backup-2026-12-12.json', { type: 'application/json' });
const comAmostra = async () => {
  const db = await bancoDeTeste();
  await substituirTudo(db, { versao_original: 1, exportado_em: AGORA.toISOString(), tabelas: amostra() }, AGORA);
  return db;
};

describe('nomeArquivo (fuso fixo dos testes: America/Sao_Paulo)', () => {
  it('o fuso dos testes está mesmo fixo em UTC−3', () => {
    expect(new Date('2026-12-12T12:00:00.000Z').getTimezoneOffset()).toBe(180);
  });

  it('usa a data local do aparelho, não a UTC', () => {
    // 31/12 às 22:00 em São Paulo = 01/01 01:00 UTC: o arquivo é do dia 31.
    expect(nomeArquivo(new Date('2027-01-01T01:00:00.000Z'))).toBe('gym-backup-2026-12-31.json');
    expect(nomeArquivo(new Date('2027-01-01T03:00:00.000Z'))).toBe('gym-backup-2027-01-01.json');
    expect(nomeArquivo(new Date(2026, 0, 5, 23, 59))).toBe('gym-backup-2026-01-05.json');
  });
});

describe('montarBackup e prepararBackup', () => {
  it('traz marcador, versão, data e todas as tabelas, inclusive excluídos', async () => {
    const db = await comAmostra();
    const backup = await montarBackup(db, AGORA);
    expect(backup).toMatchObject({ formato: FORMATO_BACKUP, versao: VERSAO_BACKUP, exportado_em: AGORA.toISOString() });
    expect(backup.tabelas.serie).toEqual(amostra().serie);
    expect(backup.tabelas.config).toHaveLength(1);
    db.close();
  });

  it('prepara um arquivo JSON que o importador aceita', async () => {
    const db = await comAmostra();
    const { arquivo: f, exportado_em } = await prepararBackup(db, AGORA);
    expect(exportado_em).toBe(AGORA.toISOString());
    expect(f.name).toBe(nomeArquivo(AGORA));
    expect(f.type).toBe('application/json');
    expect(analisarBackup(await f.text(), AGORA).tabelas.serie).toEqual(amostra().serie);
    db.close();
  });

  it('recusa exportar o que o importador recusaria: registros demais', async () => {
    const db = await bancoDeTeste();
    const config = primeiro(amostra().config);
    await emTransacao(db, 'config', 'readwrite', (tx) => aguardar(tx.objectStore('config').put({ ...config, id: id(77) })));
    await expect(prepararBackup(db, AGORA)).rejects.toThrow(
      `O backup gerado não passou na conferência (tabelas.config: registros demais (máximo ${String(MAX_REGISTROS.config)})). Nada foi exportado.`,
    );
    db.close();
  });

  it('recusa exportar o que o importador recusaria: referência quebrada gravada por fora', async () => {
    const db = await comAmostra();
    const serie = { ...primeiro(amostra().serie), id: id(78), sessao_id: id(99) };
    await emTransacao(db, 'serie', 'readwrite', (tx) => aguardar(tx.objectStore('serie').put(serie)));
    await expect(prepararBackup(db, AGORA)).rejects.toThrow(/não passou na conferência.*inexistente em sessao/);
    db.close();
  });

  it('recusa exportar o que o importador recusaria: arquivo grande demais', async () => {
    const db = await bancoDeTeste();
    vi.spyOn(Blob.prototype, 'size', 'get').mockReturnValue(TAMANHO_MAXIMO_BYTES + 1);
    await expect(prepararBackup(db, AGORA)).rejects.toThrow(ErroValidacao);
    await expect(prepararBackup(db, AGORA)).rejects.toThrow(/grande demais \(48,0 MB; máximo 48,0 MB\)/);
    db.close();
  });

  it('relógio adiantado e depois corrigido: instantes no futuro viram a hora da exportação', async () => {
    const db = await comAmostra();
    // Gravado com o relógio adiantado (AGORA); depois o relógio volta 3 dias (a hora certa).
    await atualizar(db, 'treino', id(3), { nome: 'Editado' }, AGORA);
    await atualizar(db, 'sessao', id(5), { inicio: '2026-12-12T11:00:00.000Z', fim: AGORA.toISOString() }, AGORA);
    await atualizarConfig(db, { lembrete_dias: 3 }, AGORA);
    const horaCerta = new Date(AGORA.getTime() - 3 * 24 * 3_600_000);
    const certa = horaCerta.toISOString();
    const { arquivo: f, exportado_em } = await prepararBackup(db, horaCerta);
    expect(exportado_em).toBe(certa);
    // Um aparelho com o relógio certo importa o arquivo.
    const { tabelas } = analisarBackup(await f.text(), horaCerta);
    expect(tabelas.treino).toEqual([expect.objectContaining({ nome: 'Editado', atualizado_em: certa })]);
    expect(tabelas.sessao).toEqual([expect.objectContaining({ inicio: certa, fim: certa, atualizado_em: certa })]);
    expect(tabelas.config).toEqual([expect.objectContaining({ lembrete_dias: 3, lembrete_atualizado_em: certa })]);
    // O que já estava no passado não muda.
    expect(tabelas.exercicio).toEqual(amostra().exercicio);
    // O banco não é alterado pela exportação, e continua editável.
    expect(await obterTreino(db)).toMatchObject({ atualizado_em: AGORA.toISOString() });
    await registrarBackup(db, exportado_em, horaCerta);
    expect((await lerConfig(db)).ultimo_backup_em).toBe(certa);
    db.close();
  });

  it('registrarBackup grava ultimo_backup_em com a data dos dados', async () => {
    const db = await bancoDeTeste();
    await registrarBackup(db, '2026-12-12T11:00:00.000Z', AGORA);
    expect((await lerConfig(db)).ultimo_backup_em).toBe('2026-12-12T11:00:00.000Z');
    db.close();
  });
});

describe('entregarArquivo', () => {
  it('chama navigator.share na hora, sem esperar nada antes (ativação do toque)', async () => {
    const share = vi.fn(() => Promise.resolve());
    const canShare = vi.fn(() => true);
    definirNavigator('share', share);
    definirNavigator('canShare', canShare);
    const f = arquivo();
    const entrega = entregarArquivo(f);
    // Ainda no mesmo "tique" do clique: o share já foi chamado.
    expect(share).toHaveBeenCalledWith({ files: [f], title: f.name });
    expect(await entrega).toBe('compartilhado');
    expect(canShare).toHaveBeenCalledWith({ files: [f], title: f.name });
    expect(clicar).not.toHaveBeenCalled();
  });

  it('cancelar o menu (AbortError) não é erro e não baixa', async () => {
    definirNavigator('share', vi.fn(() => Promise.reject(erro('AbortError'))));
    definirNavigator('canShare', () => true);
    expect(await entregarArquivo(arquivo())).toBe('cancelado');
    expect(clicar).not.toHaveBeenCalled();
  });

  it('share recusado por outro motivo cai no download', async () => {
    definirNavigator('share', vi.fn(() => Promise.reject(erro('NotAllowedError'))));
    definirNavigator('canShare', () => true);
    expect(await entregarArquivo(arquivo())).toBe('baixado');
    expect(clicar).toHaveBeenCalledOnce();
  });

  it('sem suporte a arquivos (canShare false) baixa', async () => {
    const share = vi.fn();
    definirNavigator('share', share);
    definirNavigator('canShare', () => false);
    expect(podeCompartilhar(arquivo())).toBe(false);
    expect(await entregarArquivo(arquivo())).toBe('baixado');
    expect(share).not.toHaveBeenCalled();
  });

  it('sem Web Share: download por blob URL, revogada depois', async () => {
    vi.useFakeTimers();
    const f = arquivo();
    expect(podeCompartilhar(f)).toBe(false);
    let noDocumento = false;
    clicar.mockImplementation(function (this: HTMLAnchorElement) {
      noDocumento = document.body.contains(this);
    });
    expect(await entregarArquivo(f)).toBe('baixado');
    const link = clicar.mock.contexts[0];
    expect(noDocumento).toBe(true);
    expect(criarUrl).toHaveBeenCalledWith(f);
    expect(link?.download).toBe(f.name);
    expect(link?.getAttribute('href')).toBe('blob:forja/1');
    expect(document.body.contains(link ?? null)).toBe(false);
    expect(revogarUrl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REVOGAR_URL_APOS_MS);
    expect(revogarUrl).toHaveBeenCalledWith('blob:forja/1');
  });
});
