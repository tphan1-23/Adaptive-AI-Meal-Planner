"use client";

import { useState, type InputHTMLAttributes } from "react";
import { PASSWORD_RULES } from "@/lib/password";
import { Input, cx } from "@/components/ui";

/** A password box with a Show/Hide button. */
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  return (
    <Input
      {...props}
      className="bg-white"
      type={show ? "text" : "password"}
      suffix={
        <button type="button" aria-pressed={show} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)} className="font-semibold text-brand">
          {show ? "Hide" : "Show"}
        </button>
      }
    />
  );
}

/** The rules for a new password, ticked off while typing. */
export function PasswordRules({ password }: { password: string }) {
  return (
    <ul aria-label="Password rules" className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
      {PASSWORD_RULES.map((r) => {
        const met = r.test(password);
        return (
          <li key={r.label} className={cx("flex items-center gap-1.5 text-[12px]", met ? "text-green-700" : "text-ink-muted")}>
            <span aria-hidden className={cx("flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-bold", met ? "bg-green-700 text-white" : "border border-line")}>{met ? "✓" : ""}</span>
            {r.label}
            <span className="sr-only">{met ? " (done)" : " (still needed)"}</span>
          </li>
        );
      })}
    </ul>
  );
}
