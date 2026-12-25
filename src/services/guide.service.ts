import path from "node:path";

export type GuideSite = "mouth" | "thyroid";

export interface SharedGuide {
  id: GuideSite;
  title: string;
  href: string;
}

export interface GuideFile {
  path: string;
  downloadName: string;
}

export type GuideAction =
  | { type: "offer"; site: GuideSite; message: string; guide?: undefined }
  | { type: "share"; site: GuideSite; message: string; guide: SharedGuide }
  | { type: "decline" }
  | { type: "none" };

const GUIDES_ROOT = path.resolve(process.cwd(), "guides");

const GUIDE_FILES: Record<GuideSite, GuideFile> = {
  mouth: {
    path: path.join(GUIDES_ROOT, "mouth-self-examination-guide.pdf"),
    downloadName: "mouth-self-examination-guide.pdf",
  },
  thyroid: {
    path: path.join(GUIDES_ROOT, "thyroid-self-examination-guide.pdf"),
    downloadName: "thyroid-self-examination-guide.pdf",
  },
};

const MOUTH_PATTERN =
  /\b(mouth|oral|tongue|gums?|palate|cheek|lips?)\b|\b(white|red|black)\s+patch\b|\bulcers?\b|\bsore\b.{0,30}\b(mouth|tongue|gum|lip)/i;

const THYROID_PATTERN =
  /\bthyroid\b|\b(lump|swelling|nodule|swollen)\b.{0,40}\bneck\b|\bneck\b.{0,40}\b(lump|swelling|nodule|swollen)\b/i;

export function guideSiteFromText(text: string): GuideSite | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  if (THYROID_PATTERN.test(clean)) return "thyroid";
  if (MOUTH_PATTERN.test(clean)) return "mouth";
  return null;
}

export function sharedGuide(site: GuideSite): SharedGuide {
  return {
    id: site,
    title: site === "mouth" ? "Mouth self-examination guide" : "Thyroid self-examination guide",
    href: `/api/guides/${site}`,
  };
}

export function guideOfferMessage(site: GuideSite): string {
  const place = site === "mouth" ? "mouth" : "thyroid";
  return `I can share a picture guide for checking your ${place}. Would you like me to share it? Reply yes or no.`;
}

export function guideShareMessage(site: GuideSite, nextQuestion: string | null): string {
  const guide = sharedGuide(site);
  const lead = `Here is the ${guide.title.toLowerCase()}. Open it with the link below.`;
  return nextQuestion ? `${lead} ${nextQuestion}` : lead;
}

export function isGuideOfferReply(message: string): "accept" | "decline" | null {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[!.,?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/^(yes|yes please|yes pls|yeah|yep|sure|ok|okay|please|please share|share it|share the guide)$/.test(text)) {
    return "accept";
  }
  if (/^(no|no thanks|no thank you|not now|nope|nah)$/.test(text)) {
    return "decline";
  }
  return null;
}

export function offeredGuideSite(content: string): GuideSite | null {
  if (/picture guide for checking your mouth/i.test(content)) return "mouth";
  if (/picture guide for checking your thyroid/i.test(content)) return "thyroid";
  return null;
}

export function guideSiteForVisit(
  concern: string | null,
  turns: Array<{ role: "patient" | "assistant"; content: string }>,
  latestMessage: string,
): GuideSite | null {
  return (
    guideSiteFromText(latestMessage) ??
    guideSiteFromText(concern ?? "") ??
    turns
      .filter((turn) => turn.role === "patient")
      .map((turn) => guideSiteFromText(turn.content))
      .find((site) => site !== null) ??
    null
  );
}

export function decideGuideAction(input: {
  history: Array<{ role: "patient" | "assistant"; content: string }>;
  message: string;
  concern: string | null;
}): GuideAction {
  const lastAssistant = [...input.history].reverse().find((turn) => turn.role === "assistant");
  const pendingSite = lastAssistant ? offeredGuideSite(lastAssistant.content) : null;
  const reply = pendingSite ? isGuideOfferReply(input.message) : null;

  if (pendingSite && reply === "accept") {
    return {
      type: "share",
      site: pendingSite,
      message: guideShareMessage(pendingSite, null),
      guide: sharedGuide(pendingSite),
    };
  }
  if (pendingSite && reply === "decline") {
    return { type: "decline" };
  }

  const alreadyOffered = input.history.some((turn) => turn.role === "assistant" && offeredGuideSite(turn.content));
  if (alreadyOffered) return { type: "none" };

  const site = guideSiteForVisit(input.concern, input.history, input.message);
  if (!site) return { type: "none" };

  return { type: "offer", site, message: guideOfferMessage(site) };
}

export function guideFileForId(guideId: string): GuideFile | null {
  if (guideId === "mouth" || guideId === "thyroid") return GUIDE_FILES[guideId];
  return null;
}

export function concernForGuideSite(site: GuideSite): string {
  return site === "mouth" ? "Mouth concern" : "Thyroid or neck concern";
}
