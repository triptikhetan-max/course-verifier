import { describe, expect, it } from "vitest";
import { parseQti } from "../../../src/importers/imscc/qti.js";
import { mcItem, qtiDoc, SAMPLE_QTI } from "../../helpers/cartridge.js";

describe("parseQti", () => {
  it("maps a multiple-choice item to stem, lettered options, key, and rationale", () => {
    const { items, unsupported } = parseQti(SAMPLE_QTI, "res_quiz1/res_quiz1.xml");
    expect(items).toHaveLength(1);
    const q = items[0]!;
    expect(q.id).toBe("q1");
    expect(q.stem).toBe('In the sentence "Near the gate, a guard stood watch," what is the subject?');
    expect(q.options).toEqual([
      { id: "A", text: "gate" },
      { id: "B", text: "guard" },
      { id: "C", text: "watch" },
      { id: "D", text: "Near" },
    ]);
    expect(q.keyId).toBe("B");
    expect(q.rationale).toBe("Ask who stood watch: the guard.");
    expect(q.sourceRef).toEqual({ file: "res_quiz1/res_quiz1.xml", start: 0, end: SAMPLE_QTI.length });
    expect(unsupported).toEqual(["q2: essay_question"]);
  });

  it("reports an item with no scoring rule as unsupported instead of guessing a key", () => {
    const xml = SAMPLE_QTI.replace(/<resprocessing>[\s\S]*?<\/resprocessing>/, "");
    const { items, unsupported } = parseQti(xml, "f.xml");
    expect(items).toEqual([]);
    expect(unsupported).toContain("q1: no scoring rule names a correct option");
  });

  it("parses an item inside a section nested in another section", () => {
    const scored = `<resprocessing><respcondition><conditionvar><varequal respident="response1">1002</varequal></conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition></resprocessing>`;
    const { items } = parseQti(qtiDoc(`<section ident="group_1">${mcItem("q9", scored)}</section>`), "f.xml");
    expect(items.map((i) => i.id)).toEqual(["q9"]);
    expect(items[0]!.keyId).toBe("B");
  });

  it("finds the key when varequal sits inside an or group", () => {
    const scored = `<resprocessing><respcondition><conditionvar><or><varequal respident="response1">1002</varequal></or></conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition></resprocessing>`;
    const { items } = parseQti(qtiDoc(mcItem("q1", scored)), "f.xml");
    expect(items[0]!.keyId).toBe("B");
  });

  it("finds the key when the respcondition sets more than one variable", () => {
    const scored = `<resprocessing><respcondition><conditionvar><varequal respident="response1">1002</varequal></conditionvar><setvar action="Set" varname="que_score">1.00</setvar><setvar action="Set" varname="SCORE">100</setvar></respcondition></resprocessing>`;
    const { items } = parseQti(qtiDoc(mcItem("q1", scored)), "f.xml");
    expect(items[0]!.keyId).toBe("B");
  });

  it("keeps a < written in a text/plain stem instead of reading it as markup", () => {
    const scored = `<resprocessing><respcondition><conditionvar><varequal respident="response1">1002</varequal></conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition></resprocessing>`;
    const stem = `<mattext texttype="text/plain">Is 3 &lt;p&gt; 5 true when &lt;p&gt; means less than?</mattext>`;
    const { items } = parseQti(qtiDoc(mcItem("q1", scored, stem)), "f.xml");
    expect(items[0]!.stem).toBe("Is 3 <p> 5 true when <p> means less than?");
  });

  it("throws when the root is not questestinterop", () => {
    expect(() => parseQti("<quiz/>", "f.xml")).toThrow("questestinterop");
  });
});
