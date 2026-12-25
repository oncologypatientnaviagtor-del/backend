import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAssistantInstructions, patientDescribedConcern } from "../src/services/assistant.service";
import { knownAnswers, nextUnansweredQuestion } from "../src/services/follow-up";
import { createEmptyIntake } from "../src/services/intake.service";

const hospitalQuestion = "Which hospital in Bengaluru has a breast clinic?";
const passages = ["Aster Medcity in Bengaluru has a breast clinic."];

describe("hospital questions", () => {
  it("answers from the shared list and then asks for the concern when none is saved", () => {
    const intake = createEmptyIntake();
    const turns = [{ role: "patient" as const, content: hospitalQuestion }];
    const known = knownAnswers(intake, turns);
    const instructions = buildAssistantInstructions({
      passages,
      listUnavailable: false,
      known,
      hospitalQuestion: true,
      concernDescribed: patientDescribedConcern(intake, turns),
    });

    assert.equal(patientDescribedConcern(intake, turns), false);
    assert.match(instructions, /answer the hospital or doctor question/i);
    assert.match(instructions, /Aster Medcity in Bengaluru has a breast clinic/);
    assert.match(instructions, /explain (?:your|their) concern in detail/i);
    assert.doesNotMatch(instructions, /Ask only this question, and no other question: Where is the lump\?/);
  });

  it("answers the hospital question and then asks the next intake question when a concern is already saved", () => {
    const intake = { ...createEmptyIntake(), concern: "Breast lump" };
    const turns = [
      { role: "patient" as const, content: "I noticed a lump on my right breast." },
      { role: "patient" as const, content: hospitalQuestion },
    ];
    const known = knownAnswers(intake, turns);
    const nextQuestion = nextUnansweredQuestion(known);
    const instructions = buildAssistantInstructions({
      passages,
      listUnavailable: false,
      known,
      hospitalQuestion: true,
      concernDescribed: patientDescribedConcern(intake, turns),
    });

    assert.equal(patientDescribedConcern(intake, turns), true);
    assert.match(instructions, /answer the hospital or doctor question/i);
    assert.match(instructions, new RegExp(nextQuestion ?? "next", "i"));
    assert.doesNotMatch(instructions, /explain (?:your|their) concern in detail/i);
  });

  it("does not treat a hospital information question as a preferred hospital answer", () => {
    const known = knownAnswers(createEmptyIntake(), [{ role: "patient", content: hospitalQuestion }]);

    assert.equal(known.includes("preferred hospital"), false);
  });
});
