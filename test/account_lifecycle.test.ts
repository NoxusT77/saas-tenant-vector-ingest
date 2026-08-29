import { describe, expect, it } from "vitest";
import { canIngest, onboardingRequest } from "../src/tenant_onboarding.js";

describe("tenant document admission", () => {
  it("accepts an active tenant document and blocks a suspended account", () => {
    const active = onboardingRequest.parse({
      tenantId: "school-acme",
      accountState: "active",
      document: { documentId: "course-101", title: "Admin guide", body: "Invite an instructor." },
    });

    expect(canIngest(active.accountState)).toBe(true);
    expect(canIngest("suspended")).toBe(false);
  });
});
