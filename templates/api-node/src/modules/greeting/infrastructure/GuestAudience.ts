import { guest } from "../../../iam/user/User.ts";
import type { AudienceClient } from "../domain/AudienceClient.ts";

export const guestAudience: AudienceClient = { defaultName: () => guest.name };
