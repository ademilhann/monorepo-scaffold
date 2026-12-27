import { GreetUseCase } from "@shared/domain/usecase/GreetUseCase";
import { HttpGreetingRepository } from "@shared/infra/greeting/HttpGreetingRepository";
import { LocalGreetingRepository } from "@shared/infra/greeting/LocalGreetingRepository";
import { GreetingViewModel } from "@shared/ui/viewmodel/GreetingViewModel";
import { releaseName } from "@domain/release/Release";
import { installedRelease } from "@infra/config/installedRelease";

const apiUrl = process.env.EXPO_PUBLIC_API_URL;

const greetings = apiUrl
  ? new HttpGreetingRepository(apiUrl, (url) => fetch(url))
  : new LocalGreetingRepository();

export const greetingViewModel = new GreetingViewModel(new GreetUseCase(greetings));
export const release = releaseName(installedRelease());
