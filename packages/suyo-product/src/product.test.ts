import { describe, expect, it } from "vite-plus/test";
import {
  desktopAppId,
  desktopProfile,
  desktopScheme,
  homeDirectoryName,
  product,
  updateFeedUrl,
} from "./product.ts";
import { features, productVisibility } from "./visibility.ts";

describe("product defaults", () => {
  it("isolates desktop profiles, protocols and server state", () => {
    for (const identity of [desktopAppId, desktopProfile, desktopScheme]) {
      expect(identity(true)).not.toBe(identity(false));
      expect(identity(false)).not.toMatch(/t3code|t3tools/i);
    }
    expect(homeDirectoryName).not.toBe(".t3");
    expect(product.serverPort).not.toBe(3773);
  });

  it("requires an explicit independent HTTPS feed", () => {
    expect(updateFeedUrl("")).toBeUndefined();
    for (const url of [
      "http://example.org",
      "https://updates.t3.codes/",
      "https://github.com/pingdotgg/t3code/releases",
    ]) {
      expect(() => updateFeedUrl(url)).toThrow();
    }
    expect(updateFeedUrl("https://updates.example.org/stable")).toBe(
      "https://updates.example.org/stable",
    );
  });

  it("applies product choices before local preferences and keeps the settings landing page reachable", () => {
    const limited = productVisibility({
      ...features,
      git: false,
      navigation: { ...features.navigation, usage: false },
      hiddenSettings: ["/settings/general", "/settings/labs"],
      tools: { ...features.tools, projectScripts: false },
    });
    expect(limited.navigation.pullRequests).toBe(false);
    expect(limited.navigation.usage).toBe(false);
    expect(limited.setting("/settings/general")).toBe(true);
    expect(limited.setting("/settings/labs")).toBe(false);
    expect(limited.setting("/settings/worktrees")).toBe(false);
    expect(limited.detail("branch")).toBe(false);
    expect(limited.detail("scripts")).toBe(false);
    expect(limited.detail("environment")).toBe(true);
  });

  it("can hide reviews while retaining Git controls", () => {
    const view = productVisibility({ ...features, git: true, codeReview: false });
    expect(view.detail("gitActions")).toBe(true);
    expect(view.navigation.pullRequests).toBe(false);
    expect(view.detail("changes")).toBe(false);
    expect(view.setting("/settings/diffs")).toBe(false);
  });
});
