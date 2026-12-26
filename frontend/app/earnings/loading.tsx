import { SkeletonList } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="container-page">
      <div className="mb-6 space-y-2">
        <div className="h-7 w-40 animate-pulse rounded-md bg-line/70" />
        <div className="h-3 w-64 animate-pulse rounded-md bg-line/60" />
      </div>
      <SkeletonList count={3} />
    </div>
  );
}
