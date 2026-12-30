import { useViewModel } from "@shared/ui/react/concurrency/useViewModel";
import { Welcome } from "@shared/ui/react/web/components/Welcome";
import type { GreetingViewModel } from "@shared/ui/viewmodel/greeting/GreetingViewModel";

type Props = { readonly viewModel: GreetingViewModel };

export const HomePage = ({ viewModel }: Props) => {
  const { title, isLoading } = useViewModel(viewModel);
  return <Welcome title={title} isLoading={isLoading} app="SF Admin" source="src/ui/admin/pages/home/HomePage.tsx" sky="night" />;
};
