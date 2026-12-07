"use client";

import {
  ChangeEvent,
  CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { GoogleGenAI, Modality, Type } from "@google/genai";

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
      x: number;
      y: number;
      text: string;
      size?: number;
      weight?: number;
    }
  | {
      type: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width?: number;
    }
  | {
      type: "circle";
      cx: number;
      cy: number;
      r: number;
      width?: number;
    }
  | {
      type: "arrow";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      width?: number;
    }
  | {
      type: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      strokeWidth?: number;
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

function normalizeWhiteboardItem(value: any): WhiteboardItem | null {
  if (!value || typeof value !== "object") return null;

  const rawType = String(value.type ?? value.kind ?? "")
    .trim()
    .toLowerCase();

  const type =
    rawType === "rectangle"
      ? "rect"
      : rawType === "box"
        ? "rect"
        : rawType === "arrowline"
          ? "arrow"
          : rawType;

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
      x: clamp(numberOr(value.x, 80), 0, WHITEBOARD_WIDTH),
      y: clamp(numberOr(value.y, 100), 20, WHITEBOARD_HEIGHT),
      text,
      size: clamp(numberOr(value.size, 30), 12, 80),
      weight: clamp(numberOr(value.weight, 500), 300, 900),
    };
  }

  if (type === "line" || type === "arrow") {
    const start = value.start ?? value.from ?? {};
    const end = value.end ?? value.to ?? {};

    const x1 = clamp(
      numberOr(value.x1 ?? start.x, 100),
      0,
      WHITEBOARD_WIDTH
    );

    const y1 = clamp(
      numberOr(value.y1 ?? start.y, 100),
      0,
      WHITEBOARD_HEIGHT
    );

    const x2 = clamp(
      numberOr(value.x2 ?? end.x, 300),
      0,
      WHITEBOARD_WIDTH
    );

    const y2 = clamp(
      numberOr(value.y2 ?? end.y, 200),
      0,
      WHITEBOARD_HEIGHT
    );

    if (type === "arrow") {
      return {
        type: "arrow",
        x1,
        y1,
        x2,
        y2,
        width: clamp(numberOr(value.width, 4), 1, 15),
      };
    }

    return {
      type: "line",
      x1,
      y1,
      x2,
      y2,
      width: clamp(numberOr(value.width, 4), 1, 15),
    };
  }

  if (type === "circle") {
    const center = value.center ?? {};

    return {
      type: "circle",
      cx: clamp(
        numberOr(value.cx ?? center.x, 300),
        0,
        WHITEBOARD_WIDTH
      ),
      cy: clamp(
        numberOr(value.cy ?? center.y, 250),
        0,
        WHITEBOARD_HEIGHT
      ),
      r: clamp(numberOr(value.r ?? value.radius, 80), 5, 400),
      width: clamp(numberOr(value.width, 4), 1, 15),
    };
  }

  if (type === "rect") {
    return {
      type: "rect",
      x: clamp(numberOr(value.x, 100), 0, WHITEBOARD_WIDTH),
      y: clamp(numberOr(value.y, 100), 0, WHITEBOARD_HEIGHT),
      width: clamp(
        numberOr(value.width, 250),
        10,
        WHITEBOARD_WIDTH
      ),
      height: clamp(
        numberOr(value.height, 150),
        10,
        WHITEBOARD_HEIGHT
      ),
      rx: clamp(numberOr(value.rx, 12), 0, 60),
      strokeWidth: clamp(numberOr(value.strokeWidth, 4), 1, 15),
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
  return (
    <section className={`whiteboard-panel ${visible ? "visible" : ""}`}>
      <div className="board-topline">
        <div className="board-title">
          <div className={`board-status ${active ? "active" : ""}`} />
          <span>WHITEBOARD</span>
        </div>

        <div className="board-tools">
          <span>AI TEACHER</span>
          <Icon name="board" size={16} />
        </div>
      </div>

      <div className="board-canvas">
        <div className="board-grid" />

        {items.length === 0 ? (
          <div className="board-empty">
            <div className="board-empty-icon">
              <Icon name="board" size={27} />
            </div>

            <div className="board-empty-title">
              Teacher&apos;s board
            </div>

            <div className="board-empty-copy">
              The teacher will use this space to explain equations,
              diagrams and important steps.
            </div>
          </div>
        ) : (
          <svg
            className="board-svg"
            viewBox="0 0 1000 650"
            preserveAspectRatio="none"
          >
            {items.map((item, index) => {
              if (item.type === "text") {
                return (
                  <text
                    key={index}
                    x={item.x}
                    y={item.y}
                    fontSize={item.size ?? 30}
                    fontWeight={item.weight ?? 500}
                    fill="currentColor"
                    className="board-ink"
                  >
                    {item.text}
                  </text>
                );
              }

              if (item.type === "line") {
                return (
                  <line
                    key={index}
                    x1={item.x1}
                    y1={item.y1}
                    x2={item.x2}
                    y2={item.y2}
                    stroke="currentColor"
                    strokeWidth={item.width ?? 4}
                    strokeLinecap="round"
                    className="board-ink"
                  />
                );
              }

              if (item.type === "circle") {
                return (
                  <circle
                    key={index}
                    cx={item.cx}
                    cy={item.cy}
                    r={item.r}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={item.width ?? 4}
                    className="board-ink"
                  />
                );
              }

              if (item.type === "rect") {
                return (
                  <rect
                    key={index}
                    x={item.x}
                    y={item.y}
                    width={item.width}
                    height={item.height}
                    rx={item.rx ?? 12}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={item.strokeWidth ?? 4}
                    className="board-ink"
                  />
                );
              }

              return (
                <g key={index} className="board-ink">
                  <line
                    x1={item.x1}
                    y1={item.y1}
                    x2={item.x2}
                    y2={item.y2}
                    stroke="currentColor"
                    strokeWidth={item.width ?? 4}
                    strokeLinecap="round"
                  />

                  <line
                    x1={item.x2}
                    y1={item.y2}
                    x2={item.x2 - 16}
                    y2={item.y2 - 7}
                    stroke="currentColor"
                    strokeWidth={item.width ?? 4}
                    strokeLinecap="round"
                  />

                  <line
                    x1={item.x2}
                    y1={item.y2}
                    x2={item.x2 - 6}
                    y2={item.y2 - 17}
                    stroke="currentColor"
                    strokeWidth={item.width ?? 4}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>
        )}

        {active && (
          <div className="board-writing-indicator">
            <span />
            Teacher is writing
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
  const streamRef = useRef<MediaStream | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
  const connectedRef = useRef(false);
  const cameraOnRef = useRef(false);
  const micOnRef = useRef(false);
  const speakingTimerRef = useRef<number | null>(null);
  const lessonStartedRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [lessonConnected, setLessonConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("Ready to join");
  const [teacherSpeaking, setTeacherSpeaking] = useState(true);
  const [typingOpen, setTypingOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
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
    const timer = window.setInterval(() => {
      setElapsed((value) => value + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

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
    const video = videoRef.current;

    if (!video) return;

    if (cameraOn && streamRef.current) {
      video.srcObject = streamRef.current;
      video.muted = true;
      video.playsInline = true;

      void video.play().catch(() => {});
    } else {
      video.pause();

      if (!cameraOn) {
        video.srcObject = null;
      }
    }
  }, [cameraOn]);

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
        session.sendRealtimeInput({ text });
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
      processor.connect(ctx.destination);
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

      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      }

      try {
        await liveAudioContextRef.current?.close();
      } catch {}

      liveAudioContextRef.current = null;
      outputNextTimeRef.current = 0;

      setMicOn(false);
      setCameraOn(false);
      setLessonConnected(false);
      setConnectionStatus("Ready to join");
      setTeacherSpeaking(false);
      setTeacherMood("neutral");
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

      toolCallPendingRef.current = true;

      const responses: any[] = [];

      try {
        for (const call of calls) {
          try {
            if (
              call.name ===
              "show_on_whiteboard"
            ) {
              const parsed =
                extractWhiteboardPayload(call);

              /*
               * Always activate board even if Gemini
               * gives us a partial payload.
               */
              setWhiteboardActive(true);

              if (parsed.items.length > 0) {
                setWhiteboardItems(
                  parsed.items
                );
              } else {
                console.warn(
                  "Whiteboard tool returned no valid items:",
                  call
                );
              }

              if (parsed.title) {
                setTeacherLine((previous) => ({
                  ...previous,
                  text: parsed.title as string,
                }));
              }

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    parsed.items.length > 0
                      ? "Whiteboard updated successfully. Continue teaching using the board."
                      : "Whiteboard opened, but no valid drawing items were received.",
                },
              });

              continue;
            }

            if (
              call.name ===
              "clear_whiteboard"
            ) {
              setWhiteboardItems([]);
              setWhiteboardActive(false);

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Whiteboard cleared.",
                },
              });

              continue;
            }

            if (
              call.name ===
              "set_teacher_expression"
            ) {
              const callArgs =
                parseMaybeJson(call?.args ?? {});
              const moodValue = String(
                callArgs?.mood ??
                  "neutral"
              );

              const mood: TeacherMood =
                moodValue === "happy" ||
                moodValue === "thinking" ||
                moodValue === "angry" ||
                moodValue === "urgent"
                  ? moodValue
                  : "neutral";

              const line = String(
                callArgs?.line ?? ""
              );

              setTeacher(
                mood,
                line || teacherLine.text,
                true
              );

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Teacher expression updated.",
                },
              });

              continue;
            }

            if (
              call.name ===
              "save_lesson_note"
            ) {
              const callArgs =
                parseMaybeJson(call?.args ?? {});
              const note = String(
                callArgs?.note ?? ""
              ).trim();

              if (note) {
                setNotes((old) => {
                  const initial =
                    "Your teacher's important notes will appear here during the lesson.";

                  return (
                    old === initial
                      ? note
                      : `${old}\n${note}`
                  ).trim();
                });
              }

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Note saved.",
                },
              });

              continue;
            }

            if (
              call.name ===
              "attention_alert"
            ) {
              const callArgs =
                parseMaybeJson(call?.args ?? {});
              const line = String(
                callArgs?.line ??
                  "Please focus on the lesson."
              );

              setAttentionWarning(true);
              setTeacher(
                "angry",
                line,
                true
              );

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  result:
                    "Attention warning shown.",
                },
              });

              continue;
            }

            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result:
                  "Tool not recognized by client.",
              },
            });
          } catch (error) {
            console.error(
              "Teacher tool error:",
              call.name,
              error
            );

            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result:
                  "Tool failed safely.",
              },
            });
          }
        }

        if (
          liveSessionRef.current &&
          responses.length
        ) {
          try {
            await liveSessionRef.current.sendToolResponse(
              {
                functionResponses:
                  responses,
              }
            );
          } catch (error) {
            console.error(
              "Tool response error",
              error
            );
          }
        }
      } finally {
        /*
         * Important:
         * realtime camera/mic input must be allowed
         * again after the tool response.
         */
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
                name: "show_on_whiteboard",
                description:
                  "MANDATORY for equations, math solutions, diagrams, graphs, geometry, tables, flowcharts, formulas, or visual explanations. Immediately prepare the actual whiteboard drawing. payload MUST be a JSON string containing title and items. Coordinates are 0-1000 x 0-650.",
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    payload: {
                      type: Type.STRING,
                      description:
                        "JSON string containing title and items. Each item type is text, line, arrow, circle, or rect.",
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

You receive the student's microphone audio. When the camera is enabled, you also receive camera frames approximately once per second.

Use the camera frames when they are available to understand notebook work and attention.

WHITEBOARD RULE:
Whenever the student asks a question involving mathematics, an equation, solving a problem, a formula, algebra, geometry, graph, diagram, table, flow, or any concept that benefits from drawing, you MUST call show_on_whiteboard.

Do NOT merely say that you will use the board.
Actually call show_on_whiteboard and provide useful drawing items.

The board uses a 1000 x 650 coordinate system.

Use:
- text for equations and labels
- line for normal lines
- arrow for arrows
- circle for circles
- rect for boxes

For mathematics, show actual steps, not just the final answer.

Example:
For 2x + 4 = 10, the board should show:
2x + 4 = 10
2x = 6
x = 3

Use a clear title and readable spacing.

When checking an answer:
- Correct: use set_teacher_expression with mood happy and say something like "Good! Correct."
- Wrong: use angry but gentle and say "Answer galat hai. Ek baar phir socho."
- Thinking/checking: use thinking.
- Student is taking too long or stays silent after a question: use urgent and say "Jaldi answer do, syllabus complete karna hai."

If the camera shows clear distraction, use attention_alert.

Never shame the student.

Ask one clear question at a time and wait for the answer.

Do not claim to see the student unless a camera frame was actually received.

The TEST button is reserved for a later feature.

When the student joins, greet them and ask what they want to learn.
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
                    playPcm24(data);
                  }
                }

                const output =
                  message.serverContent
                    ?.outputTranscription
                    ?.text;

                if (output) {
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
        if (videoRef.current) {
          videoRef.current.srcObject =
            stream;

          videoRef.current.muted =
            true;

          videoRef.current.playsInline =
            true;

          try {
            await videoRef.current.play();
          } catch {}
        }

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

      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.srcObject =
          null;
      }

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

        .board-ink {
          animation: inkAppear 420ms ease both;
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
      `}</style>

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
              Mathematics • Algebra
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
            className={`test-button ${
              testOpen ? "active" : ""
            }`}
            onClick={() =>
              setTestOpen(
                (value) => !value
              )
            }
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
        <div className="test-panel">
          <h3>Lesson Test</h3>

          <p>
            The test module will be
            connected here later. Your
            current classroom session will
            stay active.
          </p>

          <div className="test-placeholder">
            Test setup is coming next —
            questions, timer, score and
            teacher evaluation will live
            here.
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