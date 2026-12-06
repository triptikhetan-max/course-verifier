export type LessonOutline = {
  id: string;
  topic: string;
  /** One sentence, learner-facing, "Given ..., the learner can ..." */
  objective: string;
  prerequisites: string[];
  /** Distinct things an item on this lesson could probe; the generator writes one item per angle. */
  itemAngles: string[];
};

export type UnitOutline = { id: string; title: string; lessons: LessonOutline[] };

export type CourseOutline = { id: string; title: string; units: UnitOutline[] };

export const OUTLINE: CourseOutline = {
  id: "rw-foundations",
  title: "Reading and Writing Foundations",
  units: [
    {
      id: "conventions",
      title: "Standard English Conventions",
      lessons: [
        {
          id: "sec-boundaries",
          topic: "Sentence boundaries",
          objective: "Given a passage with a blank, the learner can choose the punctuation that keeps two clauses correctly joined or separated.",
          prerequisites: [],
          itemAngles: ["comma splice between two independent clauses", "semicolon with no conjunction", "period versus comma before a fragment"],
        },
        {
          id: "sec-agreement",
          topic: "Subject and verb agreement",
          objective: "Given a sentence whose subject is separated from its verb, the learner can pick the verb form that agrees with the true subject.",
          prerequisites: ["sec-boundaries"],
          itemAngles: ["prepositional phrase between subject and verb", "compound subject", "collective noun"],
        },
        {
          id: "sec-modifiers",
          topic: "Modifier placement",
          objective: "Given a sentence that opens with a modifying phrase, the learner can choose the option that puts the modified noun right after it.",
          prerequisites: ["sec-boundaries"],
          itemAngles: ["dangling opener", "misplaced adverb"],
        },
      ],
    },
    {
      id: "ideas",
      title: "Information and Ideas",
      lessons: [
        {
          id: "ii-central-idea",
          topic: "Central idea",
          objective: "Given a short passage, the learner can state its central idea without adding claims the passage does not make.",
          prerequisites: [],
          itemAngles: ["choose the sentence that best states the main idea", "reject a detail presented as the main idea"],
        },
        {
          id: "ii-evidence",
          topic: "Textual evidence",
          objective: "Given a claim and a passage, the learner can choose the quotation that most directly supports the claim.",
          prerequisites: ["ii-central-idea"],
          itemAngles: ["evidence that supports the claim", "evidence that is related but does not support"],
        },
        {
          id: "ii-inference",
          topic: "Inference",
          objective: "Given a passage that stops short of a conclusion, the learner can choose the completion the text most strongly implies.",
          prerequisites: ["ii-evidence"],
          itemAngles: ["logical completion", "overreach beyond the text"],
        },
      ],
    },
    {
      id: "craft",
      title: "Craft and Structure",
      lessons: [
        {
          id: "cs-words-in-context",
          topic: "Words in context",
          objective: "Given a word used in a passage, the learner can choose the meaning the surrounding sentences support.",
          prerequisites: [],
          itemAngles: ["common word with an uncommon sense", "precise word for a blank"],
        },
        {
          id: "cs-function",
          topic: "Function of a sentence",
          objective: "Given an underlined sentence, the learner can say what job it does in the passage as a whole.",
          prerequisites: ["ii-central-idea"],
          itemAngles: ["sentence that introduces a counterexample", "sentence that restates a claim"],
        },
        {
          id: "cs-cross-text",
          topic: "Cross-text connections",
          objective: "Given two short passages on one topic, the learner can describe how the second would respond to the first.",
          prerequisites: ["cs-function"],
          itemAngles: ["agreement with a qualification", "direct disagreement"],
        },
      ],
    },
    {
      id: "expression",
      title: "Expression of Ideas",
      lessons: [
        {
          id: "eoi-transitions",
          topic: "Transitions",
          objective: "Given two sentences and a blank between them, the learner can choose the transition that matches the logical relationship.",
          prerequisites: ["sec-boundaries"],
          itemAngles: ["contrast", "cause and effect", "example"],
        },
        {
          id: "eoi-synthesis",
          topic: "Rhetorical synthesis",
          objective: "Given a set of notes and a stated goal, the learner can choose the sentence that uses the notes to meet the goal.",
          prerequisites: ["ii-evidence"],
          itemAngles: ["emphasise a similarity", "introduce a topic to an unfamiliar audience"],
        },
        {
          id: "eoi-concision",
          topic: "Concision",
          objective: "Given a wordy sentence, the learner can choose the version that keeps the meaning and drops the redundancy.",
          prerequisites: ["sec-modifiers"],
          itemAngles: ["redundant pair", "empty phrase"],
        },
      ],
    },
  ],
};

export function lessonsInOrder(outline: CourseOutline): LessonOutline[] {
  return outline.units.flatMap((u) => u.lessons);
}
