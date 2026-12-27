export class Fault extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "Fault";
    this.code = code;
  }
}
