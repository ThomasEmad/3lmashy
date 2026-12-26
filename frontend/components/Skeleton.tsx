/** Placeholders that hold the shape of what is coming.
 *
 * The point is not decoration: each block is the height the real thing will be,
 * so the page does not jump when the data lands. No spinner-only screens.
 */
export function SkeletonLine({ width = "100%", height = 12 }: { width?: string; height?: number }) {
  return <div className="animate-pulse rounded-md bg-line/70" style={{ width, height }} />;
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="card space-y-3 p-4 sm:p-5">
      <SkeletonLine width="55%" height={16} />
      <SkeletonLine width="35%" height={10} />
      <div className="space-y-2 pt-2">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonLine key={index} width={index % 2 === 0 ? "80%" : "65%"} height={10} />
        ))}
      </div>
      <div className="pt-2">
        <SkeletonLine width="40%" height={30} />
      </div>
    </div>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="card divide-y divide-line p-0">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonLine width="60%" height={12} />
            <SkeletonLine width="35%" height={9} />
          </div>
          <SkeletonLine width="60px" height={14} />
        </div>
      ))}
    </div>
  );
}
