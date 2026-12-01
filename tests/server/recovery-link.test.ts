import { describe, expect, it } from "vitest";
import { readRecoveryHash } from "@/lib/recovery-link";

describe("readRecoveryHash", () => {
  it("reads the session from a reset link", () => {
    expect(readRecoveryHash("#access_token=a&refresh_token=r&type=recovery&expires_in=3600")).toEqual({
      kind: "session",
      accessToken: "a",
      refreshToken: "r",
    });
  });

  it("reports a link that Supabase rejected", () => {
    expect(readRecoveryHash("#error=access_denied&error_code=otp_expired").kind).toBe("error");
  });

  it("ignores other links and incomplete ones", () => {
    expect(readRecoveryHash("").kind).toBe("none");
    expect(readRecoveryHash("#access_token=a&refresh_token=r&type=signup").kind).toBe("none");
    expect(readRecoveryHash("#access_token=a&type=recovery").kind).toBe("none");
  });
});
