import Skeleton from "@/components/ui/skeleton";

export default function LoadingPoin() {
  return (
    <main className="flex flex-col gap-4 px-4 pt-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full rounded-lg" />
      <Skeleton className="h-40 w-full rounded-lg" />
      <Skeleton className="h-40 w-full rounded-lg" />
    </main>
  );
}
