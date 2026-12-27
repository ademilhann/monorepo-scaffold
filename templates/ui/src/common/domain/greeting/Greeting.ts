export type Greeting = { readonly message: string };

export type GreetingRepository = { greet(name: string): Promise<Greeting> };
