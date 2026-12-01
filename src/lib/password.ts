/** The rules for a new password. Signing in with an older password is not affected. */
export const PASSWORD_RULES: { label: string; test: (p: string) => boolean }[] = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "A lowercase letter", test: (p) => /[a-z]/.test(p) },
  { label: "An uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { label: "A number", test: (p) => /\d/.test(p) },
];

/** Why a new password cannot be used, or null when it meets every rule. */
export function passwordProblem(password: string): string | null {
  if (password.length > 72) return "Use 72 characters or fewer.";
  const missing = PASSWORD_RULES.find((r) => !r.test(password));
  return missing ? `Your password needs: ${missing.label.toLowerCase()}.` : null;
}
