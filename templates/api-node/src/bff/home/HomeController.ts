import type { Settings } from "../../cs/setting/Settings.ts";
import type { GreetingService } from "../../modules/greeting/domain/Greeting.ts";

export type HomeResponse = { readonly greeting: string; readonly version: string };

export class HomeController {
  readonly #greetings: GreetingService;
  readonly #settings: Settings;

  constructor(greetings: GreetingService, settings: Settings) {
    this.#greetings = greetings;
    this.#settings = settings;
  }

  home = (): HomeResponse => ({ greeting: this.#greetings.greet("").message, version: this.#settings.version });
}
