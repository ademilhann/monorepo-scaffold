import { useSyncExternalStore } from "react";
import type { ViewModel } from "@shared/core/mvvm/ViewModel";

export const useViewModel = <State>(viewModel: ViewModel<State>): State =>
  useSyncExternalStore(viewModel.subscribe, viewModel.getState, viewModel.getState);
