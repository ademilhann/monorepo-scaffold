import { ReadGreetingUseCase } from "@shared/domain/usecase/public/greeting/ReadGreetingUseCase";
import { GreetingDataStore } from "@shared/infra/datastore/greeting/GreetingDataStore";
import { LocalGreetingDataStore } from "@shared/infra/datastore/greeting/LocalGreetingDataStore";
import { HttpApiClient } from "@shared/infra/rest/HttpApiClient";
import { GreetingViewModel } from "@shared/ui/viewmodel/greeting/GreetingViewModel";
import { releaseName } from "@domain/release/Release";
import { installedRelease } from "@infra/config/installedRelease";

const apiUrl = process.env.EXPO_PUBLIC_API_URL;

const greetings = apiUrl
  ? new GreetingDataStore(new HttpApiClient(apiUrl, (url) => fetch(url)))
  : new LocalGreetingDataStore();

export const greetingViewModel = new GreetingViewModel(new ReadGreetingUseCase(greetings));
export const release = releaseName(installedRelease());
