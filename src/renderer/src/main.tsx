import { createRoot } from "react-dom/client";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/mantine/style.css";
import "./styles/app.css";
import "./styles/theme.css";
import "./styles/editor.css";
import "./styles/boards.css";
import "./styles/image-editor.css";
import "./styles/features.css";
import "./styles/polish.css";
import "./styles/ember-ui.css";
import "./styles/flat.css";
import { App } from "./App";
import { StoreProvider } from "./store";
import { QuickCapture } from "./components/QuickCapture";
import { startLiquidGlass } from "./lib/liquid";

startLiquidGlass();

createRoot(document.getElementById("root")!).render(
  location.hash === "#capture" ? (
    <QuickCapture />
  ) : (
    <StoreProvider>
      <App />
    </StoreProvider>
  ),
);
