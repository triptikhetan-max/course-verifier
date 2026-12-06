import { describe, expect, it } from "vitest";
import { stripHtml } from "../../../src/importers/imscc/html.js";
import { SAMPLE_PAGE_1 } from "../../helpers/cartridge.js";

describe("stripHtml", () => {
  it("drops head, style and script, keeps paragraph breaks, decodes entities", () => {
    expect(stripHtml(SAMPLE_PAGE_1)).toBe(
      'What a subject is\n\nThe subject of a sentence is the noun or pronoun that performs the action.\n\nIn "The dog barks", the subject is dog.',
    );
  });

  it("collapses whitespace inside a paragraph and handles br", () => {
    expect(stripHtml("<p>a   b\n c<br>d</p>")).toBe("a b c\n\nd");
  });

  it("separates table cells with a space and rows with a paragraph break", () => {
    expect(stripHtml("<table><tr><td>Apple</td><td>Banana</td></tr><tr><td>Cherry</td></tr></table>")).toBe("Apple Banana\n\nCherry");
  });

  it("returns an empty string for markup with no text", () => {
    expect(stripHtml("<div><img src=x></div>")).toBe("");
  });
});
