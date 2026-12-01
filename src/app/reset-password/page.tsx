"use client";

import { useEffect, useState } from "react";
import { readRecoveryHash } from "@/lib/recovery-link";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Button, ErrorText, Label } from "@/components/ui";
import { PasswordInput, PasswordRules } from "@/components/PasswordField";
import { APP_NAME } from "@/lib/brand";
import { passwordProblem } from "@/lib/password";

/**
 * Where the "forgot password" email lands. Supabase puts a short-lived recovery session in the link, the browser
 * client picks it up, and the user chooses a new password. Public page (no login needed to open it).
 */
export default function ResetPasswordPage() {
  const [ready, setReady] = useState<"checking" | "yes" | "no">("checking");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const link = readRecoveryHash(window.location.hash); // read before the client touches the address
    const supabase = createSupabaseBrowser();
    if (link.kind === "error") {
      setReady("no");
      return;
    }
    if (link.kind === "session") {
      supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken }).then(({ error }) => {
        setReady(error ? "no" : "yes");
        window.history.replaceState(null, "", window.location.pathname); // keep the tokens out of the history
      });
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) setReady("yes");
    });
    // The link may already have been processed before this page mounted.
    supabase.auth.getSession().then(({ data: s }) => setReady((r) => (s.session ? "yes" : r === "checking" ? "no" : r)));
    const t = setTimeout(() => setReady((r) => (r === "checking" ? "no" : r)), 4000);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  const problem = passwordProblem(password) ?? (password !== again ? "The passwords don't match." : null);

  async function save() {
    if (problem) return;
    setBusy(true);
    setError(null);
    const { error } = await createSupabaseBrowser().auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    setDone(true);
  }

  const title = done ? "Password changed" : ready === "no" ? "Link not valid" : "Choose a new password";

  return (
    <main className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden bg-brand-soft px-5 py-10">
      {/* Decoration: the app icon, large and faint behind the card. */}
      <Mark className="-left-16 -top-10 h-56 w-56 -rotate-12 opacity-[0.14]" />
      <Mark className="-right-24 top-[12%] h-48 w-48 rotate-12 opacity-[0.09]" />
      <Mark className="-bottom-16 -left-10 h-72 w-72 rotate-6 opacity-[0.09]" />
      <Mark className="-bottom-8 -right-12 h-48 w-48 -rotate-6 opacity-[0.14]" />

      <div className="w-full rounded-[28px] bg-white p-6 shadow-[0_18px_50px_-20px_rgba(180,35,24,0.35)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt={APP_NAME} width={64} height={64} className="mx-auto mb-4 h-16 w-16 rounded-[18px]" />
        <h1 className="mb-2 text-center text-[24px] font-bold leading-tight">{title}</h1>
        {done ? (
          <>
            <p className="mb-6 text-center text-[15px] leading-relaxed text-ink-muted">You&apos;re all set. Use your new password next time you sign in.</p>
            <Button onClick={() => window.location.assign("/today")}>Continue</Button>
          </>
        ) : ready === "checking" ? (
          <p className="text-center text-[15px] text-ink-muted">Checking your reset link…</p>
        ) : ready === "no" ? (
          <>
            <p className="mb-6 text-center text-[15px] leading-relaxed text-ink-muted">This reset link is missing or has expired. Ask for a new one from the sign-in page (&quot;Forgot password?&quot;).</p>
            <Button variant="outline" onClick={() => window.location.assign("/login")}>Back to sign in</Button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) save();
            }}
          >
            <p className="mb-5 text-center text-[15px] leading-relaxed text-ink-muted">Pick something you haven&apos;t used before.</p>
            <Label htmlFor="np">New password</Label>
            <PasswordInput id="np" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <PasswordRules password={password} />
            <div className="mt-4">
              <Label htmlFor="np2">Repeat new password</Label>
              <PasswordInput id="np2" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            {again && password !== again ? <ErrorText>The passwords don&apos;t match.</ErrorText> : null}
            <ErrorText>{error}</ErrorText>
            <div className="pt-6">
              <Button type="submit" loading={busy} disabled={!!problem}>Save new password</Button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

/** One faint copy of the app icon in the background. */
function Mark({ className }: { className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/icons/icon-512.png" alt="" aria-hidden className={`pointer-events-none absolute -z-10 select-none rounded-[22%] ${className}`} />;
}
