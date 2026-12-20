"use client";

import { normalizeIdentityEmail } from "@/lib/identity";
import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { getFirstAllowedRoute } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [lockoutTime, setLockoutTime] = useState<number | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  useEffect(() => {
    const checkLockout = () => {
      const storedLockout = localStorage.getItem("adminLockoutTime");
      if (storedLockout) {
        const time = parseInt(storedLockout, 10);
        const remaining = Math.ceil((time - Date.now()) / 1000);
        if (remaining > 0) {
          setLockoutTime(time);
          setLockoutSeconds(remaining);
        } else {
          localStorage.removeItem("adminLockoutTime");
          localStorage.removeItem("adminLoginAttempts");
          setLockoutTime(null);
          setLockoutSeconds(0);
        }
      } else {
        setLockoutTime(null);
        setLockoutSeconds(0);
      }
    };
    checkLockout();
    const interval = setInterval(checkLockout, 1000);
    return () => clearInterval(interval);
  }, []);

  function recordFailedAttempt() {
    const attempts = parseInt(localStorage.getItem("adminLoginAttempts") || "0", 10) + 1;
    if (attempts >= 3) {
      const lockout = Date.now() + 30000;
      localStorage.setItem("adminLockoutTime", lockout.toString());
      setLockoutTime(lockout);
      setLockoutSeconds(30);
      setErrorMessage("Too many failed attempts. Please wait 30 seconds.");
    } else {
      localStorage.setItem("adminLoginAttempts", attempts.toString());
    }
  }

  async function handleForgotPassword() {
    setErrorMessage("");
    setResetMessage("");

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setErrorMessage("Please enter your email address first.");
      return;
    }

    setIsResettingPassword(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, portal: "admin" }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        setErrorMessage(
          payload?.error || "Unable to send the password reset email."
        );
        return;
      }

      setResetMessage(
        payload?.message ||
          "Password reset email sent. Please check your inbox."
      );
    } catch {
      setErrorMessage("Unable to send the password reset email. Please try again.");
    } finally {
      setIsResettingPassword(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (lockoutTime && Date.now() < lockoutTime) {
      setErrorMessage(
        `Too many failed attempts. Please wait ${Math.ceil((lockoutTime - Date.now()) / 1000)} seconds.`
      );
      return;
    }

    const normalizedEmail = email.trim();
    const submittedPassword = password;

    if (!normalizedEmail || !submittedPassword) {
      setErrorMessage("Please enter both your email and password.");
      return;
    }

    setIsLoading(true);

    try {
      const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: submittedPassword,
      });

      if (signInError) {
        recordFailedAttempt();
        setErrorMessage(
          signInError.message.includes("Invalid login credentials")
            ? "The email or password you entered is incorrect."
            : signInError.message || "Unable to sign you in right now. Please try again."
        );
        setIsLoading(false);
        return;
      }

      if (!authData.session?.user) {
        recordFailedAttempt();
        setErrorMessage("We could not complete the sign-in. Please try again.");
        setIsLoading(false);
        return;
      }

      const { data: verifiedAuth, error: verificationError } = await supabase.auth.getUser();
      const user = verifiedAuth.user;
      if (verificationError || !user?.email) {
        setErrorMessage("The sign-in did not create a valid session. Please try again.");
        setIsLoading(false);
        return;
      }

      const lookupEmail = user.email?.toLowerCase() ?? normalizedEmail.toLowerCase();

      const { data: staffUser, error: staffError } = await supabase
        .from("staff_users")
        .select("email, role, status, permissions")
        .eq("email", normalizeIdentityEmail(lookupEmail))
        .maybeSingle();

      if (!staffError && staffUser) {
        if (String(staffUser.status ?? "").toLowerCase() !== "active") {
          await supabase.auth.signOut();
          recordFailedAttempt();
          setErrorMessage(
            "Your staff account is currently inactive. Please contact the administrator."
          );
          setIsLoading(false);
          return;
        }

        localStorage.removeItem("adminLoginAttempts");
        localStorage.removeItem("adminLockoutTime");
        const destination = getFirstAllowedRoute(staffUser.role, staffUser.permissions);
        window.location.href = destination;
        return;
      }

      await supabase.auth.signOut();
      recordFailedAttempt();
      setErrorMessage("Access denied. This portal is for staff members only.");
    } catch {
      setErrorMessage("Something went wrong while signing you in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#04150e] px-4 py-8 sm:px-6">
      {/* Background Video */}
      <video
        src="/login-bg.mp4"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover scale-[1.02]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-[#03100b]/92 via-[#061f14]/82 to-[#020806]/94"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(201,160,87,0.16),transparent_55%)]"
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[28px] border border-[#C9A057]/40 bg-[#FCFBF8]/95 shadow-2xl shadow-black/55 backdrop-blur-xl">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0E432C] via-[#C9A057] to-[#0E432C]" />

        <div className="p-6 sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="relative mb-3.5">
              <div
                aria-hidden="true"
                className="absolute -inset-1.5 rounded-full bg-[#C9A057]/25 blur-md"
              />
              <img
                src="/logo.jpg"
                alt="Al Riwaaq Girls Hostel logo"
                className="relative h-20 w-20 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/75 shadow-md"
              />
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C9A057]/40 bg-[#C9A057]/12 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#805F25]">
              Staff &amp; Admin Portal
            </span>
            <h1 className="mt-2.5 font-serif text-2xl font-semibold leading-tight text-[#0E432C] sm:text-[26px]">
              Al Riwaaq Girls Hostel
            </h1>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              Sign in with your staff account to manage operations
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="admin-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Staff Email
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                  </svg>
                </span>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  placeholder="staff@alriwaaq.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={!!lockoutTime || isLoading}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-base text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-[#0E432C] focus:outline-none focus:ring-2 focus:ring-[#0E432C]/20 disabled:bg-slate-100 sm:text-sm"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={isResettingPassword || isLoading}
                  className="text-xs font-semibold text-[#9A7432] transition hover:text-[#0E432C] hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isResettingPassword ? "Sending reset email..." : "Forgot password?"}
                </button>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                  </svg>
                </span>
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={!!lockoutTime || isLoading}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-12 text-base text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-[#0E432C] focus:outline-none focus:ring-2 focus:ring-[#0E432C]/20 disabled:bg-slate-100 sm:text-sm"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={!!lockoutTime || isLoading}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-slate-500 transition hover:text-[#0E432C] focus:outline-none disabled:opacity-50"
                >
                  {showPassword ? (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {resetMessage ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
              >
                <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
                <span className="leading-snug">{resetMessage}</span>
              </div>
            ) : null}

            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
              >
                <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
                <span className="leading-snug">{errorMessage}</span>
              </div>
            ) : null}

            {lockoutTime && lockoutSeconds > 0 ? (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Please wait {lockoutSeconds}s before trying again.</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={!!lockoutTime || isLoading}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0E432C] px-4 py-3 text-sm font-semibold text-[#FAF9F5] shadow-md shadow-[#0E432C]/25 ring-1 ring-[#C9A057]/30 transition hover:bg-[#093220] focus:outline-none focus:ring-2 focus:ring-[#C9A057] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isLoading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FAF9F5]/30 border-t-[#FAF9F5]" />
                  Signing in...
                </>
              ) : (
                "Sign In to Admin"
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200/80 pt-4 text-center">
            <Link
              href="/login"
              className="text-xs font-semibold text-slate-600 transition hover:text-[#0E432C] hover:underline"
            >
              Resident? Go to Resident Portal Login
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
