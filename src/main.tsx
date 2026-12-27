import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/anton/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "@fontsource/noto-nastaliq-urdu/arabic-500.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { start } from "./app/start";
import { App } from "./ui/app";
import { Unable } from "./ui/unable";

const root = createRoot(document.getElementById("root")!);
const able =
  "VideoDecoder" in window &&
  "OffscreenCanvas" in window &&
  "Worker" in window &&
  "indexedDB" in window;

if (able) {
  void start();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
} else root.render(<Unable />);
