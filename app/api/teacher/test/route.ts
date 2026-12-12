import OpenAI from "openai";

export async function GET() {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return Response.json(
      {
        success: false,
        error: "OpenAI test is not configured.",
      },
      { status: 503 }
    );
  }

  try {
    const client = new OpenAI({
      apiKey,
    });

    const response = await client.responses.create({
      model: "gpt-6.2-astra",
      input:
        "You are an AI school teacher. Say exactly: I am ready to teach you.",
    });

    return Response.json({
      success: true,
      message: response.output_text,
    });
  } catch (error: unknown) {
    console.error("OPENAI ERROR:", error);

    const message =
      error instanceof Error ? error.message : String(error);

    return Response.json(
      {
        success: false,
        error: message,
      },
      { status: 500 }
    );
  }
}