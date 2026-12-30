import type { Server } from "node:http";
import { serverOf } from "../api/server.ts";
import { HomeController } from "../bff/home/HomeController.ts";
import type { Settings } from "../cs/setting/Settings.ts";
import { GreetingQueryService } from "../modules/greeting/domain/service/GreetingQueryService.ts";
import { AudienceClientImpl } from "../modules/greeting/infrastructure/client/AudienceClientImpl.ts";
import { GreetingController } from "../modules/greeting/rest/controller/GreetingController.ts";
import { GreetingManager } from "../modules/greeting/rest/manager/GreetingManager.ts";

export const appOf = (settings: Settings): Server => {
  const greetings = new GreetingQueryService(new AudienceClientImpl());
  return serverOf(
    {
      "GET /api/v1/greetings": new GreetingController(new GreetingManager(greetings)).read,
      "GET /bff/v1/home": new HomeController(greetings, settings).home,
    },
    settings.corsOrigin,
  );
};
