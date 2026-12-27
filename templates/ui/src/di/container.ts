import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";
import { HttpGreetingRepository } from "@shared/infra/greeting/HttpGreetingRepository";
import { LocalGreetingRepository } from "@shared/infra/greeting/LocalGreetingRepository";
import { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";

const apiUrl = import.meta.env.VITE_API_URL;

const greetings = apiUrl
  ? new HttpGreetingRepository(apiUrl, (url) => fetch(url))
  : new LocalGreetingRepository();

export const greetingViewModel = new GreetingViewModel(new GreetUseCase(greetings));
