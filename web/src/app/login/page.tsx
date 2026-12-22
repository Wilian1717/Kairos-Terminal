/* eslint-disable @next/next/no-img-element -- three small local images, nothing to optimize */
import LoginForm from "./login-form";

export const metadata = { title: "Log in · Kairos" };

// No sign-up page: the single owner account is created once in Supabase (spec 13.1)
export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      {/* A soft gold glow behind the logo */}
      <div
        aria-hidden
        className="kairos-glow pointer-events-none absolute top-[28%] left-1/2 size-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(200,162,74,0.14)_0%,rgba(200,162,74,0.05)_38%,transparent_70%)]"
      />
      <div className="relative flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col items-center gap-5">
          {/* The logo in three layers, so the ring and the hand can move */}
          <div className="relative size-40" role="img" aria-label="Kairos logo">
            <img src="/login/ring.png" alt="" className="kairos-ring absolute inset-0 size-full" />
            <img src="/login/dial.png" alt="" className="absolute inset-0 size-full" />
            <img src="/login/hand.png" alt="" className="kairos-hand absolute inset-0 size-full" />
          </div>
          <div className="kairos-rise flex flex-col items-center gap-1.5 [animation-delay:150ms]">
            <h1 className="num text-sm font-medium tracking-[0.32em] text-foreground">KAIROS TERMINAL</h1>
            <p className="text-sm text-muted-foreground">The right moment, or no trade.</p>
          </div>
        </div>
        <div className="kairos-rise [animation-delay:300ms]">
          <LoginForm />
        </div>
        <p className="kairos-rise text-center text-xs text-muted-foreground [animation-delay:450ms]">
          Kairos is an analysis tool, not financial advice.
        </p>
      </div>
    </main>
  );
}
