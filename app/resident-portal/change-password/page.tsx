"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import ResidentPageHeader from "@/components/layout/ResidentPageHeader";
import { supabase } from "@/lib/supabase";

export default function ResidentChangePasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function prepareSession() {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const tokenHash = searchParams.get("token_hash");
        const code = searchParams.get("code");
        const type = searchParams.get("type");
        if (tokenHash && type === "recovery") {
          const { error: verificationError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "recovery",
          });
          if (verificationError) {
            if (active) setError("This password link is invalid or has expired. Ask the hostel office for a new link.");
            return;
          }
          window.history.replaceState(null, "", window.location.pathname);
        } else if (code) {
          const { error: codeError } = await supabase.auth.exchangeCodeForSession(code);
          if (codeError) {
            if (active) setError("This password link is invalid or has expired. Ask the hostel office for a new link.");
            return;
          }
          window.history.replaceState(null, "", window.location.pathname);
        } else {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken && refreshToken) {
            const { error: sessionError } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (sessionError) {
              if (active) setError("This password link is invalid or has expired. Ask the hostel office for a new link.");
              return;
            }
            window.history.replaceState(null, "", window.location.pathname);
          }
        }

        const { data } = await supabase.auth.getUser();
        if (!data.user) {
          if (active) setError("Please sign in to change your portal password.");
          return;
        }
        if (active) setReady(true);
      } finally {
        if (active) setChecking(false);
      }
    }
    void prepareSession();
    return () => {
      active = false;
    };
  }, []);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (password.length < 10) {
      setError("Please use at least 10 characters for your new password.");
      return;
    }
    if (password !== confirmation) {
      setError("Both passwords must match.");
      return;
    }

    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const metadata = userData.user?.user_metadata ?? {};
    const { error: updateError } = await supabase.auth.updateUser({
      password,
      data: { ...metadata, must_change_password: false },
    });
    if (updateError) {
      setError(updateError.message || "Your password could not be updated.");
      setSaving(false);
      return;
    }
    setSuccess("Password updated successfully! Returning to Dashboard...");
    setPassword("");
    setConfirmation("");
    setSaving(false);
    window.setTimeout(() => {
      router.replace("/resident-portal");
      router.refresh();
    }, 900);
  }

  const hasLength = password.length >= 10;
  const matches = password.length > 0 && password === confirmation;

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <ResidentPageHeader
          title="Change Portal Password"
          description="Choose a strong new password (at least 10 characters) for your resident account."
        />

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:rounded-3xl sm:p-7">
          {error && (
            <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
          {success && (
            <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-700">
              ✓ {success}
            </p>
          )}

          {checking ? (
            <div className="space-y-4">
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : ready ? (
            <form onSubmit={savePassword} className="space-y-4">
              <label className="block text-sm font-semibold text-slate-800">
                New Password
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Enter at least 10 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  required
                />
              </label>

              <label className="block text-sm font-semibold text-slate-800">
                Confirm New Password
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  required
                />
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Show passwords while typing
              </label>

              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs">
                <p className={`font-semibold ${hasLength ? "text-emerald-700" : "text-slate-500"}`}>
                  {hasLength ? "✓" : "•"} At least 10 characters
                </p>
                <p className={`font-semibold ${matches ? "text-emerald-700" : "text-slate-500"}`}>
                  {matches ? "✓" : "•"} Both passwords match
                </p>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[46px] w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60 sm:w-auto"
              >
                {saving ? "Updating Password..." : "Save New Password"}
              </button>
            </form>
          ) : null}
        </section>
      </div>
    </main>
  );
}
