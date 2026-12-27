import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { greetingViewModel } from "@di/container";
import { WebApp } from "@ui/web/WebApp";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no root element");

void greetingViewModel.load();
createRoot(root).render(
  <StrictMode>
    <WebApp viewModel={greetingViewModel} />
  </StrictMode>,
);
