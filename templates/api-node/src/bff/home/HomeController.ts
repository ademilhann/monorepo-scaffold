import type { Settings } from "../../cs/setting/Settings.ts";
import type { GreetingQueryService } from "../../modules/greeting/domain/service/GreetingQueryService.ts";

export type HomeResponse = { readonly greeting: string; readonly version: string };

export class HomeController {
  readonly #greetings: GreetingQueryService;
  readonly #settings: Settings;

  constructor(greetings: GreetingQueryService, settings: Settings) {
    this.#greetings = greetings;
    this.#settings = settings;
  }

  home = (): HomeResponse => ({ greeting: this.#greetings.greet("").message, version: this.#settings.version });
}
