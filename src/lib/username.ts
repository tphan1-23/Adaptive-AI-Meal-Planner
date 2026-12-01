export const USERNAME_HINT = "3 to 20 letters, numbers or underscores, starting with a letter.";

/** Why a username cannot be used, or null when it is fine. It never contains "@", so it is never mistaken for an email. */
export function usernameProblem(name: string): string | null {
  return /^[A-Za-z][A-Za-z0-9_]{2,19}$/.test(name.trim()) ? null : `A username is ${USERNAME_HINT}`;
}
