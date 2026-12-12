"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [mode, setMode] = useState<Mode>("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const isSignup = mode === "signup";

  function clearMessages() {
    setError("");
    setMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    clearMessages();

    try {
      if (isSignup) {
        if (name.trim().length < 2) {
          throw new Error("Please enter your name.");
        }

        if (password.length < 8) {
          throw new Error(
            "Password must be at least 8 characters.",
          );
        }

        const { data, error: signupError } =
          await supabase.auth.signUp({
            email: email.trim().toLowerCase(),
            password,
            options: {
              data: {
                full_name: name.trim(),
              },
              emailRedirectTo:
                `${window.location.origin}/auth/callback`,
            },
          });

        if (signupError) {
          throw signupError;
        }

        /*
         * If email confirmation is enabled,
         * Supabase returns a user without a session.
         */
        if (!data.session) {
          setMessage(
            "Account created. Check your email and confirm your account before signing in.",
          );

          setPassword("");
          return;
        }

        router.replace("/teacher");
        router.refresh();
        return;
      }

      const { error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

      if (loginError) {
        throw loginError;
      }

      router.replace("/teacher");
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setGoogleLoading(true);
    clearMessages();

    try {
      const { error } =
        await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo:
              `${window.location.origin}/auth/callback`,
          },
        });

      if (error) {
        throw error;
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Google sign-in failed.",
      );

      setGoogleLoading(false);
    }
  }

  async function handleForgotPassword() {
    clearMessages();

    if (!email.trim()) {
      setError("Enter your email first.");
      return;
    }

    setForgotLoading(true);

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email.trim().toLowerCase(),
          {
            redirectTo:
              `${window.location.origin}/auth/update-password`,
          },
        );

      if (error) {
        throw error;
      }

      setMessage(
        "If an account exists with this email, you'll receive a password reset link.",
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to send the reset email.",
      );
    } finally {
      setForgotLoading(false);
    }
  }

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    clearMessages();
    setPassword("");
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#07080b] text-white">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute left-[5%] top-[5%] h-[420px] w-[420px] rounded-full bg-indigo-500/10 blur-[140px]" />
        <div className="absolute bottom-[-15%] right-[0%] h-[520px] w-[520px] rounded-full bg-cyan-400/[0.07] blur-[150px]" />
      </div>

      <div className="relative grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
        {/* LEFT SIDE */}
        <section className="relative hidden overflow-hidden border-r border-white/[0.07] lg:flex">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(99,102,241,0.12),transparent_35%),radial-gradient(circle_at_80%_80%,rgba(34,211,238,0.08),transparent_35%)]" />

          <div className="relative flex w-full flex-col justify-between p-12 xl:p-16">
            <Link
              href="/"
              className="group flex w-fit items-center gap-3"
            >
              <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06]">
                <div className="h-4 w-4 rounded-full bg-white shadow-[0_0_30px_rgba(255,255,255,0.6)] transition-transform duration-500 group-hover:scale-125" />
              </div>

              <span className="text-xl font-semibold tracking-[-0.04em]">
                Tutaura
              </span>
            </Link>

            <div className="max-w-xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-white/55">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
                Your AI classroom is ready
              </div>

              <h1 className="text-5xl font-semibold leading-[1.02] tracking-[-0.055em] xl:text-7xl">
                Learning should
                <br />
                feel like a
                <br />
                <span className="text-white/40">
                  conversation.
                </span>
              </h1>

              <p className="mt-7 max-w-lg text-base leading-7 text-white/45">
                Continue your live lessons with Tutaura —
                an AI teacher that explains, speaks, draws
                and teaches with you.
              </p>

              {/* Classroom preview */}
              <div className="relative mt-12 h-[250px] max-w-[560px] overflow-hidden rounded-[28px] border border-white/10 bg-[#0d1015] shadow-2xl">
                <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.045),transparent_45%)]" />

                <div className="absolute left-5 top-5 text-[10px] uppercase tracking-[0.2em] text-white/25">
                  LIVE CLASSROOM
                </div>

                <div className="absolute left-7 top-16 h-[175px] w-[43%] rounded-2xl border border-white/10 bg-[#171b22]">
                  <div className="absolute left-4 top-4 h-10 w-10 rounded-full bg-white/10" />

                  <div className="absolute left-4 top-[68px] h-2 w-28 rounded-full bg-white/10" />

                  <div className="absolute left-4 top-[84px] h-2 w-20 rounded-full bg-white/[0.06]" />

                  <div className="absolute bottom-5 left-4 right-4 h-12 rounded-xl border border-white/[0.08] bg-white/[0.025]">
                    <div className="flex h-full items-center gap-1 px-4">
                      {[18, 27, 14, 32, 21, 38, 24, 16, 30, 22].map(
                        (height, index) => (
                          <span
                            key={index}
                            className="w-1 rounded-full bg-white/30"
                            style={{ height }}
                          />
                        ),
                      )}
                    </div>
                  </div>
                </div>

                <div className="absolute right-7 top-16 h-[175px] w-[43%] rounded-2xl border border-indigo-400/15 bg-indigo-500/[0.045]">
                  <div className="absolute left-4 top-4 text-[10px] text-white/30">
                    WHITEBOARD
                  </div>

                  <div className="absolute left-6 top-14 h-20 w-28 rounded-full border border-cyan-300/25" />

                  <div className="absolute left-12 top-[82px] h-px w-20 rotate-[-20deg] bg-cyan-300/30" />

                  <div className="absolute bottom-5 left-4 right-4 flex gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-white/[0.08]" />
                    <div className="h-1.5 w-12 rounded-full bg-cyan-300/25" />
                  </div>
                </div>
              </div>
            </div>

            <div className="text-xs text-white/25">
              © {new Date().getFullYear()} Tutaura
            </div>
          </div>
        </section>

        {/* RIGHT SIDE */}
        <section className="flex min-h-screen items-center justify-center px-6 py-10 sm:px-10">
          <div className="w-full max-w-[430px]">
            {/* Mobile logo */}
            <div className="mb-12 lg:hidden">
              <Link
                href="/"
                className="flex items-center gap-3"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06]">
                  <div className="h-4 w-4 rounded-full bg-white" />
                </div>

                <span className="text-xl font-semibold tracking-[-0.04em]">
                  Tutaura
                </span>
              </Link>
            </div>

            <div className="mb-10">
              <p className="mb-3 text-xs font-medium uppercase tracking-[0.2em] text-white/30">
                {isSignup
                  ? "Create account"
                  : "Welcome back"}
              </p>

              <h2 className="text-4xl font-semibold tracking-[-0.05em]">
                {isSignup
                  ? "Start learning."
                  : "Continue learning."}
              </h2>

              <p className="mt-3 text-sm leading-6 text-white/40">
                {isSignup
                  ? "Create your Tutaura account and step into your classroom."
                  : "Sign in to return to your Tutaura classroom."}
              </p>
            </div>

            {/* Google */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={googleLoading || loading}
              className="flex h-13 w-full items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] text-sm font-medium transition hover:bg-white/[0.075] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.27-2.09 3.57-5.17 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.87-3c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.09A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.25 14.28A7.23 7.23 0 0 1 4.87 12c0-.79.14-1.56.38-2.28V6.63H1.25A12 12 0 0 0 0 12c0 1.93.46 3.76 1.25 5.37l4-3.09Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.59 1.81l3.44-3.44C17.95 1.12 15.24 0 12 0A12 12 0 0 0 1.25 6.63l4 3.09C6.2 6.87 8.86 4.75 12 4.75Z"
                />
              </svg>

              {googleLoading
                ? "Connecting..."
                : "Continue with Google"}
            </button>

            <div className="my-7 flex items-center gap-4">
              <div className="h-px flex-1 bg-white/[0.07]" />

              <span className="text-[11px] uppercase tracking-[0.18em] text-white/20">
                or
              </span>

              <div className="h-px flex-1 bg-white/[0.07]" />
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-4"
            >
              {isSignup && (
                <div>
                  <label
                    htmlFor="name"
                    className="mb-2 block text-xs font-medium text-white/45"
                  >
                    Your name
                  </label>

                  <input
                    id="name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(event) =>
                      setName(event.target.value)
                    }
                    placeholder="Your name"
                    required
                    className="h-13 w-full rounded-2xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none placeholder:text-white/20 transition focus:border-white/25 focus:bg-white/[0.055]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-xs font-medium text-white/45"
                >
                  Email
                </label>

                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  placeholder="you@example.com"
                  required
                  className="h-13 w-full rounded-2xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none placeholder:text-white/20 transition focus:border-white/25 focus:bg-white/[0.055]"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="password"
                    className="block text-xs font-medium text-white/45"
                  >
                    Password
                  </label>

                  {!isSignup && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={forgotLoading}
                      className="text-xs text-white/35 transition hover:text-white/65 disabled:opacity-50"
                    >
                      {forgotLoading
                        ? "Sending..."
                        : "Forgot password?"}
                    </button>
                  )}
                </div>

                <input
                  id="password"
                  type="password"
                  autoComplete={
                    isSignup
                      ? "new-password"
                      : "current-password"
                  }
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  placeholder="••••••••"
                  minLength={8}
                  required
                  className="h-13 w-full rounded-2xl border border-white/10 bg-white/[0.035] px-4 text-sm text-white outline-none placeholder:text-white/20 transition focus:border-white/25 focus:bg-white/[0.055]"
                />
              </div>

              {error && (
                <div className="rounded-2xl border border-red-400/15 bg-red-400/[0.06] px-4 py-3 text-sm leading-5 text-red-200/80">
                  {error}
                </div>
              )}

              {message && (
                <div className="rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] px-4 py-3 text-sm leading-5 text-emerald-200/80">
                  {message}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="group relative h-13 w-full overflow-hidden rounded-2xl bg-white text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="relative z-10">
                  {loading
                    ? isSignup
                      ? "Creating account..."
                      : "Signing in..."
                    : isSignup
                      ? "Create my account"
                      : "Sign in"}
                </span>

                <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-black/[0.04] to-transparent transition-transform duration-700 group-hover:translate-x-full" />
              </button>
            </form>

            <div className="mt-8 text-center text-sm text-white/35">
              {isSignup ? (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-medium text-white/70 transition hover:text-white"
                  >
                    Sign in
                  </button>
                </>
              ) : (
                <>
                  New to Tutaura?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("signup")}
                    className="font-medium text-white/70 transition hover:text-white"
                  >
                    Create an account
                  </button>
                </>
              )}
            </div>

            <p className="mt-10 text-center text-[11px] leading-5 text-white/20">
              By continuing, you agree to Tutaura&apos;s
              terms and privacy policy.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}