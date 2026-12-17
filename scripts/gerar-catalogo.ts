// Gera src/catalogo/catalogo.json e src/catalogo/instrucoes.json a partir da pasta
// `catalogue` da fonte (fora do repositório).
// Uso: `npm run catalogo -- <pasta catalogue>` (padrão: ../referencia-opengym/catalogue).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { converterCatalogo } from '../src/catalogo/converter.ts';

const pasta = resolve(process.argv[2] ?? '../referencia-opengym/catalogue');
const saida = fileURLToPath(new URL('../src/catalogo/', import.meta.url));

/** Lê um JSON; qualquer falha (arquivo ausente, ilegível ou JSON inválido) vira erro com o nome. */
function lerJson(caminho: string, nome: string): unknown {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8')) as unknown;
  } catch (erro) {
    const motivo = erro instanceof SyntaxError ? 'JSON inválido' : 'não foi possível ler';
    throw new Error(`${nome}: ${motivo}`, { cause: erro });
  }
}

function lerExercicios(): Map<string, unknown> {
  const pastaExercicios = join(pasta, 'exercises');
  let nomes: string[];
  try {
    nomes = readdirSync(pastaExercicios).filter((a) => a.endsWith('.json'));
  } catch (erro) {
    throw new Error(`pasta de exercícios inexistente ou ilegível: ${pastaExercicios}`, { cause: erro });
  }
  const arquivos = new Map<string, unknown>();
  for (const nome of nomes) arquivos.set(basename(nome, '.json'), lerJson(join(pastaExercicios, nome), `exercises/${nome}`));
  return arquivos;
}

try {
  const arquivos = lerExercicios();
  const traducoes = lerJson(join(pasta, 'i18n', 'pt-BR.json'), 'i18n/pt-BR.json');
  const { catalogo, instrucoes } = converterCatalogo(arquivos, traducoes);

  mkdirSync(saida, { recursive: true });
  writeFileSync(join(saida, 'catalogo.json'), `${JSON.stringify(catalogo)}\n`);
  writeFileSync(join(saida, 'instrucoes.json'), `${JSON.stringify(instrucoes)}\n`);
  console.log(`catalogo ok: ${String(catalogo.length)} exercícios de ${String(arquivos.size)} arquivos.`);
} catch (erro) {
  console.error(`catalogo FALHOU: ${erro instanceof Error ? erro.message : String(erro)}`);
  process.exit(1);
}
