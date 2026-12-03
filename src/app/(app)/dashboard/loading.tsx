export default function DashboardLoading() {
  return (
    <div className="flex animate-pulse flex-col gap-6" aria-busy="true" aria-label="Memuat dashboard">
      <div className="h-10 w-56 rounded-chip bg-surface" />
      <div className="flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-11 w-24 rounded-chip bg-surface" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-48 rounded-card bg-surface" />
          <div className="h-48 rounded-card bg-surface" />
          <div className="h-56 rounded-card bg-surface sm:col-span-2" />
        </div>
        <div className="h-96 rounded-card bg-surface-dark/80" />
      </div>
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
