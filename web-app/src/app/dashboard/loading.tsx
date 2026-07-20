export default function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-6">
      {/* Stats row skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-28 rounded-xl bg-neutral-100 dark:bg-neutral-900" />
        ))}
      </div>
      {/* Chart area skeleton */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-72 rounded-xl bg-neutral-100 dark:bg-neutral-900" />
        <div className="h-72 rounded-xl bg-neutral-100 dark:bg-neutral-900" />
      </div>
      {/* Table skeleton */}
      <div className="h-64 rounded-xl bg-neutral-100 dark:bg-neutral-900" />
    </div>
  );
}
