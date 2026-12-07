import { NextResponse } from "next/server";
import { GoogleGenAI, Modality, Type } from "@google/genai";

const LIVE_MODEL = "models/gemini-3.1-flash-live-preview";

const LIVE_TOOLS = [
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
              enum: ["neutral", "happy", "thinking", "angry", "urgent"],
            },
            line: { type: Type.STRING },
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
            line: { type: Type.STRING },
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
            note: { type: Type.STRING },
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
