export default function SuperAdminLoading() {
  return (
    <div className="animate-pulse space-y-6 p-8">
      {/* Header skeleton */}
      <div className="flex items-center justify-between">
        <div className="h-8 w-48 rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="h-9 w-32 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
      </div>
      {/* Stats row skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-neutral-200 dark:bg-neutral-800" />
        ))}
      </div>
      {/* Table skeleton */}
      <div className="h-96 rounded-xl bg-neutral-200 dark:bg-neutral-800" />
    </div>
  );
}
