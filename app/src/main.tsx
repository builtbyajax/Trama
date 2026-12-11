import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Root } from "./Root";
import { language } from "./lib/i18n";
import "./styles/app.css";

document.documentElement.dataset.platform = navigator.platform.includes("Mac")
  ? "mac"
  : "other";
if ("__TAURI_INTERNALS__" in window) {
  document.documentElement.dataset.shell = "tauri";
  void import("@tauri-apps/api/core").then(({ invoke }) =>
    invoke("set_menu_language", { language }),
  );
}

const root = createRoot(document.getElementById("root")!);
if (
  import.meta.env.DEV &&
  new URLSearchParams(location.search).has("noticePreview")
) {
  void import("./components/NoticePreview").then(({ NoticePreview }) => {
    root.render(
      <StrictMode>
        <NoticePreview />
      </StrictMode>,
    );
  });
} else {
  root.render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
