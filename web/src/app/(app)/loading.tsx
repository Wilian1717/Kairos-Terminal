// Shown instantly while a page's data loads (skeletons, not spinners: spec 13.6)
export default function Loading() {
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_400px]" aria-busy>
      <div className="flex gap-1 lg:flex-col">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-14 min-w-36 animate-pulse rounded-lg bg-raised lg:min-w-0" />
        ))}
      </div>
      <div className="h-[400px] animate-pulse rounded-xl bg-raised md:h-[520px]" />
      <div className="h-[520px] animate-pulse rounded-xl bg-raised lg:col-start-2 xl:col-start-auto" />
    </div>
  );
}
