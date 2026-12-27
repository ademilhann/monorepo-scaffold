import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { greetingViewModel } from "@di/container";
import { AdminApp } from "@ui/admin/AdminApp";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no root element");

void greetingViewModel.load();
createRoot(root).render(
  <StrictMode>
    <AdminApp viewModel={greetingViewModel} />
  </StrictMode>,
);
