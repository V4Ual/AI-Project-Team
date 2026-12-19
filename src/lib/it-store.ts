import { promises as fs } from "fs";
import path from "path";
import { INITIAL_IT_STATE } from "@/lib/it-seed";
import { ITActivityLog, ITAgentId, ITState } from "@/types/team";

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "project-team-store.json");

let memoryFallback: ITState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function cloneInitialITState(): ITState {
  return JSON.parse(JSON.stringify(INITIAL_IT_STATE)) as ITState;
}

export async function readITState(): Promise<ITState> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as ITState;
    memoryFallback = parsed;
    return parsed;
  } catch {
    if (memoryFallback) return memoryFallback;
    const fresh = cloneInitialITState();
    await writeITState(fresh);
    return fresh;
  }
}

export async function writeITState(state: ITState): Promise<ITState> {
  memoryFallback = state;
  const serialized = JSON.stringify(state, null, 2);

  // Serialize writes and swap atomically via temp file to prevent partial/corrupted JSON
  writeQueue = writeQueue
    .catch(() => {})
    .then(async () => {
      try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        const tmpPath = `${STORE_PATH}.${Date.now()}-${Math.random().toString(36).slice(2, 6)}.tmp`;
        await fs.writeFile(tmpPath, serialized, "utf-8");
        await fs.rename(tmpPath, STORE_PATH);
      } catch {
        // fallback in memory
      }
    });

  await writeQueue;
  return state;
}

export async function resetITState(): Promise<ITState> {
  const fresh = cloneInitialITState();
  return writeITState(fresh);
}

export function appendITLog(
  state: ITState,
  entry: Omit<ITActivityLog, "id" | "timestamp">
): void {
  const log: ITActivityLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  state.activityLogs = [log, ...state.activityLogs].slice(0, 40);
}

export function bumpITAgentCompleted(
  state: ITState,
  agentId: ITAgentId,
  taskSummary: string
): void {
  const agent = state.agents.find((a) => a.id === agentId);
  if (agent) {
    agent.tasksCompleted += 1;
    agent.currentTask = taskSummary;
  }
}
