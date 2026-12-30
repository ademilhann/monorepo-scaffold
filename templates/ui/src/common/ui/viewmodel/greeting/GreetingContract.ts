export type GreetingViewState = { readonly title: string; readonly isLoading: boolean };

export interface GreetingActions {
  load(): Promise<void>;
}

export const initialGreetingViewState: GreetingViewState = { title: "…", isLoading: true };
