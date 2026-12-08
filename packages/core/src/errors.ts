/** An error whose message is safe to show to a player or owner. */
export class UserError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "UserError";
  }
}
