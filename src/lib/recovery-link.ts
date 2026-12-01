export type RecoveryLink =
  | { kind: "session"; accessToken: string; refreshToken: string }
  | { kind: "error" }
  | { kind: "none" };

/** What a password-reset link carried in the part of the address after "#". */
export function readRecoveryHash(hash: string): RecoveryLink {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  if (p.get("error") || p.get("error_code")) return { kind: "error" };
  const accessToken = p.get("access_token");
  const refreshToken = p.get("refresh_token");
  if (p.get("type") === "recovery" && accessToken && refreshToken) return { kind: "session", accessToken, refreshToken };
  return { kind: "none" };
}
