"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Box,
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  FolderOpen,
  History,
  ListChecks,
  ListTodo,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import HROfficeScene from "@/components/HROfficeScene";
import { ITAgentId, ITState } from "@/types/team";

interface ProjectTeamWorkspaceProps {
  initialState: ITState;
}

const STARTER_PROMPTS = [
  "Build app: Expense Tracker",
  "Build app: Todo Manager",
  "Assign Sam to build dark UI",
  "Show tasks",
];

export default function ProjectTeamWorkspace({
  initialState,
}: ProjectTeamWorkspaceProps) {
  const [state, setState] = useState<ITState>(initialState);
  const [selectedAgentId, setSelectedAgentId] = useState<ITAgentId>("alex-pm");
  const [cameraPreset, setCameraPreset] = useState<"overview" | "hub" | "selected">(
    "overview"
  );
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [activeCollaborators, setActiveCollaborators] = useState<string[]>([]);
  const [prompt, setPrompt] = useState("");
  const [pendingUserMsg, setPendingUserMsg] = useState<{ id: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveStage, setLiveStage] = useState<string>("");
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [liveStreamPreview, setLiveStreamPreview] = useState<string>("");
  const [leftView, setLeftView] = useState<"3d" | "tasks" | "preview" | "logs">("3d");
  const [previewMode, setPreviewMode] = useState<"app" | "code">("app");
  const [selectedFilePath, setSelectedFilePath] = useState<string>("");
  const [editingFile, setEditingFile] = useState<boolean>(false);
  const [editDraft, setEditDraft] = useState<string>("");
  const [buildStack, setBuildStack] = useState<string>("");
  const [newChecklistLabel, setNewChecklistLabel] = useState<string>("");
  const [newTaskTitle, setNewTaskTitle] = useState<string>("");
  const [newTaskAssignee, setNewTaskAssignee] = useState<ITAgentId>("kiran-fullstack");
  const [newTaskPriority, setNewTaskPriority] = useState<"Critical" | "High" | "Medium">("High");
  const [showNewProjectModal, setShowNewProjectModal] = useState<boolean>(false);
  const [newProjName, setNewProjName] = useState<string>("");
  const [newProjBrief, setNewProjBrief] = useState<string>("");
  const [runOutput, setRunOutput] = useState<{ label: string; ok: boolean; text: string } | null>(null);
  const [ttsBackend, setTtsBackend] = useState<string>("");
  const [verifyReport, setVerifyReport] = useState<{
    projectId: string;
    passed: boolean;
    summary: string;
    checks: Array<{ name: string; status: "PASS" | "WARN" | "FAIL"; detail: string }>;
  } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [greeting, setGreeting] = useState<{ label: string; emoji: string; timeStr: string }>({
    label: "Welcome",
    emoji: "✨",
    timeStr: "",
  });
  const [toast, setToast] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [speakingAgentId, setSpeakingAgentId] = useState<string | null>(null);

  const [aiStatus, setAiStatus] = useState<{
    provider: "antigravity" | "gemini" | "openai" | "ollama" | "unconfigured";
    configured: boolean;
    model?: string;
    baseUrl?: string;
    agySessionId?: string | null;
  }>({ provider: "unconfigured", configured: false, agySessionId: null });
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiProviderInput, setAiProviderInput] = useState<
    "antigravity" | "gemini" | "openai" | "ollama"
  >("antigravity");
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [aiModelInput, setAiModelInput] = useState("");
  const [aiBaseUrlInput, setAiBaseUrlInput] = useState("http://127.0.0.1:11434");

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const collabTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const playbackTokenRef = useRef(0);
  const playbackResolverRef = useRef<(() => void) | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(
    new Set(initialState.chatHistory.map((m) => m.id))
  );

  const refreshAIStatus = () => {
    fetch("/api/ai/settings")
      .then((r) => r.json())
      .then(
        (d: {
          provider: "antigravity" | "gemini" | "openai" | "ollama" | "unconfigured";
          configured: boolean;
          model?: string;
          baseUrl?: string;
          agySessionId?: string | null;
        }) => {
          setAiStatus(d);
          if (
            d.provider === "antigravity" ||
            d.provider === "gemini" ||
            d.provider === "openai" ||
            d.provider === "ollama"
          ) {
            setAiProviderInput(d.provider);
          }
          if (d.model) setAiModelInput(d.model);
          if (d.baseUrl) setAiBaseUrlInput(d.baseUrl);
        }
      )
      .catch(() => {});
  };

  useEffect(() => {
    refreshAIStatus();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.chatHistory.length, pendingUserMsg, liveLogs.length, busy]);

  const clearActiveAudioHandles = () => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (playbackResolverRef.current) {
      const res = playbackResolverRef.current;
      playbackResolverRef.current = null;
      res();
    }
  };

  const stopSpeaking = () => {
    playbackTokenRef.current += 1;
    clearActiveAudioHandles();
    setSpeakingMsgId(null);
    setSpeakingAgentId(null);
  };

  const speakSingle = async (
    msgId: string,
    rawText: string,
    agentId: string | undefined,
    token: number
  ): Promise<void> => {
    if (playbackTokenRef.current !== token) return;

    const cleanText = rawText
      .replace(/```[\s\S]*?```/g, " Check the workspace screen for the generated code. ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[*_`#>]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanText) return;

    const resolvedAgentId = agentId ?? selectedAgentId;
    clearActiveAudioHandles();
    setSpeakingMsgId(msgId);
    setSpeakingAgentId(resolvedAgentId);

    const speakWithBrowserFallback = (): Promise<void> =>
      new Promise((resolve) => {
        if (
          playbackTokenRef.current !== token ||
          typeof window === "undefined" ||
          !("speechSynthesis" in window)
        ) {
          resolve();
          return;
        }
        playbackResolverRef.current = resolve;
        const utter = new SpeechSynthesisUtterance(cleanText.slice(0, 900));
        const voiceProfiles: Record<
          string,
          { female: boolean; rate: number; pitch: number; hints: string[] }
        > = {
          "alex-pm": { female: false, rate: 1.0, pitch: 1.0, hints: ["andrew", "david", "guy"] },
          "kiran-fullstack": { female: true, rate: 1.06, pitch: 1.15, hints: ["neerja", "heera", "zira"] },
          "sam-frontend": { female: false, rate: 1.12, pitch: 1.18, hints: ["ryan", "mark", "george"] },
          "riya-backend": { female: true, rate: 0.96, pitch: 0.92, hints: ["ava", "aria", "hazel", "zira"] },
          "vikram-qa": { female: false, rate: 0.92, pitch: 0.88, hints: ["prabhat", "ravi", "george"] },
          "zane-devops": { female: false, rate: 1.06, pitch: 0.78, hints: ["christopher", "steffan", "mark"] },
        };
        const profile = voiceProfiles[resolvedAgentId] ?? voiceProfiles["alex-pm"];
        const voices = window.speechSynthesis.getVoices();
        let match = voices.find((v) =>
          profile.hints.some((h) => v.name.toLowerCase().includes(h))
        );
        if (!match) {
          const pool = voices.filter((v) => {
            const n = v.name.toLowerCase();
            const looksFemale =
              n.includes("zira") || n.includes("female") || n.includes("aria") || n.includes("neerja") || n.includes("hazel") || n.includes("ava");
            return profile.female ? looksFemale : !looksFemale;
          });
          const idxMap: Record<string, number> = {
            "alex-pm": 0,
            "kiran-fullstack": 0,
            "sam-frontend": 1,
            "riya-backend": 1,
            "vikram-qa": 2,
            "zane-devops": 3,
          };
          if (pool.length > 0) {
            match = pool[(idxMap[resolvedAgentId] ?? 0) % pool.length];
          }
        }
        if (match) utter.voice = match;
        utter.rate = profile.rate;
        utter.pitch = profile.pitch;
        const done = () => {
          if (playbackResolverRef.current === resolve) {
            playbackResolverRef.current = null;
          }
          resolve();
        };
        utter.onend = done;
        utter.onerror = done;
        window.speechSynthesis.speak(utter);
      });

    try {
      const res = await fetch("/api/it/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText, agentId: resolvedAgentId }),
      });

      if (playbackTokenRef.current !== token) return;

      const contentType = res.headers.get("content-type") ?? "";
      const backendHeader = res.headers.get("x-tts-backend") ?? "";
      if (res.ok && contentType.startsWith("audio/")) {
        setTtsBackend(backendHeader || "python");
        const blob = await res.blob();
        if (playbackTokenRef.current !== token) return;
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        await new Promise<void>((resolve) => {
          playbackResolverRef.current = resolve;
          const audio = new Audio(url);
          audioRef.current = audio;
          const finish = () => {
            if (playbackResolverRef.current === resolve) {
              playbackResolverRef.current = null;
            }
            resolve();
          };
          audio.onended = finish;
          audio.onerror = () => {
            void speakWithBrowserFallback().then(finish);
          };
          void audio.play().catch(() => {
            void speakWithBrowserFallback().then(finish);
          });
        });
        return;
      }
    } catch {
      // Fallback to browser synthesis
    }

      if (playbackTokenRef.current === token) {
      setTtsBackend("browser");
      await speakWithBrowserFallback();
    }
  };

  const speakAnswer = async (msgId: string, rawText: string, agentId?: string) => {
    stopSpeaking();
    const token = playbackTokenRef.current;
    await speakSingle(msgId, rawText, agentId, token);
    if (playbackTokenRef.current === token) {
      setSpeakingMsgId(null);
      setSpeakingAgentId(null);
    }
  };

  const speakSequence = async (
    messages: Array<{ id: string; content: string; agentId?: string }>
  ) => {
    if (messages.length === 0) return;
    stopSpeaking();
    const token = playbackTokenRef.current;
    for (const msg of messages) {
      if (playbackTokenRef.current !== token) break;
      await speakSingle(msg.id, msg.content, msg.agentId, token);
    }
    if (playbackTokenRef.current === token) {
      setSpeakingMsgId(null);
      setSpeakingAgentId(null);
    }
  };

  useEffect(() => {
    const newMessages = state.chatHistory.filter(
      (m) => !seenMessageIdsRef.current.has(m.id)
    );
    if (newMessages.length === 0) return;
    newMessages.forEach((m) => seenMessageIdsRef.current.add(m.id));

    const newAgentReplies = newMessages.filter((m) => m.sender === "agent");
    if (voiceEnabled && newAgentReplies.length > 0) {
      void speakSequence(newAgentReplies);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.chatHistory, voiceEnabled]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!busy) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    const updateGreeting = () => {
      const now = new Date();
      const hr = now.getHours();
      let label = "Good Night";
      let emoji = "🌙";
      if (hr >= 5 && hr < 12) {
        label = "Good Morning";
        emoji = "☀️";
      } else if (hr >= 12 && hr < 17) {
        label = "Good Afternoon";
        emoji = "🌤️";
      } else if (hr >= 17 && hr < 21) {
        label = "Good Evening";
        emoji = "🌆";
      }
      const timeStr = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setGreeting({ label, emoji, timeStr });
    };
    updateGreeting();
    const id = setInterval(updateGreeting, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3800);
  };

  const pulseCollaborators = (ids: string[], keepAlive = false) => {
    if (collabTimerRef.current) clearTimeout(collabTimerRef.current);
    setActiveCollaborators(ids);
    if (!keepAlive) {
      collabTimerRef.current = setTimeout(() => {
        setActiveCollaborators([]);
      }, 4500);
    }
  };

  const handleSelectAgent = (id: string) => {
    setSelectedAgentId(id as ITAgentId);
    setCameraPreset("selected");
    setCameraTrigger((n) => n + 1);
  };

  const handleSendCommand = async (customPrompt?: string) => {
    const text = (customPrompt ?? prompt).trim();
    if (!text || busy) return;
    if (!customPrompt) setPrompt("");

    setPendingUserMsg({ id: `pending-${Date.now()}`, content: text });
    setBusy(true);
    setLiveStage("Connecting to AI process...");
    setLiveLogs([]);
    setLiveStreamPreview("");
    // Scope initial active animation strictly to the addressed agent (or full team on app build / whole-team greeting)
    const lower = text.toLowerCase();
    const isAppBuild = /\b(build|create|make)\s+(an?\s+)?(app|application|website|tool|project)\b/i.test(lower);
    const isTeamRollCall = /\b(everyone|everybody|all\s+of\s+you|whole\s+team|all\s+agents|one\s+by\s+one|say\s+(hi|hello|bye)|team)\b/i.test(lower);
    const isVerifyAsk = /\b(test\s+it|run\s+tests?|verify|check\s+all\s+case|all\s+cases?|all\s+feature|qa\s+check|live\s+production)\b/i.test(lower);
    const mentionedAgent =
      state.agents.find((a) =>
        new RegExp(`@${a.name.toLowerCase()}\\b`).test(lower)
      ) ??
      (/\b@?vikaram\b/.test(lower)
        ? state.agents.find((a) => a.id === "vikram-qa")
        : state.agents.find((a) =>
            new RegExp(`\\b${a.name.toLowerCase()}\\b`).test(lower)
          ));
    const initialTargets: string[] =
      isAppBuild || isTeamRollCall
        ? ["alex-pm", "kiran-fullstack", "sam-frontend", "riya-backend", "vikram-qa", "zane-devops"]
        : [mentionedAgent ? mentionedAgent.id : isVerifyAsk ? "vikram-qa" : selectedAgentId];
    pulseCollaborators(initialTargets, true);

    try {
      const res = await fetch("/api/it/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text, agentId: selectedAgentId }),
      });

      if (!res.body) throw new Error("No response stream received.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;

          const event = JSON.parse(line.slice(6)) as {
            type: "status" | "chunk" | "done" | "error";
            message?: string;
            text?: string;
            state?: ITState;
            builtApp?: boolean;
            error?: string;
            needsConfig?: boolean;
            result?: {
              primaryAgentId: ITAgentId;
              collaborators: ITAgentId[];
              actionsTaken: string[];
            };
          };

          if (event.type === "status" && event.message) {
            setLiveStage(event.message);
            setLiveLogs((prev) => [...prev.slice(-6), event.message!]);
          } else if (event.type === "chunk" && event.text) {
            setLiveStreamPreview((prev) => (prev + event.text).slice(-500));
          } else if (event.type === "done") {
            setPendingUserMsg(null);
            if (event.state) setState(event.state);
            if (event.builtApp) {
              setLeftView("preview");
              const nextProj = event.state?.projects.find(
                (p) => p.id === event.state?.activeProjectId
              );
              const nextBundle = nextProj?.generatedApp;
              setPreviewMode(nextBundle?.previewHtml ? "app" : "code");
              setSelectedFilePath(nextBundle?.files?.[0]?.path ?? "");
            }
            if (event.result) {
              setSelectedAgentId(event.result.primaryAgentId);
              pulseCollaborators(event.result.collaborators, false);
              if (event.result.actionsTaken.length > 0) {
                showToast(event.result.actionsTaken[0]);
              }
            }
          } else if (event.type === "error") {
            setPendingUserMsg(null);
            if (!customPrompt) setPrompt(text);
            if (event.needsConfig) setShowAIModal(true);
            showToast(event.error || "Failed to process task.");
            setActiveCollaborators([]);
          }
        }
      }
    } catch (err) {
      setPendingUserMsg(null);
      if (!customPrompt) setPrompt(text);
      showToast(err instanceof Error ? err.message : "Request failed.");
      setActiveCollaborators([]);
    } finally {
      setPendingUserMsg(null);
      setBusy(false);
      setLiveStage("");
      refreshAIStatus();
    }
  };

  const handleBuildActiveProject = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    setBusy(true);
    setLiveStage(`Building "${activeProj.name}"${buildStack ? ` [${buildStack}]` : ""}...`);
    setLiveLogs([`Started build for "${activeProj.name}"`]);
    setLiveStreamPreview("");
    pulseCollaborators(
      ["alex-pm", "kiran-fullstack", "sam-frontend", "riya-backend", "vikram-qa", "zane-devops"],
      true
    );

    try {
      const res = await fetch("/api/it/build", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          projectId: activeProj.id,
          stack: buildStack || undefined,
          stream: true,
        }),
      });
      if (!res.body) throw new Error("No build stream received.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const ev = JSON.parse(line.slice(6)) as {
            type: "status" | "chunk" | "done" | "error";
            message?: string;
            text?: string;
            state?: ITState;
            qaPassed?: boolean;
            error?: string;
            needsConfig?: boolean;
          };

          if (ev.type === "status" && ev.message) {
            setLiveStage(ev.message);
            setLiveLogs((prev) => [...prev.slice(-6), ev.message!]);
          } else if (ev.type === "chunk" && ev.text) {
            setLiveStreamPreview((prev) => (prev + ev.text).slice(-500));
          } else if (ev.type === "done") {
            if (ev.state) setState(ev.state);
            const nextProj = ev.state?.projects.find((p) => p.id === activeProj.id);
            const nextBundle = nextProj?.generatedApp;
            setLeftView("preview");
            setPreviewMode(nextBundle?.previewHtml ? "app" : "code");
            setSelectedFilePath(nextBundle?.files?.[0]?.path ?? "");
            const stackLabel = nextBundle?.stack ? ` [${nextBundle.stack}]` : "";
            showToast(
              ev.qaPassed === false
                ? `Built "${activeProj.name}" with QA warnings${stackLabel}`
                : `Built "${activeProj.name}"${stackLabel}`
            );
            pulseCollaborators(["vikram-qa", "zane-devops"], false);
          } else if (ev.type === "error") {
            if (ev.needsConfig) setShowAIModal(true);
            showToast(ev.error || "Build failed.");
            setActiveCollaborators([]);
          }
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Build failed.");
      setActiveCollaborators([]);
    } finally {
      setBusy(false);
      setLiveStage("");
      refreshAIStatus();
    }
  };

  const handleSelectProject = async (projectId: string) => {
    if (busy || projectId === state.activeProjectId) return;
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "selectProject", projectId }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) {
        setState(data.state);
        const proj = data.state.projects.find((p) => p.id === projectId);
        const bundle = proj?.generatedApp;
        setSelectedFilePath(bundle?.files?.[0]?.path ?? "");
        setPreviewMode(bundle?.previewHtml ? "app" : "code");
      }
    } catch {
      showToast("Failed to switch project.");
    }
  };

  const handleDeleteProject = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (busy || !activeProj || state.projects.length <= 1) return;
    if (!window.confirm(`Delete project "${activeProj.name}" and its tasks/files?`)) {
      return;
    }
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteProject", projectId: activeProj.id }),
      });
      const data = (await res.json()) as { state?: ITState; error?: string };
      if (!res.ok) {
        showToast(data.error || "Failed to delete project.");
        return;
      }
      if (data.state) {
        setState(data.state);
        setSelectedFilePath("");
        showToast(`Deleted "${activeProj.name}"`);
      }
    } catch {
      showToast("Failed to delete project.");
    }
  };

  const handleUpdateTask = async (
    taskId: string,
    updates: {
      assigneeId?: ITAgentId;
      priority?: "High" | "Medium" | "Critical";
      status?: "Backlog" | "In Progress" | "Code Review" | "QA Testing" | "Deployed";
    }
  ) => {
    if (busy) return;
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "updateTask", taskId, updates }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) setState(data.state);
    } catch {
      showToast("Failed to update task.");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (busy) return;
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteTask", taskId }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) setState(data.state);
    } catch {
      showToast("Failed to delete task.");
    }
  };

  const handleAddChecklistItem = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    const label = newChecklistLabel.trim();
    if (!label || !activeProj || busy) return;
    setNewChecklistLabel("");
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "addChecklistItem",
          projectId: activeProj.id,
          label,
          ownerId: selectedAgentId,
        }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) setState(data.state);
    } catch {
      showToast("Failed to add checklist item.");
    }
  };

  const handleToggleChecklistItem = async (checklistId: string, done: boolean) => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggleChecklistItem",
          projectId: activeProj.id,
          checklistId,
          done,
        }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) setState(data.state);
    } catch {
      showToast("Failed to update checklist.");
    }
  };

  const handleDeleteChecklistItem = async (checklistId: string) => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "deleteChecklistItem",
          projectId: activeProj.id,
          checklistId,
        }),
      });
      const data = (await res.json()) as { state?: ITState };
      if (data.state) setState(data.state);
    } catch {
      showToast("Failed to remove checklist item.");
    }
  };

  const handleVerifyProject = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    setBusy(true);
    setLiveStage(`Vikram QA: Running automated checks on "${activeProj.name}"...`);
    pulseCollaborators(["vikram-qa"], true);
    try {
      const res = await fetch("/api/it/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: activeProj.id }),
      });
      const data = (await res.json()) as {
        state?: ITState;
        report?: {
          projectId: string;
          passed: boolean;
          summary: string;
          checks: Array<{ name: string; status: "PASS" | "WARN" | "FAIL"; detail: string }>;
        };
        collaborators?: string[];
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error || "Verification failed.");
        return;
      }
      if (data.state) setState(data.state);
      if (data.report) {
        setVerifyReport(data.report);
        showToast(data.report.summary);
      }
      setLeftView("tasks");
      pulseCollaborators(data.collaborators ?? ["vikram-qa"], false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
      setLiveStage("");
    }
  };

  const handleCreateProject = async () => {
    const name = newProjName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "createProject",
          project: { name, brief: newProjBrief.trim() || name },
        }),
      });
      const data = (await res.json()) as { state?: ITState; collaborators?: string[] };
      if (data.state) {
        setState(data.state);
        setSelectedFilePath("");
        setVerifyReport(null);
        setRunOutput(null);
        setShowNewProjectModal(false);
        setNewProjName("");
        setNewProjBrief("");
        setLeftView("tasks");
        showToast(`Created project "${name}"`);
      }
      if (data.collaborators) pulseCollaborators(data.collaborators, false);
    } finally {
      setBusy(false);
    }
  };

  const handleAddTask = async () => {
    const title = newTaskTitle.trim();
    if (!title || busy) return;
    setNewTaskTitle("");
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "addTask",
          task: {
            title,
            description: title,
            assigneeId: newTaskAssignee,
            priority: newTaskPriority,
          },
        }),
      });
      const data = (await res.json()) as { state?: ITState; collaborators?: string[] };
      if (data.state) setState(data.state);
      if (data.collaborators) pulseCollaborators(data.collaborators, false);
    } catch {
      showToast("Failed to add task.");
    }
  };

  const handleRunFacility = async (
    action: "install" | "build" | "lint" | "test" | "open-folder"
  ) => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    setBusy(true);
    setLiveStage(`Running ${action} on "${activeProj.name}"...`);
    pulseCollaborators(
      action === "install" || action === "build" || action === "open-folder"
        ? ["zane-devops"]
        : ["vikram-qa"],
      true
    );
    try {
      const res = await fetch("/api/it/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: activeProj.id, action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        error?: string;
        state?: ITState;
        report?: {
          projectId: string;
          passed: boolean;
          summary: string;
          checks: Array<{ name: string; status: "PASS" | "WARN" | "FAIL"; detail: string }>;
        };
      };
      if (data.state) setState(data.state);
      if (data.report) setVerifyReport(data.report);
      setRunOutput({
        label: action,
        ok: Boolean(res.ok && data.ok),
        text: data.output || data.error || "Done.",
      });
      showToast(
        res.ok && data.ok
          ? `${action.toUpperCase()} succeeded`
          : data.error || `${action.toUpperCase()} finished with errors`
      );
      pulseCollaborators(
        action === "install" || action === "build" ? ["zane-devops"] : ["vikram-qa"],
        false
      );
    } catch (err) {
      setRunOutput({
        label: action,
        ok: false,
        text: err instanceof Error ? err.message : "Request failed.",
      });
      showToast(`Failed to run ${action}.`);
    } finally {
      setBusy(false);
      setLiveStage("");
    }
  };

  const handleAutoFixQA = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    if (!activeProj || busy) return;
    setBusy(true);
    setLiveStage(`Kiran + Vikram auto-fixing "${activeProj.name}"...`);
    pulseCollaborators(["kiran-fullstack", "vikram-qa"], true);
    try {
      const errorLog = [
        runOutput && !runOutput.ok ? runOutput.text : "",
        verifyReport && !verifyReport.passed
          ? verifyReport.checks
              .filter((c) => c.status !== "PASS")
              .map((c) => `[${c.status}] ${c.name}: ${c.detail}`)
              .join("\n")
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const res = await fetch("/api/it/fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: activeProj.id, errorLog }),
      });
      const data = (await res.json()) as {
        summary?: string;
        error?: string;
        needsConfig?: boolean;
        state?: ITState;
        report?: {
          projectId: string;
          passed: boolean;
          summary: string;
          checks: Array<{ name: string; status: "PASS" | "WARN" | "FAIL"; detail: string }>;
        };
      };
      if (!res.ok) {
        if (data.needsConfig) setShowAIModal(true);
        showToast(data.error || "Auto-fix failed.");
        return;
      }
      if (data.state) setState(data.state);
      if (data.report) setVerifyReport(data.report);
      setRunOutput({
        label: "auto-fix",
        ok: Boolean(data.report?.passed ?? true),
        text: `${data.summary ?? "Patched files."}\n${data.report?.summary ?? ""}`.trim(),
      });
      showToast(data.summary || "Auto-fix applied!");
      pulseCollaborators(["kiran-fullstack", "vikram-qa"], false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Auto-fix failed.");
    } finally {
      setBusy(false);
      setLiveStage("");
      refreshAIStatus();
    }
  };

  const handleSaveEditedFile = async () => {
    const activeProj =
      state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
    const targetFile =
      activeProj?.generatedApp?.files?.find((f) => f.path === selectedFilePath) ??
      activeProj?.generatedApp?.files?.[0];
    if (!activeProj || !targetFile || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/it/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: activeProj.id,
          filePath: targetFile.path,
          content: editDraft,
        }),
      });
      const data = (await res.json()) as { state?: ITState; error?: string };
      if (!res.ok) {
        showToast(data.error || "Failed to save file.");
        return;
      }
      if (data.state) setState(data.state);
      setEditingFile(false);
      showToast(`Saved ${targetFile.path}`);
    } catch {
      showToast("Failed to save file.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceTask = async (taskId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/it/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "advanceTask", taskId }),
      });
      const data = (await res.json()) as { state?: ITState; collaborators?: string[] };
      if (data.state) setState(data.state);
      if (data.collaborators) pulseCollaborators(data.collaborators, false);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (busy) return;
    if (
      !window.confirm(
        "Reset the entire workspace? This clears all projects, tasks, checklists, chat history, and the active agy session."
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/it", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const fresh = (await res.json()) as ITState;
      setState(fresh);
      setActiveCollaborators([]);
      setLiveLogs([]);
      setLiveStreamPreview("");
      setSelectedFilePath("");
      setLeftView("3d");
      refreshAIStatus();
      showToast("Workspace reset");
    } finally {
      setBusy(false);
    }
  };

  const selectedAgent =
    state.agents.find((a) => a.id === selectedAgentId) ?? state.agents[0];
  const activeProject =
    state.projects.find((p) => p.id === state.activeProjectId) ?? state.projects[0];
  const projectTasks = state.tasks.filter((t) => t.projectId === activeProject?.id);
  const builtBundle = activeProject?.generatedApp;
  const activeBundleFile =
    builtBundle?.files?.find((f) => f.path === selectedFilePath) ??
    builtBundle?.files?.[0];
  const hasLivePreview = Boolean(builtBundle?.previewHtml);

  const handleDownloadActiveFile = () => {
    if (!builtBundle || !activeProject) return;
    const isCodeDownload = previewMode === "code" || !builtBundle.previewHtml;
    const content = isCodeDownload
      ? activeBundleFile?.content ?? builtBundle.previewHtml
      : builtBundle.previewHtml;
    if (!content) return;
    const fileName = isCodeDownload && activeBundleFile
      ? activeBundleFile.path.split("/").pop() || activeBundleFile.path
      : `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="flex flex-col overflow-hidden bg-[#060913] text-slate-100"
      style={{ height: "100dvh", width: "100%" }}
    >
      {/* Compact Single-Row Header */}
      <header className="shrink-0 border-b border-slate-800/80 bg-[#070b17]/95 px-4 py-2">
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-sm font-bold text-white sm:text-base">
                {state.teamName}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200">
                <span>{greeting.emoji}</span>
                <span>{greeting.label}</span>
                {greeting.timeStr && (
                  <span className="text-slate-400">• {greeting.timeStr}</span>
                )}
              </span>
              <div className="hidden items-center gap-1.5 lg:flex">
                <select
                  aria-label="Active Project"
                  value={activeProject?.id ?? ""}
                  onChange={(e) => void handleSelectProject(e.target.value)}
                  className="max-w-[180px] rounded-lg border border-slate-800 bg-slate-900 px-2 py-0.5 text-xs text-slate-200 outline-none hover:border-slate-700"
                >
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowNewProjectModal(true)}
                  title="Create new project"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  New
                </button>
                {state.projects.length > 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteProject()}
                    title="Delete active project"
                    className="rounded-lg border border-slate-800 bg-slate-900 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {busy && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                {aiStatus.provider === "antigravity" ? "agy working" : "Working"} ({elapsedSec}s)
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAIModal(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                aiStatus.configured
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                  : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              {aiStatus.configured
                ? `AI: ${aiStatus.provider.toUpperCase()}`
                : "Connect Live AI"}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-700 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3 w-3" />
              ) : (
                <Maximize2 className="h-3 w-3" />
              )}
              {isFullscreen ? "Exit Full" : "Full Screen"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-slate-700 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-cyan-200 shadow-2xl backdrop-blur">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          {toast}
        </div>
      )}

      {/* Side-by-Side Single-Screen Workspace (Left: 3D View / Tasks / App, Right: Chat) */}
      <main className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-hidden p-3 sm:flex-row">
        {/* LEFT PANE: 3D View + Quick Switch to Tasks / Built App */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden sm:w-[58%] sm:flex-none">
          {/* Compact Left View Switcher Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLeftView("3d")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  leftView === "3d"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                3D Office
              </button>
              <button
                type="button"
                onClick={() => setLeftView("tasks")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  leftView === "tasks"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ListTodo className="h-3.5 w-3.5" />
                Tasks ({projectTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftView("preview")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  leftView === "preview"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Play className="h-3.5 w-3.5" />
                Built App {builtBundle ? (builtBundle.qaPassed ? "• Live" : "• QA") : ""}
              </button>
              <button
                type="button"
                onClick={() => setLeftView("logs")}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ${
                  leftView === "logs"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <History className="h-3.5 w-3.5" />
                Logs ({state.activityLogs.length})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Target Tech Stack"
                value={buildStack}
                onChange={(e) => setBuildStack(e.target.value)}
                disabled={busy}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200 outline-none disabled:opacity-50"
              >
                <option value="">Auto Stack</option>
                <option value="Next.js + TypeScript">Next.js + TS</option>
                <option value="React + Vite">React + Vite</option>
                <option value="Node.js + Express">Node.js + Express</option>
                <option value="Python + FastAPI">Python + FastAPI</option>
                <option value="PHP">PHP</option>
                <option value="HTML/CSS/JS">HTML/CSS/JS</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyProject()}
                title="Run real automated QA checks on project files"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <ShieldCheck className="h-3 w-3" />
                Verify QA
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleBuildActiveProject}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {builtBundle ? "Rebuild" : "Build App"}
              </button>
            </div>
          </div>

          {/* Left Pane Main Content (fills remaining screen height) */}
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-800/80 bg-[#060b18]">
            {leftView === "3d" && (
              <>
                <HROfficeScene
                  agents={state.agents}
                  selectedAgentId={selectedAgent.id}
                  activeCollaborators={activeCollaborators}
                  speakingAgentId={speakingAgentId}
                  cameraPreset={cameraPreset}
                  cameraTrigger={cameraTrigger}
                  departmentKey="project-team"
                  departmentTitle="PROJECT BUILDING TEAM"
                  floorSubtitle="LIVE AI WORKSPACE  •  3D OFFICE"
                  onSelectAgent={handleSelectAgent}
                />

                {/* Top Camera Overlay */}
                <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                  <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-950/80 p-1 backdrop-blur">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraPreset("overview");
                        setCameraTrigger((n) => n + 1);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                        cameraPreset === "overview"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      <Camera className="h-3 w-3" />
                      Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraPreset("hub");
                        setCameraTrigger((n) => n + 1);
                      }}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                        cameraPreset === "hub"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      Hub
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraPreset("selected");
                        setCameraTrigger((n) => n + 1);
                      }}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                        cameraPreset === "selected"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      Focus {selectedAgent.name}
                    </button>
                  </div>

                  {busy && (
                    <span className="inline-flex max-w-[290px] items-center gap-1.5 truncate rounded-xl border border-cyan-500/50 bg-slate-950/90 px-3 py-1 text-[11px] font-medium text-cyan-200 shadow-lg backdrop-blur">
                      <span className="h-2 w-2 shrink-0 animate-ping rounded-full bg-cyan-400" />
                      <span className="truncate">
                        {liveStage || "Team coding & working"} ({elapsedSec}s)
                      </span>
                    </span>
                  )}
                </div>

                {/* Bottom Agent Pills */}
                <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap justify-center gap-1.5">
                  {state.agents.map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => handleSelectAgent(ag.id)}
                      className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur transition ${
                        ag.id === selectedAgent.id
                          ? "border-white/50 bg-slate-900/95 text-white"
                          : "border-slate-800 bg-slate-950/80 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          activeCollaborators.includes(ag.id) ? "animate-ping" : ""
                        }`}
                        style={{ backgroundColor: ag.accentColor }}
                      />
                      <span>{ag.name}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {leftView === "tasks" && (
              <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
                {verifyReport && verifyReport.projectId === activeProject?.id && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      verifyReport.passed
                        ? "border-emerald-500/40 bg-emerald-950/20"
                        : "border-amber-500/40 bg-amber-950/20"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                        <ShieldCheck
                          className={`h-4 w-4 ${
                            verifyReport.passed ? "text-emerald-400" : "text-amber-400"
                          }`}
                        />
                        {verifyReport.summary}
                      </span>
                      <button
                        type="button"
                        onClick={() => setVerifyReport(null)}
                        className="text-[10px] text-slate-400 hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="space-y-1">
                      {verifyReport.checks.map((chk, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 rounded-lg bg-slate-950/70 px-2.5 py-1 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-slate-200">{chk.name}:</span>{" "}
                            <span className="text-slate-400">{chk.detail}</span>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              chk.status === "PASS"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : chk.status === "WARN"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {chk.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Per-Project Intelligent Checklist */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <ListChecks className="h-4 w-4 text-emerald-400" />
                      <span>Project Checklist</span>
                    </div>
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-emerald-300">
                      {(activeProject?.checklist ?? []).filter((c) => c.done).length}/
                      {(activeProject?.checklist ?? []).length} Done
                    </span>
                  </div>
                  {(activeProject?.checklist ?? []).length > 0 ? (
                    <ul className="space-y-1.5">
                      {(activeProject?.checklist ?? []).map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={(e) =>
                                void handleToggleChecklistItem(item.id, e.target.checked)
                              }
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            <span
                              className={`truncate ${
                                item.done ? "text-slate-500 line-through" : "text-slate-200"
                              }`}
                            >
                              {item.label}
                            </span>
                          </label>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.source === "auto" && (
                              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] text-indigo-300">
                                auto
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteChecklistItem(item.id)}
                              title="Remove item"
                              className="text-slate-500 hover:text-rose-300"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      No checklist items yet — add one below or build the project to auto-populate QA gates.
                    </p>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddChecklistItem();
                    }}
                    className="mt-2.5 flex gap-2"
                  >
                    <input
                      value={newChecklistLabel}
                      onChange={(e) => setNewChecklistLabel(e.target.value)}
                      placeholder="Add checklist item (e.g. Auth flow tested)..."
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-white outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={busy || !newChecklistLabel.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  </form>
                </div>

                {/* Sprint Tasks */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-slate-300">
                    Sprint Tasks ({projectTasks.length})
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddTask();
                    }}
                    className="mb-3 flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-900/60 p-2"
                  >
                    <input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="New task title..."
                      className="min-w-[160px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-white outline-none focus:border-indigo-500"
                    />
                    <select
                      aria-label="New Task Assignee"
                      value={newTaskAssignee}
                      onChange={(e) => setNewTaskAssignee(e.target.value as ITAgentId)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-cyan-300 outline-none"
                    >
                      {state.agents.map((ag) => (
                        <option key={ag.id} value={ag.id}>
                          {ag.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="New Task Priority"
                      value={newTaskPriority}
                      onChange={(e) =>
                        setNewTaskPriority(e.target.value as "Critical" | "High" | "Medium")
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-amber-200 outline-none"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                    </select>
                    <button
                      type="submit"
                      disabled={busy || !newTaskTitle.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                      Add Task
                    </button>
                  </form>
                  {projectTasks.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {projectTasks.map((t) => (
                        <div
                          key={t.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <select
                                aria-label="Task Assignee"
                                value={t.assigneeId}
                                onChange={(e) =>
                                  void handleUpdateTask(t.id, {
                                    assigneeId: e.target.value as ITAgentId,
                                  })
                                }
                                className="rounded bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300 outline-none"
                              >
                                {state.agents.map((ag) => (
                                  <option key={ag.id} value={ag.id}>
                                    {ag.name}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1">
                                <select
                                  aria-label="Task Priority"
                                  value={t.priority}
                                  onChange={(e) =>
                                    void handleUpdateTask(t.id, {
                                      priority: e.target.value as "High" | "Medium" | "Critical",
                                    })
                                  }
                                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-200 outline-none"
                                >
                                  <option value="Critical">Critical</option>
                                  <option value="High">High</option>
                                  <option value="Medium">Medium</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTask(t.id)}
                                  title="Delete task"
                                  className="rounded p-0.5 text-slate-500 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                            <h4 className="mt-1.5 font-semibold text-white">{t.title}</h4>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {t.description}
                            </p>
                          </div>
                          <div className="mt-2.5 flex items-center gap-1.5">
                            <select
                              aria-label="Task Status"
                              value={t.status}
                              onChange={(e) =>
                                void handleUpdateTask(t.id, {
                                  status: e.target.value as
                                    | "Backlog"
                                    | "In Progress"
                                    | "Code Review"
                                    | "QA Testing"
                                    | "Deployed",
                                })
                              }
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-slate-200 outline-none"
                            >
                              <option value="Backlog">Backlog</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Code Review">Code Review</option>
                              <option value="QA Testing">QA Testing</option>
                              <option value="Deployed">Deployed</option>
                            </select>
                            {t.status !== "Deployed" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAdvanceTask(t.id)}
                                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                              >
                                Next →
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
                      No tasks yet — assign a task in the chat screen on the right!
                    </div>
                  )}
                </div>
              </div>
            )}

            {leftView === "preview" && (
              <div className="flex h-full flex-col p-3">
                {builtBundle ? (
                  <>
                    <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="font-semibold text-white">
                          {builtBundle.appTitle}
                        </span>
                        <span className="rounded-md border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                          {builtBundle.stack || builtBundle.appType}
                        </span>
                        <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {builtBundle.files.length} file{builtBundle.files.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {hasLivePreview && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMode((m) => (m === "app" ? "code" : "app"))
                            }
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:text-white"
                          >
                            {previewMode === "app" ? "Code" : "Live App"}
                          </button>
                        )}
                        <a
                          href={`/api/it/preview/${activeProject.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:text-cyan-300"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Tab
                        </a>
                        <button
                          type="button"
                          onClick={handleDownloadActiveFile}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:text-emerald-300"
                        >
                          <Download className="h-3 w-3" />
                          {previewMode === "code" || !hasLivePreview
                            ? activeBundleFile?.path.split("/").pop() || "File"
                            : ".html"}
                        </button>
                        {builtBundle.files.length > 0 && (
                          <a
                            href={`/api/it/download/${activeProject.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                          >
                            <Download className="h-3 w-3" />
                            ZIP
                          </a>
                        )}
                      </div>
                    </div>
                    {builtBundle.qaReport && (
                      <div
                        className={`mb-2 shrink-0 flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[10px] ${
                          builtBundle.qaPassed
                            ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                            : "border-amber-500/40 bg-amber-950/25 text-amber-200"
                        }`}
                      >
                        {builtBundle.qaPassed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <span className="truncate">{builtBundle.qaReport}</span>
                      </div>
                    )}
                    {builtBundle.runCommand && (
                      <div className="mb-2 shrink-0 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1 text-[10px]">
                        <span className="truncate font-mono text-emerald-300">
                          $ {builtBundle.runCommand}
                        </span>
                        <span className="shrink-0 text-slate-400">
                          .data/generated-apps/{activeProject.id}/
                        </span>
                      </div>
                    )}
                    {/* Real Local Runner Facilities */}
                    <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunFacility("install")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-50"
                      >
                        <Package className="h-3 w-3" />
                        Install Deps
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunFacility("build")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-50"
                      >
                        <Terminal className="h-3 w-3" />
                        Run Build
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunFacility("lint")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-indigo-500/50 hover:text-indigo-200 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Lint
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunFacility("test")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Run Tests
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunFacility("open-folder")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50"
                      >
                        <FolderOpen className="h-3 w-3" />
                        Folder
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAutoFixQA()}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        <Wrench className="h-3 w-3" />
                        Auto-Fix QA
                      </button>
                    </div>
                    {runOutput && (
                      <div
                        className={`mb-2 shrink-0 rounded-lg border p-2 text-[10px] ${
                          runOutput.ok
                            ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                            : "border-rose-500/40 bg-rose-950/25 text-rose-200"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-semibold uppercase">
                            {runOutput.label} — {runOutput.ok ? "OK" : "FAILED"}
                          </span>
                          <button
                            type="button"
                            onClick={() => setRunOutput(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            Close
                          </button>
                        </div>
                        <pre className="max-h-24 overflow-auto whitespace-pre-wrap font-mono text-[10px]">
                          {runOutput.text}
                        </pre>
                      </div>
                    )}
                    {previewMode === "app" && hasLivePreview ? (
                      <iframe
                        key={builtBundle.builtAt}
                        title={builtBundle.appTitle}
                        srcDoc={builtBundle.previewHtml}
                        sandbox="allow-scripts allow-forms allow-modals"
                        className="min-h-0 w-full flex-1 rounded-xl border border-slate-800 bg-[#060a14]"
                      />
                    ) : (
                      <div className="flex min-h-0 flex-1 flex-col gap-2">
                        {builtBundle.files.length > 0 && (
                          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1">
                              {builtBundle.files.map((file) => {
                                const isActive = activeBundleFile?.path === file.path;
                                return (
                                  <button
                                    key={file.path}
                                    type="button"
                                    onClick={() => {
                                      setSelectedFilePath(file.path);
                                      setEditingFile(false);
                                    }}
                                    className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] transition ${
                                      isActive
                                        ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                                        : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                                    }`}
                                  >
                                    {file.path}
                                  </button>
                                );
                              })}
                            </div>
                            {activeBundleFile && (
                              <div className="flex items-center gap-1">
                                {editingFile ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSaveEditedFile()}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                    >
                                      <Save className="h-3 w-3" />
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingFile(false)}
                                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:text-white"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditDraft(activeBundleFile.content);
                                      setEditingFile(true);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    Edit
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        {editingFile && activeBundleFile ? (
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            className="min-h-0 flex-1 resize-none rounded-xl border border-cyan-500/50 bg-slate-950 p-3 font-mono text-[11px] text-cyan-100 outline-none"
                          />
                        ) : (
                          <pre className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                            {activeBundleFile?.content || builtBundle.previewHtml || "No files generated."}
                          </pre>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No built app yet — ask in chat (e.g. &ldquo;Build app: Expense Tracker&rdquo;) or click &ldquo;Build App&rdquo;!
                  </div>
                )}
              </div>
            )}

            {leftView === "logs" && (
              <div className="h-full overflow-y-auto p-4">
                <h3 className="mb-3 text-xs font-semibold text-white">
                  Team Activity Timeline ({state.activityLogs.length})
                </h3>
                {state.activityLogs.length > 0 ? (
                  <div className="space-y-2">
                    {state.activityLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-cyan-300">
                            {log.agentName} — {log.action}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {new Date(log.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-300">{log.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No team actions logged yet.
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Full-Height Simple Chat Screen Side-by-Side */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/50 sm:w-[42%] sm:flex-none">
          {/* Selected Agent Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="text-lg">{selectedAgent.avatarEmoji}</span>
              <div>
                <h2 className="text-sm font-bold text-white">
                  {selectedAgent.name} — {selectedAgent.role}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {selectedAgent.currentTask}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (speakingMsgId) {
                    stopSpeaking();
                  } else {
                    setVoiceEnabled((v) => {
                      const next = !v;
                      if (!next) stopSpeaking();
                      return next;
                    });
                  }
                }}
                title={
                  speakingMsgId
                    ? "Stop audio playback"
                    : voiceEnabled
                      ? "Auto Python audio response ON (click to mute)"
                      : "Audio muted (click to enable auto-speak)"
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                  speakingMsgId
                    ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-200"
                    : voiceEnabled
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                      : "border-slate-700 bg-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {speakingMsgId ? (
                  <>
                    <span className="inline-flex items-end gap-0.5 h-3">
                      <span className="w-0.5 animate-pulse bg-cyan-300 h-2" />
                      <span className="w-0.5 animate-bounce bg-cyan-200 h-3" />
                      <span className="w-0.5 animate-pulse bg-cyan-300 h-1.5" />
                      <span className="w-0.5 animate-bounce bg-cyan-200 h-2.5" />
                    </span>
                    Stop Audio
                  </>
                ) : voiceEnabled ? (
                  <>
                    <Volume2 className="h-3 w-3" />
                    Audio On{ttsBackend ? ` (${ttsBackend})` : ""}
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3 w-3" />
                    Muted
                  </>
                )}
              </button>
              <span className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300">
                {projectTasks.length} Tasks
              </span>
            </div>
          </div>

          {/* PINNED Live agy / AI Process Bar (Always visible on screen without scrolling) */}
          {busy ? (
            <div className="shrink-0 border-b border-cyan-500/30 bg-cyan-950/25 px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-cyan-300">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                  {liveStage || "Antigravity CLI working right now..."}
                </span>
                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                  {elapsedSec}s
                </span>
              </div>
              {liveLogs.length > 0 && (
                <div className="mt-1.5 space-y-0.5 font-mono text-[10px] text-slate-300">
                  {liveLogs.slice(-3).map((l, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <Terminal className="h-3 w-3 shrink-0 text-cyan-400" />
                      <span className="truncate">{l}</span>
                    </div>
                  ))}
                </div>
              )}
              {liveStreamPreview && (
                <pre className="mt-1.5 max-h-16 overflow-y-auto whitespace-pre-wrap rounded border border-slate-800 bg-slate-950 p-1.5 font-mono text-[10px] text-emerald-300">
                  {liveStreamPreview}
                </pre>
              )}
            </div>
          ) : (
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 bg-slate-950/50 px-3.5 py-1.5 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    aiStatus.configured ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {aiStatus.configured
                  ? `${aiStatus.provider.toUpperCase()} CLI connected & ready`
                  : "Connect Antigravity CLI or AI API to start"}
              </span>
              {speakingAgentId ? (
                <span className="inline-flex items-center gap-1.5 truncate pl-2 font-mono text-[10px] font-semibold text-cyan-300">
                  <span className="inline-flex items-end gap-0.5 h-3">
                    <span className="w-0.5 animate-pulse bg-cyan-400 h-1.5" />
                    <span className="w-0.5 animate-bounce bg-cyan-300 h-3" />
                    <span className="w-0.5 animate-pulse bg-cyan-400 h-2" />
                    <span className="w-0.5 animate-bounce bg-cyan-300 h-2.5" />
                    <span className="w-0.5 animate-pulse bg-cyan-400 h-1.5" />
                  </span>
                  Audio transmitting: {state.agents.find((a) => a.id === speakingAgentId)?.name ?? "Agent"}
                </span>
              ) : liveLogs.length > 0 && (
                <span className="truncate pl-2 font-mono text-[10px] text-slate-500">
                  Last: {liveLogs[liveLogs.length - 1]}
                </span>
              )}
            </div>
          )}

          {/* Scrollable Chat History */}
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {state.chatHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.sender === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-800 bg-slate-950/90 text-slate-200"
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold opacity-80">
                    <span>{msg.agentName}</span>
                    {msg.sender === "agent" && (
                      <button
                        type="button"
                        onClick={() => {
                          if (speakingMsgId === msg.id) {
                            stopSpeaking();
                          } else {
                            void speakAnswer(msg.id, msg.content, msg.agentId);
                          }
                        }}
                        title={
                          speakingMsgId === msg.id
                            ? "Stop audio"
                            : "Play answer audio"
                        }
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition ${
                          speakingMsgId === msg.id
                            ? "bg-cyan-500/25 text-cyan-200"
                            : "bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white"
                        }`}
                      >
                        {speakingMsgId === msg.id ? (
                          <Square className="h-2.5 w-2.5 fill-current" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                  <div className="whitespace-pre-line">{msg.content}</div>
                  {msg.actionsTaken && msg.actionsTaken.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-800 pt-2">
                      {msg.actionsTaken.map((act, i) => (
                        <span
                          key={i}
                          className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300"
                        >
                          ✓ {act}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {pendingUserMsg && (
              <div key={pendingUserMsg.id} className="flex flex-col items-end">
                <div className="max-w-[92%] rounded-xl bg-indigo-600/90 px-3.5 py-2.5 text-xs leading-relaxed text-white shadow">
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold opacity-80">
                    <span>You</span>
                    <span className="font-mono text-[9px] text-indigo-200">Sending...</span>
                  </div>
                  <div className="whitespace-pre-line">{pendingUserMsg.content}</div>
                </div>
              </div>
            )}

            {busy && (
              <div className="flex flex-col items-start">
                <div className="max-w-[92%] rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-3.5 py-2 text-xs text-cyan-200">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
                    <span className="truncate font-medium">
                      {liveStage || "Working on your request..."}
                    </span>
                    <span className="font-mono text-[10px] text-cyan-300">{elapsedSec}s</span>
                  </div>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Starter Prompts & Chat Input */}
          <div className="shrink-0 border-t border-slate-800 p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSendCommand(cmd)}
                  className="rounded-full border border-slate-800 bg-slate-950 px-2.5 py-1 text-[10px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-50"
                >
                  {cmd}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendCommand();
              }}
              className="flex gap-2"
            >
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={`Assign a task or tell ${selectedAgent.name} what app to build...`}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={busy || !prompt.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* AI Connection Modal */}
      {showAIModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-white">
                Connect Live AI Engine
              </h3>
              <button
                type="button"
                onClick={() => setShowAIModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <select
                value={aiProviderInput}
                onChange={(e) => {
                  const next = e.target.value as
                    | "antigravity"
                    | "gemini"
                    | "openai"
                    | "ollama";
                  setAiProviderInput(next);
                  setAiModelInput(
                    next === "antigravity"
                      ? ""
                      : next === "gemini"
                        ? "gemini-2.5-flash"
                        : next === "openai"
                          ? "gpt-4o-mini"
                          : "llama3.2"
                  );
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
              >
                <option value="antigravity">Google Antigravity CLI (agy -p)</option>
                <option value="gemini">Google Gemini API (gemini-2.5-flash)</option>
                <option value="openai">OpenAI API (gpt-4o-mini)</option>
                <option value="ollama">Local Ollama (localhost:11434)</option>
              </select>

              {aiProviderInput === "antigravity" ? (
                <div className="space-y-2 rounded-lg border border-indigo-500/30 bg-indigo-950/25 p-3 text-[11px] text-slate-300">
                  <p>
                    Uses your signed-in <code className="text-cyan-300">agy</code> CLI directly and continues the <strong>same session</strong> across messages.
                  </p>
                  <div className="flex items-center justify-between gap-2 border-t border-indigo-500/20 pt-2 text-[10px]">
                    <span className="truncate font-mono text-cyan-300">
                      {aiStatus.agySessionId
                        ? `Session: ${aiStatus.agySessionId.slice(0, 12)}...`
                        : "Session: New session on next message"}
                    </span>
                    {aiStatus.agySessionId && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetch("/api/ai/settings", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ resetSession: true }),
                          });
                          if (r.ok) {
                            const updated = await r.json();
                            setAiStatus(updated);
                            showToast("Started fresh agy session.");
                          }
                        }}
                        className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 hover:border-cyan-500/50 hover:text-white"
                      >
                        New Session
                      </button>
                    )}
                  </div>
                </div>
              ) : aiProviderInput !== "ollama" ? (
                <input
                  type="password"
                  value={aiKeyInput}
                  onChange={(e) => setAiKeyInput(e.target.value)}
                  placeholder={`Paste ${aiProviderInput.toUpperCase()} API Key`}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
                />
              ) : (
                <input
                  value={aiBaseUrlInput}
                  onChange={(e) => setAiBaseUrlInput(e.target.value)}
                  placeholder="http://127.0.0.1:11434"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
                />
              )}

              <input
                value={aiModelInput}
                onChange={(e) => setAiModelInput(e.target.value)}
                placeholder="Model name (optional)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none"
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAIModal(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch("/api/ai/settings", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        provider: aiProviderInput,
                        apiKey: aiKeyInput,
                        model: aiModelInput,
                        baseUrl: aiBaseUrlInput,
                      }),
                    });
                    const updated = (await res.json()) as {
                      provider: "antigravity" | "gemini" | "openai" | "ollama" | "unconfigured";
                      configured: boolean;
                      model?: string;
                      baseUrl?: string;
                    };
                    setAiStatus(updated);
                    setAiKeyInput("");
                    setShowAIModal(false);
                    showToast(
                      updated.configured
                        ? `Connected ${updated.provider.toUpperCase()}`
                        : "Enter an API key or choose Antigravity CLI."
                    );
                  }}
                  className="rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {showNewProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-white">Create New Project</h3>
              <button
                type="button"
                onClick={() => setShowNewProjectModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreateProject();
              }}
              className="mt-4 space-y-3"
            >
              <input
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="Project name (e.g. Next.js Todo App)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
                required
              />
              <textarea
                value={newProjBrief}
                onChange={(e) => setNewProjBrief(e.target.value)}
                rows={3}
                placeholder="Requirements, features, preferred stack, auth/database notes..."
                className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNewProjectModal(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !newProjName.trim()}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
