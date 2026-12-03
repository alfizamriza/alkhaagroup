export default function AppLoading() {
  return (
    <div className="flex animate-pulse flex-col gap-6" aria-busy="true">
      <div className="h-10 w-56 rounded-chip bg-surface" />
      <div className="h-64 rounded-card bg-surface" />
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
