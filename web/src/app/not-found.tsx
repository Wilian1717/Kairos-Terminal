import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-lg font-medium">Page not found</h1>
      <p className="text-sm text-muted-foreground">Coins look like BTCUSDT. Check the address and try again.</p>
      <Link href="/" className="text-sm text-gold hover:underline">
        Back to the dashboard
      </Link>
    </main>
  );
}
