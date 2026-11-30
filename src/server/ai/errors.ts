/** The AI service could not be used: no key, quota, overload, network trouble or too slow. Not a bad answer. */
export class AiUnavailableError extends Error {
  constructor(message = "The AI service is unavailable") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

/** `work`, or an `AiUnavailableError` if it takes longer than `ms`, so a hanging AI never hangs the request. */
export function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AiUnavailableError("The AI service took too long")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
