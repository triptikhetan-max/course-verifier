import { strToU8, zipSync } from "fflate";

/** Zip a map of path -> text into cartridge bytes. */
export function buildCartridge(files: Record<string, string>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, text] of Object.entries(files)) entries[name] = strToU8(text);
  return zipSync(entries);
}

export const SAMPLE_MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="man1" xmlns="http://www.imsglobal.org/xsd/imsccv1p1/imscp_v1p1" xmlns:lomimscc="http://ltsc.ieee.org/xsd/imsccv1p1/LOM/manifest">
  <metadata>
    <schema>IMS Common Cartridge</schema>
    <schemaversion>1.1.0</schemaversion>
    <lomimscc:lom><lomimscc:general><lomimscc:title><lomimscc:string>Sample Grammar Course</lomimscc:string></lomimscc:title></lomimscc:general></lomimscc:lom>
  </metadata>
  <organizations>
    <organization identifier="org_1" structure="rooted-hierarchy">
      <item identifier="LearningModules">
        <item identifier="mod_subjects">
          <title>Finding the subject</title>
          <item identifier="it_page1" identifierref="res_page1"><title>What a subject is</title></item>
          <item identifier="it_quiz1" identifierref="res_quiz1"><title>Subject quiz</title></item>
        </item>
        <item identifier="mod_verbs">
          <title>Verb agreement</title>
          <item identifier="it_page2" identifierref="res_page2"><title>Agreement rule</title></item>
          <item identifier="it_video" identifierref="res_video"><title>Intro video</title></item>
        </item>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="res_page1" type="webcontent" href="wiki_content/subject.html"><file href="wiki_content/subject.html"/></resource>
    <resource identifier="res_page2" type="webcontent" href="wiki_content/agreement.html"><file href="wiki_content/agreement.html"/></resource>
    <resource identifier="res_quiz1" type="imsqti_xmlv1p2/imscc_xmlv1p1/assessment"><file href="res_quiz1/res_quiz1.xml"/><dependency identifierref="res_quiz1_meta"/></resource>
    <resource identifier="res_quiz1_meta" type="associatedcontent/imscc_xmlv1p1/learning-application-resource" href="res_quiz1/assessment_meta.xml"><file href="res_quiz1/assessment_meta.xml"/></resource>
    <resource identifier="res_orphan" type="webcontent" href="wiki_content/orphan.html"><file href="wiki_content/orphan.html"/></resource>
    <resource identifier="res_video" type="imswl_xmlv1p1" href="video.xml"><file href="video.xml"/></resource>
  </resources>
</manifest>`;

export const SAMPLE_PAGE_1 = `<html><head><title>What a subject is</title><style>p{color:red}</style></head><body><h1>What a subject is</h1><p>The subject of a sentence is the noun or pronoun that performs the action.</p><p>In &quot;The dog barks&quot;, the subject is <em>dog</em>.</p><script>alert(1)</script></body></html>`;

export const SAMPLE_PAGE_2 = `<html><body><p>A singular subject takes a singular verb. The subject decides, not the nearest noun.</p></body></html>`;

export const SAMPLE_QTI = `<?xml version="1.0" encoding="UTF-8"?>
<questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2">
  <assessment ident="res_quiz1" title="Subject quiz">
    <section ident="root_section">
      <item ident="q1" title="Question 1">
        <itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>question_type</fieldlabel><fieldentry>multiple_choice_question</fieldentry></qtimetadatafield></qtimetadata></itemmetadata>
        <presentation>
          <material><mattext texttype="text/html">&lt;p&gt;In the sentence &quot;Near the gate, a guard stood watch,&quot; what is the subject?&lt;/p&gt;</mattext></material>
          <response_lid ident="response1" rcardinality="Single">
            <render_choice>
              <response_label ident="1001"><material><mattext texttype="text/plain">gate</mattext></material></response_label>
              <response_label ident="1002"><material><mattext texttype="text/plain">guard</mattext></material></response_label>
              <response_label ident="1003"><material><mattext texttype="text/plain">watch</mattext></material></response_label>
              <response_label ident="1004"><material><mattext texttype="text/plain">Near</mattext></material></response_label>
            </render_choice>
          </response_lid>
        </presentation>
        <resprocessing>
          <outcomes><decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/></outcomes>
          <respcondition continue="No"><conditionvar><varequal respident="response1">1002</varequal></conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition>
        </resprocessing>
        <itemfeedback ident="general_fb"><flow_mat><material><mattext texttype="text/html">&lt;p&gt;Ask who stood watch: the guard.&lt;/p&gt;</mattext></material></flow_mat></itemfeedback>
      </item>
      <item ident="q2" title="Question 2">
        <itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>question_type</fieldlabel><fieldentry>essay_question</fieldentry></qtimetadatafield></qtimetadata></itemmetadata>
        <presentation><material><mattext texttype="text/plain">Explain what a subject is.</mattext></material><response_str ident="response1"><render_fib><response_label ident="answer"/></render_fib></response_str></presentation>
      </item>
    </section>
  </assessment>
</questestinterop>`;

export function sampleCartridge(): Uint8Array {
  return buildCartridge({
    "imsmanifest.xml": SAMPLE_MANIFEST,
    "wiki_content/subject.html": SAMPLE_PAGE_1,
    "wiki_content/agreement.html": SAMPLE_PAGE_2,
    "wiki_content/orphan.html": "<p>Nobody links here.</p>",
    "res_quiz1/res_quiz1.xml": SAMPLE_QTI,
    "res_quiz1/assessment_meta.xml": "<quiz/>",
    "video.xml": "<webLink/>",
  });
}

/** A manifest with one wrapped module whose child items and resources the caller supplies. */
export function manifestWith(items: string, resources: string): string {
  return `<manifest identifier="man2"><organizations><organization identifier="org_1"><item identifier="LearningModules"><item identifier="mod_a"><title>Module A</title>${items}</item></item></organization></organizations><resources>${resources}</resources></manifest>`;
}

/** A manifest whose organization holds one module directly, with no wrapper item around it. */
export const SINGLE_MODULE_MANIFEST = `<manifest identifier="man3"><organizations><organization identifier="org_1"><item identifier="mod_only"><title>Only module</title><item identifier="it_p" identifierref="res_p"><title>Page</title></item></item></organization></organizations><resources><resource identifier="res_p" type="webcontent" href="p.html"><file href="p.html"/></resource></resources></manifest>`;

/** A questestinterop document wrapping the given section body. */
export function qtiDoc(inner: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><questestinterop><assessment ident="a1" title="A"><section ident="root_section">${inner}</section></assessment></questestinterop>`;
}

/** One multiple-choice item with two options, whose stem and scoring block the caller supplies. */
export function mcItem(id: string, resprocessing: string, stem = `<mattext texttype="text/html">Pick one</mattext>`): string {
  return `<item ident="${id}" title="${id}"><itemmetadata><qtimetadata><qtimetadatafield><fieldlabel>question_type</fieldlabel><fieldentry>multiple_choice_question</fieldentry></qtimetadatafield></qtimetadata></itemmetadata><presentation><material>${stem}</material><response_lid ident="response1" rcardinality="Single"><render_choice><response_label ident="1001"><material><mattext texttype="text/plain">yes</mattext></material></response_label><response_label ident="1002"><material><mattext texttype="text/plain">no</mattext></material></response_label></render_choice></response_lid></presentation>${resprocessing}</item>`;
}
