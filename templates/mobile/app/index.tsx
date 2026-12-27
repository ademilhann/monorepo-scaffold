import { useEffect } from "react";
import { greetingViewModel, release } from "@di/container";
import { GreetingScreen } from "@ui/features/greeting/GreetingScreen";

export default function Index() {
  useEffect(() => void greetingViewModel.load(), []);
  return <GreetingScreen viewModel={greetingViewModel} release={release} />;
}
