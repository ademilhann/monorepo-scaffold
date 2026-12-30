import type { Greeting } from "@shared/domain/model/greeting/Greeting";

export interface GreetingRepository {
  read(name: string): Promise<Greeting>;
}
