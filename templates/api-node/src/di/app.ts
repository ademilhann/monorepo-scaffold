import type { Server } from "node:http";
import { serverOf } from "../api/server.ts";
import { HomeController } from "../bff/home/HomeController.ts";
import type { Settings } from "../cs/setting/Settings.ts";
import { GreetingService } from "../modules/greeting/domain/Greeting.ts";
import { guestAudience } from "../modules/greeting/infrastructure/GuestAudience.ts";
import { GreetingController } from "../modules/greeting/rest/GreetingController.ts";

export const appOf = (settings: Settings): Server => {
  const greetings = new GreetingService(guestAudience);
  return serverOf(
    {
      "GET /api/v1/greetings": new GreetingController(greetings).greet,
      "GET /bff/v1/home": new HomeController(greetings, settings).home,
    },
    settings.corsOrigin,
  );
};
