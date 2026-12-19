export type AgentStatus = "idle" | "working" | "collaborating" | "completed";

export type ITAgentId =
  | "alex-pm"
  | "kiran-fullstack"
  | "sam-frontend"
  | "riya-backend"
  | "vikram-qa"
  | "zane-devops";

export interface ITAgent {
  id: ITAgentId;
  name: string;
  role: string;
  shortTitle: string;
  specialty: string;
  accentColor: string;
  avatarEmoji: string;
  deskPosition: [number, number, number];
  status: AgentStatus;
  currentTask: string;
  tasksCompleted: number;
}

export type TaskColumn =
  | "Backlog"
  | "In Progress"
  | "Code Review"
  | "QA Testing"
  | "Deployed";

export interface SprintTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  assigneeId: ITAgentId;
  assigneeName: string;
  priority: "High" | "Medium" | "Critical";
  status: TaskColumn;
  createdAt: string;
}

export interface GeneratedAppFile {
  path: string;
  language: string;
  content: string;
}

export interface GeneratedAppBundle {
  appTitle: string;
  appType: string;
  stack?: string;
  summary?: string;
  runCommand?: string;
  hasPreview?: boolean;
  builtAt: string;
  qaPassed: boolean;
  qaReport: string;
  previewHtml: string;
  files: GeneratedAppFile[];
}

export interface ProjectChecklistItem {
  id: string;
  label: string;
  done: boolean;
  ownerId?: ITAgentId;
  source?: "auto" | "manual";
}

export interface ITProject {
  id: string;
  name: string;
  brief: string;
  status: "Planning" | "Active" | "Live";
  createdAt: string;
  checklist?: ProjectChecklistItem[];
  generatedApp?: GeneratedAppBundle;
}

export interface ITActivityLog {
  id: string;
  timestamp: string;
  agentId: ITAgentId;
  agentName: string;
  action: string;
  detail: string;
}

export interface ITChatMessage {
  id: string;
  timestamp: string;
  sender: "user" | "agent";
  agentId: ITAgentId;
  agentName: string;
  content: string;
  actionsTaken?: string[];
  collaborators?: ITAgentId[];
  processLog?: string[];
}

export interface ITState {
  teamName: string;
  agents: ITAgent[];
  projects: ITProject[];
  activeProjectId: string;
  tasks: SprintTask[];
  activityLogs: ITActivityLog[];
  chatHistory: ITChatMessage[];
}
