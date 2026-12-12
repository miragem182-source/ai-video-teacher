import { NextResponse } from "next/server";
import { GoogleGenAI, Modality, Type } from "@google/genai";

const LIVE_MODEL = "models/gemini-3.1-flash-live-preview";

const LIVE_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "show_on_whiteboard",
        behavior: "NON_BLOCKING",
        description:
          "Non-blocking classroom whiteboard. Use for equations, math solutions, diagrams, graphs, geometry, tables, flowcharts, formulas and visual explanations. The teacher continues speaking while the board renders. Coordinates are 0-1000 x 0-650.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            payload: {
              type: Type.STRING,
              description:
                "JSON string containing title and items. Items: text, line, arrow, circle, ellipse, rect, polygon, path, illustration. Use path or illustration for detailed organic drawings.",
            },
          },
          required: ["payload"],
        },
      },
      {
        name: "artist_draw",
        behavior: "NON_BLOCKING",
        description:
          "Non-blocking AI Artist. Draw detailed teacher-style illustrations with semantic objects or smooth SVG paths. Use meaningful educational colors, internal structures, labels, arrows and highlights. Never approximate organic objects with boxes.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            payload: {
              type: Type.STRING,
              description:
                "JSON string with title and items. illustration supports kind/preset, x, y, width, height, primary, secondary, accent, outline and label. Supported kinds include heart, lungs, brain, eye, tree, person, boy, girl, house, cloud, sun, leaf, mountain, river, book and waterdrop. Custom organic shapes use path.",
            },
          },
          required: ["payload"],
        },
      },
      {
        name: "story_visualize",
        behavior: "NON_BLOCKING",
        description:
          "Non-blocking story scene engine. Maintain one continuous visual scene while the teacher narrates. Use stable ids. Add, move, update, scale, rotate, recolor, fill, highlight, remove or delete existing objects without redrawing everything.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            payload: {
              type: Type.STRING,
              description:
                "JSON with title, mode (replace/add/update), items and optional operations. Operations use targetId and can be add, move, update, scale, rotate, color, fill, highlight, remove or delete. Reuse the exact stable id when modifying an existing object.",
            },
          },
          required: ["payload"],
        },
      },
      {
        name: "animate_visual_scene",
        behavior: "NON_BLOCKING",
        description:
          "Primary animated visual scene controller. Build a continuous video-like teaching scene and update existing objects instead of redrawing. Use stable ids. Create, move, recolor, scale, rotate, highlight and remove objects.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            payload: {
              type: Type.STRING,
              description: "JSON string with title, mode, items and operations. Operations: add, move, update, scale, rotate, color, fill, highlight, remove.",
            },
          },
          required: ["payload"],
        },
      },
      {
        name: "set_visual_color",
        behavior: "NON_BLOCKING",
        description:
          "Recolor an existing visual object without redrawing it.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            targetId: { type: Type.STRING },
            color: { type: Type.STRING },
            fill: { type: Type.STRING },
            primary: { type: Type.STRING },
            secondary: { type: Type.STRING },
            accent: { type: Type.STRING },
            outline: { type: Type.STRING },
            highlight: { type: Type.BOOLEAN },
          },
          required: ["targetId"],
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

async function createLiveToken() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1alpha" },
  });

  const expireTime = new Date(Date.now() + 30 * 60 * 1000);
  const newSessionExpireTime = new Date(Date.now() + 60 * 1000);

  const token = await ai.authTokens.create({
    config: {
      uses: 1,
      expireTime: expireTime.toISOString(),
      newSessionExpireTime: newSessionExpireTime.toISOString(),
      httpOptions: { apiVersion: "v1alpha" },
      liveConnectConstraints: {
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: LIVE_TOOLS,
        },
      },
    },
  });

  if (!token?.name) {
    throw new Error("Gemini did not return an ephemeral token");
  }

  return NextResponse.json({ token: token.name });
}

export async function GET() {
  try {
    return await createLiveToken();
  } catch (error) {
    console.error("Gemini token error:", error);
    return NextResponse.json(
      { error: "Failed to create Gemini Live token" },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    return await createLiveToken();
  } catch (error) {
    console.error("Gemini token error:", error);
    return NextResponse.json(
      { error: "Failed to create Gemini Live token" },
      { status: 500 }
    );
  }
}
