import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decideGuideAction,
  guideFileForId,
  guideSiteFromText,
  isGuideOfferReply,
} from "../src/services/guide.service";

describe("mouth and thyroid guides", () => {
  it("recognises a mouth concern and a thyroid concern", () => {
    assert.equal(guideSiteFromText("I have a sore on my tongue that is not healing."), "mouth");
    assert.equal(guideSiteFromText("There is a lump in my neck near the thyroid."), "thyroid");
    assert.equal(guideSiteFromText("I found a lump on my right breast."), null);
  });

  it("offers the matching guide once after that concern is raised", () => {
    const offer = decideGuideAction({
      history: [],
      message: "I noticed a white patch inside my mouth.",
      concern: null,
    });

    assert.equal(offer.type, "offer");
    if (offer.type !== "offer") return;
    assert.equal(offer.site, "mouth");
    assert.match(offer.message, /mouth/i);
    assert.match(offer.message, /yes/i);
    assert.equal(offer.guide, undefined);

    const again = decideGuideAction({
      history: [
        { role: "patient", content: "I noticed a white patch inside my mouth." },
        { role: "assistant", content: offer.message },
      ],
      message: "It has been there for two weeks.",
      concern: "White patch inside the mouth",
    });
    assert.equal(again.type, "none");
  });

  it("shares the guide only after the patient says yes to the offer", () => {
    const offer = decideGuideAction({
      history: [],
      message: "I can feel a swelling in my thyroid.",
      concern: null,
    });
    assert.equal(offer.type, "offer");
    if (offer.type !== "offer") return;

    const accepted = decideGuideAction({
      history: [
        { role: "patient", content: "I can feel a swelling in my thyroid." },
        { role: "assistant", content: offer.message },
      ],
      message: "Yes please",
      concern: "Thyroid swelling",
    });
    assert.equal(accepted.type, "share");
    if (accepted.type !== "share") return;
    assert.equal(accepted.site, "thyroid");
    assert.equal(accepted.guide.id, "thyroid");
    assert.equal(accepted.guide.href, "/api/guides/thyroid");
    assert.match(accepted.guide.title, /thyroid/i);

    const declined = decideGuideAction({
      history: [
        { role: "patient", content: "I can feel a swelling in my thyroid." },
        { role: "assistant", content: offer.message },
      ],
      message: "No thanks",
      concern: "Thyroid swelling",
    });
    assert.equal(declined.type, "decline");
  });

  it("treats only a short yes or no as a reply to the guide offer", () => {
    assert.equal(isGuideOfferReply("Yes please"), "accept");
    assert.equal(isGuideOfferReply("No thanks"), "decline");
    assert.equal(isGuideOfferReply("Yes, I first noticed it two weeks ago."), null);
  });

  it("serves only the known mouth and thyroid guide files", () => {
    assert.equal(guideFileForId("mouth")?.downloadName, "mouth-self-examination-guide.pdf");
    assert.equal(guideFileForId("thyroid")?.downloadName, "thyroid-self-examination-guide.pdf");
    assert.equal(guideFileForId("breast"), null);
    assert.equal(guideFileForId("../secret"), null);
  });
});
