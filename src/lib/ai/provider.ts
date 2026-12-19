import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type AiProviderKind = "gemini" | "openrouter";

export interface ModelConfigStatus {
  configured: boolean;
  provider: AiProviderKind | null;
  modelId: string | null;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash";

export function getModelConfigStatus(): ModelConfigStatus {
  const geminiKey = (
    process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  )?.trim();
  if (geminiKey) {
    return {
      configured: true,
      provider: "gemini",
      modelId: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    };
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      configured: true,
      provider: "openrouter",
      modelId: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL,
    };
  }

  return {
    configured: false,
    provider: null,
    modelId: null,
  };
}

export function getCoachLanguageModel(): {
  model: LanguageModel;
  provider: AiProviderKind;
  modelId: string;
} | null {
  const geminiKey = (
    process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  )?.trim();
  if (geminiKey) {
    const modelId = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    return {
      model: google(modelId),
      provider: "gemini",
      modelId,
    };
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const modelId =
      process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
    const openrouter = createOpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openRouterKey,
    });
    return {
      model: openrouter(modelId),
      provider: "openrouter",
      modelId,
    };
  }

  return null;
}

export function getCoachModelCandidates(): Array<{
  model: LanguageModel;
  provider: AiProviderKind;
  modelId: string;
}> {
  const primary = getCoachLanguageModel();
  if (!primary) return [];

  if (primary.provider === "gemini") {
    const geminiKey = (
      process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    )!.trim();
    const google = createGoogleGenerativeAI({ apiKey: geminiKey });
    const ids = Array.from(
      new Set([primary.modelId, "gemini-2.5-flash-lite", "gemini-2.5-flash"])
    );
    return ids.map((id) => ({
      model: google(id),
      provider: "gemini" as const,
      modelId: id,
    }));
  }

  return [primary];
}
