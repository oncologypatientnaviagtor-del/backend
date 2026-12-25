import type { PatientIntake } from "../types/intake";

function remember(topics: string[], topic: string): void {
  if (!topics.includes(topic)) topics.push(topic);
}

const FOLLOW_UPS: Array<{ topic: string; pattern: RegExp; ask: string }> = [
  { topic: "where the lump is", pattern: /\bwhere\b.{0,40}\blump\b|\blump located\b/i, ask: "Where is the lump?" },
  { topic: "when it was first noticed", pattern: /\bwhen\b.{0,50}\b(notice|noticed|first)\b/i, ask: "When did you first notice it?" },
  { topic: "whether its size has changed", pattern: /\b(size|grown|shrunk)\b/i, ask: "Has the lump changed in size?" },
  { topic: "whether it is painful", pattern: /\b(pain|painful|tender|hurt)\b/i, ask: "Is the lump painful or tender?" },
  { topic: "how it feels", pattern: /\b(soft|firm|hard)\b/i, ask: "Does the lump feel soft, firm, or hard?" },
  { topic: "whether it moves", pattern: /\b(move|moves|fixed)\b/i, ask: "Does the lump move under the skin, or does it feel fixed?" },
  { topic: "skin colour", pattern: /\b(redness|colour|color|discolour|discolor)\b/i, ask: "Have you noticed any change in skin colour around the lump?" },
  { topic: "swelling", pattern: /\bswell/i, ask: "Is there any swelling around the lump?" },
  { topic: "warmth", pattern: /\bwarm/i, ask: "Does the area feel warmer than the surrounding skin?" },
  { topic: "skin texture", pattern: /\b(dimpl|pucker|texture|thickening)\b/i, ask: "Have you noticed any change in skin texture, such as dimpling or thickening?" },
  { topic: "discharge or bleeding", pattern: /\b(discharge|bleeding)\b/i, ask: "Have you noticed any discharge or bleeding?" },
  { topic: "nipple changes", pattern: /\bnipple\b/i, ask: "Have you noticed any change in the nipple?" },
  { topic: "other lumps", pattern: /\b(other lump|any other part|elsewhere|another lump)\b/i, ask: "Have you noticed any other lumps?" },
  { topic: "weight", pattern: /\bweight\b/i, ask: "Have you noticed weight loss or weight gain?" },
  { topic: "appetite", pattern: /\bappetite\b/i, ask: "Has your appetite changed?" },
  { topic: "tiredness", pattern: /\b(tired|fatigue)\b/i, ask: "Have you felt unusually tired?" },
  { topic: "drowsiness", pattern: /\bdrows/i, ask: "Have you felt unusually drowsy?" },
  { topic: "fever", pattern: /\bfever\b/i, ask: "Have you had a fever?" },
  { topic: "night sweats", pattern: /\b(night sweat|sweating)\b/i, ask: "Have you had night sweats?" },
  { topic: "other pain", pattern: /\b(other pain|pain elsewhere|persistent pain)\b/i, ask: "Have you had persistent pain anywhere else?" },
  { topic: "other health changes", pattern: /\bother\b.{0,30}\b(change|symptom|health)\b/i, ask: "Have you noticed any other health change?" },
  { topic: "last doctor visit and its reason", pattern: /\blast\b.{0,30}\b(doctor|visit)\b/i, ask: "When did you last visit a doctor, and what was it for?" },
  { topic: "a similar lump before", pattern: /\bsimilar lump\b/i, ask: "Have you had a similar lump before?" },
  { topic: "a past cancer or tumour diagnosis", pattern: /\b(diagnosed with (?:cancer|a tumou?r)|past cancer|tumou?r diagnosis)\b/i, ask: "Have you ever been diagnosed with cancer or a tumour?" },
  { topic: "a past biopsy or scan", pattern: /\b(biopsy|scan)\b/i, ask: "Have you had a biopsy or scan for this?" },
  { topic: "current conditions", pattern: /\b(medical condition|existing condition)\b/i, ask: "Do you have any current medical conditions?" },
  { topic: "current medicines", pattern: /\b(medicine|medication)\b/i, ask: "Are you taking any medicines?" },
  { topic: "family history of cancer", pattern: /\bfamily\b/i, ask: "Has anyone in your family been diagnosed with cancer?" },
  { topic: "past surgery", pattern: /\bsurgery\b/i, ask: "Have you had any major surgery?" },
  { topic: "insurance and the provider", pattern: /\binsurance\b/i, ask: "Do you have health insurance, and which provider is it?" },
  { topic: "coverage amount", pattern: /\bcoverage\b/i, ask: "Do you know the approximate insurance coverage?" },
  { topic: "current city", pattern: /\b(which city|located in|where do you live|your place|which place)\b/i, ask: "Which city are you in?" },
  { topic: "how far they can travel", pattern: /\b(how far|willing to travel|travel)\b/i, ask: "How far are you able to travel for a consultation?" },
  { topic: "whether a doctor was already consulted about this lump", pattern: /\b(visited|consulted|seen)\b.{0,40}\bdoctor\b|\bdoctor\b.{0,40}\b(lump|this)\b/i, ask: "Have you visited a doctor about this lump?" },
  { topic: "a referral", pattern: /\breferral\b/i, ask: "Do you have a referral?" },
  { topic: "in-person or teleconsultation", pattern: /\b(in-person|in person|teleconsult)\b/i, ask: "Would you prefer an in-person visit or a teleconsultation?" },
  { topic: "preferred hospital", pattern: /\b(preferred hospital|which hospital|hospital do you prefer|hospital would you prefer|hospital you prefer)\b/i, ask: "Which hospital do you prefer?" },
  { topic: "how soon they can attend", pattern: /\b(how soon|what timing|preferred timing|appointment timing|\btiming\b|what time)\b/i, ask: "What timing would you prefer for the appointment?" },
];

export function topicsAsked(content: string): string[] {
  return FOLLOW_UPS.filter((item) => asksTopic(content, item)).map((item) => item.topic);
}

export function questionOrder(): string[] {
  return FOLLOW_UPS.map((item) => item.ask);
}

function asksTopic(content: string, item: { pattern: RegExp; ask: string }): boolean {
  const asked = item.ask.toLowerCase().replace(/\?$/, "");
  return item.pattern.test(content) || content.toLowerCase().includes(asked);
}

function isNegative(text: string): boolean {
  return /^(no|nope|nah|none)\b/i.test(text.trim()) || /\b(haven't|have not|has not|did not|didn't|not yet|no referral)\b/i.test(text);
}

export function knownAnswers(
  intake: PatientIntake,
  turns: Array<{ role: "patient" | "assistant"; content: string }>,
): string[] {
  const topics: string[] = [];
  const text = turns
    .filter((turn) => turn.role === "patient")
    .map((turn) => turn.content)
    .join(" ")
    .replace(/\s+/g, " ");
  let pending: string[] = [];

  for (const turn of turns) {
    if (turn.role === "assistant") {
      pending = FOLLOW_UPS.filter((item) => asksTopic(turn.content, item)).map((item) => item.topic);
      continue;
    }
    if (pending.length === 0) continue;
    for (const topic of pending) remember(topics, topic);
    const declinedDoctor =
      pending.includes("whether a doctor was already consulted about this lump") && isNegative(turn.content);
    if (declinedDoctor) remember(topics, "a referral");
    pending = [];
  }

  if (intake.concern?.trim() || (/\blump\b/i.test(text) && /\b(breast|throat|neck|armpit)\b/i.test(text))) {
    remember(topics, "where the lump is");
  }
  if (
    intake.noticed_when?.trim() ||
    intake.duration?.trim() ||
    /\b(noticed|first saw|week ago|weeks ago|month ago|months ago|day ago|days ago)\b/i.test(text) ||
    /\bpast\s+(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d{1,3})\s+(?:days?|weeks?|months?)\b/i.test(text) ||
    /\b(?:for|since)\s+(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d{1,3})\s+(?:days?|weeks?|months?)\b/i.test(text)
  ) {
    remember(topics, "when it was first noticed");
  }
  if (intake.changes_over_time?.trim() || /\b(size|increasing|decreas|not growing|unchanged)\b/i.test(text)) {
    remember(topics, "whether its size has changed");
  }
  if (intake.relevant_symptoms.some((item) => /pain/i.test(item)) || /\b(pain|painless|tender)\b/i.test(text)) {
    remember(topics, "whether it is painful");
  }
  if (/\b(soft|firm|hard)\b/i.test(text)) remember(topics, "how it feels");
  if (/\b(moves|move slightly|fixed)\b/i.test(text)) remember(topics, "whether it moves");
  if (/\b(redness|colour|color)\b/i.test(text)) remember(topics, "skin colour");
  if (/\bswelling\b/i.test(text)) remember(topics, "swelling");
  if (/\bwarm/i.test(text)) remember(topics, "warmth");
  if (/\b(dimpl|pucker|texture|thickening)\b/i.test(text)) remember(topics, "skin texture");
  if (intake.relevant_symptoms.some((item) => /discharge/i.test(item)) || /\b(discharge|bleeding)\b/i.test(text)) {
    remember(topics, "discharge or bleeding");
  }
  if (/\bnipple\b/i.test(text)) remember(topics, "nipple changes");
  if (/\b(other lumps?|any other part|elsewhere|another lump)\b/i.test(text)) remember(topics, "other lumps");
  if (/\bweight\b/i.test(text)) remember(topics, "weight");
  if (/\bappetite\b/i.test(text)) remember(topics, "appetite");
  if (/\b(tired|fatigue)\b/i.test(text)) remember(topics, "tiredness");
  if (/\bdrows/i.test(text)) remember(topics, "drowsiness");
  if (/\bfever\b/i.test(text)) remember(topics, "fever");
  if (/\b(night sweat|sweating during sleep)\b/i.test(text)) remember(topics, "night sweats");

  const noEarlierDisease =
    /\bno previous\b/i.test(text) ||
    /\b(do not|don't|dont)\s+have\s+any\s+previous\b/i.test(text) ||
    /\bno\s+past\s+(cancer|tumou?r)\b/i.test(text) ||
    /\b(never|not)\s+(been\s+)?diagnosed\b/i.test(text) ||
    /\bno\s+(cancer|tumou?r)\s+diagnosis\b/i.test(text);
  if (intake.previous_diagnosis_or_history?.trim() || noEarlierDisease) {
    remember(topics, "a past cancer or tumour diagnosis");
    remember(topics, "a similar lump before");
    if (noEarlierDisease || /no previous/i.test(intake.previous_diagnosis_or_history ?? "")) {
      remember(topics, "a past biopsy or scan");
    }
  }
  if (intake.existing_reports?.trim()) remember(topics, "a past biopsy or scan");
  if (/\b(no medicines|no medication|not taking|don't take|do not take)\b/i.test(text)) remember(topics, "current medicines");
  if (/\bfamily\b/i.test(text)) remember(topics, "family history of cancer");
  if (intake.insurance_information?.trim() || /\binsurance\b/i.test(text)) remember(topics, "insurance and the provider");
  if (
    intake.location?.trim() ||
    /\b(?:living in|live in|located in|based in|staying in|place is|city is|town is|location is)\s+[A-Za-z]/i.test(text)
  ) {
    remember(topics, "current city");
  }
  if (intake.preferred_location?.trim() || /\bpreferred hospital\b/i.test(text)) {
    remember(topics, "preferred hospital");
  }
  const hasNotSeenDoctor =
    /\b(haven't|have not|haven'?t|did not|didn't)\s+(consulted|visited|seen)\b/i.test(text) ||
    /\bno\b.{0,40}\b(doctor|consulted|visited)\b/i.test(text) ||
    /\b(doctor|consulted|visited)\b.{0,40}\bno\b/i.test(text) ||
    /not consulted/i.test(intake.previous_doctor_consultation ?? "");
  if (intake.previous_doctor_consultation?.trim() || /\b(haven't|have not|haven'?t)\s+consulted\b/i.test(text) || /\balready consulted\b/i.test(text) || hasNotSeenDoctor) {
    remember(topics, "whether a doctor was already consulted about this lump");
  }
  if (hasNotSeenDoctor) remember(topics, "a referral");
  if (intake.preferred_appointment_timing?.trim()) remember(topics, "how soon they can attend");
  if (/\b(in-person|in person|teleconsult)\b/i.test(text)) remember(topics, "in-person or teleconsultation");

  return topics;
}

export function nextUnansweredQuestion(known: string[]): string | null {
  return FOLLOW_UPS.find((item) => !known.includes(item.topic))?.ask ?? null;
}

const CONCERN_SIGNAL =
  /\b(lump|bumps?|mass|pain|bleed(?:ing)?|swelling|discharge|breast|throat|neck|armpit|mouth|tongue|thyroid|ulcers?|oral|cancer|tumou?rs?|tumors?|symptom|fever|tired|fatigue|weight|nipple|worried|worry|concerned|concern|sick|diagnosis|dimpl|pucker)\b/i;

function isGreeting(message: string): boolean {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[!.,?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(?:h+i+|he+y+|hello+|helo+|hiya|howdy|yo|good (?:morning|afternoon|evening|day)|greetings)(?: (?:there|again))?(?: how are you)?$/.test(
    text,
  );
}

function hasRaisedConcern(
  intake: PatientIntake,
  turns: Array<{ role: "patient" | "assistant"; content: string }>,
): boolean {
  if (intake.concern?.trim() || intake.relevant_symptoms.length > 0) return true;
  const text = turns
    .filter((turn) => turn.role === "patient")
    .map((turn) => turn.content)
    .join(" ");
  return CONCERN_SIGNAL.test(text);
}

function alreadyInvited(turns: Array<{ role: "patient" | "assistant"; content: string }>): boolean {
  return turns.some(
    (turn) => turn.role === "assistant" && /what(?:'s| has) been (?:on your mind|worrying you)/i.test(turn.content),
  );
}

export function humanReply(input: {
  message: string;
  intake: PatientIntake;
  turns: Array<{ role: "patient" | "assistant"; content: string }>;
  nextQuestion: string | null;
}): string | null {
  if (!hasRaisedConcern(input.intake, input.turns)) {
    if (alreadyInvited(input.turns)) {
      return "I'm still here. Whenever you're ready, tell me what's been worrying you. A few words is enough.";
    }
    if (isGreeting(input.message)) {
      return "Hi. It's good to hear from you. Whenever you're ready, tell me what's been on your mind. You can describe it in your own words, and I'll help you with the next step.";
    }
    return "I'm here with you. Tell me what's been on your mind, in your own words, and I'll help you with the next step.";
  }
  if (isGreeting(input.message) && input.nextQuestion) {
    return `Hi. We can pick up from here. ${input.nextQuestion}`;
  }
  return null;
}

export function withoutCannedThanks(text: string): string {
  return text.replace(/^\s*thank you for (?:confirming|choosing)[^.?!]*[.?!]\s*/i, "").trim();
}
