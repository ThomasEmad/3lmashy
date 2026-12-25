import { getCategories, getPublicTasks } from "@/lib/api";
import { MapHome } from "@/components/MapHome";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [tasks, categories] = await Promise.all([getPublicTasks("?page_size=60"), getCategories()]);
  return <MapHome tasks={tasks} categories={categories} />;
}
