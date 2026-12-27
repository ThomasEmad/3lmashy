import { getCategories, getCurrentUser, getOpenTaskCount, getPublicTasks } from "@/lib/api";
import { MapHome } from "@/components/MapHome";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [tasks, categories, user] = await Promise.all([
    getPublicTasks("?page_size=60"),
    getCategories(),
    getCurrentUser(),
  ]);
  //: A visitor has no session, so the list answers nothing for him. The count
  //: and the catalogue are what he gets instead of an empty map.
  const open = user ? null : await getOpenTaskCount();
  return (
    <MapHome
      tasks={tasks}
      categories={categories}
      signedIn={Boolean(user)}
      openCount={open?.open_tasks ?? null}
    />
  );
}
