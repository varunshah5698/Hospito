"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Loader2, Siren } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input, Label } from "@/components/ui";

const DEMO_ACCOUNTS = [
  { email: "dispatcher@goldenhour.demo", label: "Dispatcher", note: "Command centre, intake, dispatch" },
  { email: "hospital.team@goldenhour.demo", label: "Hospital emergency team", note: "Incoming pre-alerts" },
  { email: "crew@goldenhour.demo", label: "Ambulance crew", note: "Assigned emergency" },
  { email: "admin@goldenhour.demo", label: "Super admin", note: "Platform administration" },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (authError) {
      setError(
        authError.message === "Invalid login credentials"
          ? "That email and password combination was not recognised."
          : authError.message,
      );
      setLoading(false);
      return;
    }
    router.replace(next && next.startsWith("/") ? next : "/dashboard");
    router.refresh();
  }

  async function sendReset() {
    if (!email) {
      setError("Enter your email address first, then request a reset link.");
      return;
    }
    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/login`,
    });
    setError(resetError ? resetError.message : "Reset link sent. Check your inbox.");
  }

  return (
    <div className="w-full max-w-[420px]">
      <div className="mb-8 flex items-center gap-2.5">
        <div className="grid size-10 place-items-center rounded-xl bg-[var(--color-plum)] text-white">
          <Siren className="size-5" strokeWidth={2.2} />
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-tight text-[var(--color-plum)]">Golden Hour</p>
          <p className="text-[11.5px] text-[var(--color-plum-400)]">Mumbai emergency network</p>
        </div>
      </div>

      <h1 className="text-h1 text-[var(--color-plum)]">Sign in</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[var(--color-plum-600)]">
        Access is provisioned by your organisation. Your role is read from the database, not chosen here.
      </p>

      <form onSubmit={signIn} className="mt-7 space-y-4">
        <div>
          <Label htmlFor="email">Work email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@hospital.org"
          />
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[var(--color-plum-400)] hover:bg-[var(--color-lavender-soft)]"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[13px] text-[var(--color-plum-600)]">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-4 rounded border-[var(--color-hairline-strong)] accent-[var(--color-plum)]"
            />
            Keep me signed in
          </label>
          <button
            type="button"
            onClick={sendReset}
            className="text-[13px] font-medium text-[var(--color-plum)] underline decoration-[var(--color-hairline-strong)] underline-offset-4 hover:decoration-[var(--color-plum)]"
          >
            Forgot password?
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[var(--color-unavailable-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-unavailable)]"
          >
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {loading ? "Signing in" : "Sign in"}
        </Button>
      </form>

      <div className="mt-8 rounded-[var(--radius-card)] border border-[var(--color-hairline)] bg-white p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--color-plum-400)]">
          Demonstration accounts
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--color-plum-600)]">
          This is a simulated environment. Demo passwords are issued separately and are not stored in the
          application.
        </p>
        <ul className="mt-3 space-y-1.5">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <button
                type="button"
                onClick={() => setEmail(a.email)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--color-lavender-soft)]"
              >
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-[var(--color-plum)]">{a.label}</span>
                  <span className="block truncate text-[11px] text-[var(--color-plum-400)]">{a.email}</span>
                </span>
                <span className="shrink-0 text-[11px] text-[var(--color-plum-400)]">use</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-6 text-[12px] text-[var(--color-plum-400)]">
        <Link href="/" className="underline underline-offset-4 hover:text-[var(--color-plum)]">
          Back to the public site
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex items-center justify-center px-6 py-12 lg:px-14">
        <Suspense fallback={<div className="h-40 w-full max-w-[420px] animate-pulse rounded-2xl bg-[var(--color-lavender-soft)]" />}>
          <LoginForm />
        </Suspense>
      </div>
      <div className="relative hidden overflow-hidden bg-[var(--color-lavender)] lg:block">
        <NetworkPanel />
      </div>
    </div>
  );
}

/** Restrained network visual: hospitals as nodes, one live route. */
function NetworkPanel() {
  const nodes = [
    { x: 22, y: 30, r: 7, label: "Andheri" },
    { x: 46, y: 22, r: 5 },
    { x: 64, y: 38, r: 9, label: "Kokilaben" },
    { x: 38, y: 52, r: 6 },
    { x: 70, y: 64, r: 5 },
    { x: 26, y: 70, r: 8, label: "Sion" },
    { x: 52, y: 78, r: 5 },
    { x: 82, y: 26, r: 4 },
  ];
  return (
    <div className="relative h-full w-full">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="routeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e24b2f" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#35012b" stopOpacity="0.65" />
          </linearGradient>
        </defs>
        {nodes.slice(0, 7).map((n, i) =>
          nodes.slice(i + 1, i + 3).map((m, j) => (
            <line
              key={`${i}-${j}`}
              x1={n.x}
              y1={n.y}
              x2={m.x}
              y2={m.y}
              stroke="#35012b"
              strokeOpacity="0.13"
              strokeWidth="0.25"
            />
          )),
        )}
        <path
          d="M22 30 C 34 26, 50 20, 64 38"
          fill="none"
          stroke="url(#routeGrad)"
          strokeWidth="0.7"
          strokeLinecap="round"
          strokeDasharray="1.6 1.2"
        />
        {nodes.map((n, i) => (
          <g key={i}>
            <circle cx={n.x} cy={n.y} r={n.r / 3} fill="#35012b" fillOpacity="0.85" />
            <circle cx={n.x} cy={n.y} r={n.r / 2.2} fill="none" stroke="#35012b" strokeOpacity="0.2" strokeWidth="0.3" />
          </g>
        ))}
      </svg>
      <div className="absolute bottom-10 left-10 max-w-sm">
        <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-[var(--color-plum)]/70">
          The network, not the nearest pin
        </p>
        <p className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--color-plum)]">
          A hospital is only a destination if it can take the patient.
        </p>
      </div>
    </div>
  );
}
