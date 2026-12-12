
import type { APIRoute } from "astro";

export const prerender = false;

interface Env {
  OPENAI_API_KEY?: string;
  OPENAI_VECTOR_STORE_ID?: string;
}

interface AskRequest {
  question: string;
}

interface Citation {
  title: string;
  url: string;
}

interface OpenAIAnnotation {
  type?: string;
  title?: string;
  url?: string;
}

interface OpenAIContent {
  type?: string;
  text?: string;
  annotations?: OpenAIAnnotation[];
}

interface OpenAIOutputItem {
  type?: string;
  content?: OpenAIContent[];
}

interface OpenAIResponse {
  output?: OpenAIOutputItem[];
}

function isAskRequest(value: unknown): value is AskRequest {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const question = (value as Record<string, unknown>).question;

  return (
    typeof question === "string" &&
    question.trim().length > 0 &&
    question.length <= 2000
  );
}

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const body: unknown = await request.json().catch(() => null);

    if (!isAskRequest(body)) {
      return Response.json(
        { error: "Please enter a question of up to 2,000 characters." },
        { status: 400 },
      );
    }

    const question = body.question.trim();

    // Cloudflare provides secrets through the runtime environment.
    const runtime = (
      locals as App.Locals & {
        runtime?: { env?: Env };
      }
    ).runtime;

    const env = runtime?.env;
    const apiKey = env?.OPENAI_API_KEY;
    const vectorStoreId = env?.OPENAI_VECTOR_STORE_ID;

    if (!apiKey) {
      console.error("OPENAI_API_KEY is not configured.");

      return Response.json(
        { error: "The AI assistant is not configured yet." },
        { status: 503 },
      );
    }

    const tools: Record<string, unknown>[] = [
      { type: "web_search" },
    ];

    if (vectorStoreId) {
      tools.push({
        type: "file_search",
        vector_store_ids: [vectorStoreId],
        max_num_results: 4,
      });
    }

    const upstream = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-5.5",
          instructions:
            "You are Taha AI, the helpful assistant on TahaRb.com. " +
            "Answer clearly and accurately. Use website files when relevant " +
            "and web search when current information is needed. " +
            "Be honest about uncertainty. Never invent sources. " +
            "Use concise, readable answers.",
          input: question,
          tools,
          max_output_tokens: 1200,
        }),
        signal: AbortSignal.timeout(45000),
      },
    );

    if (!upstream.ok) {
      const details = await upstream.text();
      console.error("OpenAI API error:", upstream.status, details);

      return Response.json(
        { error: "The AI couldn't answer right now. Please try again." },
        { status: 502 },
      );
    }

    const data = (await upstream.json()) as OpenAIResponse;
    const output = data.output ?? [];

    const answer = output
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === "output_text")
      .map((item) => item.text ?? "")
      .join("\n\n");

    const citations: Citation[] = [];
    const seen = new Set<string>();

    for (const item of output) {
      for (const content of item.content ?? []) {
        for (const annotation of content.annotations ?? []) {
          if (
            annotation.type === "url_citation" &&
            typeof annotation.url === "string" &&
            /^https?:\/\//i.test(annotation.url) &&
            !seen.has(annotation.url)
          ) {
            seen.add(annotation.url);

            citations.push({
              title: annotation.title || annotation.url,
              url: annotation.url,
            });
          }
        }
      }
    }

    if (!answer) {
      return Response.json(
        { error: "No answer was returned. Please try again." },
        { status: 502 },
      );
    }

    return Response.json({
      answer,
      citations,
    });
  } catch (error) {
    console.error("Taha AI request failed:", error);

    return Response.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
};
