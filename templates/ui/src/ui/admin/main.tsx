import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { greetingViewModel } from "@di/container";
import { HomePage } from "@ui/admin/pages/home/HomePage";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no root element");

void greetingViewModel.load();
createRoot(root).render(
  <StrictMode>
    <HomePage viewModel={greetingViewModel} />
  </StrictMode>,
);
