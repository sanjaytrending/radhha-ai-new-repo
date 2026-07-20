export default function LoginLoading() {
  return (
    <div className="min-h-screen bg-brand-navy-900 flex items-center justify-center">
      <div className="w-full max-w-md animate-pulse space-y-6 px-6">
        <div className="h-8 w-40 mx-auto rounded bg-neutral-800" />
        <div className="space-y-4 rounded-2xl bg-neutral-800/50 p-8">
          <div className="h-4 w-24 rounded bg-neutral-700" />
          <div className="h-10 rounded-lg bg-neutral-700" />
          <div className="h-4 w-24 rounded bg-neutral-700" />
          <div className="h-10 rounded-lg bg-neutral-700" />
          <div className="h-11 rounded-lg bg-neutral-700" />
        </div>
      </div>
    </div>
  );
}
