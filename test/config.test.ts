import { describe, expect, it } from "vitest";
import { CONFIG, readEnvConfig } from "../src/config.js";

describe("config", () => {
  it("has a default model and budget", () => {
    expect(CONFIG.defaultModel).toBe("claude-opus-5");
    expect(CONFIG.defaultBudgetTokens).toBeGreaterThan(0);
  });

  it("reads overrides from env", () => {
    const env = { VERIFIER_MODEL: "claude-sonnet-5", VERIFIER_EFFORT: "low" };
    const cfg = readEnvConfig(env);
    expect(cfg.model).toBe("claude-sonnet-5");
    expect(cfg.effort).toBe("low");
  });

  it("falls back to defaults when env is empty", () => {
    const cfg = readEnvConfig({});
    expect(cfg.model).toBe(CONFIG.defaultModel);
    expect(cfg.effort).toBe(CONFIG.defaultEffort);
  });
});
