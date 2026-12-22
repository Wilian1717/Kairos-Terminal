import { Logo } from "@/components/shell/logo";

import LoginForm from "./login-form";

export const metadata = { title: "Log in · Kairos" };

// No sign-up page: the single owner account is created once in Supabase (spec 13.1)
export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- one small local image, nothing to optimize */}
          <img src="/kairos-logo.png" alt="" width={112} height={112} className="mb-2 size-28" />
          <Logo />
          <p className="text-sm text-muted-foreground">The right moment, or no trade.</p>
        </div>
        <LoginForm />
        <p className="text-center text-xs text-muted-foreground">Kairos is an analysis tool, not financial advice.</p>
      </div>
    </main>
  );
}
