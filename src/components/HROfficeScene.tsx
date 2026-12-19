"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AgentStatus } from "@/types/team";

export interface SceneAgent {
  id: string;
  name: string;
  shortTitle: string;
  accentColor: string;
  deskPosition: [number, number, number];
  status: AgentStatus;
}

interface HROfficeSceneProps {
  agents: SceneAgent[];
  selectedAgentId: string | null;
  activeCollaborators: string[];
  speakingAgentId?: string | null;
  cameraPreset: "overview" | "hub" | "selected";
  cameraTrigger?: number;
  departmentKey?: string;
  departmentTitle?: string;
  floorSubtitle?: string;
  onSelectAgent: (agentId: string) => void;
}

interface MonitorCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  kind: "code" | "terminal";
}

interface AgentRig {
  agent: SceneAgent;
  group: THREE.Group;
  character: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  chairGroup: THREE.Group;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
  screenMat: THREE.MeshStandardMaterial;
  monitors: MonitorCanvas[];
  labelSprite: THREE.Sprite;
  baseColor: THREE.Color;
  standBlend: number;
  blenderRoot?: THREE.Group;
  blenderHead?: THREE.Object3D;
  blenderHeadBaseRot?: THREE.Euler;
  blenderLeftArmPivot?: THREE.Group;
  blenderRightArmPivot?: THREE.Group;
  blenderEyelidL?: THREE.Object3D;
  blenderEyelidR?: THREE.Object3D;
}

interface DataBeam {
  curve: THREE.QuadraticBezierCurve3;
  line: THREE.Line;
  orb: THREE.Mesh;
  progress: number;
  speed: number;
}

interface VoiceWaveRing {
  mesh: THREE.Mesh;
  phase: number;
  baseY: number;
}

interface VoicePulsePacket {
  curve: THREE.QuadraticBezierCurve3;
  orb: THREE.Mesh;
  progress: number;
}

function createMonitorCanvas(kind: "code" | "terminal"): MonitorCanvas {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 148;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  return { canvas, ctx, texture, kind };
}

const CODE_SNIPPETS = [
  "export async function buildApp() {",
  "  const plan = await pm.scope(brief);",
  "  const ui = renderThreeScene(plan);",
  "  await api.saveState(project);",
  "  if (qa.verify(ui)) deploy();",
  "  return { status: 'LIVE', ok: true };",
  "}",
  "const agents = team.filter(a => a.active);",
];

function drawMonitorScreen(
  mon: MonitorCanvas,
  accentHex: string,
  agentName: string,
  tick: number,
  isBusy: boolean
) {
  const { ctx, canvas, texture, kind } = mon;
  if (!ctx) return;

  ctx.fillStyle = "#060d1f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Window title bar
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, 20);
  ["#f43f5e", "#f59e0b", "#10b981"].forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(12 + idx * 12, 10, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 10px monospace";
  ctx.fillText(
    kind === "code" ? `${agentName.toLowerCase()}.tsx` : "agy-runner • live",
    54,
    13
  );

  if (kind === "code") {
    const scrollOffset = Math.floor(tick * (isBusy ? 1.8 : 0.45));
    const colors = ["#38bdf8", "#a855f7", "#34d399", "#f472b6", "#facc15"];
    for (let row = 0; row < 8; row++) {
      const lineIdx = (row + scrollOffset) % CODE_SNIPPETS.length;
      const y = 36 + row * 14;
      ctx.fillStyle = "#475569";
      ctx.font = "10px monospace";
      ctx.fillText(String(row + 1 + scrollOffset).padStart(2, " "), 8, y);

      ctx.fillStyle = colors[(lineIdx + row) % colors.length];
      ctx.fillText(CODE_SNIPPETS[lineIdx], 28, y);
    }
    // Blinking cursor bar on active coding line
    if (Math.floor(tick * 3) % 2 === 0) {
      ctx.fillStyle = accentHex;
      ctx.fillRect(28 + ((tick * 25) % 160), 36 + 3 * 14 - 8, 6, 10);
    }
  } else {
    // Right monitor: live terminal + animated progress & UI wireframe
    ctx.fillStyle = "#10b981";
    ctx.font = "10px monospace";
    ctx.fillText(isBusy ? "> agy: building project..." : "> status: ready", 10, 36);

    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(isBusy ? "✓ AST & UI compiled" : "• idle check OK", 10, 52);

    // Animated progress bar
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(10, 62, 236, 10);
    const pct = isBusy ? ((tick * 0.28) % 0.85) + 0.15 : 1;
    ctx.fillStyle = accentHex;
    ctx.fillRect(10, 62, Math.round(236 * pct), 10);

    // Mini dashboard wireframe blocks
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 82, 72, 52);
    ctx.strokeRect(90, 82, 156, 52);

    ctx.fillStyle = "rgba(99, 102, 241, 0.35)";
    const barH = 12 + Math.abs(Math.sin(tick * 0.9)) * 28;
    ctx.fillRect(104, 126 - barH, 18, barH);
    ctx.fillRect(130, 126 - barH * 0.7, 18, barH * 0.7);
    ctx.fillRect(156, 126 - barH * 0.9, 18, barH * 0.9);
  }

  texture.needsUpdate = true;
}

function createLabelSprite(
  agent: SceneAgent,
  isSelected: boolean,
  isBusy: boolean,
  isSpeaking = false
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Card background
    const x = 14;
    const y = 14;
    const w = canvas.width - 28;
    const h = canvas.height - 28;
    const r = 24;

    ctx.fillStyle = isSelected ? "rgba(15, 23, 42, 0.96)" : "rgba(9, 14, 28, 0.88)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();

    ctx.lineWidth = isSpeaking || isSelected ? 4 : 2.5;
    ctx.strokeStyle = isSpeaking
      ? "#22d3ee"
      : isBusy
        ? "#38bdf8"
        : isSelected
          ? agent.accentColor
          : "rgba(148, 163, 184, 0.4)";
    ctx.stroke();

    // Accent pill left bar
    ctx.fillStyle = isSpeaking ? "#22d3ee" : agent.accentColor;
    ctx.beginPath();
    ctx.roundRect(x + 14, y + 20, 10, h - 40, 5);
    ctx.fill();

    // Name
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 36px Inter, system-ui, sans-serif";
    ctx.fillText(agent.name, x + 40, y + 54);

    // Role
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 24px Inter, system-ui, sans-serif";
    ctx.fillText(agent.shortTitle, x + 40, y + 92);

    // Status pill
    const statusText = isSpeaking ? "SPEAKING" : isBusy ? "ACTIVE" : "READY";
    const badgeColor = isSpeaking ? "#22d3ee" : isBusy ? "#0ea5e9" : "#10b981";
    ctx.fillStyle = isSpeaking
      ? "rgba(34, 211, 238, 0.28)"
      : isBusy
        ? "rgba(14, 165, 233, 0.2)"
        : "rgba(16, 185, 129, 0.16)";
    ctx.beginPath();
    ctx.roundRect(w - 150, y + 24, 136, 38, 19);
    ctx.fill();

    ctx.fillStyle = badgeColor;
    ctx.beginPath();
    ctx.arc(w - 126, y + 43, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 20px Inter, system-ui, sans-serif";
    ctx.fillText(statusText, w - 111, y + 50);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.35, 0.68, 1);
  sprite.position.set(0, 2.65, 0);
  return sprite;
}

function createOfficeSignSprite(
  departmentTitle: string,
  floorSubtitle: string
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(10, 16, 34, 0.82)";
    ctx.beginPath();
    ctx.roundRect(16, 16, canvas.width - 32, canvas.height - 32, 26);
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(99, 102, 241, 0.55)";
    ctx.stroke();

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 26px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(floorSubtitle, canvas.width / 2, 66);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px Inter, system-ui, sans-serif";
    ctx.fillText(departmentTitle, canvas.width / 2, 126);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(7.2, 1.26, 1);
  sprite.position.set(0, 4.3, -8.3);
  return sprite;
}

export default function HROfficeScene({
  agents,
  selectedAgentId,
  activeCollaborators,
  speakingAgentId = null,
  cameraPreset,
  cameraTrigger = 0,
  departmentKey = "project-team",
  departmentTitle = "PROJECT BUILDING TEAM",
  floorSubtitle = "LIVE AI WORKSPACE  •  3D OFFICE",
  onSelectAgent,
}: HROfficeSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const agentsRef = useRef<SceneAgent[]>(agents);
  const selectedRef = useRef<string | null>(selectedAgentId);
  const collaboratorsRef = useRef<string[]>(activeCollaborators);
  const speakingAgentRef = useRef<string | null>(speakingAgentId);
  const onSelectRef = useRef(onSelectAgent);
  const cameraTargetRef = useRef<{
    position: THREE.Vector3;
    lookAt: THREE.Vector3;
    active: boolean;
  }>({
    position: new THREE.Vector3(0, 10.6, 16.0),
    lookAt: new THREE.Vector3(0, 0.8, 0),
    active: false,
  });

  const rigsRef = useRef<Map<string, AgentRig>>(new Map());
  const beamsGroupRef = useRef<THREE.Group | null>(null);
  const activeBeamsRef = useRef<DataBeam[]>([]);
  const voiceTxGroupRef = useRef<THREE.Group | null>(null);
  const voiceWavesRef = useRef<VoiceWaveRing[]>([]);
  const voicePulsesRef = useRef<VoicePulsePacket[]>([]);

  agentsRef.current = agents;
  selectedRef.current = selectedAgentId;
  collaboratorsRef.current = activeCollaborators;
  speakingAgentRef.current = speakingAgentId;
  onSelectRef.current = onSelectAgent;

  // Update camera preset target when preset, trigger, or selected agent changes
  useEffect(() => {
    if (cameraPreset === "overview") {
      const aspect =
        containerRef.current && containerRef.current.clientHeight > 0
          ? containerRef.current.clientWidth / containerRef.current.clientHeight
          : 1.1;
      const distScale = aspect < 1.25 ? 1.14 : 1.0;
      cameraTargetRef.current = {
        position: new THREE.Vector3(0, 10.6 * distScale, 16.0 * distScale),
        lookAt: new THREE.Vector3(0, 0.8, 0),
        active: true,
      };
    } else if (cameraPreset === "hub") {
      cameraTargetRef.current = {
        position: new THREE.Vector3(4.2, 4.6, 5.8),
        lookAt: new THREE.Vector3(0, 1.0, 0),
        active: true,
      };
    } else if (cameraPreset === "selected" && selectedAgentId) {
      const ag = agentsRef.current.find((a) => a.id === selectedAgentId);
      if (ag) {
        const [x, , z] = ag.deskPosition;
        const dir = new THREE.Vector3(-x, 0, -z);
        if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
        dir.normalize();
        // Rotate 25 deg for a flattering 3/4 view showing both cute face & live monitors
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.42);
        const camPos = new THREE.Vector3(x, 2.85, z).addScaledVector(dir, 4.0);
        camPos.y = 2.85;
        cameraTargetRef.current = {
          position: camPos,
          lookAt: new THREE.Vector3(x, 1.25, z),
          active: true,
        };
      }
    }
  }, [cameraPreset, cameraTrigger, selectedAgentId]);

  // Refresh labels, multi-agent beams, and live audio transmission VFX
  useEffect(() => {
    rigsRef.current.forEach((rig, id) => {
      const latest = agents.find((a) => a.id === id) ?? rig.agent;
      rig.agent = latest;
      const isSelected = selectedAgentId === id;
      const isSpeaking = speakingAgentId === id;
      const isBusy =
        isSpeaking || activeCollaborators.includes(id) || latest.status !== "idle";

      // Replace label sprite texture cleanly
      const oldSprite = rig.labelSprite;
      const nextSprite = createLabelSprite(latest, isSelected, isBusy, isSpeaking);
      rig.group.remove(oldSprite);
      if (oldSprite.material instanceof THREE.SpriteMaterial) {
        oldSprite.material.map?.dispose();
        oldSprite.material.dispose();
      }
      rig.group.add(nextSprite);
      rig.labelSprite = nextSprite;
    });

    const disposeGroupChildren = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          child.geometry?.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material?.dispose();
          }
        }
      }
    };

    // Only draw inter-agent collaboration beams when multiple agents genuinely collaborate
    const beamsGroup = beamsGroupRef.current;
    if (beamsGroup) {
      disposeGroupChildren(beamsGroup);
      activeBeamsRef.current = [];

      if (activeCollaborators.length > 1) {
        const hubPos = new THREE.Vector3(0, 1.6, 0);
        const nodes = activeCollaborators
          .map((id) => agents.find((a) => a.id === id))
          .filter((a): a is SceneAgent => Boolean(a));

        for (let i = 0; i < nodes.length; i++) {
          const fromAgent = nodes[i];
          const toPos =
            i < nodes.length - 1
              ? new THREE.Vector3(
                  nodes[i + 1].deskPosition[0],
                  1.7,
                  nodes[i + 1].deskPosition[2]
                )
              : hubPos;
          const fromPos = new THREE.Vector3(
            fromAgent.deskPosition[0],
            1.7,
            fromAgent.deskPosition[2]
          );
          const mid = fromPos.clone().lerp(toPos, 0.5);
          mid.y += 2.3;

          const curve = new THREE.QuadraticBezierCurve3(fromPos, mid, toPos);
          const points = curve.getPoints(36);
          const geom = new THREE.BufferGeometry().setFromPoints(points);
          const mat = new THREE.LineBasicMaterial({
            color: new THREE.Color(fromAgent.accentColor),
            transparent: true,
            opacity: 0.85,
          });
          const line = new THREE.Line(geom, mat);
          beamsGroup.add(line);

          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 16, 16),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color(fromAgent.accentColor),
            })
          );
          beamsGroup.add(orb);

          activeBeamsRef.current.push({
            curve,
            line,
            orb,
            progress: (i * 0.25) % 1,
            speed: 0.55,
          });
        }
      }
    }

    // Build Audio Transmission wave rings & voice pulse stream on speaking agent
    const voiceTxGroup = voiceTxGroupRef.current;
    if (voiceTxGroup) {
      disposeGroupChildren(voiceTxGroup);
      voiceWavesRef.current = [];
      voicePulsesRef.current = [];

      const speaker = speakingAgentId
        ? agents.find((a) => a.id === speakingAgentId)
        : undefined;
      if (speaker) {
        const [sx, , sz] = speaker.deskPosition;
        const accentColor = new THREE.Color(speaker.accentColor);

        // 3 rising concentric soundwave rings around the speaking character
        for (let w = 0; w < 3; w++) {
          const waveMat = new THREE.MeshBasicMaterial({
            color: w % 2 === 0 ? "#22d3ee" : accentColor,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide,
          });
          const waveMesh = new THREE.Mesh(
            new THREE.RingGeometry(0.55, 0.65, 48),
            waveMat
          );
          waveMesh.rotation.x = -Math.PI / 2;
          waveMesh.position.set(sx, 1.35, sz);
          voiceTxGroup.add(waveMesh);
          voiceWavesRef.current.push({
            mesh: waveMesh,
            phase: w / 3,
            baseY: 1.32,
          });
        }

        // Dedicated voice transmission arc from speaking character -> central AI Hub
        const fromPos = new THREE.Vector3(sx, 1.62, sz);
        const toHub = new THREE.Vector3(0, 1.72, 0);
        const mid = fromPos.clone().lerp(toHub, 0.5);
        mid.y += 1.6;
        const voiceCurve = new THREE.QuadraticBezierCurve3(fromPos, mid, toHub);
        const lineGeom = new THREE.BufferGeometry().setFromPoints(
          voiceCurve.getPoints(36)
        );
        const lineMat = new THREE.LineBasicMaterial({
          color: "#22d3ee",
          transparent: true,
          opacity: 0.9,
        });
        voiceTxGroup.add(new THREE.Line(lineGeom, lineMat));

        for (let p = 0; p < 3; p++) {
          const pulseOrb = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 14, 14),
            new THREE.MeshBasicMaterial({
              color: p === 1 ? accentColor : "#22d3ee",
            })
          );
          voiceTxGroup.add(pulseOrb);
          voicePulsesRef.current.push({
            curve: voiceCurve,
            orb: pulseOrb,
            progress: p / 3,
          });
        }
      }
    }
  }, [agents, selectedAgentId, activeCollaborators, speakingAgentId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#070d1d");
    scene.fog = new THREE.FogExp2("#070d1d", 0.012);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 540;

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 120);
    const initAspect = width / height;
    const initScale = initAspect < 1.25 ? 1.14 : 1.0;
    camera.position.set(0, 10.6 * initScale, 16.0 * initScale);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 3.2;
    controls.maxDistance = 26;
    controls.target.set(0, 0.8, 0);

    controls.addEventListener("start", () => {
      cameraTargetRef.current.active = false;
    });

    // Balanced Studio Lighting (warm key + cool rim + soft face fill)
    const ambient = new THREE.AmbientLight("#cbd5e1", 0.95);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight("#7dd3fc", "#1e293b", 1.05);
    scene.add(hemi);

    const mainDir = new THREE.DirectionalLight("#fff7ed", 1.8);
    mainDir.position.set(8, 15, 11);
    mainDir.castShadow = true;
    mainDir.shadow.mapSize.width = 2048;
    mainDir.shadow.mapSize.height = 2048;
    mainDir.shadow.camera.near = 1;
    mainDir.shadow.camera.far = 42;
    const d = 14;
    mainDir.shadow.camera.left = -d;
    mainDir.shadow.camera.right = d;
    mainDir.shadow.camera.top = d;
    mainDir.shadow.camera.bottom = -d;
    scene.add(mainDir);

    const rimLight = new THREE.DirectionalLight("#38bdf8", 0.95);
    rimLight.position.set(-10, 9, -9);
    scene.add(rimLight);

    const hubLight = new THREE.PointLight("#818cf8", 2.8, 18);
    hubLight.position.set(0, 3.4, 0);
    scene.add(hubLight);

    // Floor & Architectural Grid
    const floorGeom = new THREE.CylinderGeometry(11.5, 11.5, 0.2, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#0b1326",
      roughness: 0.35,
      metalness: 0.45,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(22, 24, "#1e3a5f", "#111e38");
    grid.position.y = 0.01;
    scene.add(grid);

    // Glowing floor rings
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(8.2, 8.32, 64),
      new THREE.MeshBasicMaterial({
        color: "#38bdf8",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.32,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.02;
    scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.55, 2.65, 64),
      new THREE.MeshBasicMaterial({
        color: "#8b5cf6",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    scene.add(innerRing);

    // Back architectural glass partition wall
    const wallGroup = new THREE.Group();
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(15, 3.6, 0.14),
      new THREE.MeshPhysicalMaterial({
        color: "#1e293b",
        transparent: true,
        opacity: 0.35,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    backWall.position.set(0, 1.8, -8.5);
    wallGroup.add(backWall);

    const wallTrim = new THREE.Mesh(
      new THREE.BoxGeometry(15.1, 0.08, 0.18),
      new THREE.MeshBasicMaterial({ color: "#6366f1" })
    );
    wallTrim.position.set(0, 3.62, -8.5);
    wallGroup.add(wallTrim);
    scene.add(wallGroup);

    scene.add(createOfficeSignSprite(departmentTitle, floorSubtitle));

    // Central HR Collaboration Conference Table + Hologram Core
    const hubGroup = new THREE.Group();
    const tableBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.75, 0.75, 24),
      new THREE.MeshStandardMaterial({ color: "#1e293b", metalness: 0.7, roughness: 0.3 })
    );
    tableBase.position.y = 0.375;
    tableBase.castShadow = true;
    hubGroup.add(tableBase);

    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.95, 1.95, 0.12, 48),
      new THREE.MeshStandardMaterial({
        color: "#0f172a",
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    tableTop.position.y = 0.8;
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    hubGroup.add(tableTop);

    const tableRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.96, 0.035, 12, 64),
      new THREE.MeshBasicMaterial({ color: "#38bdf8" })
    );
    tableRim.rotation.x = Math.PI / 2;
    tableRim.position.y = 0.82;
    hubGroup.add(tableRim);

    const holoCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({
        color: "#38bdf8",
        emissive: "#6366f1",
        emissiveIntensity: 1.2,
        wireframe: true,
      })
    );
    holoCore.position.y = 1.65;
    hubGroup.add(holoCore);

    const holoInner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: "#a855f7",
        emissive: "#8b5cf6",
        emissiveIntensity: 1.4,
        transparent: true,
        opacity: 0.85,
      })
    );
    holoInner.position.y = 1.65;
    hubGroup.add(holoInner);

    const holoOrbit = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.02, 10, 48),
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.65 })
    );
    holoOrbit.position.y = 1.65;
    holoOrbit.rotation.x = Math.PI / 3;
    hubGroup.add(holoOrbit);

    scene.add(hubGroup);

    // Decorative Potted Office Plants
    const plantPositions: [number, number][] = [
      [-7.8, -6.4],
      [7.8, -6.4],
      [-7.8, 6.2],
      [7.8, 6.2],
    ];
    plantPositions.forEach(([px, pz]) => {
      const plant = new THREE.Group();
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.28, 0.55, 16),
        new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.5 })
      );
      pot.position.y = 0.275;
      pot.castShadow = true;
      plant.add(pot);

      const foliageMat = new THREE.MeshStandardMaterial({
        color: "#10b981",
        roughness: 0.65,
      });
      for (let i = 0; i < 4; i++) {
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), foliageMat);
        leaf.position.set(
          Math.cos((i * Math.PI) / 2) * 0.18,
          0.75 + (i % 2) * 0.18,
          Math.sin((i * Math.PI) / 2) * 0.18
        );
        leaf.castShadow = true;
        plant.add(leaf);
      }
      plant.position.set(px, 0, pz);
      scene.add(plant);
    });

    // Build 6 Agent Desks & Cute Name-Matched Human Characters
    const clickableObjects: THREE.Object3D[] = [];
    const rigs = new Map<string, AgentRig>();

    interface CharacterStyle {
      skin: string;
      hair: string;
      hairStyle: "swept" | "wavy" | "bob" | "bun" | "spiky" | "cap";
      glasses?: "square" | "round" | "shades";
      headphones?: boolean;
      micBoom?: boolean;
      clipboard?: boolean;
      hairBow?: boolean;
    }

    const CHARACTER_STYLES: Record<string, CharacterStyle> = {
      "alex-pm": {
        skin: "#f6d0b1",
        hair: "#3b2314",
        hairStyle: "swept",
        glasses: "square",
        clipboard: true,
      },
      "kiran-fullstack": {
        skin: "#dba377",
        hair: "#111827",
        hairStyle: "wavy",
        glasses: "round",
        headphones: true,
      },
      "sam-frontend": {
        skin: "#f9dcc4",
        hair: "#5c2d16",
        hairStyle: "bob",
        hairBow: true,
      },
      "riya-backend": {
        skin: "#d19367",
        hair: "#0f172a",
        hairStyle: "bun",
        glasses: "round",
      },
      "vikram-qa": {
        skin: "#c9895b",
        hair: "#18181b",
        hairStyle: "spiky",
        headphones: true,
        micBoom: true,
      },
      "zane-devops": {
        skin: "#ecc2a0",
        hair: "#27272a",
        hairStyle: "cap",
        glasses: "shades",
      },
    };

    agentsRef.current.forEach((agent, agentIdx) => {
      const style = CHARACTER_STYLES[agent.id] ?? {
        skin: "#f5cba7",
        hair: "#1e293b",
        hairStyle: (["swept", "wavy", "bob", "bun", "spiky", "cap"] as const)[agentIdx % 6],
      };
      const accent = new THREE.Color(agent.accentColor);
      const station = new THREE.Group();
      station.position.set(agent.deskPosition[0], 0, agent.deskPosition[2]);

      // Face toward center (0, 0, 0)
      station.lookAt(0, 0, 0);

      // Floor status ring
      const ringMat = new THREE.MeshBasicMaterial({
        color: accent,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.56, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.025;
      station.add(ring);

      // Modern Desk
      const deskMat = new THREE.MeshStandardMaterial({
        color: "#131c31",
        roughness: 0.35,
        metalness: 0.5,
      });
      const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 1.05), deskMat);
      deskTop.position.set(0, 0.78, 0.42);
      deskTop.castShadow = true;
      deskTop.receiveShadow = true;
      station.add(deskTop);

      // Desk accent strip
      const deskStrip = new THREE.Mesh(
        new THREE.BoxGeometry(2.32, 0.03, 0.04),
        new THREE.MeshBasicMaterial({ color: accent })
      );
      deskStrip.position.set(0, 0.78, 0.95);
      station.add(deskStrip);

      // Keyboard & Coffee Mug on Desk
      const keyboard = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.025, 0.22),
        new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.4 })
      );
      keyboard.position.set(0, 0.84, 0.18);
      station.add(keyboard);

      const mug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.055, 0.12, 16),
        new THREE.MeshStandardMaterial({ color: accent, roughness: 0.3 })
      );
      mug.position.set(0.78, 0.89, 0.22);
      station.add(mug);

      // Desk Legs
      const legMat = new THREE.MeshStandardMaterial({ color: "#334155", metalness: 0.7 });
      [-1.02, 1.02].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.85), legMat);
        leg.position.set(lx, 0.375, 0.42);
        leg.castShadow = true;
        station.add(leg);
      });

      // Centered Widescreen PC Monitor (matching Blender station PC)
      const monitors: MonitorCanvas[] = [createMonitorCanvas("code")];
      const screenMat = new THREE.MeshStandardMaterial({
        color: "#0f172a",
        emissive: accent,
        emissiveIntensity: 0.25,
        roughness: 0.2,
      });

      const monBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.02, 0.22),
        legMat
      );
      monBase.position.set(0, 0.84, 0.72);
      monBase.castShadow = true;
      station.add(monBase);

      const monNeck = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.3, 0.045),
        legMat
      );
      monNeck.position.set(0, 0.99, 0.73);
      monNeck.castShadow = true;
      station.add(monNeck);

      const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.44, 0.036),
        new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.6 })
      );
      bezel.position.set(0, 1.15, 0.68);
      bezel.castShadow = true;
      station.add(bezel);

      const mainMon = monitors[0];
      drawMonitorScreen(mainMon, agent.accentColor, agent.name, 0, false);
      const frontMat = new THREE.MeshBasicMaterial({ map: mainMon.texture });
      const frontDisplay = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.39), frontMat);
      frontDisplay.position.set(0, 0, -0.02);
      frontDisplay.rotation.y = Math.PI;
      bezel.add(frontDisplay);

      // Subtle accent LED strip on back casing of monitor (no mirrored screen)
      const backStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.016, 0.008),
        new THREE.MeshBasicMaterial({ color: accent })
      );
      backStrip.position.set(0, 0.12, 0.02);
      bezel.add(backStrip);

      // Ergonomic Chair
      const chairGroup = new THREE.Group();
      chairGroup.position.set(0, 0, -0.35);
      const chairMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.5 });
      const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.09, 0.56), chairMat);
      chairSeat.position.set(0, 0.46, 0);
      chairGroup.add(chairSeat);

      const chairPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.44, 12), legMat);
      chairPost.position.set(0, 0.22, 0);
      chairGroup.add(chairPost);

      const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.09), chairMat);
      chairBack.position.set(0, 0.84, -0.26);
      chairGroup.add(chairBack);
      station.add(chairGroup);

      // Cute Name-Matched Human Character Rig
      const character = new THREE.Group();
      character.position.set(0, 0.5, -0.32);

      const skinMat = new THREE.MeshStandardMaterial({
        color: style.skin,
        roughness: 0.65,
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: style.hair,
        roughness: 0.7,
      });
      const hoodieMat = new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.55,
      });
      const pantsMat = new THREE.MeshStandardMaterial({
        color: "#1e293b",
        roughness: 0.7,
      });
      const shoeMat = new THREE.MeshStandardMaterial({
        color: "#f8fafc",
        roughness: 0.5,
      });

      // Legs
      const buildLeg = (xOffset: number) => {
        const pivot = new THREE.Group();
        pivot.position.set(xOffset, 0, 0);
        const legMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.075, 0.48, 12),
          pantsMat
        );
        legMesh.position.set(0, -0.24, 0);
        legMesh.castShadow = true;
        pivot.add(legMesh);

        const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.22), shoeMat);
        shoe.position.set(0, -0.47, 0.04);
        pivot.add(shoe);
        return pivot;
      };

      const leftLegPivot = buildLeg(-0.13);
      const rightLegPivot = buildLeg(0.13);
      character.add(leftLegPivot);
      character.add(rightLegPivot);

      // Upper Torso + Cute Head Group
      const torsoGroup = new THREE.Group();
      torsoGroup.position.set(0, 0.02, 0);

      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.25, 0.56, 18),
        hoodieMat
      );
      torso.position.set(0, 0.28, 0);
      torso.castShadow = true;
      torsoGroup.add(torso);

      // White collar + chest role badge
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.035, 10, 24),
        new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.6 })
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.55, 0.02);
      torsoGroup.add(collar);

      const rolePin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16),
        new THREE.MeshStandardMaterial({
          color: "#fbbf24",
          emissive: "#f59e0b",
          emissiveIntensity: 0.35,
        })
      );
      rolePin.rotation.x = Math.PI / 2;
      rolePin.position.set(0.11, 0.42, 0.225);
      torsoGroup.add(rolePin);

      // Cute Head Group
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 0.84, 0.02);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 28, 24), skinMat);
      head.castShadow = true;
      headGroup.add(head);

      // Base hair cap
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.282, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hairCap.position.set(0, 0.02, -0.02);
      hairCap.rotation.x = -0.22;
      headGroup.add(hairCap);

      // Distinct Hairstyle per Character Name
      if (style.hairStyle === "swept") {
        // Alex (PM): neat swept-back swoop
        const swoop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.22), hairMat);
        swoop.position.set(0, 0.25, 0.07);
        swoop.rotation.x = -0.25;
        headGroup.add(swoop);
      } else if (style.hairStyle === "wavy") {
        // Kiran: trendy wavy curls on top
        [-0.1, 0.02, 0.12].forEach((hx, i) => {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), hairMat);
          puff.position.set(hx, 0.25 + (i === 1 ? 0.03 : 0), 0.06);
          headGroup.add(puff);
        });
      } else if (style.hairStyle === "bob") {
        // Sam: cute side-swept bob hair draping left/right + back
        [-0.24, 0.24].forEach((bx) => {
          const sideLock = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.36, 12), hairMat);
          sideLock.position.set(bx, -0.05, -0.04);
          headGroup.add(sideLock);
        });
        const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.16), hairMat);
        backHair.position.set(0, -0.04, -0.22);
        headGroup.add(backHair);
      } else if (style.hairStyle === "bun") {
        // Riya: cute high hair bun + side bangs
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 16), hairMat);
        bun.position.set(0, 0.31, -0.14);
        headGroup.add(bun);
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(0.1, 0.022, 8, 20),
          new THREE.MeshBasicMaterial({ color: accent })
        );
        band.rotation.x = Math.PI / 2.4;
        band.position.set(0, 0.26, -0.11);
        headGroup.add(band);
      } else if (style.hairStyle === "spiky") {
        // Vikram: energetic spiky hair tufts
        [-0.12, 0, 0.12].forEach((sx, i) => {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10), hairMat);
          spike.position.set(sx, 0.31, 0.04);
          spike.rotation.z = (1 - i) * 0.28;
          headGroup.add(spike);
        });
      } else if (style.hairStyle === "cap") {
        // Zane: cool backwards cap in accent color
        const capCrown = new THREE.Mesh(
          new THREE.SphereGeometry(0.288, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
          hoodieMat
        );
        capCrown.position.set(0, 0.04, 0);
        headGroup.add(capCrown);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.22), hoodieMat);
        brim.position.set(0, 0.08, -0.25);
        brim.rotation.x = 0.18;
        headGroup.add(brim);
      }

      // Cute Hair Bow / Star Clip for Sam
      if (style.hairBow) {
        const bow = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.075, 0),
          new THREE.MeshBasicMaterial({ color: "#fbbf24" })
        );
        bow.position.set(0.22, 0.18, 0.14);
        headGroup.add(bow);
      }

      // Glasses / Shades per Character
      if (style.glasses === "square" || style.glasses === "round") {
        const frameMat = new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.7 });
        [-0.095, 0.095].forEach((gx) => {
          const lens =
            style.glasses === "round"
              ? new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 8, 20), frameMat)
              : new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.015), new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.25 }));
          lens.position.set(gx, 0.02, 0.265);
          headGroup.add(lens);
          if (style.glasses === "square") {
            const border = new THREE.Mesh(
              new THREE.TorusGeometry(0.065, 0.01, 6, 4),
              frameMat
            );
            border.rotation.z = Math.PI / 4;
            border.position.set(gx, 0.02, 0.267);
            headGroup.add(border);
          }
        });
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.014, 0.014), frameMat);
        bridge.position.set(0, 0.025, 0.268);
        headGroup.add(bridge);
      } else if (style.glasses === "shades") {
        const shades = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.095, 0.03),
          new THREE.MeshStandardMaterial({
            color: "#020617",
            transparent: true,
            opacity: 0.78,
            metalness: 0.8,
          })
        );
        shades.position.set(0, 0.025, 0.262);
        headGroup.add(shades);
      }

      // Headphones + QA Mic Boom
      if (style.headphones) {
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(0.295, 0.022, 10, 28, Math.PI),
          new THREE.MeshStandardMaterial({ color: "#0f172a", metalness: 0.5 })
        );
        band.position.set(0, 0.03, 0);
        headGroup.add(band);
        [-0.285, 0.285].forEach((ex) => {
          const cup = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.08, 0.05, 16),
            new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.35 })
          );
          cup.rotation.z = Math.PI / 2;
          cup.position.set(ex, 0.01, 0);
          headGroup.add(cup);
        });
      }
      if (style.micBoom) {
        const boom = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.016, 0.016),
          new THREE.MeshStandardMaterial({ color: "#94a3b8" })
        );
        boom.position.set(-0.2, -0.05, 0.17);
        boom.rotation.y = 0.55;
        headGroup.add(boom);
      }

      // Cute Big Glossy Eyes + White Catchlights
      const eyeMat = new THREE.MeshBasicMaterial({ color: "#0f172a" });
      const sparkleMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });

      const buildEye = (ex: number) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 16), eyeMat);
        eye.position.set(ex, 0.02, 0.245);
        const sparkle = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), sparkleMat);
        sparkle.position.set(0.014, 0.016, 0.036);
        eye.add(sparkle);
        return eye;
      };

      const leftEye = buildEye(-0.095);
      const rightEye = buildEye(0.095);
      headGroup.add(leftEye);
      headGroup.add(rightEye);

      // Cute Rosy Cheeks
      const cheekMat = new THREE.MeshBasicMaterial({
        color: "#fb7185",
        transparent: true,
        opacity: style.hairBow ? 0.72 : 0.52,
      });
      [-0.155, 0.155].forEach((cx) => {
        const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.044, 16), cheekMat);
        cheek.position.set(cx, -0.045, 0.232);
        cheek.rotation.y = cx < 0 ? -0.45 : 0.45;
        headGroup.add(cheek);
      });

      // Cute Happy Smile Arc
      const smile = new THREE.Mesh(
        new THREE.TorusGeometry(0.055, 0.012, 8, 20, Math.PI),
        new THREE.MeshBasicMaterial({ color: "#9f1239" })
      );
      smile.position.set(0, -0.06, 0.252);
      smile.rotation.z = Math.PI;
      headGroup.add(smile);

      torsoGroup.add(headGroup);

      // Shoulder-Pivoted Human Arms + Cute Hands
      const buildArm = (ax: number, withClipboard = false) => {
        const pivot = new THREE.Group();
        pivot.position.set(ax, 0.5, 0);

        const sleeve = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.06, 0.36, 12),
          hoodieMat
        );
        sleeve.position.set(0, -0.18, 0);
        sleeve.castShadow = true;
        pivot.add(sleeve);

        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 14), skinMat);
        hand.position.set(0, -0.38, 0);
        pivot.add(hand);

        if (withClipboard) {
          const board = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.02, 0.3),
            new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.4 })
          );
          board.position.set(0, -0.41, 0.1);
          pivot.add(board);
        }
        return pivot;
      };

      const leftArmPivot = buildArm(-0.29, false);
      const rightArmPivot = buildArm(0.29, Boolean(style.clipboard));
      torsoGroup.add(leftArmPivot);
      torsoGroup.add(rightArmPivot);

      character.add(torsoGroup);
      station.add(character);

      // Role Halo above head
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.022, 10, 32),
        new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.72 })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 1.88, -0.3);
      station.add(halo);

      // Floating Nameplate Sprite
      const labelSprite = createLabelSprite(
        agent,
        selectedRef.current === agent.id,
        collaboratorsRef.current.includes(agent.id)
      );
      station.add(labelSprite);

      // Invisible hit collider for easy clicking
      const hitbox = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.9, 2.3),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(0, 1.35, 0);
      hitbox.userData.agentId = agent.id;
      station.add(hitbox);
      clickableObjects.push(hitbox);

      scene.add(station);
      rigs.set(agent.id, {
        agent,
        group: station,
        character,
        torsoGroup,
        headGroup,
        leftEye,
        rightEye,
        leftArmPivot,
        rightArmPivot,
        leftLegPivot,
        rightLegPivot,
        chairGroup,
        ring,
        halo,
        screenMat,
        monitors,
        labelSprite,
        baseColor: accent,
        standBlend: 0,
      });
    });

    // Load & attach real Blender GLB characters for each station
    const gltfLoader = new GLTFLoader();
    const AVAILABLE_GLB = new Set(["alex", "kiran", "sam", "riya", "vikram", "zane"]);

    rigs.forEach((rig, id) => {
      const modelKey = rig.agent.name.toLowerCase().trim();
      if (!AVAILABLE_GLB.has(modelKey)) return;

      gltfLoader.load(
        `/models/${modelKey}.glb`,
        (gltf) => {
          const modelScene = gltf.scene;
          modelScene.updateMatrixWorld(true);

          let headObj: THREE.Object3D | undefined;
          let sleeveL: THREE.Object3D | undefined;
          let handL: THREE.Object3D | undefined;
          let sleeveR: THREE.Object3D | undefined;
          let handR: THREE.Object3D | undefined;
          let eyelidL: THREE.Object3D | undefined;
          let eyelidR: THREE.Object3D | undefined;

          modelScene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
            if (obj.name.endsWith("_Head")) headObj = obj;
            else if (obj.name.endsWith("_Sleeve_L")) sleeveL = obj;
            else if (obj.name.endsWith("_Hand_L")) handL = obj;
            else if (obj.name.endsWith("_Sleeve_R")) sleeveR = obj;
            else if (obj.name.endsWith("_Hand_R")) handR = obj;
            else if (obj.name.endsWith("_Eyelid_L")) eyelidL = obj;
            else if (obj.name.endsWith("_Eyelid_R")) eyelidR = obj;
          });

          const buildShoulderPivot = (
            sleeve?: THREE.Object3D,
            hand?: THREE.Object3D
          ): THREE.Group | undefined => {
            if (!sleeve || !sleeve.parent) return undefined;
            const box = new THREE.Box3().setFromObject(sleeve);
            if (box.isEmpty()) return undefined;
            const shoulderPos = new THREE.Vector3(
              (box.min.x + box.max.x) * 0.5,
              box.max.y - 0.04,
              (box.min.z + box.max.z) * 0.5
            );
            const pivot = new THREE.Group();
            pivot.position.copy(shoulderPos);
            sleeve.parent.add(pivot);
            pivot.attach(sleeve);
            if (hand) pivot.attach(hand);
            return pivot;
          };

          const leftPivot = buildShoulderPivot(sleeveL, handL);
          const rightPivot = buildShoulderPivot(sleeveR, handR);

          const blenderRoot = new THREE.Group();
          blenderRoot.scale.setScalar(1.12);
          blenderRoot.add(modelScene);

          rig.group.add(blenderRoot);
          rig.character.visible = false;

          rig.blenderRoot = blenderRoot;
          rig.blenderHead = headObj;
          rig.blenderHeadBaseRot = headObj ? headObj.rotation.clone() : undefined;
          rig.blenderLeftArmPivot = leftPivot;
          rig.blenderRightArmPivot = rightPivot;
          rig.blenderEyelidL = eyelidL;
          rig.blenderEyelidR = eyelidR;
        },
        undefined,
        () => {
          // Keep procedural character visible if GLB fails to load
        }
      );
    });

    rigsRef.current = rigs;

    // Group for live collaboration data beams
    const beamsGroup = new THREE.Group();
    scene.add(beamsGroup);
    beamsGroupRef.current = beamsGroup;

    // Group for live audio transmission wave rings & voice pulse stream
    const voiceTxGroup = new THREE.Group();
    scene.add(voiceTxGroup);
    voiceTxGroupRef.current = voiceTxGroup;

    // Raycaster for clicking agents
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Ignore orbit drags

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableObjects, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.agentId as string | undefined;
        if (hitId) {
          onSelectRef.current(hitId);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableObjects, false);
      renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let lastMonitorUpdate = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      const elapsed = clock.getElapsedTime();
      const shouldRedrawMonitors = elapsed - lastMonitorUpdate > 0.12;
      if (shouldRedrawMonitors) lastMonitorUpdate = elapsed;

      // Rotate central hologram
      holoCore.rotation.y += dt * 0.65;
      holoCore.position.y = 1.65 + Math.sin(elapsed * 2.1) * 0.08;
      holoInner.rotation.x -= dt * 0.9;
      holoInner.rotation.y -= dt * 0.7;
      holoOrbit.rotation.z += dt * 1.1;

      const anyBusy =
        collaboratorsRef.current.length > 0 || speakingAgentRef.current !== null;
      hubLight.intensity = anyBusy ? 3.8 + Math.sin(elapsed * 6) * 0.8 : 2.3;

      // Human Animation Manager: seated keyboard typing + dedicated audio transmission animation
      rigsRef.current.forEach((rig, id) => {
        const isSelected = selectedRef.current === id;
        const isSpeaking = speakingAgentRef.current === id;
        const isBusy =
          isSpeaking ||
          collaboratorsRef.current.includes(id) ||
          rig.agent.status !== "idle";

        // Update live code & terminal screens on PC monitors
        if (shouldRedrawMonitors) {
          rig.monitors.forEach((mon) => {
            drawMonitorScreen(mon, rig.agent.accentColor, rig.agent.name, elapsed * 3, isBusy);
          });
        }

        // Keep character seated cleanly at desk; focus on lively keyboard typing when busy
        rig.standBlend = 0;

        // Cute natural blinking every ~3.4 seconds
        const blinkCycle = (elapsed + id.length * 0.7) % 3.4;
        const eyeScaleY = blinkCycle > 3.24 ? 0.12 : 1;
        rig.leftEye.scale.y = eyeScaleY;
        rig.rightEye.scale.y = eyeScaleY;

        // Seated firmly at keyboard (never wander/slide off chair when busy)
        rig.character.position.set(0, 0.49, -0.32);
        rig.character.rotation.y = 0;
        rig.chairGroup.position.z = -0.35;

        rig.leftLegPivot.rotation.x = -1.25;
        rig.rightLegPivot.rotation.x = -1.25;

        // Slight attentive lean toward monitor when typing vs relaxed posture
        rig.torsoGroup.rotation.x = isBusy
          ? 0.12 + Math.sin(elapsed * 4.2 + id.length) * 0.025
          : 0.04 + Math.sin(elapsed * 1.6 + id.length) * 0.015;

        // Arms: active keyboard typing when busy, calm gentle idle at keyboard otherwise
        const typingBurst = isBusy ? 14.0 : 2.2;
        const armAmp = isBusy ? 0.14 : 0.03;
        rig.leftArmPivot.rotation.x =
          -1.08 + Math.sin(elapsed * typingBurst) * armAmp;
        rig.rightArmPivot.rotation.x =
          -1.08 + Math.cos(elapsed * typingBurst * 1.15) * armAmp;
        rig.leftArmPivot.rotation.z = isBusy
          ? Math.sin(elapsed * 5.2 + id.length) * 0.04
          : 0;
        rig.rightArmPivot.rotation.z = isBusy
          ? Math.cos(elapsed * 4.8 + id.length) * 0.04
          : 0;

        // Subtle head movement looking across the PC monitor while typing
        rig.headGroup.rotation.y = isBusy
          ? Math.sin(elapsed * 1.6 + id.length) * 0.1
          : Math.sin(elapsed * 0.7 + id.length) * 0.08;
        rig.headGroup.rotation.x = isBusy
          ? -0.05 + Math.sin(elapsed * 3.1 + id.length) * 0.035
          : -0.04 + Math.sin(elapsed * 1.8) * 0.02;

        // Halo & Nameplate follow above cute human head; pulse vividly when transmitting audio
        const activeX = rig.blenderRoot ? rig.blenderRoot.position.x : rig.character.position.x;
        const activeZ = rig.blenderRoot ? rig.blenderRoot.position.z - 0.32 : rig.character.position.z;
        const haloScale = isSpeaking ? 1.15 + Math.sin(elapsed * 9) * 0.14 : 1;
        rig.halo.scale.set(haloScale, haloScale, 1);
        if (rig.halo.material instanceof THREE.MeshBasicMaterial) {
          rig.halo.material.opacity = isSpeaking ? 0.98 : isBusy ? 0.85 : 0.72;
        }
        rig.halo.position.set(
          activeX,
          1.84 + Math.sin(elapsed * (isSpeaking ? 7.5 : 2.8) + id.length) * 0.035,
          activeZ
        );
        rig.labelSprite.position.set(
          activeX,
          2.65,
          activeZ
        );

        // Animate real Blender GLB character seated at keyboard
        if (rig.blenderRoot) {
          rig.blenderRoot.position.set(0, 0, 0);
          rig.blenderRoot.rotation.y = 0;

          if (rig.blenderHead && rig.blenderHeadBaseRot) {
            rig.blenderHead.rotation.y =
              rig.blenderHeadBaseRot.y +
              (isSpeaking
                ? Math.sin(elapsed * 2.8 + id.length) * 0.14
                : isBusy
                  ? Math.sin(elapsed * 1.6 + id.length) * 0.09
                  : Math.sin(elapsed * 0.7 + id.length) * 0.07);
            rig.blenderHead.rotation.x =
              rig.blenderHeadBaseRot.x +
              (isSpeaking
                ? Math.sin(elapsed * 6.4 + id.length) * 0.055
                : isBusy
                  ? -0.04 + Math.sin(elapsed * 3.2 + id.length) * 0.04
                  : Math.sin(elapsed * 1.8 + id.length) * 0.025);
          }

          const blArmAmp = isBusy ? 0.11 : 0.025;
          if (rig.blenderLeftArmPivot) {
            rig.blenderLeftArmPivot.rotation.x =
              Math.sin(elapsed * typingBurst) * blArmAmp;
            rig.blenderLeftArmPivot.rotation.z = isBusy
              ? Math.sin(elapsed * 5.0 + id.length) * 0.035
              : 0;
          }
          if (rig.blenderRightArmPivot) {
            rig.blenderRightArmPivot.rotation.x =
              Math.cos(elapsed * typingBurst * 1.15) * blArmAmp;
            rig.blenderRightArmPivot.rotation.z = isBusy
              ? Math.cos(elapsed * 4.6 + id.length) * 0.035
              : 0;
          }

          const eyelidBlink = blinkCycle > 3.24 ? 1.8 : 1;
          if (rig.blenderEyelidL) rig.blenderEyelidL.scale.y = eyelidBlink;
          if (rig.blenderEyelidR) rig.blenderEyelidR.scale.y = eyelidBlink;
        }

        const ringScale = isSpeaking
          ? 1.1 + Math.sin(elapsed * 9) * 0.08
          : isSelected
            ? 1.12 + Math.sin(elapsed * 4) * 0.04
            : isBusy
              ? 1.06 + Math.sin(elapsed * 6) * 0.06
              : 1;
        rig.ring.scale.set(ringScale, ringScale, 1);

        if (rig.ring.material instanceof THREE.MeshBasicMaterial) {
          rig.ring.material.opacity = isSpeaking
            ? 0.95
            : isSelected
              ? 0.9
              : isBusy
                ? 0.8
                : 0.35;
        }
        rig.screenMat.emissiveIntensity = isBusy
          ? 0.95 + Math.sin(elapsed * 8) * 0.3
          : 0.42;
      });

      // Animate collaboration data packets along Bezier curves
      activeBeamsRef.current.forEach((beam) => {
        beam.progress = (beam.progress + dt * beam.speed) % 1;
        const pt = beam.curve.getPoint(beam.progress);
        beam.orb.position.copy(pt);
      });

      // Animate Audio Transmission rings & pulse orbs when voice playback is active
      voiceWavesRef.current.forEach((wave) => {
        const cycle = (elapsed * 0.95 + wave.phase) % 1;
        const s = 0.85 + cycle * 1.45;
        wave.mesh.scale.set(s, s, 1);
        wave.mesh.position.y = wave.baseY + cycle * 0.85;
        if (wave.mesh.material instanceof THREE.MeshBasicMaterial) {
          wave.mesh.material.opacity = Math.max(0, (1 - cycle) * 0.85);
        }
      });
      voicePulsesRef.current.forEach((pulse) => {
        pulse.progress = (pulse.progress + dt * 1.35) % 1;
        pulse.orb.position.copy(pulse.curve.getPoint(pulse.progress));
      });

      // Smooth camera transition
      if (cameraTargetRef.current.active) {
        camera.position.lerp(cameraTargetRef.current.position, 0.06);
        controls.target.lerp(cameraTargetRef.current.lookAt, 0.08);
        if (camera.position.distanceTo(cameraTargetRef.current.position) < 0.08) {
          cameraTargetRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      controls.dispose();
      // Dispose dynamically created beam, voice wave, and label sprite resources
      if (beamsGroupRef.current) {
        beamsGroupRef.current.children.forEach((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry?.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m.dispose());
            } else {
              child.material?.dispose();
            }
          }
        });
      }
      if (voiceTxGroupRef.current) {
        voiceTxGroupRef.current.children.forEach((child) => {
          if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
            child.geometry?.dispose();
            if (Array.isArray(child.material)) {
              child.material.forEach((m) => m.dispose());
            } else {
              child.material?.dispose();
            }
          }
        });
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [departmentKey, departmentTitle, floorSubtitle]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-800/80 bg-[#060b18]"
    />
  );
}
