import { useSyncExternalStore } from "react";
import type { StateFlow } from "@shared/core/concurrency/StateFlow";

type StateOwner<ViewState> = { readonly stateFlow: StateFlow<ViewState> };

export const useViewModel = <ViewState>({ stateFlow }: StateOwner<ViewState>): ViewState =>
  useSyncExternalStore(stateFlow.subscribe, stateFlow.getValue, stateFlow.getValue);
