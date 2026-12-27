import { useViewModel } from "@shared/ui/react/useViewModel";
import type { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";

type Props = { readonly viewModel: GreetingViewModel };

export const AdminApp = ({ viewModel }: Props) => {
  const { title, isLoading } = useViewModel(viewModel);
  return (
    <main aria-busy={isLoading}>
      <h1>{title}</h1>
      <p>MS Admin</p>
    </main>
  );
};
