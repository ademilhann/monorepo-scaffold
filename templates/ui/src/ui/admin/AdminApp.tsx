import { useViewModel } from "@shared/ui/react/useViewModel";
import { Welcome } from "@shared/ui/react/Welcome";
import type { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";

type Props = { readonly viewModel: GreetingViewModel };

export const AdminApp = ({ viewModel }: Props) => {
  const { title, isLoading } = useViewModel(viewModel);
  return <Welcome title={title} isLoading={isLoading} app="MS Admin" source="src/ui/admin/AdminApp.tsx" sky="night" />;
};
