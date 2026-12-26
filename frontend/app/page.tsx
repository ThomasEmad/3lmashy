import { getCategories, getCurrentUser, getPublicTasks } from "@/lib/api";
import { MapHome } from "@/components/MapHome";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [tasks, categories, user] = await Promise.all([
    getPublicTasks("?page_size=60"),
    getCategories(),
    getCurrentUser(),
  ]);
  return <MapHome tasks={tasks} categories={categories} signedIn={Boolean(user)} />;
}
