import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { setUiLanguage } from "./shared/i18n";

vi.mock("./shared/settings", () => ({
  getSettings: () => Promise.resolve({ learningLanguage: "en", targetLanguage: "zh-CN" }),
  updateSettings: () => Promise.resolve(),
}));

vi.mock("./sign-in-button", () => ({
  SignInButton: () => <button type="button">Sign in</button>,
}));

import { resolveDistinctLanguages, STARTER_VIDEOS, WelcomeApp } from "./welcome";

describe("WelcomeApp", () => {
  it("renders the first-glance language modal, logo icon, 3 starter YouTube video cards, and sign-in CTA", () => {
    setUiLanguage("en");
    const html = renderToStaticMarkup(<WelcomeApp />);
    expect(html).toContain('src="icons/logo.svg"');
    expect(html).toContain("Confirm your learning &amp; native languages");
    expect(html).toContain("welcome-learning-language");
    expect(html).toContain("welcome-target-language");
    expect(html).toContain("welcome-proficiency-level");
    expect(html).toContain("Start speaking English with YouTube in 60 seconds");
    expect(html).toContain('href="options.html"');
    const sampleLink = 'href="https://www.youtube.com/watch?v=vFj8StShIdg"';
    expect(html).toContain(sampleLink);
    expect(html.indexOf(sampleLink)).toBeLessThan(html.indexOf('href="https://www.youtube.com/watch?v=arj7oStGLkU"'));
    expect(html).not.toContain("eIho2S0ZahI");
    for (const video of STARTER_VIDEOS) {
      expect(html).toContain(`https://www.youtube.com/watch?v=${video.id}`);
      expect(html).toContain(video.title);
    }
    setUiLanguage("zh-CN");
  });

  it("ensures learningLanguage and targetLanguage are always distinct", () => {
    expect(resolveDistinctLanguages("en", "zh")).toEqual({
      learningLanguage: "en",
      targetLanguage: "zh",
    });
    expect(resolveDistinctLanguages("en", "en")).toEqual({
      learningLanguage: "en",
      targetLanguage: "zh",
    });
    expect(resolveDistinctLanguages("zh", "zh")).toEqual({
      learningLanguage: "zh",
      targetLanguage: "en",
    });
  });
});
