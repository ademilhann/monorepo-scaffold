import { guest } from "../../../../iam/user/User.ts";
import type { AudienceClient } from "../../domain/client/AudienceClient.ts";

export class AudienceClientImpl implements AudienceClient {
  defaultName(): string {
    return guest.name;
  }
}
