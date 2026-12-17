import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { criar, excluir, listarAtivos, obter } from "../../dados/repositorio";
import { idTreinoSemente, semearTreinos } from "../../semente/treinos";
import { bancoDeTeste, primeiro } from "../../test/dados";
import { exercicioNoTreino } from "../../test/treinos";
import { SEGUNDA, renderizar } from "../../test/ui";
import { lerIncremento } from "./conversao";
import { TelaNovoExercicio } from "./TelaNovoExercicio";

const UPPER_A = idTreinoSemente(0);
const LOWER_A = idTreinoSemente(1);
const UPPER_B = idTreinoSemente(2);

async function abrirNovo(treinoId: string | undefined = UPPER_A) {
  const banco = await bancoDeTeste(SEGUNDA);
  await semearTreinos(banco, SEGUNDA);
  const tela = await renderizar(<TelaNovoExercicio treinoId={treinoId} />, {
    banco,
  });
  await screen.findByLabelText("Nome");
  return tela;
}

function principal(nome: string): HTMLElement {
  return within(
    screen.getByRole("group", { name: "Músculo principal" }),
  ).getByRole("checkbox", { name: nome });
}

function secundario(nome: string): HTMLElement {
  return within(
    screen.getByRole("group", { name: /Músculo secundário/ }),
  ).getByRole("checkbox", { name: nome });
}

describe("lerIncremento", () => {
  it("aceita vírgula ou ponto entre 0,25 e 50 e recusa o resto", () => {
    expect(lerIncremento("2,5")).toBe(2.5);
    expect(lerIncremento(" 2.5 ")).toBe(2.5);
    expect(lerIncremento("0,25")).toBe(0.25);
    expect(lerIncremento("50")).toBe(50);
    for (const ruim of [
      "",
      "0",
      "0,2",
      "50,1",
      "-2",
      "abc",
      "2,5kg",
      "1e2",
      "2,5,1",
    ]) {
      expect(lerIncremento(ruim), ruim).toBeNull();
    }
  });
});

describe("TelaNovoExercicio: cadastro", () => {
  it("mostra o título, o link para a lista e o treino de origem marcado com 3 séries", async () => {
    await abrirNovo();
    expect(
      screen.getByRole("heading", { level: 1, name: "Novo exercício" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Lista" }),
    ).toHaveAttribute("href", `#/treino/${UPPER_A}/adicionar`);
    expect(screen.getByRole("checkbox", { name: "Upper A" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Lower A" })).not.toBeChecked();
    expect(
      screen.getByRole("textbox", { name: "Séries válidas em Upper A" }),
    ).toHaveValue("3");
    expect(
      screen.queryByRole("textbox", { name: "Séries válidas em Lower A" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Excluir exercício" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Incremento de carga (kg)")).toHaveValue(
      "2,5",
    );
    expect(screen.getByRole("radio", { name: "Máquina" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Alta" })).toBeChecked();
  });

  it("com tudo em branco mostra um erro por campo, ligado ao campo, e põe o foco no primeiro", async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrirNovo();
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );

    const nome = screen.getByLabelText("Nome");
    expect(nome).toHaveFocus();
    expect(nome).toHaveAttribute("aria-invalid", "true");
    const erroNome = screen.getByText("Digite o nome do exercício.");
    expect(nome.getAttribute("aria-describedby")?.split(" ")).toContain(
      erroNome.id,
    );
    const erroMusculo = screen.getByText(
      "Escolha pelo menos um músculo principal.",
    );
    expect(
      screen
        .getByRole("group", { name: "Músculo principal" })
        .getAttribute("aria-describedby")
        ?.split(" "),
    ).toContain(erroMusculo.id);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Há 2 campos para corrigir: Nome, Músculo principal.",
    );
    expect(await listarAtivos(banco, "exercicio")).toHaveLength(0);
  });

  it("põe o foco no músculo quando só ele falta e no incremento quando só ele falha", async () => {
    const usuario = userEvent.setup();
    await abrirNovo();
    await usuario.type(screen.getByLabelText("Nome"), "Hack squat");
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      screen.getByText("Escolha pelo menos um músculo principal."),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Há 1 campo para corrigir: Músculo principal.",
    );
    expect(principal("Peito")).toHaveFocus();

    await usuario.click(principal("Quadríceps"));
    const incremento = screen.getByLabelText("Incremento de carga (kg)");
    await usuario.clear(incremento);
    await usuario.type(incremento, "0");
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      screen.getByText(/Informe um número entre 0,25 e 50/),
    ).toBeInTheDocument();
    expect(incremento).toHaveFocus();
    expect(incremento).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.queryByText("Escolha pelo menos um músculo principal."),
    ).not.toBeInTheDocument();
  });

  it("recusa nome comprido demais e nome com caracteres invisíveis", async () => {
    const usuario = userEvent.setup();
    await abrirNovo();
    const nome = screen.getByLabelText("Nome");
    await usuario.click(principal("Peito"));

    await usuario.click(nome);
    await usuario.paste("x".repeat(81));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      screen.getByText("O nome pode ter até 80 caracteres (este tem 81)."),
    ).toBeInTheDocument();

    fireEvent.change(nome, { target: { value: "Supino​ reto" } });
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      screen.getByText(/O nome tem caracteres que não podem ser usados/),
    ).toBeInTheDocument();
    expect(nome).toHaveFocus();
  });

  it("recusa nome já usado por exercício ativo, sem diferença de maiúsculas ou acento", async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    await exercicioNoTreino(banco, UPPER_A, "Supino Máquina");
    await renderizar(<TelaNovoExercicio treinoId={UPPER_A} />, { banco });
    await usuario.type(
      await screen.findByLabelText("Nome"),
      "  supino MAQUINA ",
    );
    await usuario.click(principal("Peito"));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      await screen.findByText(
        "Já existe um exercício com este nome. Escolha outro nome.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveFocus();
    expect(await listarAtivos(banco, "exercicio")).toHaveLength(1);
  });

  it("aceita o nome de um exercício que foi excluído", async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio } = await exercicioNoTreino(
      banco,
      UPPER_A,
      "Supino Máquina",
    );
    await excluir(banco, "exercicio", exercicio.id, SEGUNDA);
    await renderizar(<TelaNovoExercicio treinoId={UPPER_A} />, { banco });
    await usuario.type(await screen.findByLabelText("Nome"), "Supino Máquina");
    await usuario.click(principal("Peito"));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    await waitFor(async () => {
      expect(await listarAtivos(banco, "exercicio")).toHaveLength(1);
    });
  });

  it("o equipamento sugere estabilidade e incremento, até a pessoa mexer neles", async () => {
    const usuario = userEvent.setup();
    await abrirNovo();
    const incremento = screen.getByLabelText("Incremento de carga (kg)");
    await usuario.click(screen.getByRole("radio", { name: "Halter" }));
    expect(screen.getByRole("radio", { name: "Média" })).toBeChecked();
    expect(incremento).toHaveValue("2");
    await usuario.click(screen.getByRole("radio", { name: "Smith" }));
    expect(screen.getByRole("radio", { name: "Alta" })).toBeChecked();
    expect(incremento).toHaveValue("2,5");
    await usuario.click(screen.getByRole("radio", { name: "Peso do corpo" }));
    expect(screen.getByRole("radio", { name: "Média" })).toBeChecked();

    // Trocou a estabilidade e o incremento à mão: o equipamento não mexe mais neles.
    await usuario.click(screen.getByRole("radio", { name: "Baixa" }));
    await usuario.clear(incremento);
    await usuario.type(incremento, "1,25");
    await usuario.click(screen.getByRole("radio", { name: "Halter" }));
    expect(screen.getByRole("radio", { name: "Baixa" })).toBeChecked();
    expect(incremento).toHaveValue("1,25");
  });

  it("principal e secundário não se repetem", async () => {
    const usuario = userEvent.setup();
    await abrirNovo();
    await usuario.click(secundario("Glúteos"));
    expect(secundario("Glúteos")).toBeChecked();
    await usuario.click(principal("Glúteos"));
    expect(secundario("Glúteos")).not.toBeChecked();
    expect(secundario("Glúteos")).toBeDisabled();
    await usuario.click(principal("Glúteos"));
    expect(secundario("Glúteos")).toBeEnabled();
  });

  it("salva o exercício e entra nos treinos marcados, com as séries de cada um", async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrirNovo();
    await exercicioNoTreino(banco, LOWER_A, "Cadeira extensora", { ordem: 2 });

    await usuario.type(screen.getByLabelText("Nome"), "  Hack squat  ");
    await usuario.click(principal("Quadríceps"));
    await usuario.click(principal("Glúteos"));
    await usuario.click(secundario("Adutores"));
    await usuario.click(screen.getByRole("radio", { name: "Barra" }));
    await usuario.click(
      screen.getByRole("button", {
        name: "Aumentar Séries válidas em Upper A",
      }),
    );
    await usuario.click(screen.getByRole("checkbox", { name: "Lower A" }));
    await usuario.click(
      screen.getByRole("button", {
        name: "Diminuir Séries válidas em Lower A",
      }),
    );
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );

    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    const exercicios = await listarAtivos(banco, "exercicio");
    const criado = exercicios.find((e) => e.nome === "Hack squat");
    expect(criado).toMatchObject({
      catalogo_id: null,
      equipamento: "barra",
      estabilidade: "media",
      incremento_kg: 2.5,
      musculos_principais: ["quadriceps", "gluteos"],
      musculos_secundarios: ["adutores"],
    });
    const ligacoes = (await listarAtivos(banco, "treino_exercicio")).filter(
      (l) => l.exercicio_id === criado?.id,
    );
    expect(
      ligacoes.map((l) => [l.treino_id, l.series_planejadas, l.ordem]).sort(),
    ).toEqual(
      [
        [UPPER_A, 4, 0],
        [LOWER_A, 2, 3],
      ].sort(),
    );
  });

  it("pode salvar sem entrar em nenhum treino", async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrirNovo();
    await usuario.type(screen.getByLabelText("Nome"), "Rosca scott");
    await usuario.click(principal("Bíceps"));
    await usuario.click(screen.getByRole("checkbox", { name: "Upper A" }));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    await waitFor(async () => {
      expect(await listarAtivos(banco, "exercicio")).toHaveLength(1);
    });
    expect(await listarAtivos(banco, "treino_exercicio")).toHaveLength(0);
  });

  it("guarda HTML no nome como texto e mostra como texto", async () => {
    const usuario = userEvent.setup();
    const { banco, container } = await abrirNovo();
    await usuario.type(
      screen.getByLabelText("Nome"),
      "<script>alert(1)</script>",
    );
    await usuario.click(principal("Peito"));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    await waitFor(async () => {
      expect(await listarAtivos(banco, "exercicio")).toHaveLength(1);
    });
    expect(primeiro(await listarAtivos(banco, "exercicio")).nome).toBe(
      "<script>alert(1)</script>",
    );
    expect(container.querySelector("script")).toBeNull();
  });

  it("mostra erro claro quando a gravação falha e repete sem duplicar", async () => {
    const usuario = userEvent.setup();
    const { banco } = await abrirNovo();
    await usuario.type(screen.getByLabelText("Nome"), "Hack squat");
    await usuario.click(principal("Quadríceps"));

    const original = banco.transaction.bind(banco);
    const falha = vi
      .spyOn(banco, "transaction")
      .mockImplementation((tabelas, modo, opcoes) => {
        if (modo === "readwrite")
          throw new DOMException("cheio", "QuotaExceededError");
        return original(tabelas, modo, opcoes);
      });
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    expect(
      await screen.findByText(/Não há espaço livre no aparelho/),
    ).toBeInTheDocument();
    expect(await listarAtivos(banco, "exercicio")).toHaveLength(0);

    falha.mockRestore();
    await usuario.click(
      screen.getByRole("button", { name: "Salvar exercício" }),
    );
    await waitFor(async () => {
      expect(await listarAtivos(banco, "treino_exercicio")).toHaveLength(1);
    });
    expect(await listarAtivos(banco, "exercicio")).toHaveLength(1);
  });
});

describe("TelaNovoExercicio: edição", () => {
  async function abrirEdicao() {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio, ligacaoId } = await exercicioNoTreino(
      banco,
      UPPER_A,
      "Supino máquina",
      { planejadas: 4 },
    );
    const outra = await exercicioNoTreino(banco, LOWER_A, "Cadeira extensora");
    await renderizar(<TelaNovoExercicio exercicioId={exercicio.id} />, {
      banco,
    });
    await screen.findByLabelText("Nome");
    return { banco, exercicio, ligacaoId, outra };
  }

  it("carrega o exercício e as séries de cada treino", async () => {
    const { exercicio } = await abrirEdicao();
    expect(
      screen.getByRole("heading", { level: 1, name: "Editar exercício" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Início" }),
    ).toHaveAttribute("href", "#/");
    expect(screen.getByLabelText("Nome")).toHaveValue("Supino máquina");
    expect(principal("Peito")).toBeChecked();
    expect(screen.getByRole("radio", { name: "Máquina" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Upper A" })).toBeChecked();
    expect(
      screen.getByRole("textbox", { name: "Séries válidas em Upper A" }),
    ).toHaveValue("4");
    expect(screen.getByRole("checkbox", { name: "Lower A" })).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Salvar alterações" }),
    ).toBeInTheDocument();
    expect(exercicio.id).not.toBe("");
  });

  it("salva com o mesmo id, muda séries e treinos; o nome atual não conta como repetido", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio, ligacaoId } = await abrirEdicao();
    // Salvar sem mudar o nome não acusa repetição contra si mesmo.
    await usuario.click(screen.getByRole("radio", { name: "Polia" }));
    await usuario.click(
      screen.getByRole("button", {
        name: "Aumentar Séries válidas em Upper A",
      }),
    );
    await usuario.click(screen.getByRole("checkbox", { name: "Upper B" }));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });

    const salvo = await obter(banco, "exercicio", exercicio.id);
    expect(salvo).toMatchObject({
      nome: "Supino máquina",
      equipamento: "polia",
      excluido: false,
    });
    // Estabilidade e incremento de um exercício existente não mudam sozinhos com o equipamento.
    expect(salvo).toMatchObject({ estabilidade: "alta", incremento_kg: 2.5 });
    expect(
      (await obter(banco, "treino_exercicio", ligacaoId))?.series_planejadas,
    ).toBe(5);
    const ligacoes = (await listarAtivos(banco, "treino_exercicio")).filter(
      (l) => l.exercicio_id === exercicio.id,
    );
    expect(ligacoes.map((l) => l.treino_id).sort()).toEqual(
      [UPPER_A, UPPER_B].sort(),
    );
    expect(await listarAtivos(banco, "exercicio")).toHaveLength(2);
  });

  it("renomear mantém o id (o histórico continua ligado) e tirar de um treino exclui só a ligação", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio, ligacaoId } = await abrirEdicao();
    const nome = screen.getByLabelText("Nome");
    await usuario.clear(nome);
    await usuario.type(nome, "Supino inclinado");
    await usuario.click(screen.getByRole("checkbox", { name: "Upper A" }));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });
    expect((await obter(banco, "exercicio", exercicio.id))?.nome).toBe(
      "Supino inclinado",
    );
    expect((await obter(banco, "treino_exercicio", ligacaoId))?.excluido).toBe(
      true,
    );
  });

  it("não deixa renomear para o nome de outro exercício", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio } = await abrirEdicao();
    const nome = screen.getByLabelText("Nome");
    await usuario.clear(nome);
    await usuario.type(nome, "cadeira EXTENSORA");
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    expect(
      await screen.findByText(
        "Já existe um exercício com este nome. Escolha outro nome.",
      ),
    ).toBeInTheDocument();
    expect((await obter(banco, "exercicio", exercicio.id))?.nome).toBe(
      "Supino máquina",
    );
  });

  it("exclui com confirmação (exclusão lógica, séries antigas ficam)", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio, ligacaoId } = await abrirEdicao();
    await usuario.click(
      screen.getByRole("button", { name: "Excluir exercício" }),
    );
    const dialogo = await screen.findByRole("dialog", {
      name: "Excluir este exercício?",
    });
    expect(
      within(dialogo).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();
    await usuario.click(
      within(dialogo).getByRole("button", { name: "Cancelar" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await obter(banco, "exercicio", exercicio.id))?.excluido).toBe(
      false,
    );

    await usuario.click(
      screen.getByRole("button", { name: "Excluir exercício" }),
    );
    await usuario.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Excluir",
      }),
    );
    await waitFor(async () => {
      expect((await obter(banco, "exercicio", exercicio.id))?.excluido).toBe(
        true,
      );
    });
    expect((await obter(banco, "treino_exercicio", ligacaoId))?.excluido).toBe(
      true,
    );
    expect(await obter(banco, "exercicio", exercicio.id)).toBeDefined();
  });

  it("exercício inexistente ou excluído mostra aviso", async () => {
    await renderizar(<TelaNovoExercicio exercicioId="nao-existe" />);
    expect(
      await screen.findByText(/Este exercício não existe mais/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
  });

  it('um exercício do catálogo com equipamento "Outros" mantém esse equipamento', async () => {
    const usuario = userEvent.setup();
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const exercicio = await criar(
      banco,
      "exercicio",
      {
        catalogo_id: "99",
        nome: "Faixa elástica",
        equipamento: "outros",
        estabilidade: "baixa",
        incremento_kg: 2.5,
        musculos_principais: ["outros"],
        musculos_secundarios: ["ombros"],
      },
      SEGUNDA,
    );
    await renderizar(<TelaNovoExercicio exercicioId={exercicio.id} />, {
      banco,
    });
    expect(await screen.findByRole("radio", { name: "Outros" })).toBeChecked();
    expect(principal("Outros (não conta série)")).toBeChecked();
    expect(secundario("Ombros")).toBeChecked();
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });
    expect(await obter(banco, "exercicio", exercicio.id)).toMatchObject({
      catalogo_id: "99",
      equipamento: "outros",
    });
  });
});

/** Vai para o endereço e espera o app (o navegador) avisar que mudou. */
function irPara(hash: string): Promise<void> {
  return new Promise((resolve) => {
    if (window.location.hash === hash) {
      resolve();
      return;
    }
    window.addEventListener(
      "hashchange",
      () => {
        resolve();
      },
      { once: true },
    );
    window.location.hash = hash;
  });
}

/** Histórico de quem abriu a edição pela tela do exercício: antes, exercício, edição. */
async function abrirPeloExercicio(
  treinoId: string,
  exercicioId: string,
): Promise<void> {
  await irPara("#/fora");
  await irPara("#/antes-do-exercicio");
  await irPara(`#/treino/${treinoId}/exercicio/${exercicioId}`);
  await irPara(`#/treino/${treinoId}/exercicio/${exercicioId}/editar`);
}

describe("TelaNovoExercicio: edição vinda de um treino", () => {
  async function abrirDoTreino(treinoId: string | undefined) {
    const banco = await bancoDeTeste(SEGUNDA);
    await semearTreinos(banco, SEGUNDA);
    const { exercicio, ligacaoId } = await exercicioNoTreino(
      banco,
      UPPER_A,
      "Supino máquina",
      { planejadas: 4 },
    );
    if (treinoId !== undefined)
      await abrirPeloExercicio(treinoId, exercicio.id);
    // O `caminho` é o mesmo do histórico montado: o renderizar não empilha entrada nova.
    await renderizar(
      <TelaNovoExercicio treinoId={treinoId} exercicioId={exercicio.id} />,
      {
        banco,
        ...(treinoId === undefined
          ? {}
          : {
              caminho: `/treino/${treinoId}/exercicio/${exercicio.id}/editar`,
            }),
      },
    );
    await screen.findByLabelText("Nome");
    return { banco, exercicio, ligacaoId };
  }

  it("o link de voltar leva à tela do exercício dentro do treino", async () => {
    const { exercicio } = await abrirDoTreino(UPPER_A);
    expect(
      screen.getByRole("link", { name: "Voltar para Exercício" }),
    ).toHaveAttribute("href", `#/treino/${UPPER_A}/exercicio/${exercicio.id}`);
  });

  it("salvar dá um passo atrás até a tela do exercício, sem entrada repetida no histórico", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio } = await abrirDoTreino(UPPER_A);
    const entradas = window.history.length;
    await usuario.click(screen.getByRole("radio", { name: "Polia" }));
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe(
        `#/treino/${UPPER_A}/exercicio/${exercicio.id}`,
      );
    });
    expect(window.history.length).toBe(entradas);
    expect((await obter(banco, "exercicio", exercicio.id))?.equipamento).toBe(
      "polia",
    );

    // O voltar seguinte sai do exercício (não cai de novo nele).
    await new Promise<void>((resolve) => {
      window.addEventListener(
        "hashchange",
        () => {
          resolve();
        },
        { once: true },
      );
      window.history.back();
    });
    expect(window.location.hash).toBe("#/antes-do-exercicio");
  });

  it("excluir leva ao treino e tira o exercício excluído do histórico (o voltar não retorna a ele)", async () => {
    const usuario = userEvent.setup();
    const { banco, exercicio, ligacaoId } = await abrirDoTreino(UPPER_A);
    await usuario.click(
      screen.getByRole("button", { name: "Excluir exercício" }),
    );
    await usuario.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Excluir",
      }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/treino/${UPPER_A}`);
    });
    expect((await obter(banco, "exercicio", exercicio.id))?.excluido).toBe(
      true,
    );
    expect((await obter(banco, "treino_exercicio", ligacaoId))?.excluido).toBe(
      true,
    );

    await new Promise<void>((resolve) => {
      window.addEventListener(
        "hashchange",
        () => {
          resolve();
        },
        { once: true },
      );
      window.history.back();
    });
    expect(window.location.hash).toBe("#/antes-do-exercicio");
  });

  it("sem treino de origem (rota antiga), salvar termina no Início", async () => {
    const usuario = userEvent.setup();
    await abrirDoTreino(undefined);
    expect(
      screen.getByRole("link", { name: "Voltar para Início" }),
    ).toHaveAttribute("href", "#/");
    await usuario.click(
      screen.getByRole("button", { name: "Salvar alterações" }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });
  });

  it("sem treino de origem (rota antiga), excluir termina no Início", async () => {
    const usuario = userEvent.setup();
    await abrirDoTreino(undefined);
    await usuario.click(
      screen.getByRole("button", { name: "Excluir exercício" }),
    );
    await usuario.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Excluir",
      }),
    );
    await waitFor(() => {
      expect(window.location.hash).toBe("#/");
    });
  });

  it('"Excluir exercício" é o botão de texto em vermelho (perigo), não o neutro', async () => {
    await abrirDoTreino(UPPER_A);
    expect(
      screen.getByRole("button", { name: "Excluir exercício" }),
    ).toHaveClass("botao--texto-perigo");
  });
});
