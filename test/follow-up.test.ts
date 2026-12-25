import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { humanReply, knownAnswers, nextUnansweredQuestion, questionOrder, withoutCannedThanks } from "../src/services/follow-up";
import { createEmptyIntake } from "../src/services/intake.service";

describe("follow-up questions", () => {
  it("skips lump details and a past biopsy after no previous history", () => {
    const intake = {
      ...createEmptyIntake(),
      concern: "Lump on the right breast",
      noticed_when: "A week ago",
      changes_over_time: "Size is not increasing",
      relevant_symptoms: ["Pain when touching the lump", "Nipple discharge"],
      previous_diagnosis_or_history: "No previous medical history",
    };

    const known = knownAnswers(intake, [
      { role: "patient", content: "I do not have any previous history. No past cancer or tumour diagnosis." },
    ]);

    assert.equal(known.includes("where the lump is"), true);
    assert.equal(known.includes("when it was first noticed"), true);
    assert.equal(known.includes("whether its size has changed"), true);
    assert.equal(known.includes("whether it is painful"), true);
    assert.equal(known.includes("a past cancer or tumour diagnosis"), true);
    assert.equal(known.includes("a past biopsy or scan"), true);
  });

  it("skips a referral when the patient has not seen a doctor, and keeps a short no", () => {
    const known = knownAnswers(createEmptyIntake(), [
      { role: "assistant", content: "Is the lump painful when you touch it?" },
      { role: "patient", content: "No" },
      { role: "assistant", content: "Have you noticed lumps on any other part of the body?" },
      { role: "patient", content: "No" },
      { role: "assistant", content: "Is there any swelling?" },
      { role: "patient", content: "No" },
      { role: "assistant", content: "Have you visited a doctor for this lump?" },
      { role: "patient", content: "No" },
    ]);

    assert.equal(known.includes("whether it is painful"), true);
    assert.equal(known.includes("other lumps"), true);
    assert.equal(known.includes("swelling"), true);
    assert.equal(known.includes("whether a doctor was already consulted about this lump"), true);
    assert.equal(known.includes("a referral"), true);
  });

  it("treats past two days as when the lump was first noticed", () => {
    const known = knownAnswers(createEmptyIntake(), [
      {
        role: "patient",
        content:
          "I am a 48 year old female living in Kochi. i am experiencing a fixed lump in my left breast. i am experiencing it over the past two days.",
      },
    ]);
    const next = nextUnansweredQuestion(known) ?? "";

    assert.equal(known.includes("where the lump is"), true);
    assert.equal(known.includes("when it was first noticed"), true);
    assert.equal(known.includes("whether it moves"), true);
    assert.equal(/when did you first notice/i.test(next), false);
  });

  it("closes the warmth question after no, and does not ask for a zip code", () => {
    const known = knownAnswers(createEmptyIntake(), [
      { role: "assistant", content: "Does the area feel warmer than the surrounding skin?" },
      { role: "patient", content: "No" },
      { role: "assistant", content: "What is your zip code?" },
      { role: "patient", content: "682001" },
      { role: "assistant", content: "Does the area feel warmer than the surrounding skin?" },
      { role: "patient", content: "no" },
    ]);
    const next = nextUnansweredQuestion(known) ?? "";

    assert.equal(known.includes("warmth"), true);
    assert.equal(/warm/i.test(next), false);
    assert.equal(/zip/i.test(next), false);
  });

  it("does not ask weight, colour, or texture again after an answer", () => {
    const known = knownAnswers(createEmptyIntake(), [
      { role: "assistant", content: "Have you experienced any weight loss or weight gain?" },
      { role: "patient", content: "No" },
      { role: "assistant", content: "Have you noticed any change in colour or texture?" },
      { role: "patient", content: "No" },
    ]);
    const next = nextUnansweredQuestion(known) ?? "";

    assert.equal(known.includes("weight"), true);
    assert.equal(known.includes("skin colour"), true);
    assert.equal(known.includes("skin texture"), true);
    assert.equal(/weight|colour|color|texture/i.test(next), false);
  });

  it("asks for the hospital and the timing last, and does not ask them again", () => {
    const asks = questionOrder();
    assert.equal(asks.at(-2), "Which hospital do you prefer?");
    assert.equal(asks.at(-1), "What timing would you prefer for the appointment?");

    const known = knownAnswers(createEmptyIntake(), [
      { role: "assistant", content: "Which hospital would you prefer?" },
      { role: "patient", content: "Aster Medcity" },
      { role: "assistant", content: "What timing would you prefer for the appointment?" },
      { role: "patient", content: "tomorrow morning" },
    ]);
    const next = nextUnansweredQuestion(known) ?? "";

    assert.equal(known.includes("preferred hospital"), true);
    assert.equal(known.includes("how soon they can attend"), true);
    assert.equal(/hospital|timing|how soon/i.test(next), false);
  });

  it("greets a person who has not described a concern yet", () => {
    const reply = humanReply({
      message: "hi",
      intake: createEmptyIntake(),
      turns: [{ role: "patient", content: "hi" }],
      nextQuestion: "Where is the lump?",
    });

    assert.match(reply ?? "", /hi/i);
    assert.doesNotMatch(reply ?? "", /lump/i);
  });

  it("keeps inviting them until they describe a concern", () => {
    const reply = humanReply({
      message: "Hello! How are you?",
      intake: createEmptyIntake(),
      turns: [
        { role: "patient", content: "hi" },
        { role: "assistant", content: "Hi. It's good to hear from you. Whenever you're ready, tell me what's been on your mind." },
        { role: "patient", content: "Hello! How are you?" },
      ],
      nextQuestion: "Where is the lump?",
    });

    assert.match(reply ?? "", /ready|mind|worry/i);
    assert.doesNotMatch(reply ?? "", /lump/i);
  });

  it("asks where the lump is only after the person has mentioned one", () => {
    const before = humanReply({
      message: "I need some help",
      intake: createEmptyIntake(),
      turns: [{ role: "patient", content: "I need some help" }],
      nextQuestion: "Where is the lump?",
    });
    const after = humanReply({
      message: "I noticed a lump",
      intake: createEmptyIntake(),
      turns: [{ role: "patient", content: "I noticed a lump" }],
      nextQuestion: "Where is the lump?",
    });

    assert.doesNotMatch(before ?? "", /lump/i);
    assert.equal(after, null);
  });

  it("removes a repeated thank-you opening", () => {
    assert.equal(
      withoutCannedThanks("Thank you for confirming you take no medicines. Is there a family history of cancer?"),
      "Is there a family history of cancer?",
    );
  });
});
