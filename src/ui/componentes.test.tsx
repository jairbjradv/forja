import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BarraProgresso } from "./BarraProgresso";
import { Botao } from "./Botao";
import { CabecalhoTela } from "./CabecalhoTela";
import { Carregando } from "./Carregando";
import { Cartao } from "./Cartao";
import { DialogoConfirmacao } from "./DialogoConfirmacao";
import { LimiteErro } from "./LimiteErro";
import { Link } from "./Link";
import { MensagemStatus } from "./MensagemStatus";
import { NaoEncontrado } from "./NaoEncontrado";
import { Roteador } from "./Roteador";
import { Stepper } from "./Stepper";
import { iniciais, rotuloDias } from "./rotulos";

afterEach(() => {
  window.location.hash = "";
});

describe("CabecalhoTela", () => {
  it("mostra o título como h1, leva o foco a ele e oferece voltar", () => {
    render(
      <CabecalhoTela
        titulo="Upper A"
        sobretitulo="Treino de hoje"
        subtitulo="Escolha"
        voltarPara="/"
      />,
    );
    const titulo = screen.getByRole("heading", { level: 1, name: "Upper A" });
    expect(titulo).toHaveFocus();
    expect(screen.getByText("Treino de hoje")).toBeInTheDocument();
    expect(screen.getByText("Escolha")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Início" }),
    ).toHaveAttribute("href", "#/");
  });

  it("sem voltarPara não mostra o link", () => {
    render(<CabecalhoTela titulo="Ajustes" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Link", () => {
  it("clique simples navega pelo hash; clique com modificador deixa o navegador agir", async () => {
    const usuario = userEvent.setup();
    render(<Link para="/ajustes">Ajustes</Link>);
    const link = screen.getByRole("link", { name: "Ajustes" });
    expect(link).toHaveAttribute("href", "#/ajustes");
    await usuario.click(link);
    expect(window.location.hash).toBe("#/ajustes");
  });

  it("com ctrl, shift ou botão do meio não intercepta o clique (abrir em nova aba)", () => {
    render(<Link para="/ajustes">Ajustes</Link>);
    const link = screen.getByRole("link", { name: "Ajustes" });
    // fireEvent devolve false quando alguém chamou preventDefault.
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(link, { shiftKey: true })).toBe(true);
    expect(fireEvent.click(link, { button: 1 })).toBe(true);
    expect(fireEvent.click(link)).toBe(false);
  });
});

describe("Botao e Cartao", () => {
  it("Botao é type=button por padrão e aplica a variante", async () => {
    const aoClicar = vi.fn();
    render(
      <Botao variante="primario" bloco onClick={aoClicar}>
        Salvar
      </Botao>,
    );
    const botao = screen.getByRole("button", { name: "Salvar" });
    expect(botao).toHaveAttribute("type", "button");
    expect(botao).toHaveClass("botao", "botao--primario", "botao--bloco");
    await userEvent.click(botao);
    expect(aoClicar).toHaveBeenCalledOnce();
  });

  it("Cartao aplica variante e a etiqueta pedida", () => {
    render(
      <Cartao variante="aviso" como="section" aria-labelledby="t">
        <h2 id="t">Aviso</h2>
      </Cartao>,
    );
    expect(screen.getByRole("region", { name: "Aviso" })).toHaveClass(
      "cartao",
      "cartao--aviso",
    );
  });
});

describe("MensagemStatus", () => {
  it("texto comum vai para a região de status; erro vai para a de alerta", () => {
    const { rerender } = render(<MensagemStatus mensagem="Salvo." />);
    expect(screen.getByRole("status")).toHaveTextContent("Salvo.");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    rerender(<MensagemStatus mensagem="Falhou." erro />);
    expect(screen.getByRole("alert")).toHaveTextContent("Falhou.");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("Carregando, BarraProgresso, NaoEncontrado", () => {
  it("Carregando é um status com texto", () => {
    render(<Carregando />);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando…");
  });

  it("BarraProgresso limita o valor ao máximo e nunca tem máximo zero", () => {
    const { rerender } = render(
      <BarraProgresso valor={9} maximo={6} rotulo="Séries" />,
    );
    const barra = screen.getByRole("progressbar", { name: "Séries" });
    expect(barra).toHaveAttribute("max", "6");
    expect(barra).toHaveAttribute("value", "6");
    rerender(<BarraProgresso valor={0} maximo={0} rotulo="Séries" />);
    expect(screen.getByRole("progressbar", { name: "Séries" })).toHaveAttribute(
      "max",
      "1",
    );
  });

  it("NaoEncontrado explica e leva ao início", () => {
    render(<NaoEncontrado />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Não encontrado" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ir para o início" }),
    ).toHaveAttribute("href", "#/");
  });
});

describe("LimiteErro", () => {
  it("mostra uma mensagem em vez de tela em branco quando algo quebra", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Quebrada(): never {
      throw new Error("boom");
    }
    render(
      <LimiteErro>
        <Quebrada />
      </LimiteErro>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Algo deu errado");
    expect(
      screen.getByRole("link", { name: "Ir para o início" }),
    ).toBeInTheDocument();
  });

  it('"Recarregar" chama a função de recarregar do app', async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const recarregar = vi.fn();
    function Quebrada(): never {
      throw new Error("boom");
    }
    render(
      <LimiteErro recarregar={recarregar}>
        <Quebrada />
      </LimiteErro>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Recarregar" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("recomeça quando a chave muda (ao trocar de tela o app sai do erro)", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Tela({ quebrar }: { readonly quebrar: boolean }) {
      if (quebrar) throw new Error("boom");
      return <p>tela boa</p>;
    }
    const { rerender } = render(
      <LimiteErro key="/a">
        <Tela quebrar />
      </LimiteErro>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    rerender(
      <LimiteErro key="/b">
        <Tela quebrar={false} />
      </LimiteErro>,
    );
    expect(screen.getByText("tela boa")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("não interfere quando está tudo certo", () => {
    render(
      <LimiteErro>
        <p>tudo bem</p>
      </LimiteErro>,
    );
    expect(screen.getByText("tudo bem")).toBeInTheDocument();
  });
});

describe("Stepper", () => {
  function Teste(props: {
    inicial?: number;
    decimal?: boolean;
    minimo?: number;
    maximo?: number;
    passo?: number;
  }) {
    const [valor, setValor] = useState(props.inicial ?? 80);
    return (
      <>
        <Stepper
          rotulo="Peso"
          unidade="kg"
          valor={valor}
          onChange={setValor}
          passo={props.passo ?? 2.5}
          decimal={props.decimal ?? true}
          {...(props.minimo === undefined ? {} : { minimo: props.minimo })}
          {...(props.maximo === undefined ? {} : { maximo: props.maximo })}
        />
        <output aria-label="valor atual">{valor}</output>
      </>
    );
  }

  it("o campo tem rótulo, teclado decimal e mostra vírgula", () => {
    render(<Teste inicial={82.5} />);
    const campo = screen.getByRole("textbox", { name: /^Peso/ });
    expect(campo).toHaveValue("82,5");
    expect(campo).toHaveAttribute("inputmode", "decimal");
  });

  it("+ e − somam o passo sem erro de ponto flutuante", async () => {
    const usuario = userEvent.setup();
    render(<Teste inicial={80} passo={0.1} />);
    await usuario.click(screen.getByRole("button", { name: "Aumentar Peso" }));
    await usuario.click(screen.getByRole("button", { name: "Aumentar Peso" }));
    await usuario.click(screen.getByRole("button", { name: "Aumentar Peso" }));
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("80.3");
    await usuario.click(screen.getByRole("button", { name: "Diminuir Peso" }));
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("80.2");
  });

  it("aceita digitar com vírgula ou ponto e ignora texto inválido", async () => {
    const usuario = userEvent.setup();
    render(<Teste />);
    const campo = screen.getByRole("textbox", { name: /^Peso/ });
    await usuario.clear(campo);
    await usuario.type(campo, "67,5");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("67.5");
    await usuario.clear(campo);
    await usuario.type(campo, "abc");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("67.5");
    await usuario.clear(campo);
    await usuario.type(campo, "12.25");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("12.25");
  });

  it("ao sair do campo com texto inválido volta ao último valor válido", async () => {
    const usuario = userEvent.setup();
    render(<Teste inicial={50} />);
    const campo = screen.getByRole("textbox", { name: /^Peso/ });
    await usuario.clear(campo);
    await usuario.tab();
    expect(campo).toHaveValue("50");
  });

  it("respeita mínimo e máximo: botões ficam aria-disabled e digitar fora do limite não vale", async () => {
    const usuario = userEvent.setup();
    render(
      <Teste inicial={1} minimo={1} maximo={3} passo={1} decimal={false} />,
    );
    expect(
      screen.getByRole("button", { name: "Diminuir Peso" }),
    ).toHaveAttribute("aria-disabled", "true");
    await usuario.click(screen.getByRole("button", { name: "Aumentar Peso" }));
    await usuario.click(screen.getByRole("button", { name: "Aumentar Peso" }));
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("3");
    expect(
      screen.getByRole("button", { name: "Aumentar Peso" }),
    ).toHaveAttribute("aria-disabled", "true");
    const campo = screen.getByRole("textbox", { name: /^Peso/ });
    expect(campo).toHaveAttribute("inputmode", "numeric");
    await usuario.clear(campo);
    await usuario.type(campo, "9");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("3");
  });

  it("o botão apertado até o limite mantém o foco e deixa de somar", async () => {
    const usuario = userEvent.setup();
    render(
      <Teste inicial={2} minimo={1} maximo={3} passo={1} decimal={false} />,
    );
    const mais = screen.getByRole("button", { name: "Aumentar Peso" });
    await usuario.click(mais);
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("3");
    expect(mais).toHaveAttribute("aria-disabled", "true");
    expect(mais).not.toBeDisabled();
    expect(mais).toHaveFocus();
    await usuario.keyboard("{Enter}");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("3");
    expect(mais).toHaveFocus();
    const menos = screen.getByRole("button", { name: "Diminuir Peso" });
    await usuario.click(menos);
    await usuario.click(menos);
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("1");
    expect(menos).toHaveFocus();
    expect(menos).toHaveAttribute("aria-disabled", "true");
  });

  it("sem decimal não aceita vírgula", async () => {
    const usuario = userEvent.setup();
    render(<Teste inicial={10} decimal={false} />);
    const campo = screen.getByRole("textbox", { name: /^Peso/ });
    await usuario.clear(campo);
    await usuario.type(campo, "7,5");
    expect(screen.getByLabelText("valor atual")).toHaveTextContent("7");
  });
});

describe("DialogoConfirmacao", () => {
  function Exemplo({ aoConfirmar = vi.fn() }: { aoConfirmar?: () => void }) {
    const [aberto, setAberto] = useState(false);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setAberto(true);
          }}
        >
          Abrir
        </button>
        {aberto && (
          <DialogoConfirmacao
            titulo="Apagar?"
            rotuloConfirmar="Apagar"
            perigo
            onConfirmar={aoConfirmar}
            onCancelar={() => {
              setAberto(false);
            }}
          >
            <p>Isso não volta.</p>
          </DialogoConfirmacao>
        )}
      </>
    );
  }

  it("abre com o foco em Cancelar, descreve o aviso e devolve o foco ao fechar", async () => {
    const usuario = userEvent.setup();
    render(<Exemplo />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    await usuario.click(abrir);
    const dialogo = screen.getByRole("dialog", { name: "Apagar?" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toHaveAccessibleDescription("Isso não volta.");
    expect(
      within(dialogo).getByRole("button", { name: "Cancelar" }),
    ).toHaveFocus();
    await usuario.click(
      within(dialogo).getByRole("button", { name: "Cancelar" }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(abrir).toHaveFocus();
  });

  it("Esc cancela", async () => {
    const usuario = userEvent.setup();
    render(<Exemplo />);
    await usuario.click(screen.getByRole("button", { name: "Abrir" }));
    await usuario.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Tab fica preso dentro do diálogo, nos dois sentidos", async () => {
    const usuario = userEvent.setup();
    render(<Exemplo />);
    await usuario.click(screen.getByRole("button", { name: "Abrir" }));
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
    const apagar = screen.getByRole("button", { name: "Apagar" });
    await usuario.tab();
    expect(apagar).toHaveFocus();
    await usuario.tab();
    expect(cancelar).toHaveFocus();
    await usuario.tab({ shift: true });
    expect(apagar).toHaveFocus();
  });

  it("confirmar chama a ação", async () => {
    const usuario = userEvent.setup();
    const aoConfirmar = vi.fn();
    render(<Exemplo aoConfirmar={aoConfirmar} />);
    await usuario.click(screen.getByRole("button", { name: "Abrir" }));
    await usuario.click(screen.getByRole("button", { name: "Apagar" }));
    expect(aoConfirmar).toHaveBeenCalledOnce();
  });

  it("ocupado desativa os dois botões", () => {
    render(
      <DialogoConfirmacao
        titulo="T"
        rotuloConfirmar="Ok"
        ocupado
        onConfirmar={vi.fn()}
        onCancelar={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ok" })).toBeDisabled();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
  });
});

describe("rotulos", () => {
  it("rotuloDias ordena a semana de segunda a domingo", () => {
    expect(rotuloDias([4, 1])).toBe("Seg, Qui");
    expect(rotuloDias([0, 6])).toBe("Sáb, Dom");
    expect(rotuloDias([])).toBe("");
  });

  it("iniciais", () => {
    expect(iniciais("Upper A")).toBe("UA");
    expect(iniciais("Pernas")).toBe("PE");
    expect(iniciais("  ")).toBe("");
  });
});

it("aguarda o foco no título mesmo com várias montagens", async () => {
  const { unmount } = render(<CabecalhoTela titulo="A" />);
  unmount();
  render(<CabecalhoTela titulo="B" />);
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: "B" })).toHaveFocus();
  });
});

describe("Roteador", () => {
  it("põe cada tela num envoltório .roteador (mantém o espaçamento e a ação fixa da casca)", async () => {
    window.location.hash = "#/a";
    const rotas = [{ padrao: "/a", elemento: () => <p>tela A</p> }];
    render(<Roteador rotas={rotas} />);
    expect(await screen.findByText("tela A")).toBeInTheDocument();
    expect(screen.getByText("tela A").parentElement).toHaveClass("roteador");
  });

  it('o "não encontrado" também fica dentro do envoltório', () => {
    window.location.hash = "#/nada";
    const { container } = render(<Roteador rotas={[]} />);
    expect(container.firstElementChild).toHaveClass("roteador");
  });
});
