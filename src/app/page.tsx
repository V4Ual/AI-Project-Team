import ProjectTeamWorkspace from "@/components/ProjectTeamWorkspace";
import { readITState } from "@/lib/it-store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialState = await readITState();
  return <ProjectTeamWorkspace initialState={initialState} />;
}
