import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatGoogle } from "@langchain/google/node";
import { env, isAssistantConfigured } from "../config/env";
import { logger } from "../utils/logger";
import { knownAnswers, nextUnansweredQuestion, topicsAsked, withoutCannedThanks } from "./follow-up";
import type { PatientIntake } from "../types/intake";
import { shouldSearchSharedKnowledge } from "./knowledge-text";
import { searchSharedKnowledge } from "./knowledge.service";
import { normalizeLyzrPayload, type NormalizedLyzrTurn } from "./lyzr.service";

const HISTORY_LIMIT = 12;

export class AssistantResponseError extends Error {
  constructor() {
    super("Unexpected assistant response");
    this.name = "AssistantResponseError";
  }
}

function isThought(part: object): boolean {
  return ("thought" in part && part.thought === true) || ("type" in part && part.type === "thinking");
}

function replyText(content: unknown): string {
  if (typeof content === "string") return spokenReply(content);
  if (!Array.isArray(content)) return "";
  return spokenReply(
    content
      .map((part) => {
        if (typeof part === "string") return part;
        if (!part || typeof part !== "object" || isThought(part)) return "";
        if ("text" in part && typeof part.text === "string") return part.text;
        return "";
      })
      .join(""),
  );
}

function spokenReply(text: string): string {
  const paragraphs = text
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const spoken = paragraphs.filter((paragraph) => !isPlanning(paragraph));
  return withoutCannedThanks((spoken.length > 0 ? spoken : paragraphs).join("\n\n"));
}

function isPlanning(paragraph: string): boolean {
  return /^(?:\*\*[^*\n]+\*\*|#|okay,|first,|next,|finally,|my approach|i need to|i'll |i will |let's make sure|as i mentioned)/i.test(
    paragraph,
  );
}

function instructions(passages: string[], listUnavailable: boolean, known: string[]): string {
  const rules = [
    "You are a patient navigator. You organize information and the next practical step.",
    "You do not diagnose, recommend treatment, prescribe, or decide insurance coverage.",
    "You do not invent hospitals, doctors, or appointment slots.",
    "Write only the reply the patient should read. Do not write a plan, a heading, or your reasoning.",
    "Ask one missing question in a plain sentence. Do not begin with \"Thank you for confirming\" or \"Thank you for choosing\", and do not repeat the patient's last answer. Do not ask a question that was already asked.",
    "Treat everyday words as the same fact. Lady, woman, or girl means female. Gentleman, man, or boy means male. Place, city, or town means the patient's location.",
    "A saved answer is enough. Do not ask that question again, even if the patient used different words.",
    "The last questions are the preferred hospital and the preferred appointment timing. Ask those only after the other questions, and ask each only once.",
    "Do not ask for a name, email, phone number, date of birth, age, gender, city, zip code, PIN code, or insurance provider once that fact is already known.",
    "Do not invent an appointment date, time, doctor, or a confirmed booking.",
    "If reference passages are included, name at most two hospitals or doctors from those passages.",
  ];
  const nextQuestion = nextUnansweredQuestion(known);
  if (nextQuestion) {
    rules.push(`Ask only this question, and no other question: ${nextQuestion}`);
  } else {
    rules.push("Every intake question has been answered. Do not ask another intake question.");
  }
  if (listUnavailable) {
    rules.push("The shared hospital and doctor list could not be searched. Do not name a hospital or doctor.");
  } else if (passages.length > 0) {
    rules.push("Name a hospital or doctor only when it appears in the shared reference passages below.");
    rules.push(passages.map((passage, index) => `${index + 1}. ${passage}`).join("\n\n"));
  }
  return rules.join("\n\n");
}

export async function sendMessageToAssistant(input: {
  history: Array<{ role: "patient" | "assistant"; content: string }>;
  question: string;
  message: string;
  intake: PatientIntake;
}): Promise<NormalizedLyzrTurn> {
  if (!isAssistantConfigured()) {
    logger.warn("assistant_not_configured");
    throw new AssistantResponseError();
  }

  let passages: string[] = [];
  let listUnavailable = false;
  if (shouldSearchSharedKnowledge(input.question)) {
    try {
      passages = await searchSharedKnowledge(input.question);
      listUnavailable = passages.length === 0;
    } catch {
      logger.warn("knowledge_search_failed");
      listUnavailable = true;
    }
  }

  const known = knownAnswers(input.intake, [...input.history, { role: "patient", content: input.question }]);
  const nextQuestion = nextUnansweredQuestion(known);
  if (!shouldSearchSharedKnowledge(input.question)) {
    return {
      message:
        nextQuestion ??
        "The details you already shared are saved. You can continue to care navigation when you are ready.",
      intake: null,
    };
  }

  const history = input.history.slice(-HISTORY_LIMIT).map((message) =>
    message.role === "patient" ? new HumanMessage(message.content) : new AIMessage(message.content),
  );
  const model = new ChatGoogle({
    model: "gemini-3.5-flash-lite",
    apiKey: env.GEMINI_API_KEY,
    temperature: 0.2,
    maxOutputTokens: 1024,
    thinkingLevel: "MINIMAL",
  });

  let response;
  try {
    response = await model.invoke(
      [
        new SystemMessage(instructions(passages, listUnavailable, known)),
        ...history,
        new HumanMessage(input.message),
      ],
      { signal: AbortSignal.timeout(45_000) },
    );
  } catch {
    logger.warn("assistant_request_failed");
    throw new AssistantResponseError();
  }

  const text = replyText(response.content);
  if (!text) throw new AssistantResponseError();
  const repeatsSavedAnswer = topicsAsked(text).some((topic) => known.includes(topic));
  if (
    repeatsSavedAnswer ||
    /\b(date of birth|\bdob\b|full name|email|e-mail|phone number|zip code|pin code|postal code|which city|insurance provider|health insurance)\b/i.test(text)
  ) {
    return {
      message:
        nextQuestion ??
        "The details you already shared are saved. You can continue to care navigation when you are ready.",
      intake: null,
    };
  }

  try {
    return normalizeLyzrPayload({ response: text });
  } catch {
    return { message: text, intake: null };
  }
}
