"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./login.module.css";

const fieldClass =
  "h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-100";

function AnimatedHeading({ title }: { title: string }) {
  const [text, setText] = useState(title);
  useEffect(() => {
    if (text === title) return;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const erasing = !title.startsWith(text);
    const next = erasing ? text.slice(0, -1) : title.slice(0, text.length + 1);
    const timer = window.setTimeout(
      () => {
        setText(reducedMotion ? title : next);
      },
      reducedMotion ? 0 : erasing ? 24 : 38,
    );
    return () => window.clearTimeout(timer);
  }, [text, title]);

  return (
    <h1 className="mb-6 grid text-2xl leading-9 font-bold tracking-tight text-slate-900 sm:text-3xl">
      <span className="invisible col-start-1 row-start-1" aria-hidden="true">
        Create your account
      </span>
      <span className="sr-only">{title}</span>
      <span className="col-start-1 row-start-1" aria-hidden="true">
        {text}
        {text !== title && <span className={styles.cursor} />}
      </span>
    </h1>
  );
}

export default function AuthForm({
  initialRegistration = false,
}: {
  initialRegistration?: boolean;
}) {
  const router = useRouter();
  const [registering, setRegistering] = useState(initialRegistration);
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const mismatch =
    registering && confirmation !== "" && confirmation !== password;

  function changeMode(register: boolean) {
    if (register === registering) return;
    setRegistering(register);
    setVisible(false);
    setPassword("");
    setConfirmation("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const name = String(data.get("name") ?? "").trim();
    if (registering && name.length < 2) {
      setError("Enter at least two characters for your name.");
      return;
    }
    if (mismatch) return;

    setError("");
    setPending(true);
    try {
      const endpoint = registering ? "register" : "login";
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/auth/${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(
            registering
              ? { email, name, password }
              : { email, password, rememberMe: data.has("rememberMe") },
          ),
        },
      );
      if (!response.ok) {
        if (response.status === 401) setError("Incorrect email or password.");
        else if (response.status === 409)
          setError("This email is already registered. Try logging in.");
        else setError("Check your details and try again.");
        return;
      }
      const { accessToken } = await response.json();
      if (typeof accessToken !== "string" || !accessToken) {
        setError("Could not start your session. Try again.");
        return;
      }
      sessionStorage.setItem("accessToken", accessToken);
      router.replace("/");
    } catch {
      setError("Could not connect to Circle. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-[calc(100dvh-6rem)] place-items-center py-6 sm:py-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-[0_16px_50px_-20px_#1e3a5f38] md:grid-cols-[42%_1fr]">
        <div className={styles.art} aria-hidden="true">
          <div className={styles.orbit}>
            <div className={styles.blue} />
            <div className={styles.pink} />
            <div className={styles.mint} />
          </div>
        </div>
        <section className="mx-auto flex w-full max-w-[31rem] flex-col justify-center px-6 py-8 sm:px-12">
          <div className="mb-7 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            {["Log in", "Sign up"].map((label, index) => (
              <button
                key={label}
                type="button"
                disabled={pending}
                aria-pressed={registering === (index === 1)}
                onClick={() => changeMode(index === 1)}
                className="rounded-lg py-2.5 text-sm font-semibold text-slate-500 hover:text-blue-700 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
              >
                {label}
              </button>
            ))}
          </div>
          <AnimatedHeading
            title={registering ? "Create your account" : "Welcome back"}
          />
          <form
            onSubmit={submit}
            className="grid text-sm font-medium text-slate-700"
          >
            <div className={styles.extraField} inert={!registering}>
              <div className={styles.fieldClip}>
                <label className="grid gap-2 pb-4">
                  Name
                  <input
                    className={fieldClass}
                    name="name"
                    autoComplete="name"
                    placeholder="Your name"
                    minLength={2}
                    required={registering}
                    disabled={!registering}
                  />
                </label>
              </div>
            </div>
            <label className="grid gap-2">
              Email
              <input
                className={fieldClass}
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </label>
            <div className="mt-4 grid gap-2">
              <label htmlFor="password">Password</label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type={visible ? "text" : "password"}
                  autoComplete={
                    registering ? "new-password" : "current-password"
                  }
                  minLength={registering ? 8 : undefined}
                  placeholder={
                    registering ? "At least 8 characters" : "Your password"
                  }
                  className={fieldClass + " pr-20"}
                  required
                />
                <button
                  type="button"
                  onClick={() => setVisible(!visible)}
                  className="absolute inset-y-0 right-0 px-4 font-semibold text-blue-700 hover:underline"
                >
                  {visible ? "Hide" : "Show"}
                </button>
              </div>
              {!registering && (
                <label>
                  <input type="checkbox" name="rememberMe" />
                  Remember me
                </label>
              )}
            </div>

            <div className={styles.extraField} inert={!registering}>
              <div className={styles.fieldClip}>
                <label className="grid gap-2 pt-4">
                  Confirm password
                  <input
                    className={
                      fieldClass + (mismatch ? " " + styles.invalid : "")
                    }
                    type={visible ? "text" : "password"}
                    name="confirmation"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                    autoComplete="new-password"
                    placeholder="Repeat your password"
                    aria-invalid={mismatch}
                    aria-describedby={mismatch ? "password-error" : undefined}
                    required={registering}
                    disabled={!registering}
                  />
                </label>
                <p
                  id="password-error"
                  role="alert"
                  aria-hidden={!mismatch}
                  className="pt-1 text-red-600 motion-safe:transition-opacity motion-safe:duration-200 aria-hidden:opacity-0"
                >
                  Passwords do not match.
                </p>
              </div>
            </div>
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={pending || mismatch}
              className={`${registering ? "mt-2" : "mt-6"} h-12 rounded-xl bg-blue-600 text-base font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60`}
            >
              {pending
                ? "Please wait…"
                : registering
                  ? "Create account"
                  : "Log in"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
