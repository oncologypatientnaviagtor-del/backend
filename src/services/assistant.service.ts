import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatGoogle } from "@langchain/google/node";
import { env, isAssistantConfigured } from "../config/env";
import { logger } from "../utils/logger";
import { humanReply, knownAnswers, nextUnansweredQuestion, withoutCannedThanks } from "./follow-up";
import type { PatientIntake } from "../types/intake";
import { shouldSearchSharedKnowledge } from "./knowledge-text";
import { searchSharedKnowledge } from "./knowledge.service";
import { normalizeLyzrPayload, type NormalizedLyzrTurn } from "./lyzr.service";
import { captureGeminiCall } from "./telemetry.service";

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

const PERSONAL_CONCERN =
  /\b(lump|bumps?|mass|pain|bleed(?:ing)?|swelling|discharge|mouth|tongue|thyroid|ulcers?|oral|cancer|tumou?rs?|tumors?|symptom|fever|tired|fatigue|weight|nipple|worried|worry|concerned|concern|sick|diagnosis|dimpl|pucker)\b/i;

export function patientDescribedConcern(
  intake: PatientIntake,
  turns: Array<{ role: "patient" | "assistant"; content: string }>,
): boolean {
  if (intake.concern?.trim() || intake.relevant_symptoms.length > 0) return true;
  return turns.some((turn) => turn.role === "patient" && PERSONAL_CONCERN.test(turn.content));
}

export function buildAssistantInstructions(input: {
  passages: string[];
  listUnavailable: boolean;
  known: string[];
  hospitalQuestion: boolean;
  concernDescribed: boolean;
}): string {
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
  const nextQuestion = nextUnansweredQuestion(input.known);
  if (input.hospitalQuestion) {
    rules.push("First answer the hospital or doctor question from the shared reference passages.");
    if (!input.concernDescribed) {
      rules.push("After that answer, ask the patient to explain their concern in detail, in their own words.");
      rules.push("Do not ask where a lump is, or any other intake question, until the patient has described a concern.");
    } else if (nextQuestion) {
      rules.push(`After that answer, ask only this next question: ${nextQuestion}`);
    } else {
      rules.push("Every intake question has been answered. After the hospital answer, do not ask another intake question.");
    }
  } else if (nextQuestion) {
    rules.push(`Ask only this question, and no other question: ${nextQuestion}`);
  } else {
    rules.push("Every intake question has been answered. Do not ask another intake question.");
  }
  if (input.listUnavailable) {
    rules.push("The shared hospital and doctor list could not be searched. Do not name a hospital or doctor.");
  } else if (input.passages.length > 0) {
    rules.push("Name a hospital or doctor only when it appears in the shared reference passages below.");
    rules.push(input.passages.map((passage, index) => `${index + 1}. ${passage}`).join("\n\n"));
  }
  return rules.join("\n\n");
}

function withConcernInvite(reply: string, concernDescribed: boolean): string {
  if (concernDescribed || /concern in detail/i.test(reply) || /in your own words/i.test(reply)) return reply;
  return `${reply}\n\nPlease explain your concern in detail, in your own words.`;
}

export async function sendMessageToAssistant(input: {
  history: Array<{ role: "patient" | "assistant"; content: string }>;
  question: string;
  message: string;
  intake: PatientIntake;
  sessionId?: string;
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

  const turns = [...input.history, { role: "patient" as const, content: input.question }];
  const known = knownAnswers(input.intake, turns);
  const nextQuestion = nextUnansweredQuestion(known);
  const hospitalQuestion = shouldSearchSharedKnowledge(input.question);
  const concernDescribed = patientDescribedConcern(input.intake, turns);
  if (!hospitalQuestion) {
    return {
      message:
        humanReply({ message: input.question, intake: input.intake, turns, nextQuestion }) ??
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
    response = await captureGeminiCall(input.sessionId, () =>
      model.invoke(
        [
          new SystemMessage(
            buildAssistantInstructions({
              passages,
              listUnavailable,
              known,
              hospitalQuestion,
              concernDescribed,
            }),
          ),
          ...history,
          new HumanMessage(input.message),
        ],
        { signal: AbortSignal.timeout(45_000) },
      ),
    );
  } catch {
    logger.warn("assistant_request_failed");
    throw new AssistantResponseError();
  }

  const text = withConcernInvite(replyText(response.content), concernDescribed);
  if (!text) throw new AssistantResponseError();
  const asksPrivateDetail =
    /\b(date of birth|\bdob\b|full name|email|e-mail|phone number|zip code|pin code|postal code|which city|insurance provider|health insurance)\b/i.test(
      text,
    );
  if (asksPrivateDetail) {
    return {
      message: withConcernInvite(
        nextQuestion ??
          "The details you already shared are saved. You can continue to care navigation when you are ready.",
        concernDescribed,
      ),
      intake: null,
    };
  }

  try {
    return normalizeLyzrPayload({ response: text });
  } catch {
    return { message: text, intake: null };
  }
}
