import { SkeletonCard } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div className="container-page space-y-4">
      <SkeletonCard rows={2} />
      <SkeletonCard rows={4} />
      <SkeletonCard rows={3} />
    </div>
  );
}
