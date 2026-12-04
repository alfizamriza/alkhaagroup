export default function ActivityLogLoading() {
  return (
    <div className="flex animate-pulse flex-col gap-6" aria-busy="true" aria-label="Memuat log aktivitas">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="h-10 w-48 rounded-chip bg-surface" />
        <div className="flex gap-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 w-24 rounded-chip bg-surface" />
          ))}
        </div>
      </div>
      <div className="h-36 rounded-card bg-surface" />
      <div className="h-40 rounded-card bg-surface" />
      <div className="h-56 rounded-card bg-surface" />
      <div className="h-64 rounded-card bg-surface" />
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
