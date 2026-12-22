// Shown instantly while a page's data loads (skeletons, not spinners: spec 13.6)
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <div className="flex flex-col gap-2">
        <div className="h-6 w-44 animate-pulse rounded bg-raised" />
        <div className="h-4 w-72 max-w-full animate-pulse rounded bg-raised" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-raised" />
        ))}
      </div>
      <div className="h-28 animate-pulse rounded-xl bg-raised" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="h-64 animate-pulse rounded-xl bg-raised" />
        <div className="h-64 animate-pulse rounded-xl bg-raised" />
      </div>
    </div>
  );
}
