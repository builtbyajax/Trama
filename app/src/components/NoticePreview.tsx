import { useEffect, useRef, useState } from "react";
import { ConnectionNotice, type NoticeTone } from "./ConnectionNotice";

const examples: { tone: NoticeTone; label: string; message: string }[] = [
  {
    tone: "info",
    label: "Informação",
    message: "A versão 0.5.0 está disponível.",
  },
  { tone: "progress", label: "Progresso", message: "Instalando atualização…" },
  {
    tone: "warning",
    label: "Atenção",
    message: "Reinicie as sessões dos agentes para reconectar ao Trama.",
  },
  {
    tone: "error",
    label: "Erro",
    message: "Não foi possível instalar a atualização.",
  },
  { tone: "success", label: "Sucesso", message: "O Trama está atualizado." },
];

/** Development-only preview; never calls the updater or the backend. */
export function NoticePreview() {
  const [example, setExample] = useState(
    new URLSearchParams(location.search).has("refreshDemo")
      ? {
          tone: "warning" as const,
          label: "Atualizar",
          message: "Não foi possível carregar o espaço.",
        }
      : examples[2],
  );
  const [refreshing, setRefreshing] = useState(false);
  const [updatePhase, setUpdatePhase] = useState<
    "available" | "preparing" | "ready" | "restarting" | null
  >(null);
  const [generation, setGeneration] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const simulate = () => {
    clearTimeout(timer.current);
    setGeneration((value) => value + 1);
    setExample(examples[0]);
    setUpdatePhase("available");
  };
  const prepare = () => {
    setExample({
      tone: "progress",
      label: "Preparando",
      message: "Preparando atualização…",
    });
    setUpdatePhase("preparing");
    timer.current = setTimeout(() => {
      setExample({
        tone: "success",
        label: "Pronta",
        message: "Atualização pronta.",
      });
      setUpdatePhase("ready");
    }, 3000);
  };
  const restart = () => {
    setExample({
      tone: "progress",
      label: "Reiniciando",
      message: "Reiniciando o Trama…",
    });
    setUpdatePhase("restarting");
    timer.current = setTimeout(() => {
      setExample({
        tone: "success",
        label: "Concluída",
        message: "Atualização concluída.",
      });
      setUpdatePhase(null);
    }, 1800);
  };
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#111113",
        padding: "32px 24px",
        color: "#cbcbd1",
      }}
    >
      <div style={{ display: "flex", justifyContent: "center" }}>
        <ConnectionNotice
          key={generation}
          centered
          tone={example.tone}
          message={example.message}
          action={
            updatePhase === "available"
              ? {
                  label: "Instalar",
                  showLabel: true,
                  onClick: prepare,
                }
              : updatePhase === "ready"
                ? {
                    label: "Reiniciar",
                    showLabel: true,
                    onClick: restart,
                  }
                : undefined
          }
          onRefresh={async () => {
            setRefreshing(true);
            await new Promise<void>((resolve) => {
              timer.current = setTimeout(resolve, 1800);
            });
            setExample({
              tone: "success",
              label: "Atualizado",
              message: "Conexão atualizada.",
            });
            setRefreshing(false);
          }}
        />
      </div>
      <section
        style={{ maxWidth: 650, margin: "200px auto 0", textAlign: "center" }}
      >
        <h1 style={{ fontSize: 22, marginBottom: 12 }}>Avisos compactos</h1>
        <p style={{ color: "#92929d", marginBottom: 24 }}>
          Demonstração visual. Nenhuma atualização é instalada.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {examples.map((item) => (
            <button
              key={item.tone}
              type="button"
              className="button"
              disabled={
                refreshing ||
                updatePhase === "preparing" ||
                updatePhase === "restarting"
              }
              onClick={() => {
                clearTimeout(timer.current);
                setUpdatePhase(null);
                setExample(item);
                setGeneration((value) => value + 1);
              }}
            >
              <span className="button-label">{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="button"
            disabled={
              refreshing ||
              updatePhase === "preparing" ||
              updatePhase === "restarting"
            }
            onClick={() => {
              clearTimeout(timer.current);
              setUpdatePhase(null);
              setExample({
                tone: "warning",
                label: "Atualizar",
                message: "Não foi possível carregar o espaço.",
              });
              setGeneration((value) => value + 1);
            }}
          >
            <span className="button-label">Exemplo de atualizar</span>
          </button>
          <button
            type="button"
            className="button primary"
            disabled={
              refreshing ||
              updatePhase === "preparing" ||
              updatePhase === "restarting"
            }
            onClick={() => {
              simulate();
            }}
          >
            <span className="button-label">Simular atualização</span>
          </button>
        </div>
        <p style={{ color: "#92929d", marginTop: 24, fontSize: 13 }}>
          Em “Simular atualização”, confirme a preparação pelo card e aguarde o
          aviso verde. Você decide quando reiniciar. Nada é instalado e o app
          não é reiniciado de verdade.
        </p>
        <p style={{ color: "#92929d", marginTop: 12, fontSize: 13 }}>
          Em “Exemplo de atualizar”, clique na seta do card: ela gira e a
          conexão muda para verde após uma espera simulada. Nenhum dado real é
          alterado.
        </p>
      </section>
    </main>
  );
}
