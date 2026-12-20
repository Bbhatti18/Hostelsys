"use client";

import { normalizeIdentityEmail } from "@/lib/identity";
import { useState, useEffect, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

export default function ResidentLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [lockoutTime, setLockoutTime] = useState<number | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetMessage, setResetMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const checkLockout = () => {
      const storedLockout = localStorage.getItem("residentLockoutTime");
      if (storedLockout) {
        const time = parseInt(storedLockout, 10);
        const remaining = Math.ceil((time - Date.now()) / 1000);
        if (remaining > 0) {
          setLockoutTime(time);
          setLockoutSeconds(remaining);
        } else {
          localStorage.removeItem("residentLockoutTime");
          localStorage.removeItem("residentLoginAttempts");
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
    const attempts = parseInt(localStorage.getItem("residentLoginAttempts") || "0", 10) + 1;
    if (attempts >= 3) {
      const lockout = Date.now() + 30000;
      localStorage.setItem("residentLockoutTime", lockout.toString());
      setLockoutTime(lockout);
      setLockoutSeconds(30);
      setErrorMessage("Too many failed attempts. Please wait 30 seconds.");
    } else {
      localStorage.setItem("residentLoginAttempts", attempts.toString());
    }
  }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetMessage(null);

    const targetEmail = resetEmail.trim();
    if (!targetEmail) {
      setResetMessage({
        type: "error",
        text: "Please enter your registered email address.",
      });
      return;
    }

    setResetLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, portal: "resident" }),
      });
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        setResetMessage({
          type: "error",
          text:
            payload?.error ||
            "Failed to send reset link. Please contact hostel administration.",
        });
      } else {
        setResetMessage({
          type: "success",
          text:
            payload?.message ||
            "Password reset link sent! Please check your email inbox (and spam/junk folder).",
        });
      }
    } catch {
      setResetMessage({
        type: "error",
        text: "An unexpected error occurred. Please contact hostel administration.",
      });
    } finally {
      setResetLoading(false);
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

      let residentRecord = null;
      const { data: resByEmail } = await supabase
        .from("residents")
        .select("id, email, status")
        .eq("email", normalizeIdentityEmail(lookupEmail))
        .maybeSingle();

      residentRecord = resByEmail;

      if (!residentRecord && user.user_metadata?.resident_id) {
        const { data: resById } = await supabase
          .from("residents")
          .select("id, email, status")
          .eq("id", user.user_metadata.resident_id)
          .maybeSingle();
        if (resById) {
          residentRecord = resById;
        }
      }

      const residentIsActive =
        residentRecord?.email &&
        String(residentRecord.status ?? "").trim().toLowerCase() !== "archived";

      if (residentRecord && residentIsActive) {
        localStorage.removeItem("residentLoginAttempts");
        localStorage.removeItem("residentLockoutTime");
        window.location.href = "/resident-portal";
        return;
      }

      await supabase.auth.signOut();
      recordFailedAttempt();
      setErrorMessage("No active resident profile is linked to this account.");
    } catch {
      setErrorMessage("Something went wrong while signing you in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#04150e] px-4 py-8 sm:px-6 lg:px-10">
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

      {/* Rich Dark Emerald & Midnight Gradient Overlays */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-br from-[#04150e]/88 via-[#072418]/72 to-[#020b08]/90"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-t from-[#030f0a]/92 via-transparent to-[#030f0a]/65"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_24%_46%,rgba(201,160,87,0.16),transparent_52%)]"
      />

      {/* Content Grid */}
      <div className="relative z-10 grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[1.15fr_440px] lg:gap-14">
        {/* Desktop Editorial Brand Panel */}
        <section className="hidden lg:flex lg:flex-col lg:items-start">
          <div className="relative mb-6">
            <div
              aria-hidden="true"
              className="absolute -inset-2 rounded-full bg-[#C9A057]/20 blur-xl"
            />
            <img
              src="/logo.jpg"
              alt="Al Riwaaq Girls Hostel logo"
              className="relative h-28 w-28 rounded-full bg-[#FCF6F1] object-cover ring-2 ring-[#C9A057]/80 shadow-2xl shadow-black/50"
            />
          </div>

          <span className="inline-flex items-center gap-2 rounded-full border border-[#C9A057]/40 bg-[#0b3121]/70 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#E6CB8E] backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C9A057]" />
            Resident Portal
          </span>

          <h1 className="mt-5 font-serif text-5xl font-semibold leading-[1.08] tracking-tight text-[#FAF9F5] xl:text-[3.6rem]">
            Al Riwaaq
            <span className="mt-1 block text-4xl font-medium tracking-wide text-[#DFC180] xl:text-[2.6rem]">
              Girls Hostel
            </span>
          </h1>

          <div className="mt-5 h-px w-20 bg-gradient-to-r from-[#C9A057] to-transparent" />

          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-[#E3EAE5]/85">
            A calm, secure home for your academic journey. Sign in to view your monthly
            bills and fines, submit payment receipts, download verified vouchers, and stay
            updated with hostel notices.
          </p>

          <div className="mt-8 grid w-full max-w-lg grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[#C9A057]/20 bg-[#061f14]/65 p-3.5 backdrop-blur-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C9A057]/15 text-[#DFC180]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                </svg>
              </div>
              <p className="mt-2.5 text-xs font-semibold text-[#FAF9F5]">Bills &amp; Fines</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#C9D8CF]/75">
                Clear monthly breakdown
              </p>
            </div>

            <div className="rounded-2xl border border-[#C9A057]/20 bg-[#061f14]/65 p-3.5 backdrop-blur-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C9A057]/15 text-[#DFC180]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
              </div>
              <p className="mt-2.5 text-xs font-semibold text-[#FAF9F5]">PDF Receipts</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#C9D8CF]/75">
                Verified payment proof
              </p>
            </div>

            <div className="rounded-2xl border border-[#C9A057]/20 bg-[#061f14]/65 p-3.5 backdrop-blur-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C9A057]/15 text-[#DFC180]">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                </svg>
              </div>
              <p className="mt-2.5 text-xs font-semibold text-[#FAF9F5]">Live Notices</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#C9D8CF]/75">
                Updates &amp; requests
              </p>
            </div>
          </div>
        </section>

        {/* Login Card */}
        <section className="mx-auto w-full max-w-md lg:max-w-none">
          <div className="overflow-hidden rounded-[28px] border border-[#C9A057]/40 bg-[#FCFBF8]/95 shadow-2xl shadow-black/50 backdrop-blur-xl">
            {/* Subtle gold-emerald top bar */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#0E432C] via-[#C9A057] to-[#0E432C]" />

            <div className="p-6 sm:p-8">
              {/* Mobile / Tablet Brand Header */}
              <div className="mb-6 flex flex-col items-center text-center lg:hidden">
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
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0E432C]/15 bg-[#0E432C]/8 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#0E432C]">
                  Resident Portal
                </span>
                <h1 className="mt-2.5 font-serif text-2xl font-semibold tracking-tight text-[#0E432C] sm:text-[26px]">
                  Al Riwaaq Girls Hostel
                </h1>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                  Sign in to check bills, pay online &amp; download receipts
                </p>
              </div>

              {/* Desktop Card Header */}
              <div className="mb-6 hidden lg:block">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#9A7432]">
                  {showForgotPassword ? "Account Recovery" : "Welcome Back"}
                </p>
                <h2 className="mt-1.5 font-serif text-2xl font-semibold text-[#0E432C]">
                  {showForgotPassword ? "Reset your password" : "Sign in to Resident Portal"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {showForgotPassword
                    ? "We will email you a secure link to choose a new password."
                    : "Enter your registered email and password to continue."}
                </p>
              </div>

              {showForgotPassword ? (
                <form className="space-y-4" onSubmit={handleForgotPassword}>
                  <div className="lg:hidden">
                    <h2 className="text-base font-bold text-[#0E432C]">Reset Password</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Enter your registered email address and we&apos;ll send you a secure
                      link to reset your password.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="reset-email"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Registered Email
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                        </svg>
                      </span>
                      <input
                        id="reset-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={resetEmail}
                        onChange={(event) => setResetEmail(event.target.value)}
                        disabled={resetLoading}
                        className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-base text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-[#0E432C] focus:outline-none focus:ring-2 focus:ring-[#0E432C]/20 disabled:bg-slate-100 sm:text-sm"
                        required
                      />
                    </div>
                  </div>

                  {resetMessage ? (
                    <div
                      role="status"
                      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${
                        resetMessage.type === "success"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      <svg
                        className="mt-0.5 h-4 w-4 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        aria-hidden="true"
                      >
                        {resetMessage.type === "success" ? (
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        ) : (
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                        )}
                      </svg>
                      <span className="leading-snug">{resetMessage.text}</span>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={resetLoading}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0E432C] px-4 py-3 text-sm font-semibold text-[#FAF9F5] shadow-md shadow-[#0E432C]/25 ring-1 ring-[#C9A057]/30 transition hover:bg-[#093220] focus:outline-none focus:ring-2 focus:ring-[#C9A057] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65"
                  >
                    {resetLoading ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FAF9F5]/30 border-t-[#FAF9F5]" />
                        Sending Reset Link...
                      </>
                    ) : (
                      "Send Reset Link"
                    )}
                  </button>

                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgotPassword(false);
                        setResetMessage(null);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#0E432C] transition hover:bg-[#0E432C]/5"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                      </svg>
                      Back to Login
                    </button>
                  </div>
                </form>
              ) : (
                <form className="space-y-4" onSubmit={handleSubmit}>
                  <div>
                    <label
                      htmlFor="resident-email"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
                        </svg>
                      </span>
                      <input
                        id="resident-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        placeholder="you@example.com"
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
                        htmlFor="resident-password"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotPassword(true);
                          setResetEmail(email);
                          setResetMessage(null);
                        }}
                        className="text-xs font-semibold text-[#9A7432] transition hover:text-[#0E432C] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                        </svg>
                      </span>
                      <input
                        id="resident-password"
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
                      <>
                        Sign In
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                        </svg>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Footer Help */}
              <div className="mt-6 border-t border-slate-200/80 pt-4 text-center">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Need help signing in? Contact the{" "}
                  <span className="font-semibold text-[#0E432C]">Al Riwaaq Girls Hostel</span>{" "}
                  office.
                </p>
              </div>
            </div>
          </div>
          <p className="mt-4 text-center text-[11px] text-[#E6CB8E]/75 lg:hidden">
            Al Riwaaq Girls Hostel · Safe &amp; Managed Living
          </p>
        </section>
      </div>
    </main>
  );
}
