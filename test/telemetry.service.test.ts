import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isLatitudeConfigured } from "../src/services/telemetry.service";

describe("Latitude telemetry", () => {
  it("turns tracing on only when both the API key and project slug are present", () => {
    assert.equal(isLatitudeConfigured({ apiKey: "key", projectSlug: "project" }), true);
    assert.equal(isLatitudeConfigured({ apiKey: "", projectSlug: "project" }), false);
    assert.equal(isLatitudeConfigured({ apiKey: "key", projectSlug: "" }), false);
    assert.equal(isLatitudeConfigured({ apiKey: "  ", projectSlug: "project" }), false);
  });
});
