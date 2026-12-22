
"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api";

type Props = {
  onAuthenticated: (token: string, name: string) => void;
};

export default function AuthPanel({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      const result = await apiRequest(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });

      onAuthenticated(result.token, result.user.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to authenticate");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-[#E8B8D5] bg-[#FFF8FC] p-8 shadow-2xl shadow-[#32102F]/20">
      <div className="mb-7">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F48FCB]/20 text-2xl text-[#541A43]">
          ✦
        </div>

        <p className="text-sm font-bold uppercase tracking-[.2em] text-[#A64D83]">
          bubblegumAI
        </p>

        <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#32102F]">
          {mode === "login" ? "Welcome back!" : "Let's get started!"}
        </h1>

        <p className="mt-2 text-sm text-[#805D75]">
          Your little corner of ideas, answers, and conversations.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4">
        {mode === "register" && (
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="w-full rounded-xl border border-[#E8B8D5] bg-white p-3 text-[#32102F] outline-none focus:border-[#F48FCB] focus:ring-2 focus:ring-[#F48FCB]/20"
          />
        )}

        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          className="w-full rounded-xl border border-[#E8B8D5] bg-white p-3 text-[#32102F] outline-none focus:border-[#F48FCB] focus:ring-2 focus:ring-[#F48FCB]/20"
        />

        <input
          required
          minLength={8}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (at least 8 characters)"
          className="w-full rounded-xl border border-[#E8B8D5] bg-white p-3 text-[#32102F] outline-none focus:border-[#F48FCB] focus:ring-2 focus:ring-[#F48FCB]/20"
        />

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}

        <button
          disabled={busy}
          className="w-full rounded-xl bg-[#541A43] p-3 font-semibold text-white transition hover:bg-[#74334F] disabled:opacity-60"
        >
          {busy
            ? "Please wait..."
            : mode === "login"
              ? "Sign in"
              : "Create account"}
        </button>
      </form>

      <button
        onClick={() => {
          setMode(mode === "login" ? "register" : "login");
          setError("");
        }}
        className="mt-5 w-full text-sm text-[#805D75] transition hover:text-[#A64D83]"
      >
        {mode === "login"
          ? "New here? Create an account"
          : "Already have an account? Sign in"}
      </button>

      <p className="mt-6 text-center text-xs text-[#A68B9E]">
        Made for curious minds ✨
      </p>
    </div>
  );
}
