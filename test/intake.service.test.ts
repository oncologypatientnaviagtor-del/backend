import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyStatedSymptoms,
  createEmptyIntake,
  mergeIntake,
  preferencesFromMessages,
  readIntakePatch,
  statedAppointmentPreference,
  statedConcern,
  statedConsultation,
  detailsFromConversation,
  statedDetails,
  statedSymptoms,
} from "../src/services/intake.service";

describe("intake merge", () => {
  it("keeps a known value when a later response omits it or sends null", () => {
    const existing = { ...createEmptyIntake(), age: 42, gender: "woman" };
    const patch = readIntakePatch({
      age: null,
      location: "Mumbai",
      relevant_symptoms: [],
    });

    const merged = mergeIntake(existing, patch);

    assert.equal(merged.age, 42);
    assert.equal(merged.gender, "woman");
    assert.equal(merged.location, "Mumbai");
    assert.deepEqual(merged.relevant_symptoms, []);
  });

  it("does not invent a value from an invalid age", () => {
    const existing = { ...createEmptyIntake(), age: 42 };
    const merged = mergeIntake(existing, readIntakePatch({ age: "forty-two", location: "Mumbai" }));

    assert.equal(merged.age, 42);
    assert.equal(merged.location, "Mumbai");
  });

  it("replaces symptoms only when a new list is explicitly provided", () => {
    const existing = { ...createEmptyIntake(), relevant_symptoms: ["pain"] };
    const kept = mergeIntake(existing, readIntakePatch({ relevant_symptoms: [] }));
    const replaced = mergeIntake(existing, readIntakePatch({ relevant_symptoms: ["skin changes"] }));

    assert.deepEqual(kept.relevant_symptoms, ["pain"]);
    assert.deepEqual(replaced.relevant_symptoms, ["skin changes"]);
  });

  it("reads a breast lump the patient stated in their own words", () => {
    assert.equal(
      statedConcern("a week ago i observed a lump on my right breast. i am concerned about it"),
      "Lump on the right breast",
    );
    assert.equal(statedConcern("i am concerned about it"), null);
    assert.deepEqual(statedSymptoms("no pain yet. the size of the lump is not increasing"), ["No pain"]);
    assert.deepEqual(statedSymptoms("pain is when i touch it. i saw a nipple discharge tto"), [
      "Pain when touching the lump",
      "Nipple discharge",
    ]);
    assert.deepEqual(
      applyStatedSymptoms(["No pain"], "pain is when i touch it. i saw a nipple discharge tto"),
      ["Pain when touching the lump", "Nipple discharge"],
    );
    assert.equal(statedConsultation("i haven;t consulted a doctor yet"), "Not consulted a doctor yet");
  });

  it("reads age, place, throat lump, duration, and history from one sentence", () => {
    const details = statedDetails(
      "i am a 45 years old male located at Bangalore. i am experiencing a lump on my throat for the past two dats. i don't have any previous medical history. no pain at all",
    );
    assert.equal(details.age, 45);
    assert.equal(details.gender, "male");
    assert.equal(details.location, "Bangalore");
    assert.equal(details.concern, "Lump on the throat");
    assert.equal(details.duration, "Past two days");
    assert.equal(details.noticed_when, "Past two days");
    assert.equal(details.previous_diagnosis_or_history, "No previous medical history");
  });

  it("reads an appointment place the patient or the reply named", () => {
    assert.deepEqual(statedAppointmentPreference("Preferred hospital: Aster Medcity, Kochi"), {
      preferred_location: "Aster Medcity, Kochi",
      preferred_appointment_timing: null,
    });
    assert.deepEqual(statedAppointmentPreference("Appointment preference: Aster Medcity, Kochi, next week"), {
      preferred_location: "Aster Medcity, Kochi",
      preferred_appointment_timing: "next week",
    });
    assert.deepEqual(statedAppointmentPreference("I prefer Aster Medcity, Kochi"), {
      preferred_location: "Aster Medcity, Kochi",
      preferred_appointment_timing: null,
    });
    assert.deepEqual(
      statedAppointmentPreference(
        "i am planning to take an appoinment to Appolo cancer center at hebbal on 8th nov at 11AM",
      ),
      {
        preferred_location: "Appolo cancer center at hebbal",
        preferred_appointment_timing: "8th nov at 11AM",
      },
    );
    assert.deepEqual(statedAppointmentPreference("Preferred timing: Next week morning"), {
      preferred_location: null,
      preferred_appointment_timing: "Next week morning",
    });
    assert.deepEqual(statedAppointmentPreference("Location: Pune"), {
      preferred_location: null,
      preferred_appointment_timing: null,
    });
    assert.deepEqual(
      statedAppointmentPreference(
        "What I can help with next:\n- organize the appointment request for **Aster Medcity, Kochi**\n- prepare a doctor-ready summary",
        "assistant",
      ),
      {
        preferred_location: "Aster Medcity, Kochi",
        preferred_appointment_timing: null,
      },
    );
    assert.deepEqual(
      preferencesFromMessages([
        { role: "patient", content: "I want the appointment at Aster Medcity, Kochi" },
        { role: "assistant", content: "I can organize the appointment request for **Aster Medcity, Kochi**" },
      ]),
      {
        preferred_location: "Aster Medcity, Kochi",
        preferred_appointment_timing: null,
      },
    );
  });

  it("saves a short city answer and the insurance provider", () => {
    const details = detailsFromConversation([
      { role: "assistant", content: "Do you have health insurance, and which provider is it?" },
      { role: "patient", content: "yes. the provide is Aditya Birla" },
      { role: "assistant", content: "Do you know the approximate insurance coverage?" },
      { role: "patient", content: "10lakh" },
      { role: "assistant", content: "Which city are you in?" },
      { role: "patient", content: "Kochi" },
      { role: "assistant", content: "What is your zip code?" },
      { role: "patient", content: "682012" },
      { role: "assistant", content: "Which city are you currently located in?" },
      { role: "patient", content: "kochi" },
      { role: "assistant", content: "What is your date of birth?" },
      { role: "patient", content: "16-08-1992" },
      { role: "assistant", content: "What is the name of your health insurance provider?" },
      { role: "patient", content: "Aditya birla" },
    ]);

    assert.equal(details.location, "Kochi");
    assert.equal(details.insurance_information, "Aditya Birla. Coverage: 10lakh");
    assert.equal(details.age, undefined);
  });

  it("reads age and gender from 48 old lady", () => {
    const details = statedDetails(
      "i am a 48 old lady. i have experienced a lump on my left breast for the past two days. it is fixed and hard.",
    );
    assert.equal(details.age, 48);
    assert.equal(details.gender, "female");
    assert.equal(details.noticed_when, "Past two days");
  });

  it("understands lady and place, and saves the hospital and timing answers", () => {
    assert.equal(statedDetails("I am a lady").gender, "female");
    assert.equal(statedDetails("my place is Kochi").location, "Kochi");

    const details = detailsFromConversation([
      { role: "assistant", content: "Which hospital do you prefer?" },
      { role: "patient", content: "Aster Medcity" },
      { role: "assistant", content: "What timing would you prefer for the appointment?" },
      { role: "patient", content: "tomorrow morning" },
      { role: "assistant", content: "Is there any swelling around the lump?" },
      { role: "patient", content: "No" },
    ]);

    assert.equal(details.preferred_location, "Aster Medcity");
    assert.equal(details.preferred_appointment_timing, "Tomorrow Morning");
    assert.deepEqual(details.relevant_symptoms, ["Swelling: No"]);
  });
});
