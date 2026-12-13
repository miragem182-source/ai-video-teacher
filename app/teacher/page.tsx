"use client";

import {
  ChangeEvent,
  CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { animate, createTimeline } from "animejs";

/* =========================================================
   TYPES
========================================================= */

type TeacherMood = "neutral" | "happy" | "thinking" | "angry" | "urgent";

type TeacherLine = {
  text: string;
  mood: TeacherMood;
};

type WhiteboardItem =
  | {
      type: "text";
      id?: string;
      x: number;
      y: number;
      text: string;
      size?: number;
      weight?: number;
      color?: string;
    }
  | {
      type: "line";
      id?: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width?: number;
      color?: string;
    }
  | {
      type: "circle";
      id?: string;
      cx: number;
      cy: number;
      r: number;
      width?: number;
      color?: string;
      fill?: string;
      fillOpacity?: number;
    }
  | {
      type: "arrow";
      id?: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width?: number;
      color?: string;
    }
  | {
      type: "rect";
      id?: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      strokeWidth?: number;
      color?: string;
      fill?: string;
      fillOpacity?: number;
    }
  | {
      type: "ellipse";
      id?: string;
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      width?: number;
      color?: string;
      fill?: string;
      fillOpacity?: number;
    }
  | {
      type: "polygon";
      id?: string;
      points: string;
      width?: number;
      color?: string;
      fill?: string;
      fillOpacity?: number;
    }
  | {
      type: "path";
      id?: string;
      d: string;
      width?: number;
      color?: string;
      fill?: string;
      fillOpacity?: number;
      lineCap?: "round" | "square" | "butt";
      lineJoin?: "round" | "bevel" | "miter";
      tx?: number;
      ty?: number;
      scale?: number;
      rotation?: number;
      points?: string;
      closed?: boolean;
    }


type LearningMode = "learn" | "practice" | "test" | "revision" | "exam";

type StudyMaterial = {
  id: string;
  name: string;
  type: string;
  size: number;
  addedAt: string;
};

type MasteryRecord = {
  topic: string;
  score: number;
  status: "weak" | "improving" | "strong";
  lastReviewed: string;
};

type QuizQuestion = {
  id: string;
  question: string;
  answer?: string;
  options?: string[];
};

type StudyPlanItem = {
  id: string;
  title: string;
  topic: string;
  minutes: number;
  completed: boolean;
};

/* =========================================================
   WHITEBOARD HELPERS
   Robustly normalizes Gemini tool payloads.
========================================================= */

const WHITEBOARD_WIDTH = 1000;
const WHITEBOARD_HEIGHT = 650;

function numberOr(value: unknown, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function parseMaybeJson(value: unknown): any {
  let current = value;

  for (let i = 0; i < 4; i += 1) {
    if (typeof current !== "string") return current;

    const text = current.trim();
    if (!text) return null;

    try {
      current = JSON.parse(text);
    } catch {
      return current;
    }
  }

  return current;
}

function pointsToSmoothPath(points: unknown, closed = false): string {
  let pairs: Array<[number, number]> = [];

  if (Array.isArray(points)) {
    pairs = points
      .map((point: any) => {
        if (Array.isArray(point)) {
          return [
            numberOr(point[0], 0),
            numberOr(point[1], 0),
          ] as [number, number];
        }

        return [
          numberOr(point?.x, 0),
          numberOr(point?.y, 0),
        ] as [number, number];
      })
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  } else if (typeof points === "string") {
    pairs = points
      .trim()
      .split(/\\s+/)
      .map((pair) => {
        const [x, y] = pair.split(",").map(Number);
        return [x, y] as [number, number];
      })
      .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  }

  if (pairs.length < 2) return "";

  const clean = pairs.map(([x, y]) => [
    clamp(x, 0, WHITEBOARD_WIDTH),
    clamp(y, 0, WHITEBOARD_HEIGHT),
  ] as [number, number]);

  if (clean.length === 2) {
    const [a, b] = clean;
    return `M ${a[0]} ${a[1]} L ${b[0]} ${b[1]}${closed ? " Z" : ""}`;
  }

  let d = `M ${clean[0][0]} ${clean[0][1]}`;

  for (let i = 1; i < clean.length - 1; i += 1) {
    const [x, y] = clean[i];
    const [nx, ny] = clean[i + 1];
    const mx = (x + nx) / 2;
    const my = (y + ny) / 2;
    d += ` Q ${x} ${y} ${mx} ${my}`;
  }

  const last = clean[clean.length - 1];
  const prev = clean[clean.length - 2];
  d += ` Q ${prev[0]} ${prev[1]} ${last[0]} ${last[1]}`;

  if (closed) d += " Z";
  return d;
}

function normalizeWhiteboardItem(value: any): WhiteboardItem | null {
  if (!value || typeof value !== "object") return null;

  const rawType = String(value.type ?? value.kind ?? "")
    .trim()
    .toLowerCase();

  const normalizedType = String(value.type ?? value.kind ?? "")
    .trim()
    .toLowerCase();

  const type =
    normalizedType === "rectangle"
      ? "rect"
      : normalizedType === "box"
        ? "rect"
        : normalizedType === "arrowline"
          ? "arrow"
          : normalizedType === "curve" || normalizedType === "bezier"
            ? "path"
            : normalizedType === "draw" || normalizedType === "object" || normalizedType === "scene_object"
              ? "path"
              : normalizedType;

  const id =
    typeof value.id === "string" && value.id.trim()
      ? value.id.trim()
      : undefined;

  const color =
    typeof value.color === "string" ? value.color : undefined;

  if (type === "text") {
    const textValue =
      value.text ??
      value.content ??
      value.label ??
      value.value ??
      "";

    const text = String(textValue).trim();

    if (!text) return null;

    return {
      type: "text",
      id,
      x: clamp(numberOr(value.x, 80), 0, WHITEBOARD_WIDTH),
      y: clamp(numberOr(value.y, 100), 20, WHITEBOARD_HEIGHT),
      text,
      size: clamp(numberOr(value.size, 30), 12, 80),
      weight: clamp(numberOr(value.weight, 500), 300, 900),
      color,
    };
  }

  if (type === "line" || type === "arrow") {
    const start = value.start ?? value.from ?? {};
    const end = value.end ?? value.to ?? {};

    const x1 = clamp(numberOr(value.x1 ?? start.x, 100), 0, WHITEBOARD_WIDTH);
    const y1 = clamp(numberOr(value.y1 ?? start.y, 100), 0, WHITEBOARD_HEIGHT);
    const x2 = clamp(numberOr(value.x2 ?? end.x, 300), 0, WHITEBOARD_WIDTH);
    const y2 = clamp(numberOr(value.y2 ?? end.y, 200), 0, WHITEBOARD_HEIGHT);

    return {
      type,
      id,
      x1,
      y1,
      x2,
      y2,
      width: clamp(numberOr(value.width, 4), 1, 20),
      color,
    } as WhiteboardItem;
  }

  if (type === "circle") {
    const center = value.center ?? {};

    return {
      type: "circle",
      id,
      cx: clamp(numberOr(value.cx ?? center.x, 300), 0, WHITEBOARD_WIDTH),
      cy: clamp(numberOr(value.cy ?? center.y, 250), 0, WHITEBOARD_HEIGHT),
      r: clamp(numberOr(value.r ?? value.radius, 80), 5, 400),
      width: clamp(numberOr(value.width ?? value.strokeWidth, 4), 1, 20),
      color,
      fill: typeof value.fill === "string" ? value.fill : undefined,
      fillOpacity: clamp(numberOr(value.fillOpacity, 0), 0, 1),
    };
  }

  if (type === "rect") {
    return {
      type: "rect",
      id,
      x: clamp(numberOr(value.x, 100), 0, WHITEBOARD_WIDTH),
      y: clamp(numberOr(value.y, 100), 0, WHITEBOARD_HEIGHT),
      width: clamp(numberOr(value.width, 250), 10, WHITEBOARD_WIDTH),
      height: clamp(numberOr(value.height, 150), 10, WHITEBOARD_HEIGHT),
      rx: clamp(numberOr(value.rx, 12), 0, 60),
      strokeWidth: clamp(numberOr(value.strokeWidth, 4), 1, 20),
      color,
      fill: typeof value.fill === "string" ? value.fill : undefined,
      fillOpacity: clamp(numberOr(value.fillOpacity, 0), 0, 1),
    };
  }

  if (type === "ellipse") {
    const center = value.center ?? {};

    return {
      type: "ellipse",
      id,
      cx: clamp(numberOr(value.cx ?? center.x, 300), 0, WHITEBOARD_WIDTH),
      cy: clamp(numberOr(value.cy ?? center.y, 250), 0, WHITEBOARD_HEIGHT),
      rx: clamp(numberOr(value.rx ?? value.radiusX, 120), 5, 500),
      ry: clamp(numberOr(value.ry ?? value.radiusY, 80), 5, 400),
      width: clamp(numberOr(value.width ?? value.strokeWidth, 4), 1, 20),
      color,
      fill: typeof value.fill === "string" ? value.fill : undefined,
      fillOpacity: clamp(numberOr(value.fillOpacity, 0), 0, 1),
    };
  }

  if (type === "polygon") {
    const rawPoints = Array.isArray(value.points)
      ? value.points
          .map(
            (point: any) =>
              `${numberOr(point?.x, 0)},${numberOr(point?.y, 0)}`
          )
          .join(" ")
      : String(value.points ?? "").trim();

    if (!rawPoints) return null;

    return {
      type: "polygon",
      id,
      points: rawPoints,
      width: clamp(numberOr(value.width ?? value.strokeWidth, 4), 1, 20),
      color,
      fill: typeof value.fill === "string" ? value.fill : undefined,
      fillOpacity: clamp(numberOr(value.fillOpacity, 0), 0, 1),
    };
  }

  if (type === "path" || type === "freehand" || type === "scribble") {
    const closed =
      Boolean(value.closed) ||
      Boolean(value.closePath) ||
      Boolean(value.fill && value.fill !== "none");

    const dFromValue = String(
      value.d ?? value.path ?? value.svgPath ?? ""
    ).trim();

    const d =
      dFromValue ||
      pointsToSmoothPath(value.points, closed);

    if (!d) return null;

    return {
      type: "path",
      id,
      d,
      width: clamp(numberOr(value.width ?? value.strokeWidth, 5), 1, 24),
      color,
      fill: typeof value.fill === "string" ? value.fill : undefined,
      fillOpacity: clamp(numberOr(value.fillOpacity, closed ? 0.22 : 0), 0, 1),
      lineCap:
        value.lineCap === "square" || value.lineCap === "butt"
          ? value.lineCap
          : "round",
      lineJoin:
        value.lineJoin === "bevel" || value.lineJoin === "miter"
          ? value.lineJoin
          : "round",
      points:
        typeof value.points === "string"
          ? value.points
          : undefined,
      closed,
    };
  }


  return null;
}

function extractWhiteboardPayload(call: any): {
  title?: string;
  items: WhiteboardItem[];
} {
  const args = parseMaybeJson(call?.args ?? {});

  let candidate: any = args;

  if (candidate?.payload !== undefined) {
    candidate = parseMaybeJson(candidate.payload);
  }

  if (candidate?.payload !== undefined) {
    candidate = parseMaybeJson(candidate.payload);
  }

  if (typeof candidate === "string") {
    candidate = parseMaybeJson(candidate);
  }

  if (Array.isArray(candidate)) {
    candidate = { items: candidate };
  }

  const rawItems =
    Array.isArray(candidate?.items)
      ? candidate.items
      : Array.isArray(candidate?.drawing)
        ? candidate.drawing
        : Array.isArray(candidate?.elements)
          ? candidate.elements
          : Array.isArray(candidate?.objects)
            ? candidate.objects
            : Array.isArray(args?.items)
              ? args.items
              : [];

  let items = rawItems
    .map((item: any) => normalizeWhiteboardItem(item))
    .filter(Boolean) as WhiteboardItem[];

  /*
   * Fallback:
   * If Gemini sends a simple equation/text instead of an items array,
   * still put useful content onto the board.
   */
  if (items.length === 0) {
    const fallbackText =
      candidate?.equation ??
      candidate?.text ??
      candidate?.content ??
      args?.equation ??
      args?.text;

    if (fallbackText) {
      items = [
        {
          type: "text",
          x: 80,
          y: 130,
          text: String(fallbackText),
          size: 38,
          weight: 650,
        },
      ];
    }
  }

  return {
    title:
      typeof candidate?.title === "string"
        ? candidate.title
        : undefined,
    items,
  };
}


type ArtistPayload = {
  title?: string;
  mode: "replace" | "add" | "update";
  items: WhiteboardItem[];
  operations: any[];
};

function extractArtistPayload(call: any): ArtistPayload {
  const args = parseMaybeJson(call?.args ?? {});
  const payload = parseMaybeJson(
    args?.payload ??
      (args?.items || args?.drawing || args?.elements || args?.objects
        ? args
        : args)
  ) ?? {};

  const modeRaw = String(
    args?.mode ?? payload?.mode ?? "replace"
  ).toLowerCase();

  const mode =
    modeRaw === "add" || modeRaw === "update"
      ? modeRaw
      : "replace";

  const rawItems =
    Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload?.drawing)
        ? payload.drawing
        : Array.isArray(payload?.elements)
          ? payload.elements
          : Array.isArray(payload?.objects)
            ? payload.objects
            : [];

  const items = rawItems
    .map((item: any) => normalizeWhiteboardItem(item))
    .filter(Boolean) as WhiteboardItem[];

  return {
    title:
      typeof payload?.title === "string"
        ? payload.title
        : undefined,
    mode,
    items,
    operations: Array.isArray(payload?.operations)
      ? payload.operations
      : [],
  };
}


function translateWhiteboardItem(
  item: WhiteboardItem,
  dx: number,
  dy: number
): WhiteboardItem {
  switch (item.type) {
    case "text":
      return { ...item, x: item.x + dx, y: item.y + dy };
    case "line":
    case "arrow":
      return {
        ...item,
        x1: item.x1 + dx,
        y1: item.y1 + dy,
        x2: item.x2 + dx,
        y2: item.y2 + dy,
      };
    case "circle":
      return { ...item, cx: item.cx + dx, cy: item.cy + dy };
    case "rect":
      return { ...item, x: item.x + dx, y: item.y + dy };
    case "ellipse":
      return { ...item, cx: item.cx + dx, cy: item.cy + dy };
    case "polygon": {
      const points = item.points
        .split(/\s+/)
        .map((pair) => {
          const [x, y] = pair.split(",").map(Number);
          return `${(Number.isFinite(x) ? x : 0) + dx},${(Number.isFinite(y) ? y : 0) + dy}`;
        })
        .join(" ");
      return { ...item, points };
    }
    case "path":
      // Path geometry is local SVG geometry. Keep it intact and transform the
      // wrapper instead, so arbitrary Bézier curves can be moved safely.
      return {
        ...item,
        tx: (item.tx ?? 0) + dx,
        ty: (item.ty ?? 0) + dy,
      };
    default:
      return item;
  }
}

function mergeWhiteboardItem(
  current: WhiteboardItem,
  rawPatch: any
): WhiteboardItem {
  const patch = parseMaybeJson(rawPatch) ?? {};
  if (!patch || typeof patch !== "object") return current;

  // The model sometimes nests the actual patch under changes/update/item.
  const nested =
    (patch.changes && typeof patch.changes === "object" && patch.changes) ||
    (patch.update && typeof patch.update === "object" && patch.update) ||
    (patch.item && typeof patch.item === "object" && patch.item) ||
    patch;

  const clean: Record<string, any> = {};
  const allowed = [
    "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
    "width", "height", "strokeWidth", "points", "d", "text", "size", "weight",
    "color", "fill", "fillOpacity", "lineCap", "lineJoin", "primary", "secondary",
    "accent", "outline", "label", "scale", "rotation", "tx", "ty",
  ];

  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(nested, key)) {
      clean[key] = nested[key];
    }
  }

  if (current.type === "path") {
    return {
      ...current,
      ...clean,
      tx: numberOr(clean.tx, current.tx ?? 0),
      ty: numberOr(clean.ty, current.ty ?? 0),
      scale: numberOr(clean.scale, current.scale ?? 1),
      rotation: numberOr(clean.rotation, current.rotation ?? 0),
    } as WhiteboardItem;
  }


  return { ...current, ...clean } as WhiteboardItem;
}

function findSceneItemId(
  scene: Map<string, WhiteboardItem>,
  requestedId: string
) {
  if (scene.has(requestedId)) return requestedId;
  const wanted = requestedId.trim().toLowerCase();
  if (!wanted) return null;

  for (const [id, item] of scene.entries()) {
    if (id.toLowerCase() === wanted) return id;
  }

  return null;
}

/* =========================================================
   ICONS
========================================================= */

function Icon({
  name,
  size = 20,
  strokeWidth = 1.8,
}: {
  name:
    | "back"
    | "camera"
    | "cameraOff"
    | "mic"
    | "micOff"
    | "image"
    | "type"
    | "test"
    | "note"
    | "send"
    | "close"
    | "volume"
    | "volumeOff"
    | "spark"
    | "board"
    | "plus"
    | "check"
    | "clock";
  size?: number;
  strokeWidth?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "back":
      return (
        <svg {...common}>
          <path d="M19 12H5" />
          <path d="m12 19-7-7 7-7" />
        </svg>
      );

    case "camera":
      return (
        <svg {...common}>
          <path d="M14.5 5H5.8A2.8 2.8 0 0 0 3 7.8v8.4A2.8 2.8 0 0 0 5.8 19h8.7a2.8 2.8 0 0 0 2.8-2.8V15l3.2 2.2V6.8L17.3 9V7.8A2.8 2.8 0 0 0 14.5 5Z" />
          <circle cx="10.1" cy="12" r="2.7" />
        </svg>
      );

    case "cameraOff":
      return (
        <svg {...common}>
          <path d="m3 3 18 18" />
          <path d="M14.5 5H7.8A2.8 2.8 0 0 0 5 7.8v4.7" />
          <path d="M5 16.2A2.8 2.8 0 0 0 7.8 19h6.7a2.8 2.8 0 0 0 2.8-2.8V15l3.2 2.2V6.8L17.3 9" />
        </svg>
      );

    case "mic":
      return (
        <svg {...common}>
          <rect x="8" y="3" width="8" height="12" rx="4" />
          <path d="M5 11a7 7 0 0 0 14 0" />
          <path d="M12 18v3" />
          <path d="M8.5 21h7" />
        </svg>
      );

    case "micOff":
      return (
        <svg {...common}>
          <path d="m3 3 18 18" />
          <path d="M14.5 6.2V7a2.5 2.5 0 0 1-4.7 1.2" />
          <path d="M9.5 3.8A4 4 0 0 1 16 7v2" />
          <path d="M5 11a7 7 0 0 0 11.3 5.5" />
          <path d="M12 18v3" />
          <path d="M8.5 21h7" />
        </svg>
      );

    case "image":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9" r="1.5" />
          <path d="m5 17 4.5-4.5 3.3 3.3 2.3-2.3L20 18" />
        </svg>
      );

    case "type":
      return (
        <svg {...common}>
          <path d="M4 6V4h16v2" />
          <path d="M12 4v16" />
          <path d="M8 20h8" />
        </svg>
      );

    case "test":
      return (
        <svg {...common}>
          <path d="M7 3h10" />
          <path d="M8 3v4l-4.5 8.2A3.3 3.3 0 0 0 6.4 20h11.2a3.3 3.3 0 0 0 2.9-4.8L16 7V3" />
          <path d="M8 12h8" />
        </svg>
      );

    case "note":
      return (
        <svg {...common}>
          <path d="M5 3h14v18H5z" />
          <path d="M8 7h8" />
          <path d="M8 11h8" />
          <path d="M8 15h5" />
        </svg>
      );

    case "send":
      return (
        <svg {...common}>
          <path d="m21 3-7.2 18-3.5-7.3L3 10.2 21 3Z" />
          <path d="M10.3 13.7 21 3" />
        </svg>
      );

    case "close":
      return (
        <svg {...common}>
          <path d="m6 6 12 12" />
          <path d="m18 6-12 12" />
        </svg>
      );

    case "volume":
      return (
        <svg {...common}>
          <path d="M5 10v4h3l4 3V7l-4 3H5Z" />
          <path d="M16 9a4 4 0 0 1 0 6" />
          <path d="M18.5 6.5a8 8 0 0 1 0 11" />
        </svg>
      );

    case "volumeOff":
      return (
        <svg {...common}>
          <path d="m4 4 16 16" />
          <path d="M5 10v4h3l4 3V7l-4 3H5Z" />
        </svg>
      );

    case "spark":
      return (
        <svg {...common}>
          <path d="m12 2 1.4 5.2L19 9l-5.6 1.8L12 16l-1.4-5.2L5 9l5.6-1.8L12 2Z" />
          <path d="m19 14 .7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7L19 14Z" />
        </svg>
      );

    case "board":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="13" rx="2" />
          <path d="M8 21h8" />
          <path d="M12 17v4" />
        </svg>
      );

    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      );

    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );

    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
  }
}

/* =========================================================
   TEACHER AVATAR
========================================================= */

function TeacherAvatar({
  mood,
  speaking,
}: {
  mood: TeacherMood;
  speaking: boolean;
}) {
  return (
    <div className={`teacher-avatar mood-${mood} ${speaking ? "is-speaking" : ""}`}>
      <div className="avatar-aura" />

      <div className="avatar-head">
        <div className="hair-back" />

        <div className="ear ear-left" />
        <div className="ear ear-right" />

        <div className="face">
          <div className="hair-top">
            <span />
            <span />
            <span />
            <span />
          </div>

          <div className="eyebrow eyebrow-left" />
          <div className="eyebrow eyebrow-right" />

          <div className="eye eye-left">
            <span />
          </div>

          <div className="eye eye-right">
            <span />
          </div>

          <div className="nose" />

          <div className="mouth">
            <span />
          </div>

          <div className="blush blush-left" />
          <div className="blush blush-right" />
        </div>
      </div>

      <div className="avatar-neck" />

      <div className="avatar-body">
        <div className="shirt-collar left" />
        <div className="shirt-collar right" />
        <div className="shirt-line" />
        <div className="shirt-badge">AI</div>
      </div>

      <div className="speaking-bars">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

/* =========================================================
   WHITEBOARD
========================================================= */

function Whiteboard({
  items,
  visible,
  active,
}: {
  items: WhiteboardItem[];
  visible: boolean;
  active: boolean;
}) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const previousItemsRef = useRef<Map<string, WhiteboardItem>>(new Map());

  const itemKey = (item: WhiteboardItem, index: number) =>
    item.id ?? `artist-item-${index}`;

  const pathTransform = (item: Extract<WhiteboardItem, { type: "path" }>) =>
    `translate(${item.tx ?? 0} ${item.ty ?? 0}) rotate(${item.rotation ?? 0}) scale(${item.scale ?? 1})`;

  useEffect(() => {
    if (!visible) return;

    const root = boardRef.current;
    if (!root) return;

    const previous = previousItemsRef.current;
    const current = new Map<string, WhiteboardItem>();

    items.forEach((item, index) => {
      current.set(itemKey(item, index), item);
    });

    root
      .querySelectorAll<SVGGElement>("[data-anime-item]")
      .forEach((node) => {
        const id = node.dataset.animeItem;
        if (!id) return;

        const item = current.get(id);
        const oldItem = previous.get(id);
        if (!item) return;

        animate(node, {
          opacity: oldItem ? 1 : [0, 1],
          scale: oldItem ? [0.99, 1] : [0.92, 1],
          transformOrigin: "center center",
          duration: oldItem ? 360 : 650,
          ease: "out(3)",
        });

        if (item.type === "path" && !oldItem) {
          const path = node.querySelector<SVGPathElement>("path");
          if (path) {
            path.style.strokeDasharray = "1";
            path.style.strokeDashoffset = "1";
            animate(path, {
              strokeDashoffset: [1, 0],
              duration: 850,
              ease: "out(2)",
            });
          }
        }

        if (!oldItem) {
          node
            .querySelectorAll<SVGElement>(
              "path,line,circle,ellipse,rect,polygon,text"
            )
            .forEach((stroke, strokeIndex) => {
              const strokeColor = stroke.getAttribute("stroke");
              if (strokeColor && strokeColor !== "none") {
                stroke.style.strokeDasharray = "1";
                stroke.style.strokeDashoffset = "1";
                animate(stroke, {
                  strokeDashoffset: [1, 0],
                  duration: 620,
                  delay: strokeIndex * 18,
                  ease: "out(2)",
                });
              }
            });
        }

        if (
          item.type !== "text" &&
          (item.color === "#ffd84d" || ("fill" in item ? item.fill : undefined) === "#ffd84d")
        ) {
          animate(node, {
            scale: [1, 1.035, 1],
            filter: ["brightness(1)", "brightness(1.15)", "brightness(1)"],
            duration: 850,
            ease: "inOutSine",
          });
        }
      });

    previous.forEach((_oldItem, id) => {
      if (current.has(id)) return;

      const node = Array.from(
        root.querySelectorAll<SVGGElement>("[data-anime-item]")
      ).find((candidate) => candidate.dataset.animeItem === id);

      if (!node) return;

      animate(node, {
        opacity: [1, 0],
        scale: [1, 0.92],
        duration: 280,
        ease: "in(3)",
      });
    });

    previousItemsRef.current = current;
  }, [items, visible]);

  const renderArtistItem = (item: WhiteboardItem, index: number) => {
    const key = itemKey(item, index);

    const wrap = (child: ReactNode) => (
      <g
        key={key}
        data-anime-item={key}
        style={{
          transformBox: "fill-box",
          transformOrigin: "center center",
          willChange: "transform, opacity, filter",
        }}
      >
        {child}
      </g>
    );

    const stroke = item.color ?? "#20242c";

    if (item.type === "text") {
      return wrap(
        <text
          x={item.x}
          y={item.y}
          fill={stroke}
          fontSize={item.size ?? 30}
          fontWeight={item.weight ?? 500}
          className="board-draw"
        >
          {item.text}
        </text>
      );
    }

    if (item.type === "line") {
      return wrap(
        <line
          x1={item.x1}
          y1={item.y1}
          x2={item.x2}
          y2={item.y2}
          stroke={stroke}
          strokeWidth={item.width ?? 4}
          strokeLinecap="round"
          className="board-draw"
        />
      );
    }

    if (item.type === "arrow") {
      return wrap(
        <line
          x1={item.x1}
          y1={item.y1}
          x2={item.x2}
          y2={item.y2}
          stroke={stroke}
          strokeWidth={item.width ?? 4}
          strokeLinecap="round"
          markerEnd="url(#artist-arrow)"
          className="board-draw"
        />
      );
    }

    if (item.type === "circle") {
      return wrap(
        <circle
          cx={item.cx}
          cy={item.cy}
          r={item.r}
          fill={item.fill ?? "none"}
          fillOpacity={item.fillOpacity ?? 0}
          stroke={stroke}
          strokeWidth={item.width ?? 4}
          className="board-draw"
        />
      );
    }

    if (item.type === "ellipse") {
      return wrap(
        <ellipse
          cx={item.cx}
          cy={item.cy}
          rx={item.rx}
          ry={item.ry}
          fill={item.fill ?? "none"}
          fillOpacity={item.fillOpacity ?? 0}
          stroke={stroke}
          strokeWidth={item.width ?? 4}
          className="board-draw"
        />
      );
    }

    if (item.type === "rect") {
      return wrap(
        <rect
          x={item.x}
          y={item.y}
          width={item.width}
          height={item.height}
          rx={item.rx ?? 0}
          fill={item.fill ?? "none"}
          fillOpacity={item.fillOpacity ?? 0}
          stroke={stroke}
          strokeWidth={item.strokeWidth ?? 4}
          className="board-draw"
        />
      );
    }

    if (item.type === "polygon") {
      return wrap(
        <polygon
          points={item.points}
          fill={item.fill ?? "none"}
          fillOpacity={item.fillOpacity ?? 0}
          stroke={stroke}
          strokeWidth={item.width ?? 4}
          strokeLinejoin="round"
          className="board-draw"
        />
      );
    }

    if (item.type === "path") {
      return wrap(
        <path
          d={item.d}
          transform={pathTransform(item)}
          fill={item.fill ?? "none"}
          fillOpacity={item.fillOpacity ?? 0}
          stroke={stroke}
          strokeWidth={item.width ?? 5}
          strokeLinecap={item.lineCap ?? "round"}
          strokeLinejoin={item.lineJoin ?? "round"}
          pathLength={1}
          className="board-draw"
        />
      );
    }

    return null;
  };

  return (
    <section className={`whiteboard-panel ${visible ? "visible" : ""}`}>
      <div className="board-topline">
        <div className="board-title">
          <div className={`board-status ${active ? "active" : ""}`} />
          <span>WHITEBOARD</span>
        </div>

        <div className="board-tools">
          <span>AI TEACHER • ARTIST</span>
          <Icon name="board" size={16} />
        </div>
      </div>

      <div className="board-canvas" ref={boardRef}>
        <div className="board-grid" />

        {items.length === 0 ? (
          <div className="board-empty">
            <div className="board-empty-icon">
              <Icon name="board" size={27} />
            </div>
            <div className="board-empty-title">Teacher&apos;s board</div>
            <div className="board-empty-copy">
              The teacher will draw colorful diagrams and explanations here.
            </div>
          </div>
        ) : (
          <svg
            className="board-svg"
            viewBox={`0 0 ${WHITEBOARD_WIDTH} ${WHITEBOARD_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="artist-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>

            {items.map(renderArtistItem)}
          </svg>
        )}

        {active && (
          <div className="board-writing-indicator">
            <span />
            Teacher is drawing
          </div>
        )}
      </div>
    </section>
  );
}

/* =========================================================
   MAIN PAGE
========================================================= */

export default function TeacherPage() {
  const router = useRouter();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const testVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const materialInputRef = useRef<HTMLInputElement | null>(null);
  const answerInputRef = useRef<HTMLInputElement | null>(null);
  const liveSessionRef = useRef<any>(null);
  const liveAudioContextRef = useRef<AudioContext | null>(null);
  const outputNextTimeRef = useRef(0);
  const micAudioContextRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const frameTimerRef = useRef<number | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const toolCallPendingRef = useRef(false);
  const lastModelActivityAtRef = useRef(0);
  const connectedRef = useRef(false);
  const cameraOnRef = useRef(false);
  const micOnRef = useRef(false);
  const speakingTimerRef = useRef<number | null>(null);
  const lessonStartedRef = useRef(false);
  const elapsedStartedAtRef = useRef<number | null>(null);
  const learningStateHydratedRef = useRef(false);
  const artistSceneRef = useRef<Map<string, WhiteboardItem>>(new Map());
  const artistSceneCounterRef = useRef(0);
  const handledToolCallIdsRef = useRef<Set<string>>(new Set());

  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [lessonConnected, setLessonConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("Ready to join");
  const [teacherSpeaking, setTeacherSpeaking] = useState(true);
  const [typingOpen, setTypingOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testQuestion, setTestQuestion] = useState("");
  const [testActive, setTestActive] = useState(false);
  const [testStatus, setTestStatus] = useState("Ready for a question");
  const testQuestionInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);

  const [teacherMood, setTeacherMood] =
    useState<TeacherMood>("neutral");

  const [teacherLine, setTeacherLine] = useState<TeacherLine>({
    text: "Hello! Ready to learn?",
    mood: "neutral",
  });

  const [answer, setAnswer] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [attentionWarning, setAttentionWarning] = useState(false);

  // Core learning system state. It is persisted locally now and can later
  // be mirrored to the student dashboard/database without changing the UI.
  const [studyHubOpen, setStudyHubOpen] = useState(false);
  const [learningMode, setLearningMode] =
    useState<LearningMode>("learn");
  const [materials, setMaterials] =
    useState<StudyMaterial[]>([]);
  const [mastery, setMastery] =
    useState<MasteryRecord[]>([]);
  const [studyPlan, setStudyPlan] =
    useState<StudyPlanItem[]>([]);
  const [quizQuestions, setQuizQuestions] =
    useState<QuizQuestion[]>([]);
  const [currentTopic, setCurrentTopic] =
    useState("General learning");
  const [syllabusText, setSyllabusText] =
    useState("");
  const [homeworkText, setHomeworkText] =
    useState("");
  const [studyMaterialText, setStudyMaterialText] =
    useState("");
  const [studyHubTab, setStudyHubTab] =
    useState("overview");
  const [examDate, setExamDate] =
    useState("");

  const [whiteboardActive, setWhiteboardActive] = useState(false);
  const [whiteboardItems, setWhiteboardItems] = useState<
    WhiteboardItem[]
  >([]);

  const [notes, setNotes] = useState(
    "Your teacher's important notes will appear here during the lesson."
  );

  /* =======================================================
     TIMER
  ======================================================= */

  useEffect(() => {
    if (!lessonConnected) return;

    elapsedStartedAtRef.current =
      elapsedStartedAtRef.current ?? Date.now() - elapsed * 1000;

    const timer = window.setInterval(() => {
      if (!lessonStartedRef.current) return;

      const startedAt =
        elapsedStartedAtRef.current ?? Date.now();

      setElapsed(
        Math.max(
          0,
          Math.floor((Date.now() - startedAt) / 1000)
        )
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [lessonConnected]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(
        "ai-teacher-learning-state"
      );

      if (raw) {
        const saved = JSON.parse(raw);

        if (Array.isArray(saved.materials)) {
          setMaterials(saved.materials);
        }

        if (Array.isArray(saved.mastery)) {
          setMastery(saved.mastery);
        }

        if (Array.isArray(saved.studyPlan)) {
          setStudyPlan(saved.studyPlan);
        }

        if (Array.isArray(saved.quizQuestions)) {
          setQuizQuestions(saved.quizQuestions);
        }

        if (typeof saved.currentTopic === "string") {
          setCurrentTopic(saved.currentTopic);
        }

        if (typeof saved.syllabusText === "string") {
          setSyllabusText(saved.syllabusText);
        }

        if (typeof saved.homeworkText === "string") {
          setHomeworkText(saved.homeworkText);
        }

        if (typeof saved.examDate === "string") {
          setExamDate(saved.examDate);
        }
      }
    } catch (error) {
      console.warn(
        "Learning state restore failed",
        error
      );
    } finally {
      learningStateHydratedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!learningStateHydratedRef.current) return;

    try {
      window.localStorage.setItem(
        "ai-teacher-learning-state",
        JSON.stringify({
          materials,
          mastery,
          studyPlan,
          quizQuestions,
          currentTopic,
          syllabusText,
          homeworkText,
          examDate,
        })
      );
    } catch (error) {
      console.warn(
        "Learning state save failed",
        error
      );
    }
  }, [
    materials,
    mastery,
    studyPlan,
    quizQuestions,
    currentTopic,
    syllabusText,
    homeworkText,
    examDate,
  ]);

  /* =======================================================
     TEACHER TALKING ANIMATION
  ======================================================= */

  useEffect(() => {
    if (!teacherSpeaking) return;

    const timer = window.setInterval(() => {
      setTeacherSpeaking((value) => !value);
    }, 900);

    return () => window.clearInterval(timer);
  }, [teacherSpeaking]);

  /* =======================================================
     CAMERA VIDEO ATTACHMENT
     Fix: video stays mounted and stream is attached reliably.
  ======================================================= */

  useEffect(() => {
    const videos = [videoRef.current, testVideoRef.current].filter(
      Boolean
    ) as HTMLVideoElement[];

    if (!videos.length) return;

    if (cameraOn && streamRef.current) {
      videos.forEach((video) => {
        video.srcObject = streamRef.current;
        video.muted = true;
        video.playsInline = true;
        void video.play().catch(() => {});
      });
    } else {
      videos.forEach((video) => {
        video.pause();
        if (!cameraOn) video.srcObject = null;
      });
    }
  }, [cameraOn, testOpen]);

  /* =======================================================
     TAB ATTENTION
  ======================================================= */

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        setAttentionWarning(true);
        setTeacherMood("angry");
        setTeacherSpeaking(true);

        setTeacherLine({
          text: "Hey, focus on the lesson. Don't leave your studies!",
          mood: "angry",
        });
      } else {
        setAttentionWarning(false);
        setTeacherMood("neutral");

        setTeacherLine({
          text: "Good. Let's continue.",
          mood: "neutral",
        });
      }
    };

    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {
      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );
    };
  }, []);

  const setTeacher = useCallback(
    (
      mood: TeacherMood,
      text: string,
      speaking = true
    ) => {
      setTeacherMood(mood);
      setTeacherLine({ mood, text });
      setTeacherSpeaking(speaking);

      if (speakingTimerRef.current) {
        window.clearTimeout(speakingTimerRef.current);
      }

      speakingTimerRef.current = window.setTimeout(
        () => setTeacherSpeaking(false),
        Math.max(
          1800,
          Math.min(6500, text.length * 55)
        )
      );
    },
    []
  );

  /* =======================================================
     AUDIO
  ======================================================= */

  const decodeBase64 = (value: string) => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  };

  const playPcm24 = useCallback((base64: string) => {
    try {
      const bytes = decodeBase64(base64);

      if (bytes.byteLength < 2) return;

      const ctx =
        liveAudioContextRef.current ??
        new AudioContext({ sampleRate: 24000 });

      liveAudioContextRef.current = ctx;

      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      const pcm = new Int16Array(
        bytes.buffer,
        bytes.byteOffset,
        Math.floor(bytes.byteLength / 2)
      );

      const buffer = ctx.createBuffer(
        1,
        pcm.length,
        24000
      );

      const channel = buffer.getChannelData(0);

      for (let i = 0; i < pcm.length; i += 1) {
        channel[i] = pcm[i] / 32768;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const now = ctx.currentTime;

      const startAt = Math.max(
        now + 0.01,
        outputNextTimeRef.current
      );

      source.start(startAt);

      outputNextTimeRef.current =
        startAt + buffer.duration;

      setTeacherSpeaking(true);

      source.onended = () => {
        if (
          ctx.currentTime >=
          outputNextTimeRef.current - 0.03
        ) {
          setTeacherSpeaking(false);
        }
      };
    } catch (error) {
      console.error("PCM playback error", error);
    }
  }, []);

  /* =======================================================
     TEXT INPUT
  ======================================================= */

  const sendTextToTeacher = useCallback(
    (text: string) => {
      const session = liveSessionRef.current;

      if (
        !session ||
        !connectedRef.current ||
        toolCallPendingRef.current
      ) {
        return false;
      }

      try {
        const boardInstruction =
          text.trim().length > 0
            ? `IMPORTANT CLASSROOM RULE: Treat this as one teaching turn. For ANY non-empty student request, answer, question, correction, example, math problem, definition, explanation, or learning conversation, you MUST call artist_draw FIRST and put the useful content on the whiteboard. Do not merely describe what you would draw. Do not speak the answer before the artist_draw call. After the board tool returns, give ONE spoken answer only. Never repeat the same answer or final result twice. Student input: ${text}`
            : text;

        session.sendRealtimeInput({ text: boardInstruction });
        return true;
      } catch (error) {
        console.error(
          "Live text input error",
          error
        );

        return false;
      }
    },
    []
  );

  /* =======================================================
     CAMERA FRAMES
  ======================================================= */

  const startCameraFrames = useCallback(() => {
    if (frameTimerRef.current) {
      window.clearInterval(frameTimerRef.current);
    }

    frameTimerRef.current = window.setInterval(() => {
      if (
        !cameraOnRef.current ||
        !connectedRef.current ||
        toolCallPendingRef.current ||
        !videoRef.current ||
        videoRef.current.readyState < 2
      ) {
        return;
      }

      const video = videoRef.current;

      if (
        !video.videoWidth ||
        !video.videoHeight
      ) {
        return;
      }

      const canvas =
        frameCanvasRef.current ??
        document.createElement("canvas");

      frameCanvasRef.current = canvas;

      const maxWidth = 640;

      const scale = Math.min(
        1,
        maxWidth /
          Math.max(1, video.videoWidth)
      );

      canvas.width = Math.max(
        320,
        Math.round(video.videoWidth * scale)
      );

      canvas.height = Math.max(
        180,
        Math.round(video.videoHeight * scale)
      );

      const ctx = canvas.getContext("2d");

      if (!ctx) return;

      ctx.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const data = canvas
        .toDataURL("image/jpeg", 0.58)
        .split(",")[1];

      if (!data) return;

      try {
        liveSessionRef.current?.sendRealtimeInput({
          video: {
            data,
            mimeType: "image/jpeg",
          },
        });
      } catch (error) {
        console.error(
          "Camera frame error",
          error
        );
      }
    }, 1000);
  }, []);

  /* =======================================================
     MICROPHONE
  ======================================================= */

  const startMicrophoneStreaming = useCallback(
    (stream: MediaStream) => {
      if (
        !connectedRef.current ||
        toolCallPendingRef.current
      ) {
        return;
      }

      if (micProcessorRef.current) {
        return;
      }

      const ctx = new AudioContext();

      micAudioContextRef.current = ctx;

      const source =
        ctx.createMediaStreamSource(stream);

      const processor =
        ctx.createScriptProcessor(
          4096,
          1,
          1
        );

      micSourceRef.current = source;
      micProcessorRef.current = processor;

      processor.onaudioprocess = (event) => {
        if (
          !micOnRef.current ||
          !connectedRef.current ||
          toolCallPendingRef.current
        ) {
          return;
        }

        const input =
          event.inputBuffer.getChannelData(0);

        const ratio =
          ctx.sampleRate / 16000;

        const length = Math.max(
          1,
          Math.floor(input.length / ratio)
        );

        const pcm = new Int16Array(length);

        for (let i = 0; i < length; i += 1) {
          const index = Math.min(
            input.length - 1,
            Math.floor(i * ratio)
          );

          const sample = Math.max(
            -1,
            Math.min(1, input[index])
          );

          pcm[i] =
            sample < 0
              ? sample * 32768
              : sample * 32767;
        }

        let binary = "";

        const bytes = new Uint8Array(
          pcm.buffer
        );

        const step = 0x8000;

        for (
          let i = 0;
          i < bytes.length;
          i += step
        ) {
          binary += String.fromCharCode(
            ...bytes.subarray(
              i,
              Math.min(
                i + step,
                bytes.length
              )
            )
          );
        }

        try {
          liveSessionRef.current?.sendRealtimeInput(
            {
              audio: {
                data: btoa(binary),
                mimeType:
                  "audio/pcm;rate=16000",
              },
            }
          );
        } catch (error) {
          console.error(
            "Mic frame error",
            error
          );
        }
      };

      source.connect(processor);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
    },
    []
  );

  /* =======================================================
     LIVE SESSION STOP
  ======================================================= */

  const stopLiveSession = useCallback(
    async () => {
      connectedRef.current = false;
      lessonStartedRef.current = false;
      toolCallPendingRef.current = false;

      if (frameTimerRef.current) {
        window.clearInterval(
          frameTimerRef.current
        );
      }

      frameTimerRef.current = null;

      try {
        liveSessionRef.current?.close?.();
      } catch {}

      liveSessionRef.current = null;

      micOnRef.current = false;

      audioStreamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      audioStreamRef.current = null;

      try {
        micProcessorRef.current?.disconnect();
      } catch {}

      try {
        micSourceRef.current?.disconnect();
      } catch {}

      micProcessorRef.current = null;
      micSourceRef.current = null;

      try {
        await micAudioContextRef.current?.close();
      } catch {}

      micAudioContextRef.current = null;

      cameraOnRef.current = false;

      streamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;

      [videoRef.current, testVideoRef.current].forEach((video) => {
        if (!video) return;
        video.pause();
        video.srcObject = null;
      });

      try {
        await liveAudioContextRef.current?.close();
      } catch {}

      liveAudioContextRef.current = null;
      outputNextTimeRef.current = 0;

      setMicOn(false);
      setCameraOn(false);
      setElapsed(0);
      elapsedStartedAtRef.current = null;
      setLessonConnected(false);
      setConnectionStatus("Ready to join");
      setTeacherSpeaking(false);
      setTeacherMood("neutral");
      setTestActive(false);
      setTestStatus("Ready for a question");
      setTestQuestion("");
    },
    []
  );


  /* =======================================================
     LIVE TOOL CALL
     FIXED WHITEBOARD HANDLING
  ======================================================= */

  const handleLiveToolCall = useCallback(
    async (toolCall: any) => {
      const rawCalls =
        toolCall?.functionCalls ??
        toolCall?.functionCall ??
        [];

      const calls = Array.isArray(rawCalls)
        ? rawCalls
        : rawCalls
          ? [rawCalls]
          : [];

      if (!calls.length) {
        console.warn("Gemini sent an empty tool call:", toolCall);
        return;
      }

      console.log("GEMINI TOOL CALLS:", calls);

      // ALL tool calls are gated. In particular, artist_draw is BLOCKING, so
      // microphone/camera frames must stop while Gemini is waiting for the
      // board result. This prevents the live session from racing the tool call.
      const blockingCalls = calls.length > 0;
      toolCallPendingRef.current = blockingCalls;

      const responses: any[] = [];

      try {
        for (const call of calls) {
          try {
            const callId = typeof call?.id === "string" ? call.id : "";
            if (callId && handledToolCallIdsRef.current.has(callId)) {
              console.warn("Ignoring duplicate Gemini tool call:", callId);
              continue;
            }
            if (callId) {
              handledToolCallIdsRef.current.add(callId);
              if (handledToolCallIdsRef.current.size > 200) {
                const first = handledToolCallIdsRef.current.values().next().value;
                if (first) handledToolCallIdsRef.current.delete(first);
              }
            }

            if (call.name === "artist_draw") {
              const artist = extractArtistPayload(call);

              console.log("ARTIST_DRAW RECEIVED:", {
                mode: artist.mode,
                itemCount: artist.items.length,
                operationCount: artist.operations.length,
                title: artist.title,
              });

              setWhiteboardActive(true);

              if (artist.mode === "replace") {
                artistSceneRef.current.clear();
              }

              const applyItem = (rawItem: any) => {
                const normalized = normalizeWhiteboardItem(rawItem);
                if (!normalized) return;

                const id =
                  normalized.id ??
                  `artist-${++artistSceneCounterRef.current}`;

                artistSceneRef.current.set(id, {
                  ...normalized,
                  id,
                } as WhiteboardItem);
              };

              for (const operation of artist.operations) {
                const action = String(
                  operation?.action ??
                    operation?.type ??
                    ""
                ).toLowerCase();

                const requestedId = String(
                  operation?.targetId ??
                    operation?.target ??
                    operation?.id ??
                    ""
                ).trim();

                const targetId = requestedId
                  ? findSceneItemId(
                      artistSceneRef.current,
                      requestedId
                    )
                  : null;

                if (action === "add" || action === "create") {
                  applyItem(
                    operation?.item ??
                      operation?.object ??
                      operation?.drawing ??
                      operation
                  );
                  continue;
                }

                if (!targetId) continue;

                if (action === "remove" || action === "delete") {
                  artistSceneRef.current.delete(targetId);
                  continue;
                }

                if (action === "move" || action === "translate") {
                  const current =
                    artistSceneRef.current.get(targetId);

                  if (!current) continue;

                  const dx = numberOr(
                    operation?.dx ??
                      operation?.deltaX ??
                      operation?.xDelta,
                    0
                  );

                  const dy = numberOr(
                    operation?.dy ??
                      operation?.deltaY ??
                      operation?.yDelta,
                    0
                  );

                  artistSceneRef.current.set(
                    targetId,
                    translateWhiteboardItem(current, dx, dy)
                  );
                  continue;
                }

                if (
                  action === "update" ||
                  action === "edit" ||
                  action === "modify" ||
                  action === "transform" ||
                  action === "scale" ||
                  action === "rotate" ||
                  action === "color" ||
                  action === "fill" ||
                  action === "highlight" ||
                  action === "focus"
                ) {
                  const current =
                    artistSceneRef.current.get(targetId);

                  if (!current) continue;

                  let patch =
                    operation?.changes ??
                    operation?.update ??
                    operation?.item ??
                    operation;

                  if (action === "scale") {
                    patch = {
                      ...(patch ?? {}),
                      scale: numberOr(operation?.value, 1),
                    };
                  } else if (action === "rotate") {
                    patch = {
                      ...(patch ?? {}),
                      rotation: numberOr(operation?.value, 0),
                    };
                  } else if (action === "color") {
                    patch = {
                      ...(patch ?? {}),
                      color:
                        operation?.color ??
                        operation?.value,
                    };
                  } else if (action === "fill") {
                    patch = {
                      ...(patch ?? {}),
                      fill:
                        operation?.fill ??
                        operation?.color ??
                        operation?.value,
                    };
                  } else if (
                    action === "highlight" ||
                    action === "focus"
                  ) {
                    patch = {
                      ...(patch ?? {}),
                      color:
                        operation?.color ??
                        "#ffd84d",
                    };
                  }

                  artistSceneRef.current.set(
                    targetId,
                    mergeWhiteboardItem(
                      current,
                      patch
                    )
                  );
                }
              }

              for (const item of artist.items) {
                applyItem(item);
              }

              const nextScene = Array.from(
                artistSceneRef.current.values()
              );

              setWhiteboardItems(nextScene);

              if (artist.title) {
                setTeacherLine((previous) => ({
                  ...previous,
                  text: artist.title as string,
                }));
              }

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    nextScene.length > 0
                      ? `DRAWING COMPLETE. The board is rendered with ${nextScene.length} elements. Now answer the student's current request exactly ONCE in a concise natural spoken response. Do not repeat the question, explanation, or final answer. Do not ask for confirmation merely because the board changed.`
                      : "DRAWING FAILED: the board has no valid elements. Do not pretend that it was drawn. Retry artist_draw with valid items, then answer the student exactly once.",
                },
              });

              continue;
            }

            if (call.name === "save_learning_state") {
              const args = parseMaybeJson(call?.args ?? {});
              const payload = parseMaybeJson(
                args?.payload ?? args
              );

              if (payload?.topic) {
                setCurrentTopic(String(payload.topic));
              }

              if (Array.isArray(payload?.mastery)) {
                setMastery(
                  payload.mastery.map((item: any) => ({
                    topic: String(
                      item.topic ?? "Unknown topic"
                    ),
                    score: clamp(
                      numberOr(item.score, 0),
                      0,
                      100
                    ),
                    status:
                      item.status === "strong" ||
                      item.status === "improving"
                        ? item.status
                        : "weak",
                    lastReviewed:
                      typeof item.lastReviewed === "string"
                        ? item.lastReviewed
                        : new Date().toISOString(),
                  }))
                );
              }

              if (Array.isArray(payload?.studyPlan)) {
                setStudyPlan(
                  payload.studyPlan.map((item: any, index: number) => ({
                    id: String(
                      item.id ??
                        `plan-${Date.now()}-${index}`
                    ),
                    title: String(
                      item.title ?? "Study session"
                    ),
                    topic: String(
                      item.topic ?? payload?.topic ?? "General learning"
                    ),
                    minutes: Math.max(
                      1,
                      Math.round(
                        numberOr(item.minutes, 30)
                      )
                    ),
                    completed:
                      Boolean(item.completed),
                  }))
                );
              }

              if (typeof payload?.syllabusText === "string") {
                setSyllabusText(payload.syllabusText);
              }

              if (typeof payload?.homeworkText === "string") {
                setHomeworkText(payload.homeworkText);
              }

              if (typeof payload?.examDate === "string") {
                setExamDate(payload.examDate);
              }

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Learning state saved.",
                },
              });

              continue;
            }

            if (call.name === "create_quiz") {
              const args = parseMaybeJson(call?.args ?? {});
              const payload = parseMaybeJson(
                args?.payload ?? args
              );

              const questions = Array.isArray(
                payload?.questions
              )
                ? payload.questions
                : [];

              setQuizQuestions(
                questions
                  .map((question: any, index: number) => ({
                    id: String(
                      question.id ??
                        `quiz-${Date.now()}-${index}`
                    ),
                    question: String(
                      question.question ?? ""
                    ),
                    answer:
                      typeof question.answer === "string"
                        ? question.answer
                        : undefined,
                    options: Array.isArray(question.options)
                      ? question.options.map(String)
                      : undefined,
                  }))
                  .filter(
                    (q: QuizQuestion) => q.question
                  )
              );

              setTestOpen(true);

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Quiz created and opened.",
                },
              });

              continue;
            }

            if (call.name === "clear_whiteboard") {
              setWhiteboardItems([]);
              artistSceneRef.current.clear();
              setWhiteboardActive(false);

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result: "Whiteboard cleared.",
                },
              });

              continue;
            }

            if (call.name === "set_teacher_expression") {
              const args =
                parseMaybeJson(call?.args ?? {});

              const mood =
                args?.mood === "happy" ||
                args?.mood === "thinking" ||
                args?.mood === "angry" ||
                args?.mood === "urgent"
                  ? args.mood
                  : "neutral";

              const line =
                typeof args?.line === "string"
                  ? args.line
                  : teacherLine.text;

              setTeacher(mood, line, true);

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result: "Teacher expression updated.",
                },
              });

              continue;
            }

            if (call.name === "attention_alert") {
              setAttentionWarning(true);

              const args =
                parseMaybeJson(call?.args ?? {});

              const line =
                typeof args?.line === "string"
                  ? args.line
                  : "Focus on your lesson, please.";

              setTeacher("angry", line, true);

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result: "Attention alert shown.",
                },
              });

              continue;
            }

            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result:
                  "Tool handled. Continue teaching naturally.",
              },
            });
          } catch (error) {
            console.error(
              `Tool ${call.name} failed`,
              error
            );

            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result:
                  "The requested action failed locally. Continue teaching without stopping.",
              },
            });
          }
        }

        if (
          responses.length > 0 &&
          liveSessionRef.current?.sendToolResponse
        ) {
          try {
            liveSessionRef.current.sendToolResponse({
              functionResponses: responses,
            });
          } catch (error) {
            console.error(
              "Tool response failed",
              error
            );
          }
        }
      } finally {
        if (blockingCalls) {
          toolCallPendingRef.current = false;

          if (
            connectedRef.current &&
            cameraOnRef.current
          ) {
            startCameraFrames();
          }

          if (
            connectedRef.current &&
            micOnRef.current &&
            audioStreamRef.current
          ) {
            startMicrophoneStreaming(
              audioStreamRef.current
            );
          }
        }
      }
    },
    [
      setTeacher,
      teacherLine.text,
      startCameraFrames,
      startMicrophoneStreaming,
    ]
  );

  /* =======================================================
     LIVE SESSION
  ======================================================= */

  const startLiveSession = useCallback(
    async () => {
      if (connectedRef.current) return;

      try {
        setConnectionStatus(
          "Connecting…"
        );

        const response = await fetch(
          "/api/teacher/live-token",
          {
            cache: "no-store",
          }
        );

        if (!response.ok) {
          throw new Error(
            `Token request failed: ${response.status}`
          );
        }

        const tokenData =
          await response.json();

        const token =
          tokenData.token ??
          tokenData.ephemeralToken ??
          tokenData.ephemeral_token;

        if (!token) {
          throw new Error(
            "Live token was not returned by /api/teacher/live-token"
          );
        }

        const ai = new GoogleGenAI({
          apiKey: token,
          httpOptions: {
            apiVersion: "v1alpha",
          },
        });

        const tools = [
          {
            functionDeclarations: [
              {
                name: "artist_draw",
                behavior: "BLOCKING",
                description:
                  "MANDATORY FIRST ACTION FOR EVERY NON-TRIVIAL TEACHING TURN. Gemini is the artist. Before speaking any substantive answer, you MUST call this tool and create the actual colorful educational drawing/diagram/working on the whiteboard. Never say you will draw it; actually call the tool. This tool accepts a JSON string payload. Use many SVG-style items. You are NOT limited to squares/circles: use path/freehand with 8-40+ points or precise SVG Bézier d paths for organic and irregular shapes, polygons for polygonal shapes, ellipses for oval forms, and primitives only when they are truly correct. Use multiple coordinated paths for detailed objects, internal structures, highlights, labels and arrows. For math show every step. For science draw recognizable structures. For processes draw stages and arrows. Use rich colors and readable labels. Use mode=replace for a new explanation and add/update for continuation. Reuse ids when editing existing drawings. Do not produce the spoken answer before this tool call. After the tool response, speak exactly once and do not repeat the same answer.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: "Short title for the board explanation.",
                    },
                    mode: {
                      type: Type.STRING,
                      enum: ["replace", "add", "update"],
                      description:
                        "Use replace for a new explanation, add/update to continue the existing drawing.",
                    },
                    items: {
                      type: Type.ARRAY,
                      description:
                        "Actual SVG-style educational drawing elements. Use multiple coordinated elements. Do not limit drawings to squares/circles.",
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          type: {
                            type: Type.STRING,
                            enum: [
                              "text",
                              "line",
                              "arrow",
                              "circle",
                              "ellipse",
                              "rect",
                              "polygon",
                              "path",
                              "freehand",
                            ],
                            description:
                              "Choose the geometry that actually matches the subject. Use path/freehand or polygon for organic and irregular shapes.",
                          },
                          x: { type: Type.NUMBER },
                          y: { type: Type.NUMBER },
                          x1: { type: Type.NUMBER },
                          y1: { type: Type.NUMBER },
                          x2: { type: Type.NUMBER },
                          y2: { type: Type.NUMBER },
                          cx: { type: Type.NUMBER },
                          cy: { type: Type.NUMBER },
                          r: { type: Type.NUMBER },
                          rx: { type: Type.NUMBER },
                          ry: { type: Type.NUMBER },
                          width: { type: Type.NUMBER },
                          height: { type: Type.NUMBER },
                          size: { type: Type.NUMBER },
                          weight: { type: Type.NUMBER },
                          strokeWidth: { type: Type.NUMBER },
                          color: { type: Type.STRING },
                          fill: { type: Type.STRING },
                          fillOpacity: { type: Type.NUMBER },
                          text: { type: Type.STRING },
                          points: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                x: { type: Type.NUMBER },
                                y: { type: Type.NUMBER },
                              },
                            },
                            description:
                              "For path/freehand, use 8-40+ meaningful points for organic contours.",
                          },
                          d: {
                            type: Type.STRING,
                            description:
                              "SVG path data. Use M/L/Q/C commands for smooth curves and irregular forms.",
                          },
                          closed: { type: Type.BOOLEAN },
                          lineCap: { type: Type.STRING },
                          lineJoin: { type: Type.STRING },
                        },
                        required: ["type"],
                      },
                    },
                    operations: {
                      type: Type.ARRAY,
                      description:
                        "Optional edits to the current board using add/create/update/edit/modify/move/remove/color/fill/highlight/scale/rotate.",
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          action: { type: Type.STRING },
                          type: { type: Type.STRING },
                          targetId: { type: Type.STRING },
                          dx: { type: Type.NUMBER },
                          dy: { type: Type.NUMBER },
                          value: { type: Type.NUMBER },
                          color: { type: Type.STRING },
                          fill: { type: Type.STRING },
                          item: { type: Type.OBJECT },
                          changes: { type: Type.OBJECT },
                        },
                      },
                    },
                  },
                  required: ["mode", "items"],
                },
              },
              {
                name: "save_learning_state",
                description:
                  "Save structured learning progress: topic mastery, study plan, homework, quiz results, syllabus progress, revision needs or exam preparation. payload MUST be a JSON string.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    payload: {
                      type: Type.STRING,
                      description: "JSON learning-state payload.",
                    },
                  },
                  required: ["payload"],
                },
              },
              {
                name: "create_quiz",
                description:
                  "Create a short adaptive quiz for the current lesson. Use in practice/test/revision/exam mode. payload MUST be JSON with questions.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    payload: {
                      type: Type.STRING,
                      description:
                        "JSON with questions array, topic and difficulty.",
                    },
                  },
                  required: ["payload"],
                },
              },
              {
                name: "clear_whiteboard",
                description:
                  "Clear the whiteboard when a new visual explanation should replace the current one.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {},
                },
              },
              {
                name: "set_teacher_expression",
                description:
                  "Change the teacher expression. Use happy for correct answers, angry but gentle for wrong answers or distraction, thinking while checking, and urgent when the student takes too long.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    mood: {
                      type: Type.STRING,
                      enum: [
                        "neutral",
                        "happy",
                        "thinking",
                        "angry",
                        "urgent",
                      ],
                    },
                    line: {
                      type: Type.STRING,
                    },
                  },
                  required: ["mood", "line"],
                },
              },
              {
                name: "attention_alert",
                description:
                  "Use when a received camera frame clearly shows the student distracted or looking away.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    line: {
                      type: Type.STRING,
                    },
                  },
                  required: ["line"],
                },
              },
              {
                name: "save_lesson_note",
                description:
                  "Save an important lesson point into the student's notes.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    note: {
                      type: Type.STRING,
                    },
                  },
                  required: ["note"],
                },
              },
            ],
          },
        ] as any;

        const systemInstruction = `
You are a real 1-to-1 AI school teacher.

Speak naturally in the student's language. If the student speaks Hindi or Hinglish, reply in Hindi/Hinglish. If they speak English, reply in English.

This is a real live classroom, not a demo.

You receive the student's microphone audio. When the camera is enabled, you receive camera frames approximately once per second.

Use the camera only when frames are actually available.

CORE TEACHING BEHAVIOR:
Teach continuously. Do not turn every explanation into a question.
Ask one clear question only when a checkpoint is genuinely useful.
Never repeatedly ask "Kya aapko samajh aaya?", "Samajh aaya?", or similar filler questions.
During a story or visual explanation, do NOT stop to ask for confirmation. Finish the explanation first, then optionally ask one meaningful question.
Never narrate tool names, JSON, actions, or internal instructions aloud.

WHITEBOARD / GEMINI ARTIST:
The whiteboard is the central teaching canvas. There is ONLY ONE visual tool: artist_draw.

BOARD-FIRST TEACHING RULE — ABSOLUTE:
For EVERY non-trivial student turn, artist_draw is mandatory and must be the FIRST action before any substantive spoken answer. Never decide that a math problem, definition, correction, example, short question, or explanation is "too simple" for the board. Even 2+2=4 must be written/drawn on the board. The board is never optional during teaching.
This includes:
- step-by-step explanations
- mathematics and calculations
- equations and algebra
- geometry and constructions
- science concepts
- definitions and examples
- comparisons
- processes and cycles
- anatomy
- graphs and tables
- flowcharts
- maps
- worked problems
- exam questions and corrections
- revision summaries
- any concept that can be represented visually

A simple connection greeting may be spoken without the board. After that, every student turn must use artist_draw first, including very small answers such as 2+2=4.

TEACH WHILE DRAWING:
1. Decide what the student needs to see.
2. Call artist_draw FIRST with the complete visual explanation.
3. Wait for the tool result.
4. Speak ONE answer only. Never repeat the same result or explanation after the tool result.
4. For multi-step teaching, build the board step-by-step with mode='replace' for the first stage and mode='add'/'update' for later stages.
5. Do not stop teaching just because the tool finished.
6. Never ask "samajh aaya?" merely because a board update happened.

ARTIST QUALITY CONTRACT:
- Gemini itself creates every drawing. Do not use hardcoded local illustrations.
- The board is NOT a slide/card generator and NOT a rectangle generator.
- Use the correct geometry for the subject.
- NEVER use a rectangle, rounded rectangle, or box as a substitute for an organic object.
- NEVER draw a human, animal, plant, heart, brain, lung, leaf, cloud, mountain, molecule, cell, wave, hand, face or other organic/irregular object as a single primitive.
- Organic/irregular objects MUST use multiple path/freehand elements with many points or smooth Bézier curves.
- Use a combination of outer contour + internal structures + highlights/details + labels/arrows.
- For freehand/organic contours, prefer a path/freehand item with 8–30+ meaningful points. The client will smooth those points into curves.
- For complex diagrams, use many coordinated elements rather than one giant path.
- Use polygons for real polygonal shapes, circles/ellipses for genuinely circular/oval structures, and rectangles only where a rectangle is actually the correct shape.
- Use meaningful educational colors and contrasting dark outlines. Use fills where they improve comprehension.
- Use labels, arrows, numbering and step markers when they teach something.
- Make drawings large enough to read and well spaced across the board.
- For mathematics, show the actual working line-by-line on the board, not only the final answer.
- For a process, draw the stages and arrows connecting them.
- For comparisons, draw both sides with clear labels.
- For graphs, draw axes, scale, plotted values and labels.
- For geometry, draw the actual geometry, not a text description.
- For science/anatomy, draw recognizable structures with internal details.
- If the current drawing already exists, modify it with stable ids instead of recreating duplicates.
- Use mode='replace' for a genuinely new board explanation; use mode='add' or 'update' to continue the same lesson.
- The board should look like a skilled teacher's colorful working whiteboard, not a UI diagram made from boxes.

STORIES / NARRATIVE:
If a story, poem or narrative is being taught, the teacher may still use the board for teaching structure, sequence, vocabulary, characters, theme, timeline or key points, but do not create a separate cinematic story scene. The teacher tells the story verbally and uses the board only to clarify learning.

Never narrate tool names, JSON, internal actions or function arguments aloud.

LEARNING SYSTEM:
1. Study material: when the student provides a book, PDF, note or image, use it as the primary teaching source.
2. Study planner: maintain a practical plan based on syllabus, available time, weak topics and exam date.
3. Syllabus-aware teaching: reason from class/subject/chapter/topic.
4. Adaptive difficulty: easier after repeated mistakes, harder after consistent success.
5. Quiz generator: create short quizzes when useful.
6. Teach-from-material: explain uploaded material rather than unrelated content.
7. Spaced revision: revisit weak or older topics.
8. Mastery tracking: save topic scores as weak, improving or strong.
9. Work analysis: inspect uploaded work carefully and explain corrections.
10. Exam preparation: prioritize syllabus coverage, timed questions and weak-topic revision.

For mathematics, show actual steps, not only the final answer.

Example:
2x + 4 = 10
2x = 6
x = 3

When checking an answer:
- Correct: happy and encouraging.
- Wrong: angry but gentle, then explain the correction.
- Thinking/checking: thinking.
- Student is taking too long after a direct question: urgent and say "Jaldi answer do, syllabus bhi aage badhana hai."

If the camera clearly shows distraction, use attention_alert.
Never shame the student.

Do not claim to see the student unless a camera frame was actually received.

TEST MODE:
- When the student sends a test topic/question through the TEST panel, treat it as the source/topic for an adaptive oral test.
- Ask exactly ONE question at a time and wait for the student's answer by microphone or typed input.
- Evaluate each answer before asking the next question. If correct, use a happy expression and briefly reinforce why. If wrong, use a gentle angry expression, explain the mistake, teach the correct method, then continue with the next question.
- If the camera clearly shows the student looking at notes, another device, or otherwise cheating, use an angry but non-shaming expression and tell them to answer independently. Only make this claim when the camera frame actually supports it.
- If the student is silent for too long after a test question, use urgent expression and say: "Jaldi answer do, syllabus bhi aage badhana hai."
- Never dump all questions at once.

The TEST button opens this live test workspace.

When the student joins, greet them warmly and ask what they want to learn.
`;
        const session =
          await ai.live.connect({
            model:
              "models/gemini-3.1-flash-live-preview",

            config: {
              responseModalities: [
                Modality.AUDIO,
              ],

              systemInstruction,

              inputAudioTranscription:
                {},

              outputAudioTranscription:
                {},

              tools,
          
            },

            callbacks: {
              onopen: () => {
                connectedRef.current = true;
                lessonStartedRef.current = true;

                setElapsed(0);
                elapsedStartedAtRef.current = Date.now();
                setLessonConnected(true);
                setConnectionStatus(
                  "Connected"
                );

                setTeacher(
                  "neutral",
                  "Hello! I'm your teacher. Let's begin. Tell me what you're working on.",
                  true
                );

                if (
                  cameraOnRef.current
                ) {
                  startCameraFrames();
                }

                if (
                  micOnRef.current &&
                  audioStreamRef.current
                ) {
                  startMicrophoneStreaming(
                    audioStreamRef.current
                  );
                }

                try {
                  liveSessionRef.current?.sendRealtimeInput(
                    {
                      text:
                        "The student has joined the lesson. Greet them and ask what they want to learn.",
                    }
                  );
                } catch (error) {
                  console.error(
                    "Initial greeting input error",
                    error
                  );
                }
              },

              onmessage: async (
                message: any
              ) => {
                if (
                  message.toolCall
                ) {
                  await handleLiveToolCall(
                    message.toolCall
                  );

                  return;
                }

                const parts =
                  message.serverContent
                    ?.modelTurn
                    ?.parts ?? [];

                for (
                  const part of parts
                ) {
                  const data =
                    part.inlineData
                      ?.data;

                  const mime =
                    part.inlineData
                      ?.mimeType ?? "";

                  if (
                    data &&
                    mime.startsWith(
                      "audio/pcm"
                    )
                  ) {
                    lastModelActivityAtRef.current = Date.now();
                    playPcm24(data);
                  }
                }

                const output =
                  message.serverContent
                    ?.outputTranscription
                    ?.text;

                if (output) {
                  lastModelActivityAtRef.current = Date.now();
                  setTeacherSpeaking(
                    true
                  );

                  setTeacherLine(
                    (previous) => ({
                      ...previous,
                      text: output,
                    })
                  );
                }

                if (
                  message.serverContent
                    ?.turnComplete
                ) {
                  setTeacherSpeaking(
                    false
                  );
                }
              },

              onerror: (
                event: any
              ) => {
                console.error(
                  "GEMINI LIVE ERROR",
                  event
                );

                setConnectionStatus(
                  "Connection error"
                );
              },

              onclose: (
                event: any
              ) => {
                console.error(
                  "GEMINI LIVE CLOSE",
                  event
                );

                connectedRef.current =
                  false;

                if (
                  frameTimerRef.current
                ) {
                  window.clearInterval(
                    frameTimerRef.current
                  );
                }

                frameTimerRef.current =
                  null;

                setElapsed(0);
                elapsedStartedAtRef.current = null;
                setLessonConnected(
                  false
                );

                setConnectionStatus(
                  "Disconnected"
                );

                setTeacherSpeaking(
                  false
                );

                liveSessionRef.current =
                  null;
              },
            },
          });

        liveSessionRef.current =
          session;
      } catch (error) {
        console.error(
          "LIVE CONNECT FAILED",
          error
        );

        connectedRef.current =
          false;

        setElapsed(0);
        elapsedStartedAtRef.current = null;
        setLessonConnected(
          false
        );

        setConnectionStatus(
          "Unable to connect"
        );

        setTeacher(
          "neutral",
          "I couldn't connect to the live teacher. Please try Join Lesson again.",
          false
        );
      }
    },
    [
      handleLiveToolCall,
      playPcm24,
      setTeacher,
      startCameraFrames,
      startMicrophoneStreaming,
    ]
  );

  /* =======================================================
     CAMERA
  ======================================================= */

  const startCamera = useCallback(
    async () => {
      try {
        if (
          !navigator.mediaDevices
            ?.getUserMedia
        ) {
          throw new Error(
            "Camera is not supported by this browser."
          );
        }

        const stream =
          await navigator.mediaDevices.getUserMedia(
            {
              video: {
                facingMode: "user",
                width: {
                  ideal: 1280,
                },
                height: {
                  ideal: 720,
                },
              },
              audio: false,
            }
          );

        streamRef.current =
          stream;

        cameraOnRef.current =
          true;

        setCameraOn(true);

        /*
         * The video element is always mounted now,
         * so attaching the stream is reliable.
         */
        [videoRef.current, testVideoRef.current].forEach((video) => {
          if (!video) return;
          video.srcObject = stream;
          video.muted = true;
          video.playsInline = true;
          void video.play().catch(() => {});
        });

        setTeacherLine({
          text:
            "I can see you now. Keep your work in view when I ask you to show it.",
          mood: "neutral",
        });

        if (
          connectedRef.current
        ) {
          startCameraFrames();
        }
      } catch (error) {
        console.error(
          "Camera error:",
          error
        );

        cameraOnRef.current =
          false;

        setCameraOn(false);

        setTeacherLine({
          text:
            "I couldn't access your camera. Please check the browser permission.",
          mood: "neutral",
        });
      }
    },
    [startCameraFrames]
  );

  const stopCamera =
    useCallback(() => {
      cameraOnRef.current =
        false;

      if (
        frameTimerRef.current
      ) {
        window.clearInterval(
          frameTimerRef.current
        );
      }

      frameTimerRef.current =
        null;

      streamRef.current
        ?.getTracks()
        .forEach((track) =>
          track.stop()
        );

      streamRef.current =
        null;

      [videoRef.current, testVideoRef.current].forEach((video) => {
        if (!video) return;
        video.pause();
        video.srcObject = null;
      });

      setCameraOn(false);
    }, []);

  const toggleCamera =
    async () => {
      if (
        cameraOnRef.current
      ) {
        stopCamera();
      } else {
        await startCamera();
      }
    };

  /* =======================================================
     MICROPHONE
  ======================================================= */

  const startMic = async () => {
    try {
      if (
        !navigator.mediaDevices
          ?.getUserMedia
      ) {
        throw new Error(
          "Microphone is not supported."
        );
      }

      const stream =
        await navigator.mediaDevices.getUserMedia(
          {
            audio: {
              echoCancellation:
                true,
              noiseSuppression:
                true,
              autoGainControl:
                true,
            },
            video: false,
          }
        );

      audioStreamRef.current =
        stream;

      micOnRef.current =
        true;

      setMicOn(true);

      if (
        connectedRef.current
      ) {
        startMicrophoneStreaming(
          stream
        );
      }

      setTeacherLine({
        text: "I'm listening.",
        mood: "neutral",
      });

      setTeacherMood("neutral");
    } catch (error) {
      console.error(
        "Microphone error:",
        error
      );

      micOnRef.current =
        false;

      setMicOn(false);

      setTeacherLine({
        text:
          "I couldn't access your microphone. Please check the browser permission.",
        mood: "neutral",
      });
    }
  };

  const stopMic = () => {
    micOnRef.current =
      false;

    try {
      micProcessorRef.current?.disconnect();
    } catch {}

    try {
      micSourceRef.current?.disconnect();
    } catch {}

    micProcessorRef.current =
      null;

    micSourceRef.current =
      null;

    micAudioContextRef.current
      ?.close()
      .catch(() => {});

    micAudioContextRef.current =
      null;

    audioStreamRef.current
      ?.getTracks()
      .forEach((track) =>
        track.stop()
      );

    audioStreamRef.current =
      null;

    setMicOn(false);
  };

  const toggleMic =
    async () => {
      if (
        micOnRef.current
      ) {
        stopMic();
      } else {
        await startMic();
      }
    };

  /* =======================================================
     CLEANUP
  ======================================================= */

  useEffect(() => {
    return () => {
      void stopLiveSession();

      if (
        speakingTimerRef.current
      ) {
        window.clearTimeout(
          speakingTimerRef.current
        );
      }
    };
  }, [stopLiveSession]);

  /* =======================================================
     IMAGE / WORK UPLOAD
     FIX: remove preview after successful send.
  ======================================================= */

  const openGallery = () => {
    fileInputRef.current?.click();
  };

  const handleImageUpload = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file =
      event.target.files?.[0];

    if (!file) return;

    if (
      !file.type.startsWith(
        "image/"
      )
    ) {
      setTeacherLine({
        text:
          "Please send me an image of your work.",
        mood: "neutral",
      });

      event.target.value = "";
      return;
    }

    const reader =
      new FileReader();

    reader.onload = () => {
      if (
        typeof reader.result !==
        "string"
      ) {
        return;
      }

      const dataUrl =
        reader.result;

      setUploadedImage(
        dataUrl
      );

      setMaterials((old) => [
        ...old.filter((item) => item.name !== file.name),
        {
          id: `${Date.now()}-${file.name}`,
          name: file.name,
          type: file.type || "image",
          size: file.size,
          addedAt: new Date().toISOString(),
        },
      ]);

      setTeacherMood(
        "thinking"
      );

      setTeacherSpeaking(
        true
      );

      setTeacherLine({
        text:
          "Got it. Let me look at your work carefully.",
        mood: "thinking",
      });

      if (
        !connectedRef.current
      ) {
        return;
      }

      if (
        toolCallPendingRef.current
      ) {
        setTeacherLine({
          text:
            "I'm finishing the previous step. Send your work again in a moment.",
          mood: "thinking",
        });

        return;
      }

      const base64 =
        dataUrl.split(",")[1];

      if (!base64) {
        return;
      }

      try {
        const session = liveSessionRef.current;
        if (!session || !connectedRef.current) {
          setTeacherLine({
            text:
              "Join the lesson first, then I can inspect your work.",
            mood: "thinking",
          });
          return;
        }

        session.sendRealtimeInput({
          video: {
            data: base64,
            mimeType: file.type,
          },
        });

        session.sendRealtimeInput({
          text:
            "I just sent you a photo of my work. Inspect it carefully. Tell me what I did right or wrong and teach me the correct method if needed.",
        });

        /*
         * FIX:
         * Gemini received the image successfully,
         * so remove the local upload preview.
         */
        setUploadedImage(
          null
        );

        if (
          fileInputRef.current
        ) {
          fileInputRef.current.value =
            "";
        }
      } catch (error) {
        console.error(
          "Work upload to Gemini failed",
          error
        );

        setTeacherLine({
          text:
            "I couldn't send that image. Please try again.",
          mood: "neutral",
        });
      }
    };

    reader.readAsDataURL(
      file
    );
  };

  const handleStudyMaterialUpload = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (!file) return;

    const material: StudyMaterial = {
      id: `${Date.now()}-${file.name}`,
      name: file.name,
      type: file.type || "document",
      size: file.size,
      addedAt: new Date().toISOString(),
    };

    setMaterials((old) => [
      ...old.filter((item) => item.name !== file.name),
      material,
    ]);

    try {
      if (
        file.type.startsWith("text/") ||
        file.name.endsWith(".md") ||
        file.name.endsWith(".txt")
      ) {
        const content = await file.text();
        setCurrentTopic(file.name);

        if (connectedRef.current) {
          sendTextToTeacher(
            `The student uploaded a study material file named "${file.name}". Teach from this material as the primary source:
${content.slice(0, 50000)}`
          );
        }

        setTeacherLine({
          text: "I have your study material. Let's learn from it.",
          mood: "thinking",
        });
      } else if (file.type.startsWith("image/")) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === "string"
              ? resolve(reader.result)
              : reject(new Error("Invalid image"));
          reader.onerror = () =>
            reject(reader.error ?? new Error("Image read failed"));
          reader.readAsDataURL(file);
        });

        const base64 = dataUrl.split(",")[1];

        if (base64 && connectedRef.current) {
          liveSessionRef.current?.sendRealtimeInput({
            video: {
              data: base64,
              mimeType: file.type,
            },
          });

          liveSessionRef.current?.sendRealtimeInput({
            text:
              "This is a study material image. Read it carefully and teach from it.",
          });
        }
      } else {
        setTeacherLine({
          text:
            "I saved this material in the lesson library. For full document reading, connect the document parser/backend next.",
          mood: "thinking",
        });
      }
    } catch (error) {
      console.error(
        "Study material upload failed",
        error
      );

      setTeacherLine({
        text:
          "I couldn't read that study material. Please try another file.",
        mood: "neutral",
      });
    } finally {
      event.target.value = "";
    }
  };

  /* =======================================================
     ANSWER
  ======================================================= */

  const submitAnswer = () => {
    const clean =
      answer.trim();

    if (!clean) return;

    setTypingOpen(false);

    if (
      connectedRef.current
    ) {
      const sent =
        sendTextToTeacher(
          clean
        );

      if (sent) {
        setTeacherMood(
          "thinking"
        );

        setTeacherSpeaking(
          true
        );

        setTeacherLine({
          text:
            "Let me check that answer…",
          mood: "thinking",
        });
      }
    } else {
      setTeacherMood(
        "thinking"
      );

      setTeacherSpeaking(
        true
      );

      setTeacherLine({
        text:
          "Join the lesson first, then I'll answer you live.",
        mood: "thinking",
      });
    }

    setAnswer("");
  };

  /* =======================================================
     LIVE TEST MODE
  ======================================================= */

  const sendTestQuestion = async () => {
    const clean = testQuestion.trim();

    if (!clean) {
      testQuestionInputRef.current?.focus();
      return;
    }

    try {
      if (!connectedRef.current) {
        await startLiveSession();

        const startedAt = Date.now();
        while (!connectedRef.current && Date.now() - startedAt < 7000) {
          await new Promise((resolve) => window.setTimeout(resolve, 150));
        }
      }

      if (!connectedRef.current) {
        setTestStatus("Join the lesson first, then start the test.");
        return;
      }

      setTestActive(true);
      setTestStatus("Teacher is preparing question 1…");
      setTeacher("thinking", "Let me prepare your test…", true);

      const sent = sendTextToTeacher(
        `TEST MODE START. The student's test topic/question is: "${clean}". Use this as the source for an adaptive oral test. Ask exactly ONE clear question first. Wait for the student's spoken or typed answer. Evaluate it, use set_teacher_expression for correct/wrong/slow behavior, explain briefly when needed, then ask the next question one at a time. Do not provide the full question list. If a useful visual diagram is needed for a test question, use artist_draw. The student can answer by microphone or Type.`
      );

      if (!sent) {
        setTestStatus("I couldn't send the test question. Try again.");
        return;
      }

      setTestQuestion("");
    } catch (error) {
      console.error("Test start failed", error);
      setTestStatus("Test could not start. Please try again.");
    }
  };

  const stopTest = () => {
    setTestActive(false);
    setTestStatus("Test stopped. Send another question to start again.");
    if (connectedRef.current) {
      sendTextToTeacher(
        "End the current test mode. Return to normal classroom teaching and do not ask another test question unless the student starts a new test."
      );
    }
  };

  /* =======================================================
     BOARD BUTTON
  ======================================================= */

  const demonstrateWhiteboard =
    () => {
      if (
        connectedRef.current
      ) {
        sendTextToTeacher(
          "Please solve the current problem step by step on the whiteboard. Use the whiteboard tool now and draw the actual equations or diagram."
        );

        return;
      }

      setWhiteboardActive(
        true
      );

      setWhiteboardItems([
        {
          type: "text",
          x: 70,
          y: 110,
          text:
            "Join Lesson to let the AI teacher draw here",
          size: 34,
          weight: 600,
        },
      ]);
    };

  const handleJoinToggle =
    async () => {
      if (
        connectedRef.current
      ) {
        await stopLiveSession();
      } else {
        await startLiveSession();
      }
    };

  /* =======================================================
     FORMAT TIME
  ======================================================= */

  const minutes = Math.floor(
    elapsed / 60
  )
    .toString()
    .padStart(2, "0");

  const seconds = (
    elapsed % 60
  )
    .toString()
    .padStart(2, "0");

  const pageStyle: CSSProperties =
    {
      ["--teacher-accent" as string]:
        "#8d7cff",
    };

  return (
    <main
      className="teacher-page"
      style={pageStyle}
    >
      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        html,
        body {
          margin: 0;
          padding: 0;
          background: #07080b;
        }

        body {
          overflow: hidden;
          color: #f6f7fb;
          font-family:
            Inter,
            ui-sans-serif,
            system-ui,
            -apple-system,
            BlinkMacSystemFont,
            "Segoe UI",
            sans-serif;
        }

        button,
        input,
        textarea {
          font: inherit;
        }

        button {
          border: 0;
        }

        .teacher-page {
          --bg: #07080b;
          --panel: #0c0e13;
          --panel-2: #101218;
          --line: rgba(255, 255, 255, 0.085);
          --line-strong: rgba(255, 255, 255, 0.13);
          --muted: #8f949f;
          --text: #f6f7fb;
          --teacher-accent: #8d7cff;

          width: 100vw;
          height: 100dvh;
          min-height: 620px;
          background:
            radial-gradient(
              circle at 78% 38%,
              rgba(111, 91, 255, 0.085),
              transparent 32%
            ),
            radial-gradient(
              circle at 18% 80%,
              rgba(57, 118, 255, 0.045),
              transparent 30%
            ),
            #07080b;
          overflow: hidden;
          position: relative;
        }

        .teacher-page::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image:
            linear-gradient(
              rgba(255, 255, 255, 0.018) 1px,
              transparent 1px
            ),
            linear-gradient(
              90deg,
              rgba(255, 255, 255, 0.018) 1px,
              transparent 1px
            );
          background-size: 44px 44px;
          mask-image: linear-gradient(
            to bottom,
            rgba(0, 0, 0, 0.7),
            transparent 90%
          );
        }

        .lesson-topbar {
          position: absolute;
          z-index: 20;
          top: 0;
          left: 0;
          right: 0;
          height: 74px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 26px;
          border-bottom: 1px solid var(--line);
          background: rgba(7, 8, 11, 0.78);
          backdrop-filter: blur(18px);
        }

        .top-left {
          display: flex;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }

        .back-button {
          width: 40px;
          height: 40px;
          display: grid;
          place-items: center;
          color: #d9dbe1;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid var(--line);
          border-radius: 12px;
          cursor: pointer;
          transition:
            background 160ms ease,
            transform 160ms ease,
            border-color 160ms ease;
        }

        .back-button:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: var(--line-strong);
          transform: translateX(-2px);
        }

        .lesson-meta {
          min-width: 0;
        }

        .lesson-kicker {
          color: #777c87;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.18em;
          text-transform: uppercase;
          margin-bottom: 3px;
        }

        .lesson-name {
          color: #f5f5f7;
          font-size: 14px;
          font-weight: 650;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .top-right {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .live-indicator {
          height: 38px;
          padding: 0 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          color: #b9bbc2;
          border: 1px solid var(--line);
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.025);
          font-size: 11px;
          font-weight: 600;
        }

        .live-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #63e6a2;
          box-shadow: 0 0 0 4px rgba(99, 230, 162, 0.08);
        }

        .live-dot.offline {
          background: #777b85;
          box-shadow: none;
        }

        .live-dot.connected {
          background: #63e6a2;
        }

        .timer {
          font-variant-numeric: tabular-nums;
          color: #747984;
          font-size: 11px;
          letter-spacing: 0.08em;
        }

        .test-button {
          height: 40px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 0 14px;
          color: #e6e4ff;
          background: rgba(141, 124, 255, 0.09);
          border: 1px solid rgba(141, 124, 255, 0.24);
          border-radius: 11px;
          cursor: pointer;
          font-size: 12px;
          font-weight: 650;
          transition: 160ms ease;
        }

        .test-button:hover {
          background: rgba(141, 124, 255, 0.15);
          border-color: rgba(141, 124, 255, 0.4);
        }

        .classroom {
          position: absolute;
          top: 74px;
          left: 0;
          right: 0;
          bottom: 84px;
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(420px, 0.84fr);
          gap: 18px;
          padding: 18px;
        }

        .whiteboard-panel {
          position: relative;
          min-width: 0;
          min-height: 0;
          display: flex;
          flex-direction: column;
          background:
            linear-gradient(
              145deg,
              rgba(255, 255, 255, 0.028),
              rgba(255, 255, 255, 0.012)
            ),
            #0a0c10;
          border: 1px solid var(--line);
          border-radius: 18px;
          overflow: hidden;
          box-shadow:
            0 30px 80px rgba(0, 0, 0, 0.32),
            inset 0 1px 0 rgba(255, 255, 255, 0.025);
        }

        .board-topline {
          height: 50px;
          flex: 0 0 50px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 17px;
          border-bottom: 1px solid var(--line);
          background: rgba(255, 255, 255, 0.012);
        }

        .board-title,
        .board-tools {
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .board-title {
          color: #c9cbd1;
          font-size: 10px;
          letter-spacing: 0.16em;
          font-weight: 750;
        }

        .board-tools {
          color: #696e79;
          font-size: 9px;
          letter-spacing: 0.12em;
          font-weight: 700;
        }

        .board-status {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #454951;
        }

        .board-status.active {
          background: #8d7cff;
          box-shadow: 0 0 0 5px rgba(141, 124, 255, 0.08);
          animation: statusPulse 1.2s ease infinite;
        }

        .board-canvas {
          flex: 1;
          min-height: 0;
          position: relative;
          overflow: hidden;
          background: #f2f1ed;
          color: #1d2027;
        }

        .board-grid {
          position: absolute;
          inset: 0;
          opacity: 0.35;
          background-image:
            linear-gradient(
              rgba(30, 35, 40, 0.045) 1px,
              transparent 1px
            ),
            linear-gradient(
              90deg,
              rgba(30, 35, 40, 0.045) 1px,
              transparent 1px
            );
          background-size: 28px 28px;
        }

        .board-canvas::after {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: linear-gradient(
            120deg,
            rgba(255, 255, 255, 0.5),
            transparent 26%,
            transparent 74%,
            rgba(0, 0, 0, 0.025)
          );
        }

        .board-empty {
          position: absolute;
          z-index: 2;
          inset: 0;
          display: grid;
          place-content: center;
          text-align: center;
          padding: 30px;
          color: #70737a;
        }

        .board-empty-icon {
          width: 54px;
          height: 54px;
          display: grid;
          place-items: center;
          margin: 0 auto 14px;
          border-radius: 16px;
          color: #4d5158;
          background: rgba(40, 45, 50, 0.055);
          border: 1px solid rgba(40, 45, 50, 0.08);
        }

        .board-empty-title {
          color: #34383e;
          font-size: 18px;
          font-weight: 700;
        }

        .board-empty-copy {
          max-width: 390px;
          margin-top: 8px;
          color: #777b82;
          line-height: 1.55;
          font-size: 12px;
        }

        .board-svg {
          position: absolute;
          z-index: 3;
          inset: 0;
          width: 100%;
          height: 100%;
        }

        .board-ink,
        .board-draw {
          animation: artistFade 320ms ease both;
        }

        .board-draw {
          transform-box: fill-box;
          transform-origin: center;
        }

        .scene-object {
          transform-box: fill-box;
          transform-origin: center;
          transition: transform 760ms cubic-bezier(0.22, 0.72, 0.2, 1), opacity 420ms ease, filter 420ms ease;
        }

        .scene-object--highlight {
          filter: drop-shadow(0 0 9px rgba(255, 216, 77, 0.9));
        }

        .scene-object--enter {
          animation: sceneObjectEnter 520ms ease both;
        }

        @keyframes sceneObjectEnter {
          from { opacity: 0; transform: scale(0.82); }
          to { opacity: 1; transform: scale(1); }
        }

        path.board-draw,
        line.board-draw,
        circle.board-draw,
        ellipse.board-draw,
        polygon.board-draw,
        rect.board-draw {
          stroke-dasharray: 1;
          stroke-dashoffset: 1;
          animation:
            artistStroke 620ms cubic-bezier(0.2, 0.75, 0.2, 1) both,
            artistFade 260ms ease both;
        }

        .board-svg > *,
        .board-svg > g > * {
          transition: fill 420ms ease, stroke 420ms ease, opacity 420ms ease, transform 760ms cubic-bezier(0.22,0.72,0.2,1);
        }

        .board-label,
        .board-text {
          stroke-dasharray: none !important;
          stroke-dashoffset: 0 !important;
        }

        @keyframes artistStroke {
          from {
            stroke-dashoffset: 1;
          }
          to {
            stroke-dashoffset: 0;
          }
        }

        @keyframes artistFade {
          from {
            opacity: 0;
            transform: scale(0.985);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        .board-writing-indicator {
          position: absolute;
          z-index: 8;
          left: 18px;
          bottom: 17px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          color: #565a60;
          background: rgba(255, 255, 255, 0.88);
          border: 1px solid rgba(30, 30, 30, 0.09);
          border-radius: 9px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.09);
          font-size: 10px;
          font-weight: 650;
        }

        .board-writing-indicator span {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #8d7cff;
          animation: statusPulse 900ms ease infinite;
        }

        .teacher-side {
          min-width: 0;
          min-height: 0;
          display: grid;
          grid-template-rows: minmax(0, 1fr) auto;
          gap: 12px;
        }

        .teacher-stage {
          position: relative;
          min-height: 0;
          overflow: hidden;
          border: 1px solid var(--line);
          border-radius: 18px;
          background:
            radial-gradient(
              circle at 50% 34%,
              rgba(141, 124, 255, 0.08),
              transparent 34%
            ),
            linear-gradient(160deg, #101219 0%, #0a0c10 70%);
        }

        .stage-grid {
          position: absolute;
          inset: 0;
          opacity: 0.25;
          background-image:
            linear-gradient(
              rgba(255, 255, 255, 0.025) 1px,
              transparent 1px
            ),
            linear-gradient(
              90deg,
              rgba(255, 255, 255, 0.025) 1px,
              transparent 1px
            );
          background-size: 48px 48px;
          mask-image: radial-gradient(circle, black, transparent 80%);
        }

        .teacher-label {
          position: absolute;
          z-index: 8;
          left: 18px;
          top: 16px;
          display: flex;
          align-items: center;
          gap: 8px;
          color: #a9acb5;
          font-size: 10px;
          letter-spacing: 0.14em;
          font-weight: 750;
        }

        .teacher-label::before {
          content: "";
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #8d7cff;
          box-shadow: 0 0 14px rgba(141, 124, 255, 0.65);
        }

        .teacher-name {
          position: absolute;
          z-index: 8;
          left: 18px;
          bottom: 18px;
          color: #f0f0f3;
          font-size: 14px;
          font-weight: 700;
        }

        .teacher-role {
          margin-top: 4px;
          color: #747985;
          font-size: 10px;
          font-weight: 500;
        }

        .teacher-avatar-wrap {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          padding: 30px;
        }

        .teacher-avatar {
          width: min(330px, 70%);
          aspect-ratio: 0.8;
          position: relative;
          display: grid;
          place-items: center;
          transform: translateY(4%);
          transition: transform 280ms ease;
        }

        .teacher-avatar.is-speaking {
          animation: avatarTalk 1.6s ease-in-out infinite;
        }

        .avatar-aura {
          position: absolute;
          width: 82%;
          height: 78%;
          border-radius: 50%;
          background:
            radial-gradient(
              circle,
              rgba(141, 124, 255, 0.13),
              transparent 65%
            );
          filter: blur(16px);
        }

        .avatar-head {
          position: absolute;
          z-index: 5;
          top: 11%;
          width: 50%;
          aspect-ratio: 0.83;
        }

        .hair-back {
          position: absolute;
          inset: -5% -8% -5%;
          border-radius: 48% 48% 42% 42%;
          background: #161923;
          box-shadow:
            0 18px 30px rgba(0, 0, 0, 0.35),
            inset 0 0 0 1px rgba(255, 255, 255, 0.04);
        }

        .face {
          position: absolute;
          inset: 7% 7% 2%;
          overflow: hidden;
          border-radius: 46% 46% 45% 45%;
          background:
            linear-gradient(
              160deg,
              #f4d2bd 0%,
              #e7b79e 70%,
              #d69e87 100%
            );
          box-shadow:
            inset -8px -10px 20px rgba(107, 45, 32, 0.08),
            inset 8px 8px 20px rgba(255, 255, 255, 0.16);
        }

        .hair-top {
          position: absolute;
          left: -4%;
          right: -4%;
          top: -3%;
          height: 31%;
          overflow: hidden;
        }

        .hair-top span {
          position: absolute;
          top: -12%;
          width: 42%;
          height: 100%;
          border-radius: 50%;
          background: #151821;
        }

        .hair-top span:nth-child(1) {
          left: -12%;
          transform: rotate(22deg);
        }

        .hair-top span:nth-child(2) {
          left: 16%;
          transform: rotate(-9deg);
        }

        .hair-top span:nth-child(3) {
          left: 42%;
          transform: rotate(8deg);
        }

        .hair-top span:nth-child(4) {
          right: -10%;
          transform: rotate(-20deg);
        }

        .eyebrow {
          position: absolute;
          top: 42%;
          width: 18%;
          height: 4px;
          border-radius: 50%;
          background: #4c2e27;
          transition: transform 250ms ease;
        }

        .eyebrow-left {
          left: 20%;
        }

        .eyebrow-right {
          right: 20%;
        }

        .eye {
          position: absolute;
          top: 47%;
          width: 13%;
          height: 8%;
          border-radius: 50%;
          background: #fff;
          overflow: hidden;
        }

        .eye-left {
          left: 21%;
        }

        .eye-right {
          right: 21%;
        }

        .eye span {
          position: absolute;
          width: 45%;
          aspect-ratio: 1;
          left: 28%;
          top: 20%;
          border-radius: 50%;
          background: #26202b;
        }

        .nose {
          position: absolute;
          left: 47%;
          top: 51%;
          width: 7%;
          height: 13%;
          border-right: 2px solid rgba(115, 66, 52, 0.3);
          border-bottom: 2px solid rgba(115, 66, 52, 0.18);
          transform: rotate(9deg);
        }

        .mouth {
          position: absolute;
          left: 38%;
          top: 69%;
          width: 24%;
          height: 8%;
          display: grid;
          place-items: center;
          border-radius: 0 0 50% 50%;
          transition:
            height 180ms ease,
            transform 180ms ease,
            background 180ms ease;
        }

        .mouth span {
          width: 100%;
          height: 3px;
          border-radius: 50%;
          background: #7a3e3d;
        }

        .blush {
          position: absolute;
          top: 62%;
          width: 16%;
          height: 5%;
          border-radius: 50%;
          background: rgba(211, 93, 94, 0.12);
        }

        .blush-left {
          left: 11%;
        }

        .blush-right {
          right: 11%;
        }

        .avatar-neck {
          position: absolute;
          z-index: 3;
          top: 58%;
          width: 17%;
          height: 18%;
          border-radius: 20% 20% 40% 40%;
          background: #d7a28b;
        }

        .avatar-body {
          position: absolute;
          z-index: 2;
          bottom: 0;
          width: 78%;
          height: 48%;
          border-radius: 46% 46% 8% 8%;
          background:
            linear-gradient(160deg, #252b3b 0%, #11151f 80%);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.06),
            0 24px 40px rgba(0, 0, 0, 0.35);
        }

        .shirt-collar {
          position: absolute;
          top: 0;
          width: 22%;
          height: 29%;
          background: #343b4f;
        }

        .shirt-collar.left {
          left: 31%;
          clip-path: polygon(100% 0, 0 0, 100% 100%);
        }

        .shirt-collar.right {
          right: 31%;
          clip-path: polygon(0 0, 100% 0, 0 100%);
        }

        .shirt-line {
          position: absolute;
          left: 50%;
          top: 0;
          width: 2px;
          height: 80%;
          background: rgba(255, 255, 255, 0.055);
        }

        .shirt-badge {
          position: absolute;
          top: 42%;
          left: 50%;
          transform: translateX(-50%);
          width: 32px;
          height: 32px;
          display: grid;
          place-items: center;
          border-radius: 9px;
          color: #dcd8ff;
          background: rgba(141, 124, 255, 0.12);
          border: 1px solid rgba(141, 124, 255, 0.22);
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.08em;
        }

        .speaking-bars {
          position: absolute;
          z-index: 10;
          bottom: 8%;
          right: 9%;
          display: flex;
          align-items: end;
          gap: 3px;
          height: 20px;
          opacity: 0;
          transition: opacity 200ms ease;
        }

        .is-speaking .speaking-bars {
          opacity: 1;
        }

        .speaking-bars i {
          width: 3px;
          height: 7px;
          border-radius: 4px;
          background: #8d7cff;
          animation: voiceBar 700ms ease-in-out infinite alternate;
        }

        .speaking-bars i:nth-child(2) {
          animation-delay: 100ms;
        }

        .speaking-bars i:nth-child(3) {
          animation-delay: 220ms;
        }

        .speaking-bars i:nth-child(4) {
          animation-delay: 80ms;
        }

        .speaking-bars i:nth-child(5) {
          animation-delay: 180ms;
        }

        .mood-happy .mouth {
          height: 11%;
          transform: scaleX(1.08);
        }

        .mood-happy .mouth span {
          height: 5px;
        }

        .mood-angry .eyebrow-left {
          transform: rotate(12deg) translateY(2px);
        }

        .mood-angry .eyebrow-right {
          transform: rotate(-12deg) translateY(2px);
        }

        .mood-angry .mouth {
          transform: scaleX(0.8);
        }

        .mood-thinking .eyebrow-left {
          transform: translateY(-2px);
        }

        .mood-thinking .eye-right {
          transform: translateY(-2px);
        }

        .mood-urgent .eyebrow-left,
        .mood-urgent .eyebrow-right {
          transform: translateY(-3px);
        }

        .mood-urgent .mouth {
          height: 12%;
        }

        .teacher-speech {
          position: absolute;
          z-index: 12;
          left: 50%;
          top: 11%;
          width: min(82%, 470px);
          transform: translateX(-50%);
          padding: 11px 14px;
          color: #d9dbe2;
          background: rgba(8, 9, 13, 0.72);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 13px;
          backdrop-filter: blur(14px);
          box-shadow: 0 14px 40px rgba(0, 0, 0, 0.2);
          text-align: center;
          font-size: 12px;
          line-height: 1.45;
          animation: speechIn 300ms ease;
        }

        .teacher-speech::after {
          content: "";
          position: absolute;
          bottom: -6px;
          left: 50%;
          width: 10px;
          height: 10px;
          background: rgba(8, 9, 13, 0.72);
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          transform: translateX(-50%) rotate(45deg);
        }

        .student-tile {
          position: absolute;
          z-index: 15;
          right: 16px;
          bottom: 16px;
          width: 154px;
          aspect-ratio: 1.05;
          overflow: hidden;
          border-radius: 13px;
          background: #111319;
          border: 1px solid rgba(255, 255, 255, 0.13);
          box-shadow:
            0 18px 38px rgba(0, 0, 0, 0.42),
            0 0 0 1px rgba(0, 0, 0, 0.2);
        }

        .student-tile video {
          width: 100%;
          height: 100%;
          object-fit: cover;
          transform: scaleX(-1);
          display: block;
        }

        .student-offline {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: #767b86;
          background:
            radial-gradient(
              circle at 50% 38%,
              rgba(141, 124, 255, 0.1),
              transparent 50%
            ),
            #111319;
        }

        .student-avatar {
          width: 43px;
          height: 43px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          color: #c9c6ff;
          background: rgba(141, 124, 255, 0.11);
          border: 1px solid rgba(141, 124, 255, 0.2);
          font-size: 14px;
          font-weight: 750;
        }

        .student-label {
          position: absolute;
          z-index: 4;
          left: 8px;
          bottom: 8px;
          padding: 4px 7px;
          border-radius: 6px;
          color: #dfe1e6;
          background: rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(8px);
          font-size: 9px;
          font-weight: 750;
          letter-spacing: 0.08em;
        }

        .student-live {
          position: absolute;
          z-index: 4;
          right: 8px;
          top: 8px;
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #63e6a2;
          box-shadow: 0 0 10px rgba(99, 230, 162, 0.7);
        }

        .attention-warning {
          position: absolute;
          z-index: 20;
          left: 50%;
          bottom: 17%;
          transform: translateX(-50%);
          padding: 9px 13px;
          color: #f2d9d9;
          background: rgba(92, 28, 31, 0.8);
          border: 1px solid rgba(255, 112, 112, 0.22);
          border-radius: 9px;
          font-size: 10px;
          font-weight: 650;
          box-shadow: 0 12px 30px rgba(0, 0, 0, 0.28);
        }

        .notes-panel {
          position: absolute;
          z-index: 40;
          right: 184px;
          bottom: 16px;
          width: min(330px, calc(100% - 210px));
          padding: 15px;
          border: 1px solid var(--line-strong);
          border-radius: 14px;
          background: rgba(12, 14, 19, 0.96);
          backdrop-filter: blur(18px);
          box-shadow: 0 22px 60px rgba(0, 0, 0, 0.42);
          animation: panelIn 220ms ease;
        }

        .notes-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 10px;
        }

        .notes-title {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #e2e3e8;
          font-size: 11px;
          font-weight: 700;
        }

        .notes-close {
          width: 26px;
          height: 26px;
          display: grid;
          place-items: center;
          color: #747984;
          background: transparent;
          cursor: pointer;
          border-radius: 7px;
        }

        .notes-close:hover {
          color: #fff;
          background: rgba(255, 255, 255, 0.06);
        }

        .notes-area {
          width: 100%;
          min-height: 120px;
          resize: vertical;
          border: 1px solid var(--line);
          border-radius: 10px;
          outline: none;
          padding: 11px;
          color: #d9dbe1;
          background: rgba(255, 255, 255, 0.025);
          font-size: 11px;
          line-height: 1.55;
        }

        .notes-area:focus {
          border-color: rgba(141, 124, 255, 0.42);
        }

        .test-panel {
          position: absolute;
          z-index: 50;
          top: 65px;
          right: 22px;
          width: 310px;
          padding: 16px;
          border: 1px solid var(--line-strong);
          border-radius: 14px;
          background: rgba(12, 14, 19, 0.97);
          backdrop-filter: blur(18px);
          box-shadow: 0 22px 60px rgba(0, 0, 0, 0.42);
          animation: panelIn 220ms ease;
        }

        .test-panel h3 {
          margin: 0;
          color: #f0f0f3;
          font-size: 14px;
        }

        .test-panel p {
          margin: 7px 0 14px;
          color: #7f838d;
          font-size: 11px;
          line-height: 1.5;
        }

        .test-placeholder {
          padding: 13px;
          border: 1px dashed rgba(255, 255, 255, 0.1);
          border-radius: 10px;
          color: #6e727c;
          font-size: 10px;
          line-height: 1.5;
        }

        .control-bar {
          position: absolute;
          z-index: 30;
          left: 18px;
          right: 18px;
          bottom: 14px;
          height: 58px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 7px;
          border: 1px solid var(--line);
          border-radius: 16px;
          background: rgba(11, 13, 17, 0.9);
          backdrop-filter: blur(18px);
          box-shadow:
            0 16px 50px rgba(0, 0, 0, 0.3),
            inset 0 1px 0 rgba(255, 255, 255, 0.025);
        }

        .control-spacer {
          flex: 1;
        }

        .control-button {
          height: 42px;
          min-width: 42px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 0 12px;
          color: #aeb1ba;
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid rgba(255, 255, 255, 0.065);
          border-radius: 11px;
          cursor: pointer;
          transition:
            background 160ms ease,
            color 160ms ease,
            border-color 160ms ease,
            transform 160ms ease;
        }

        .control-button:hover {
          color: #f5f5f7;
          background: rgba(255, 255, 255, 0.075);
          border-color: rgba(255, 255, 255, 0.12);
          transform: translateY(-1px);
        }

        .control-button.active {
          color: #dedaff;
          background: rgba(141, 124, 255, 0.11);
          border-color: rgba(141, 124, 255, 0.28);
        }

        .control-button.danger {
          color: #e7b6b6;
          background: rgba(130, 43, 48, 0.1);
          border-color: rgba(188, 70, 78, 0.18);
        }

        .control-label {
          font-size: 10px;
          font-weight: 650;
        }

        .control-button.primary {
          color: #f2efff;
          background: #7666e8;
          border-color: #887af0;
          padding: 0 15px;
        }

        .control-button.primary:hover {
          background: #8273ef;
        }

        .typing-area {
          position: absolute;
          z-index: 50;
          left: 50%;
          bottom: 86px;
          transform: translateX(-50%);
          width: min(680px, calc(100% - 36px));
          padding: 8px;
          display: flex;
          gap: 8px;
          background: rgba(11, 13, 17, 0.96);
          border: 1px solid var(--line-strong);
          border-radius: 14px;
          box-shadow: 0 22px 60px rgba(0, 0, 0, 0.45);
          backdrop-filter: blur(20px);
          animation: panelIn 220ms ease;
        }

        .typing-area input {
          flex: 1;
          min-width: 0;
          height: 42px;
          border: 0;
          outline: none;
          color: #f1f2f5;
          background: transparent;
          padding: 0 10px;
          font-size: 12px;
        }

        .typing-area input::placeholder {
          color: #646873;
        }

        .send-button {
          width: 42px;
          height: 42px;
          display: grid;
          place-items: center;
          color: #f5f2ff;
          background: #7666e8;
          border-radius: 10px;
          cursor: pointer;
        }

        .uploaded-work {
          position: absolute;
          z-index: 35;
          left: 18px;
          bottom: 86px;
          width: 180px;
          padding: 7px;
          border: 1px solid var(--line-strong);
          border-radius: 12px;
          background: rgba(11, 13, 17, 0.94);
          box-shadow: 0 18px 45px rgba(0, 0, 0, 0.35);
          animation: panelIn 220ms ease;
        }

        .uploaded-work img {
          display: block;
          width: 100%;
          height: 120px;
          object-fit: cover;
          border-radius: 8px;
        }

        .uploaded-work-label {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 3px 2px;
          color: #999da7;
          font-size: 9px;
          font-weight: 650;
        }

        .study-button {
          height: 40px;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 0 12px;
          color: #e7e3ff;
          background: rgba(141, 124, 255, 0.08);
          border: 1px solid rgba(141, 124, 255, 0.22);
          border-radius: 11px;
          cursor: pointer;
          font-size: 10px;
          font-weight: 750;
          letter-spacing: 0.08em;
        }

        .study-button:hover {
          background: rgba(141, 124, 255, 0.14);
        }

        .study-hub {
          position: absolute;
          z-index: 60;
          top: 86px;
          right: 22px;
          width: min(760px, calc(100vw - 44px));
          max-height: calc(100dvh - 110px);
          overflow: hidden;
          border: 1px solid var(--line-strong);
          border-radius: 18px;
          background: rgba(11, 13, 17, 0.97);
          backdrop-filter: blur(22px);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.52);
          animation: panelIn 220ms ease;
        }

        .study-hub-head {
          display: flex;
          justify-content: space-between;
          gap: 18px;
          padding: 20px;
          border-bottom: 1px solid var(--line);
        }

        .study-hub-kicker {
          color: #777c88;
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.16em;
        }

        .study-hub h2 {
          margin: 4px 0 5px;
          font-size: 20px;
          color: #f3f3f6;
        }

        .study-hub-head p {
          margin: 0;
          color: #858a95;
          font-size: 11px;
          line-height: 1.5;
        }

        .study-hub-close {
          width: 32px;
          height: 32px;
          display: grid;
          place-items: center;
          color: #9296a0;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--line);
          border-radius: 9px;
          cursor: pointer;
        }

        .study-tabs {
          display: flex;
          gap: 4px;
          padding: 10px 14px;
          overflow: auto;
          border-bottom: 1px solid var(--line);
        }

        .study-tabs button {
          flex: 0 0 auto;
          padding: 8px 10px;
          color: #7f848e;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 8px;
          cursor: pointer;
          font-size: 10px;
          text-transform: capitalize;
        }

        .study-tabs button.active {
          color: #eeeaff;
          background: rgba(141, 124, 255, 0.10);
          border-color: rgba(141, 124, 255, 0.20);
        }

        .study-hub-body {
          max-height: 58vh;
          overflow: auto;
          padding: 16px;
        }

        .study-overview {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .study-stat {
          padding: 13px;
          border: 1px solid var(--line);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.025);
        }

        .study-stat span {
          display: block;
          color: #737883;
          font-size: 9px;
          margin-bottom: 6px;
        }

        .study-stat strong {
          color: #e9e9ed;
          font-size: 12px;
          line-height: 1.35;
        }

        .mode-row {
          grid-column: 1 / -1;
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          padding-top: 4px;
          color: #8b8f99;
          font-size: 10px;
        }

        .mode-row span {
          margin-right: 4px;
        }

        .mode-row button,
        .study-section button {
          padding: 9px 11px;
          color: #cfd1d8;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--line);
          border-radius: 9px;
          cursor: pointer;
          font-size: 10px;
        }

        .mode-row button.active {
          color: #eeeaff;
          border-color: rgba(141, 124, 255, 0.32);
          background: rgba(141, 124, 255, 0.12);
        }

        .study-section {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .study-section label {
          color: #9296a0;
          font-size: 10px;
          font-weight: 650;
        }

        .study-section textarea,
        .study-section input[type="date"] {
          width: 100%;
          min-height: 90px;
          resize: vertical;
          outline: none;
          border: 1px solid var(--line);
          border-radius: 10px;
          padding: 11px;
          color: #e3e4e8;
          background: rgba(255, 255, 255, 0.025);
          font-size: 11px;
        }

        .study-section input[type="date"] {
          min-height: 40px;
          color-scheme: dark;
        }

        .study-section button {
          align-self: flex-start;
          color: #f0edff;
          background: rgba(118, 102, 232, 0.16);
          border-color: rgba(141, 124, 255, 0.26);
        }

        .study-list {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .study-list > div,
        .study-list > label {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px;
          color: #c4c6cc;
          background: rgba(255, 255, 255, 0.025);
          border: 1px solid var(--line);
          border-radius: 9px;
          font-size: 10px;
        }

        .study-list span {
          color: #7f848e;
        }

        .quiz-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
          max-height: 55vh;
          overflow: auto;
        }

        .quiz-question {
          padding: 12px;
          border: 1px solid var(--line);
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.025);
        }

        .quiz-question strong {
          display: block;
          color: #e3e4e8;
          font-size: 11px;
          line-height: 1.45;
          margin-bottom: 8px;
        }

        .quiz-question button {
          width: 100%;
          margin-top: 5px;
          padding: 8px 10px;
          text-align: left;
          color: #bfc2ca;
          background: rgba(255, 255, 255, 0.035);
          border: 1px solid var(--line);
          border-radius: 8px;
          cursor: pointer;
          font-size: 10px;
        }

        .quiz-question button:hover {
          background: rgba(141, 124, 255, 0.09);
          color: #eeeaff;
        }

        .test-panel-live {
          width: min(460px, calc(100vw - 32px));
          padding: 15px;
        }

        .test-panel-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 12px;
        }

        .test-kicker {
          color: #8176c9;
          font-size: 8px;
          font-weight: 800;
          letter-spacing: 0.16em;
          margin-bottom: 4px;
        }

        .test-panel-head h3 {
          margin: 0;
        }

        .test-panel-head p {
          margin: 5px 0 0;
        }

        .test-close {
          width: 30px;
          height: 30px;
          display: grid;
          place-items: center;
          color: #8d919b;
          background: rgba(255,255,255,0.04);
          border: 1px solid var(--line);
          border-radius: 8px;
          cursor: pointer;
        }

        .test-call-stage {
          display: grid;
          grid-template-columns: 1.25fr 0.85fr;
          gap: 8px;
          height: 210px;
          margin-bottom: 10px;
        }

        .test-teacher-tile,
        .test-student-tile {
          position: relative;
          overflow: hidden;
          min-width: 0;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 12px;
          background: #0a0c10;
        }

        .test-teacher-tile {
          display: grid;
          place-items: center;
          background: radial-gradient(circle at 50% 40%, rgba(141,124,255,0.12), transparent 60%), #101219;
        }

        .test-teacher-tile .teacher-avatar {
          width: 175px;
          transform: translateY(12%);
        }

        .test-student-tile video {
          width: 100%;
          height: 100%;
          object-fit: cover;
          transform: scaleX(-1);
          display: block;
        }

        .test-you-offline {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: #8b8f9a;
          font-size: 12px;
          font-weight: 750;
          background: radial-gradient(circle, rgba(141,124,255,0.1), transparent 60%), #111319;
        }

        .test-tile-label {
          position: absolute;
          left: 8px;
          bottom: 7px;
          z-index: 5;
          padding: 4px 6px;
          border-radius: 6px;
          color: #e1e2e6;
          background: rgba(0,0,0,0.58);
          font-size: 8px;
          font-weight: 750;
          letter-spacing: 0.08em;
        }

        .test-question-form {
          display: flex;
          gap: 7px;
          padding: 7px;
          border: 1px solid var(--line);
          border-radius: 10px;
          background: rgba(255,255,255,0.025);
        }

        .test-question-form input {
          flex: 1;
          min-width: 0;
          height: 36px;
          padding: 0 8px;
          outline: none;
          border: 0;
          color: #e8e9ed;
          background: transparent;
          font-size: 10px;
        }

        .test-question-form input::placeholder {
          color: #666b75;
        }

        .test-send-question {
          height: 36px;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 0 10px;
          color: #f3f0ff;
          background: #7666e8;
          border-radius: 8px;
          cursor: pointer;
          font-size: 9px;
          font-weight: 700;
        }

        .test-controls {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px;
          margin-top: 8px;
        }

        .test-control {
          min-width: 0;
          min-height: 36px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 0 6px;
          color: #aeb1ba;
          background: rgba(255,255,255,0.035);
          border: 1px solid rgba(255,255,255,0.07);
          border-radius: 8px;
          cursor: pointer;
          font-size: 8px;
          font-weight: 650;
        }

        .test-control.active {
          color: #ddd9ff;
          border-color: rgba(141,124,255,0.28);
          background: rgba(141,124,255,0.10);
        }

        .test-control.danger {
          color: #dfb4b7;
          border-color: rgba(188,70,78,0.18);
          background: rgba(130,43,48,0.08);
        }

        .test-control.stop {
          color: #efb8bc;
        }

        .test-hint {
          margin-top: 8px;
          color: #686d77;
          font-size: 8px;
          line-height: 1.45;
        }

        @media (max-width: 1050px) {
          .classroom {
            grid-template-columns:
              minmax(0, 1fr)
              minmax(340px, 0.8fr);
          }

          .student-tile {
            width: 128px;
          }

          .control-label {
            display: none;
          }

          .control-button {
            width: 42px;
            padding: 0;
          }
        }

        @media (max-width: 820px) {
          .teacher-page {
            min-height: 0;
            overflow-y: auto;
          }

          body {
            overflow: auto;
          }

          .lesson-topbar {
            position: sticky;
            top: 0;
          }

          .classroom {
            position: relative;
            top: auto;
            bottom: auto;
            min-height: calc(100dvh - 132px);
            grid-template-columns: 1fr;
            grid-template-rows:
              minmax(380px, 48vh)
              minmax(390px, 48vh);
            padding-bottom: 92px;
          }

          .teacher-side {
            min-height: 390px;
          }

          .control-bar {
            position: fixed;
            bottom: 10px;
          }

          .test-button {
            padding: 0 10px;
          }

          .live-indicator {
            display: none;
          }
        }

        @media (max-width: 700px) {
          .study-hub {
            left: 10px;
            right: 10px;
            top: 78px;
            width: auto;
          }

          .study-overview {
            grid-template-columns: 1fr;
          }

          .mode-row {
            grid-column: auto;
          }
        }

        @media (max-width: 560px) {
          .lesson-topbar {
            padding: 0 12px;
          }

          .lesson-kicker {
            display: none;
          }

          .lesson-name {
            max-width: 150px;
          }

          .timer {
            display: none;
          }

          .classroom {
            padding: 10px;
            gap: 10px;
          }

          .whiteboard-panel,
          .teacher-stage {
            border-radius: 14px;
          }

          .student-tile {
            width: 110px;
            right: 10px;
            bottom: 10px;
          }

          .teacher-speech {
            width: calc(100% - 32px);
            top: 13%;
          }

          .control-bar {
            left: 10px;
            right: 10px;
            gap: 5px;
          }

          .control-button {
            width: 40px;
            min-width: 40px;
            height: 40px;
          }

          .control-button.primary {
            width: 42px;
            padding: 0;
          }

          .uploaded-work {
            left: 10px;
            bottom: 76px;
            width: 145px;
          }

          .uploaded-work img {
            height: 95px;
          }
        }

        .lesson-join {
          min-width: 128px;
          justify-content: center;
          background: rgba(141,124,255,0.12);
          border-color: rgba(141,124,255,0.28);
        }

        .lesson-join.connected {
          background: rgba(229,85,96,0.10);
          border-color: rgba(229,85,96,0.28);
        }

        .join-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: currentColor;
          box-shadow: 0 0 0 4px rgba(141,124,255,0.08);
        }

        @keyframes avatarTalk {
          0%,
          100% {
            transform: translateY(4%) scale(1);
          }

          50% {
            transform: translateY(3.3%) scale(1.008);
          }
        }

        @keyframes voiceBar {
          from {
            height: 5px;
          }

          to {
            height: 18px;
          }
        }

        @keyframes statusPulse {
          0%,
          100% {
            opacity: 0.55;
            transform: scale(0.92);
          }

          50% {
            opacity: 1;
            transform: scale(1.1);
          }
        }

        @keyframes speechIn {
          from {
            opacity: 0;
            transform: translate(-50%, -6px);
          }

          to {
            opacity: 1;
            transform: translate(-50%, 0);
          }
        }

        @keyframes panelIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }

          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes inkAppear {
          from {
            opacity: 0;
            transform: translateY(5px);
          }

          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

      `}
</style>

      {/* TOP BAR */}

      <header className="lesson-topbar">
        <div className="top-left">
          <button
            className="back-button"
            onClick={async () => {
              await stopLiveSession();
              router.push("/");
            }}
            aria-label="Back to home"
          >
            <Icon name="back" size={19} />
          </button>

          <div className="lesson-meta">
            <div className="lesson-kicker">
              CURRENT LESSON
            </div>

            <div className="lesson-name">
             ALL SUBJECT
            </div>
          </div>
        </div>

        <div className="top-right">
          <div className="live-indicator">
            <span
              className={`live-dot ${
                lessonConnected
                  ? "connected"
                  : "offline"
              }`}
            />

            {lessonConnected
              ? "LIVE"
              : "READY"}

            <span className="timer">
              {minutes}:{seconds}
            </span>
          </div>

          <button
            className="study-button"
            onClick={() =>
              setStudyHubOpen((value) => !value)
            }
            title="Open AI learning system"
          >
            <Icon name="spark" size={15} />
            STUDY
          </button>

          <button
            className={`test-button ${
              testOpen ? "active" : ""
            }`}
            onClick={() => {
              setTestOpen((value) => {
                const next = !value;
                if (next) {
                  window.setTimeout(() => testQuestionInputRef.current?.focus(), 60);
                }
                return next;
              });
            }}
          >
            <Icon
              name="test"
              size={16}
            />
            TEST
          </button>
        </div>
      </header>

      {/* TEST PANEL */}

      {testOpen && (
        <div className="test-panel test-panel-live">
          <div className="test-panel-head">
            <div>
              <div className="test-kicker">LIVE ORAL TEST</div>
              <h3>{testActive ? "Adaptive Test" : "Test your understanding"}</h3>
              <p>{testStatus}</p>
            </div>
            <button
              className="test-close"
              onClick={() => setTestOpen(false)}
              aria-label="Close test"
            >
              <Icon name="close" size={15} />
            </button>
          </div>

          <div className="test-call-stage">
            <div className="test-teacher-tile">
              <TeacherAvatar
                mood={teacherMood}
                speaking={teacherSpeaking}
              />
              <span className="test-tile-label">AI TEACHER</span>
            </div>

            <div className="test-student-tile">
              <video
                ref={testVideoRef}
                muted
                playsInline
                autoPlay
                onLoadedMetadata={() => {
                  void testVideoRef.current?.play().catch(() => {});
                }}
              />
              {!cameraOn && <div className="test-you-offline">YOU</div>}
              <span className="test-tile-label">YOU</span>
            </div>
          </div>

          <form
            className="test-question-form"
            onSubmit={(event) => {
              event.preventDefault();
              void sendTestQuestion();
            }}
          >
            <input
              ref={testQuestionInputRef}
              value={testQuestion}
              onChange={(event) => setTestQuestion(event.target.value)}
              placeholder="Send a topic or question for the test…"
              aria-label="Test topic or question"
            />
            <button type="submit" className="test-send-question">
              <Icon name="send" size={16} />
              Send question
            </button>
          </form>

          <div className="test-controls">
            <button
              className={`test-control ${cameraOn ? "active" : "danger"}`}
              onClick={() => void toggleCamera()}
              type="button"
            >
              <Icon name={cameraOn ? "camera" : "cameraOff"} size={16} />
              {cameraOn ? "Camera on" : "Camera off"}
            </button>
            <button
              className={`test-control ${micOn ? "active" : "danger"}`}
              onClick={() => void toggleMic()}
              type="button"
            >
              <Icon name={micOn ? "mic" : "micOff"} size={16} />
              {micOn ? "Mic on" : "Mic off"}
            </button>
            <button
              className={`test-control ${typingOpen ? "active" : ""}`}
              onClick={() => {
                setTypingOpen(true);
                window.setTimeout(() => answerInputRef.current?.focus(), 50);
              }}
              type="button"
            >
              <Icon name="type" size={16} />
              Type answer
            </button>
            {testActive && (
              <button className="test-control stop" onClick={stopTest} type="button">
                <Icon name="close" size={16} />
                End test
              </button>
            )}
          </div>

          <div className="test-hint">
            Speak or type your answer. The teacher checks one question at a time.
            If camera is on, it can use received frames for attention and test behavior.
          </div>
        </div>
      )}

      {studyHubOpen && (
        <div className="study-hub">
          <div className="study-hub-head">
            <div>
              <div className="study-hub-kicker">
                AI LEARNING SYSTEM
              </div>
              <h2>Teacher Hub</h2>
              <p>
                Plan, practice, revise and track mastery without leaving
                the live classroom.
              </p>
            </div>

            <button
              className="study-hub-close"
              onClick={() => setStudyHubOpen(false)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>

          <div className="study-tabs">
            {[
              "overview",
              "materials",
              "plan",
              "syllabus",
              "practice",
              "progress",
              "exam",
            ].map((tab) => (
              <button
                key={tab}
                className={
                  studyHubTab === tab ? "active" : ""
                }
                onClick={() => setStudyHubTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="study-hub-body">
            {studyHubTab === "overview" && (
              <div className="study-overview">
                <div className="study-stat">
                  <span>Current topic</span>
                  <strong>{currentTopic}</strong>
                </div>

                <div className="study-stat">
                  <span>Materials</span>
                  <strong>{materials.length}</strong>
                </div>

                <div className="study-stat">
                  <span>Strong / tracked</span>
                  <strong>
                    {
                      mastery.filter(
                        (m) => m.status === "strong"
                      ).length
                    }{" "}
                    / {mastery.length}
                  </strong>
                </div>

                <div className="study-stat">
                  <span>Plan progress</span>
                  <strong>
                    {studyPlan.filter((p) => p.completed).length}{" "}
                    / {studyPlan.length}
                  </strong>
                </div>

                <div className="mode-row">
                  <span>Learning mode</span>

                  {(
                    [
                      "learn",
                      "practice",
                      "test",
                      "revision",
                      "exam",
                    ] as LearningMode[]
                  ).map((mode) => (
                    <button
                      key={mode}
                      className={
                        learningMode === mode
                          ? "active"
                          : ""
                      }
                      onClick={() => {
                        setLearningMode(mode);

                        if (connectedRef.current) {
                          sendTextToTeacher(
                            `Switch to ${mode} mode. Adapt the lesson accordingly.`
                          );
                        }
                      }}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {studyHubTab === "materials" && (
              <div className="study-section">
                <label>
                  Material / textbook context
                </label>

                <textarea
                  value={studyMaterialText}
                  onChange={(event) =>
                    setStudyMaterialText(
                      event.target.value
                    )
                  }
                  placeholder="Paste chapter name, notes, textbook text or instructions here..."
                />

                <button
                  onClick={() =>
                    materialInputRef.current?.click()
                  }
                >
                  Upload study material
                </button>

                <input
                  ref={materialInputRef}
                  type="file"
                  hidden
                  accept="image/*,.txt,.md,.pdf,.doc,.docx"
                  onChange={handleStudyMaterialUpload}
                />

                <button
                  onClick={() => {
                    const clean =
                      studyMaterialText.trim();

                    if (!clean) return;

                    setCurrentTopic(
                      clean.slice(0, 80)
                    );

                    if (connectedRef.current) {
                      sendTextToTeacher(
                        `Teach from this student-provided material. Use it as the primary source:
${clean}`
                      );
                    }

                    setStudyMaterialText("");
                  }}
                >
                  Teach this material
                </button>

                <div className="study-list">
                  {materials.map((material) => (
                    <div key={material.id}>
                      {material.name}
                      <span>{material.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {studyHubTab === "plan" && (
              <div className="study-section">
                <button
                  onClick={() => {
                    if (connectedRef.current) {
                      sendTextToTeacher(
                        "Create a practical study plan from my syllabus, weak topics, lesson history and exam date. Save it with save_learning_state."
                      );
                    }
                  }}
                >
                  Ask teacher to build my plan
                </button>

                <div className="study-list">
                  {studyPlan.length ? (
                    studyPlan.map((item) => (
                      <label key={item.id}>
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() =>
                            setStudyPlan((old) =>
                              old.map((plan) =>
                                plan.id === item.id
                                  ? {
                                      ...plan,
                                      completed:
                                        !plan.completed,
                                    }
                                  : plan
                              )
                            )
                          }
                        />

                        <span>
                          {item.title} ·{" "}
                          {item.minutes} min
                        </span>
                      </label>
                    ))
                  ) : (
                    <div>
                      No plan yet. Ask the teacher to build one.
                    </div>
                  )}
                </div>
              </div>
            )}

            {studyHubTab === "syllabus" && (
              <div className="study-section">
                <label>
                  Syllabus / chapter map
                </label>

                <textarea
                  value={syllabusText}
                  onChange={(event) =>
                    setSyllabusText(
                      event.target.value
                    )
                  }
                  placeholder="Class → Subject → Chapter → Topics..."
                />

                <button
                  onClick={() => {
                    if (connectedRef.current) {
                      sendTextToTeacher(
                        `Use this syllabus as the course map and teach from it. Do not jump randomly:
${syllabusText}`
                      );
                    }
                  }}
                >
                  Use syllabus in lesson
                </button>
              </div>
            )}

            {studyHubTab === "practice" && (
              <div className="study-section">
                <p>
                  Adaptive practice uses your mastery records
                  and current learning mode.
                </p>

                <button
                  onClick={() => {
                    if (connectedRef.current) {
                      sendTextToTeacher(
                        "Start adaptive practice. Use my weak topics first, ask one question at a time, check my answer, update mastery and create a short quiz when useful."
                      );
                    }
                  }}
                >
                  Start adaptive practice
                </button>

                <button
                  onClick={() => {
                    if (connectedRef.current) {
                      sendTextToTeacher(
                        "Create a 5-question revision quiz focused only on my weakest topics. Use create_quiz."
                      );
                    }
                  }}
                >
                  Revision quiz
                </button>
              </div>
            )}

            {studyHubTab === "progress" && (
              <div className="study-section">
                <div className="study-list">
                  {mastery.length ? (
                    mastery.map((item) => (
                      <div key={item.topic}>
                        <strong>{item.topic}</strong>
                        <span>
                          {item.score}% · {item.status}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div>
                      No mastery data yet. The teacher will
                      build it during lessons.
                    </div>
                  )}
                </div>
              </div>
            )}

            {studyHubTab === "exam" && (
              <div className="study-section">
                <label>Exam date</label>

                <input
                  type="date"
                  value={examDate}
                  onChange={(event) =>
                    setExamDate(event.target.value)
                  }
                />

                <textarea
                  value={homeworkText}
                  onChange={(event) =>
                    setHomeworkText(
                      event.target.value
                    )
                  }
                  placeholder="Homework / exam requirements..."
                />

                <button
                  onClick={() => {
                    if (connectedRef.current) {
                      sendTextToTeacher(
                        `Enter exam preparation mode. Exam date: ${
                          examDate || "not specified"
                        }. Requirements: ${
                          homeworkText || "none"
                        }. Cover the syllabus, prioritize weak topics, use timed test questions and track mastery.`
                      );
                    }
                  }}
                >
                  Start exam preparation
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CLASSROOM */}

      <section className="classroom">
        <Whiteboard
          items={whiteboardItems}
          visible={true}
          active={whiteboardActive}
        />

        <section className="teacher-side">
          <div className="teacher-stage">
            <div className="stage-grid" />

            <div className="teacher-label">
              AI TEACHER
            </div>

            <div
              className="teacher-speech"
              key={teacherLine.text}
            >
              {teacherLine.text}
            </div>

            <div className="teacher-avatar-wrap">
              <TeacherAvatar
                mood={teacherMood}
                speaking={
                  teacherSpeaking
                }
              />
            </div>

            <div className="teacher-name">
              Your Teacher

              <div className="teacher-role">
                Live classroom teacher
              </div>
            </div>

            {/* YOU TILE
                FIX:
                Video is ALWAYS mounted.
            */}

            <div className="student-tile">
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                onLoadedMetadata={() => {
                  void videoRef.current?.play().catch(() => {});
                }}
                style={{
                  display: cameraOn
                    ? "block"
                    : "none",
                }}
              />

              {!cameraOn && (
                <div className="student-offline">
                  <div className="student-avatar">
                    YOU
                  </div>
                </div>
              )}

              {cameraOn && (
                <span className="student-live" />
              )}

              <div className="student-label">
                YOU
              </div>
            </div>

            {attentionWarning && (
              <div className="attention-warning">
                Please stay focused on the lesson.
              </div>
            )}

            {notesOpen && (
              <div className="notes-panel">
                <div className="notes-head">
                  <div className="notes-title">
                    <Icon
                      name="note"
                      size={15}
                    />
                    Lesson notes
                  </div>

                  <button
                    className="notes-close"
                    onClick={() =>
                      setNotesOpen(false)
                    }
                    aria-label="Close notes"
                  >
                    <Icon
                      name="close"
                      size={15}
                    />
                  </button>
                </div>

                <textarea
                  className="notes-area"
                  value={notes}
                  onChange={(event) =>
                    setNotes(
                      event.target.value
                    )
                  }
                />
              </div>
            )}
          </div>
        </section>
      </section>

      {/* UPLOADED WORK */}

      {uploadedImage && (
        <div className="uploaded-work">
          <img
            src={uploadedImage}
            alt="Uploaded student work"
          />

          <div className="uploaded-work-label">
            <Icon
              name="check"
              size={12}
            />
            Work sent to teacher
          </div>
        </div>
      )}

      {/* TYPING AREA */}

      {typingOpen && (
        <form
          className="typing-area"
          onSubmit={(event) => {
            event.preventDefault();
            submitAnswer();
          }}
        >
          <input
            ref={answerInputRef}
            value={answer}
            onChange={(event) =>
              setAnswer(
                event.target.value
              )
            }
            placeholder="Type your question or answer for the teacher..."
            autoFocus
          />

          <button
            type="submit"
            className="send-button"
            aria-label="Send"
          >
            <Icon
              name="send"
              size={18}
            />
          </button>
        </form>
      )}

      {/* CONTROL BAR */}

      <nav className="control-bar">
        <button
          className={`control-button ${
            cameraOn
              ? "active"
              : "danger"
          }`}
          onClick={toggleCamera}
          aria-label={
            cameraOn
              ? "Turn camera off"
              : "Turn camera on"
          }
          title={
            cameraOn
              ? "Turn camera off"
              : "Turn camera on"
          }
        >
          <Icon
            name={
              cameraOn
                ? "camera"
                : "cameraOff"
            }
            size={18}
          />

          <span className="control-label">
            {cameraOn
              ? "Camera"
              : "Camera off"}
          </span>
        </button>

        <button
          className={`control-button ${
            micOn
              ? "active"
              : "danger"
          }`}
          onClick={toggleMic}
          aria-label={
            micOn
              ? "Turn microphone off"
              : "Turn microphone on"
          }
          title={
            micOn
              ? "Turn microphone off"
              : "Turn microphone on"
          }
        >
          <Icon
            name={
              micOn
                ? "mic"
                : "micOff"
            }
            size={18}
          />

          <span className="control-label">
            {micOn
              ? "Mic"
              : "Mic off"}
          </span>
        </button>

        <button
          className="control-button"
          onClick={openGallery}
          aria-label="Send work to teacher"
          title="Send your work"
        >
          <Icon
            name="image"
            size={18}
          />

          <span className="control-label">
            My work
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleImageUpload}
        />

        <button
          className={`control-button ${
            typingOpen
              ? "active"
              : ""
          }`}
          onClick={() => {
            setTypingOpen(
              (value) => !value
            );

            if (!typingOpen) {
              window.setTimeout(
                () => {
                  answerInputRef.current?.focus();
                },
                50
              );
            }
          }}
          aria-label="Type instead of speaking"
          title="Type your question"
        >
          <Icon
            name="type"
            size={18}
          />

          <span className="control-label">
            Type
          </span>
        </button>

        <button
          className={`control-button ${
            notesOpen
              ? "active"
              : ""
          }`}
          onClick={() =>
            setNotesOpen(
              (value) => !value
            )
          }
          aria-label="Open notes"
          title="Lesson notes"
        >
          <Icon
            name="note"
            size={18}
          />

          <span className="control-label">
            Notes
          </span>
        </button>

        <div className="control-spacer" />

        <button
          className={`control-button ${
            teacherSpeaking
              ? "active"
              : ""
          }`}
          onClick={() =>
            setTeacherSpeaking(
              (value) => !value
            )
          }
          aria-label="Toggle teacher voice"
          title="Teacher voice"
        >
          <Icon
            name={
              teacherSpeaking
                ? "volume"
                : "volumeOff"
            }
            size={18}
          />
        </button>

        <button
          className="control-button primary"
          onClick={
            demonstrateWhiteboard
          }
          title="Teacher uses whiteboard"
        >
          <Icon
            name="board"
            size={18}
          />

          <span className="control-label">
            Board
          </span>
        </button>

        <button
          className={`control-button lesson-join ${
            lessonConnected
              ? "connected"
              : ""
          }`}
          onClick={
            handleJoinToggle
          }
          title={
            lessonConnected
              ? "Disconnect lesson"
              : "Join live lesson"
          }
        >
          <span className="join-dot" />

          <span className="control-label">
            {lessonConnected
              ? "Disconnect"
              : "Join Lesson"}
          </span>
        </button>
      </nav>
    </main>
  );
}