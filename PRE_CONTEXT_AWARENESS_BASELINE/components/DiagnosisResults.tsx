import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./DiagnosisResults.css";

type HypothesisRequestHandler = (requestText: string) => Promise<string>;

type HypothesisOption = {
  type: number;
  label: string;
  symbol: string;
};

const HYPOTHESIS_OPTIONS: HypothesisOption[] = [
  { type: 4, label: "Why this hypothesis?", symbol: "✧" },
  { type: 3, label: "What should I check next?", symbol: "☷" },
  { type: 6, label: "Compare alternatives", symbol: "⇄" },
  { type: 2, label: "How is it confirmed?", symbol: "✓" },
  { type: 5, label: "Genetic testing", symbol: "⌕" },
  { type: 0, label: "Key clinical features", symbol: "♡" },
  { type: 1, label: "Condition overview", symbol: "▤" }
];

export function buildHypothesisRequest(
  questionType: number,
  disease: string,
  medicalDescription: string,
  uploadId = ""
): string {
  return [
    `QuestionType: ${questionType}`,
    `Disease: ${disease.trim()}`,
    `MedicalDescription: ${medicalDescription.trim()}`,
    `UploadId: ${uploadId.trim()}`,
    "",
    "Hypothesis: True"
  ].join("\n");
}

type FindingKind =
  | "matching"
  | "nonmatching"
  | "neutral";

type FindingSection = {
  label: string;
  kind: FindingKind;
  items: string[];
};

type DiagnosisItem = {
  number: number;
  name: string;
  description: string[];
  sections: FindingSection[];
};

type ParsedResponse = {
  introduction: string;
  diagnoses: DiagnosisItem[];
  conclusion: string;
};

// ==========================================
// TEXT CLEANING
// ==========================================

function cleanText(value: string): string {
  return String(value || "")
    .replace(/\r/g, "")
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/`/g, "")
    .replace(/^\s*---+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isEmptyFormatting(line: string): boolean {
  const trimmed = line.trim();
  return !trimmed || trimmed === "**" || trimmed === "__" || trimmed === "---" || trimmed === "***";
}

function uniqueNonEmpty(values: string[]): string[] {
  return values.map(cleanText).filter(Boolean);
}

// ==========================================
// SUPPORTED DIAGNOSIS SECTIONS
// ==========================================

const SECTION_NAMES = [
  "Matching Symptoms",
  "Non-Matching Symptoms",
  "Non Matching Symptoms",
  "Symptoms Not in Common",
  "Symptoms Not In Common",
  "Non-Matching Findings",
  "Non Matching Findings",
  "Findings That Are Less Consistent",
  "Uncommon Symptoms",
  "Notable Symptoms",
  "Notable Differences",
  "Less Common Symptoms",
  "Symptoms Not Typically Present",
  "Supporting Clinical Findings",
  "Matching Findings",
  "Symptoms in Common",
  "Common Symptoms",
  "Clinical Findings",
  "Key Findings",
  "Risk Factors",
  "Clinical Considerations",
  "Suggested Investigations",
  "Recommendations",
  "Management",
  "Treatment",
  "Description",
  "Symptoms Not Common"
];

function detectSection(line: string): { label: string; value: string } | null {
  const normalized = line
    .trim()
    .replace(/^[-*•]\s+/, "")
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\d+[.)]\s+/, "")
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .trim();

  for (const name of SECTION_NAMES) {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escapedName}\\s*:\\s*(.*)$`, "i");
    const match = normalized.match(pattern);

    if (match) {
      return { label: name, value: cleanText(match[1] || "") };
    }

    if (normalized.toLowerCase() === name.toLowerCase()) {
      return { label: name, value: "" };
    }
  }

  return null;
}

function getSectionKind(label: string): FindingKind {
  const name = label.toLowerCase().trim();

  if (
    name.includes("uncommon") ||
    name.includes("notable symptoms") ||
    name.includes("notable difference") ||
    name.includes("non-matching") ||
    name.includes("non matching") ||
    name.includes("not in common") ||
    name.includes("less consistent") ||
    name.includes("less common") ||
    name.includes("not typically present") ||
    name.includes("not common")
  ) return "nonmatching";

  if (
    name.includes("matching") ||
    name.includes("common symptoms") ||
    name.includes("supporting") ||
    name.includes("in common") ||
    name.includes("clinical findings") ||
    name.includes("key findings")
  ) return "matching";

  return "neutral";
}

// ==========================================
// CONCLUSION AND DIAGNOSIS PARSING
// ==========================================

function isConclusionStart(line: string): boolean {
  return /^(Given the |These diagnoses |These are |It is important |It's important |It’s important |Please consult |Consult a |Seek medical |A healthcare professional |For an accurate |For a definitive |The above |In conclusion|Overall,|Important:|Important$)/i.test(cleanText(line));
}

function separateConclusion(body: string): { body: string; conclusion: string } {
  const lines = body.split("\n");

  for (let i = 0; i < lines.length; i++) {
    if (!isConclusionStart(lines[i])) continue;

    const previous = i > 0 ? lines[i - 1].trim() : "";
    if (i > 0 && (previous === "" || previous === "---")) {
      return {
        body: lines.slice(0, i).join("\n").trim(),
        conclusion: lines.slice(i).join("\n").trim()
      };
    }
  }

  return { body: body.trim(), conclusion: "" };
}

function parseDiagnosisBody(body: string): {
  description: string[];
  sections: FindingSection[];
} {
  const description: string[] = [];
  const sections: FindingSection[] = [];
  let activeSection: FindingSection | null = null;
  let readingDescription = false;

  for (const rawLine of body.split("\n")) {
    if (isEmptyFormatting(rawLine)) continue;
    const heading = detectSection(rawLine);

    if (heading) {
      if (heading.label.toLowerCase() === "description") {
        activeSection = null;
        readingDescription = true;
        if (heading.value) description.push(heading.value);
        continue;
      }

      readingDescription = false;
      activeSection = {
        label: heading.label,
        kind: getSectionKind(heading.label),
        items: []
      };
      sections.push(activeSection);
      if (heading.value) activeSection.items.push(heading.value);
      continue;
    }

    const text = cleanText(rawLine);
    if (!text) continue;

    if (activeSection && !readingDescription) {
      activeSection.items.push(text);
    } else {
      description.push(text);
    }
  }

  return {
    description: uniqueNonEmpty(description),
    sections: sections
      .map(section => ({ ...section, items: uniqueNonEmpty(section.items) }))
      .filter(section => section.items.length > 0)
  };
}

// Remove routing/display headings without changing the original agent message.
// The clinical description passed by App.tsx is retained for Improve Results.
function cleanDiagnosisDisplay(content: string): string {
  let text = String(content || "").replace(/\r\n/g, "\n").trim();

  const firstCard = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?\d+\.[ \t]+.+$/m;
  const firstCardIndex = text.search(firstCard);
  const prefix = firstCardIndex >= 0 ? text.slice(0, firstCardIndex) : text;
  const body = firstCardIndex >= 0 ? text.slice(firstCardIndex) : "";

  // Accept both a separate Markdown heading and a heading appended to the
  // original description on the same line.
  const heading = /(?:^|\n|[ \t]+)(?:#{1,6}[ \t]*)?(?:\*\*|__)?(?:Differential Diagnosis(?: Results)?|Diagnosis Results|Attachment Analysis)(?:\*\*|__)?[ \t]*:?(?:\*\*|__)?[ \t]*(?=\n|$)/gi;
  const original = /^[ \t]*(?:#{1,6}[ \t]*)?(?:\*\*|__)?Original(?: Clinical)? Description(?:\*\*|__)?[ \t]*:/im;
  const originalMatch = original.exec(prefix);
  let visiblePrefix = prefix;

  if (originalMatch) {
    const headings = [...prefix.matchAll(heading)];
    const boundary = headings.find(item => (item.index ?? 0) > originalMatch.index);
    if (boundary) {
      visiblePrefix = prefix.slice(0, originalMatch.index) + "\n" +
        prefix.slice((boundary.index ?? 0) + boundary[0].length);
    } else if (firstCardIndex >= 0) {
      visiblePrefix = prefix.slice(0, originalMatch.index);
    }
  }

  visiblePrefix = visiblePrefix.replace(heading, "\n").trim();
  return [visiblePrefix, body.trim()].filter(Boolean).join("\n\n");
}

function parseResponse(content: string): ParsedResponse {
  const text = cleanDiagnosisDisplay(content);
  const diagnosisPattern = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?(\d+)\.[ \t]+(.+?)[ \t]*$/gm;
  const matches = [...text.matchAll(diagnosisPattern)];

  if (!matches.length) {
    return { introduction: text, diagnoses: [], conclusion: "" };
  }

  const introduction = text
    .slice(0, matches[0].index ?? 0)
    .replace(/^\s*---\s*$/gm, "")
    .trim();

  const diagnoses: DiagnosisItem[] = [];
  let conclusion = "";

  for (let index = 0; index < matches.length; index++) {
    const match = matches[index];
    const start = (match.index ?? 0) + match[0].length;
    const end = index + 1 < matches.length
      ? matches[index + 1].index!
      : text.length;

    let body = text.slice(start, end).trim();

    if (index === matches.length - 1) {
      const result = separateConclusion(body);
      body = result.body;
      conclusion = result.conclusion;
    }

    const parsed = parseDiagnosisBody(body);
    diagnoses.push({
      number: Number(match[1]),
      name: cleanText(match[2]),
      description: parsed.description,
      sections: parsed.sections
    });
  }

  return { introduction, diagnoses, conclusion };
}

// ==========================================
// FINDING CONTAINER (UNCHANGED)
// ==========================================

function FindingBox({ section }: { section: FindingSection }) {
  const className = section.kind === "matching"
    ? "luvelo-diagnosis-matching"
    : section.kind === "nonmatching"
      ? "luvelo-diagnosis-nonmatching"
      : "luvelo-diagnosis-neutral";

  const isSingle = section.items.length === 1;

  return (
    <div className={"luvelo-finding-box " + className}>
      {section.kind !== "neutral" && (
        <span className="luvelo-finding-icon">
          {section.kind === "matching" ? "✓" : "✕"}
        </span>
      )}

      <div className="luvelo-finding-body">
        <strong className="luvelo-finding-label">{section.label}:</strong>
        {isSingle ? (
          <p className="luvelo-finding-text">{section.items[0]}</p>
        ) : (
          <div className="luvelo-finding-items">
            {section.items.map((item, index) => (
              <div key={index} className="luvelo-finding-item">
                <span className="luvelo-item-dot" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

}
// Routing metadata is removed only from the display copy.
export function parseAgentResponse(content: string) {
  const text = String(content || "").replace(/\r\n/g, "\n");
  const marker = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?API[ \t]*Name(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?(Diagnosis|Attachment|MedicalQuestion|FollowUpQuestions|Hypothesis)(?:\*\*)?[ \t]*$/gim;
  const matches = [...text.matchAll(marker)];
  const apiName = matches[0]?.[1].toLowerCase() || "";
  return { apiName, cleanContent: text.replace(marker, "").trim(),
    isDiagnosis: apiName === "diagnosis" || apiName === "attachment" };
}

function stripHypothesisMarker(text: string): string {
  return String(text || "")
    // Agent routing markers must never appear in a hypothesis answer.
    .replace(/^[ \t]*(?:\*\*)?API\s*Name\s*:\s*(?:Diagnosis|Attachment|MedicalQuestion|FollowUpQuestions|Hypothesis)(?:\*\*)?[ \t]*$/gim, "")
    .replace(/(?:^|\n)[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*(?=\n|$)/g, "\n")
    .trim();
}

// Convert only whitelisted HTML tags to React elements. No raw HTML injection
// or event-handler / URL attributes are passed through.
function hypothesisHtmlToReact(value: string): ReactNode {
  const html = stripHypothesisMarker(value);
  if (typeof DOMParser === "undefined") return html;

  const documentNode = new DOMParser().parseFromString(html, "text/html");
  const allowed = new Set([
    "P", "DIV", "STRONG", "B", "EM", "I", "UL", "OL", "LI", "BR",
    "H2", "H3", "H4", "H5", "BLOCKQUOTE", "SPAN"
  ]);

  const walk = (node: Node, key: string): ReactNode => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1) return null;
    const element = node as Element;
    const tag = element.tagName;

    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "FORM"].includes(tag)) {
      return null;
    }

    const children = Array.from(element.childNodes).map((child, index) =>
      walk(child, `${key}-${index}`)
    );

    if (!allowed.has(tag)) return <span key={key}>{children}</span>;

    switch (tag) {
      case "P": return <p key={key}>{children}</p>;
      case "DIV": return <div key={key}>{children}</div>;
      case "STRONG":
      case "B": return <strong key={key}>{children}</strong>;
      case "EM":
      case "I": return <em key={key}>{children}</em>;
      case "UL": return <ul key={key}>{children}</ul>;
      case "OL": return <ol key={key}>{children}</ol>;
      case "LI": return <li key={key}>{children}</li>;
      case "BR": return <br key={key} />;
      case "H2": return <h2 key={key}>{children}</h2>;
      case "H3": return <h3 key={key}>{children}</h3>;
      case "H4": return <h4 key={key}>{children}</h4>;
      case "H5": return <h5 key={key}>{children}</h5>;
      case "BLOCKQUOTE": return <blockquote key={key}>{children}</blockquote>;
      default: return <span key={key}>{children}</span>;
    }
  };

  return Array.from(documentNode.body.childNodes).map((child, index) =>
    walk(child, `hypothesis-${index}`)
  );
}

// ==========================================
// FORMATTED MARKDOWN FOR AGENT TEXT RESPONSES
// ==========================================
// DxGPT may return HTML, while the ODC agent may produce Markdown.
// Render both safely without injecting untrusted HTML or requiring
// an additional dependency.

function hypothesisInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);

  return tokens.map((token, index) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }
    return token;
  });
}

function hypothesisMarkdownToReact(value: string): ReactNode {
  // Handle actual line breaks and JSON-escaped line breaks.
  const normalized = stripHypothesisMarker(value)
    .replace(/\r\n/g, "\n")
    .replace(/\\r\\n|\\n/g, "\n")
    // Sometimes the agent flattens headings into a paragraph.
    .replace(/([^\n])\s+(?=#{1,6}\s+\S)/g, "$1\n")
    .trim();

  const lines = normalized.split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let listItems: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(
      <p key={`p-${blocks.length}`}>
        {hypothesisInlineMarkdown(paragraph.join(" "))}
      </p>
    );
    paragraph = [];
  };

  const flushList = () => {
    if (!listType || !listItems.length) return;
    const children = listItems.map((item, index) => (
      <li key={index}>{hypothesisInlineMarkdown(item)}</li>
    ));
    if (listType === "ol") {
      blocks.push(<ol key={`ol-${blocks.length}`}>{children}</ol>);
    } else {
      blocks.push(<ul key={`ul-${blocks.length}`}>{children}</ul>);
    }
    listItems = [];
    listType = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }

    // Don't show extra API markers, even if the agent includes them inline.
    if (/^API\s*Name\s*:/i.test(line)) continue;

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const headingText = hypothesisInlineMarkdown(heading[2]);
      if (heading[1].length <= 2) {
        blocks.push(<h2 key={`h-${blocks.length}`}>{headingText}</h2>);
      } else if (heading[1].length === 3) {
        blocks.push(<h3 key={`h-${blocks.length}`}>{headingText}</h3>);
      } else {
        blocks.push(<h4 key={`h-${blocks.length}`}>{headingText}</h4>);
      }
      continue;
    }

    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const nextType = numbered ? "ol" : "ul";
      if (listType && listType !== nextType) flushList();
      listType = nextType;
      listItems.push((bullet || numbered)![1]);
      continue;
    }

    flushList();
    paragraph.push(line);
  }

  flushParagraph();
  flushList();
  return blocks;
}

function HypothesisResponse({ response }: { response: string }) {
  const normalized = stripHypothesisMarker(response);

  // The agent might return plain formatted text or a JSON object that wraps
  // the original SpecificDiseaseInfoAPI response.
  try {
    const parsed = JSON.parse(normalized) as {
      result?: string;
      data?: {
        type?: string;
        content?: string;
        symptoms?: Array<{ name?: string; checked?: boolean }>;
      };
    };

    if (parsed.data?.type === "differential" && Array.isArray(parsed.data.symptoms)) {
      return (
        <div className="luvelo-hypothesis-result-body">
          {parsed.data.content && (
            /<[a-z][\s\S]*>/i.test(parsed.data.content)
              ? hypothesisHtmlToReact(parsed.data.content)
              : hypothesisMarkdownToReact(parsed.data.content)
          )}
          <ul className="luvelo-hypothesis-symptoms">
            {parsed.data.symptoms.map((symptom, index) => (
              <li key={index}>
                <span aria-hidden="true">{symptom.checked ? "☑" : "☐"}</span>
                {" "}{symptom.name || "Unnamed symptom"}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (typeof parsed.data?.content === "string") {
      return (
        <div className="luvelo-hypothesis-result-body">
          {/<[a-z][\s\S]*>/i.test(parsed.data.content)
            ? hypothesisHtmlToReact(parsed.data.content)
            : hypothesisMarkdownToReact(parsed.data.content)}
        </div>
      );
    }
  } catch {
    // A normal agent response is not necessarily JSON.
  }

  return (
    <div className="luvelo-hypothesis-result-body">
      {/<[a-z][\s\S]*>/i.test(normalized)
        ? hypothesisHtmlToReact(normalized)
        : hypothesisMarkdownToReact(normalized)}
    </div>
  );
}

function DiagnosisCard({
  diagnosis,
  index,
  uploadId,
  onHypothesisRequest
}: {
  diagnosis: DiagnosisItem;
  index: number;
  uploadId: string;
  onHypothesisRequest?: HypothesisRequestHandler;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedType, setSelectedType] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const requestSequence = useRef(0);

  // Avoid applying an obsolete response to an unmounted diagnosis card.
  useEffect(() => {
    return () => { requestSequence.current += 1; };
  }, []);

  async function handleHypothesisClick(option: HypothesisOption) {
    if (isLoading) return;

    setSelectedType(option.type);
    setResult("");
    setError("");

    // Hypothesis requests use this specific disease card's description,
    // not the original patient description used by Improve Results.
    const diseaseDescription = diagnosis.description.join("\n").trim();

    if (!diseaseDescription && [3, 4, 5, 6].includes(option.type)) {
      setError("The description for this disease is unavailable.");
      return;
    }

    if (!onHypothesisRequest) {
      setError("The hidden agent request is not connected yet. Connect this component in App.tsx.");
      return;
    }

    const requestText = buildHypothesisRequest(
      option.type,
      diagnosis.name,
      diseaseDescription,
      uploadId
    );

    const currentSequence = ++requestSequence.current;
    setIsLoading(true);

    try {
      const responseText = await onHypothesisRequest(requestText);
      if (currentSequence !== requestSequence.current) return;
      if (!responseText.trim()) {
        throw new Error("The agent returned an empty hypothesis response.");
      }
      setResult(responseText);
    } catch (cause) {
      if (currentSequence !== requestSequence.current) return;
      console.error("[Luvelo] Hypothesis request failed:", cause);
      setError("Unable to explore this hypothesis. Please try again.");
    } finally {
      if (currentSequence === requestSequence.current) setIsLoading(false);
    }
  }

  const activeOption = HYPOTHESIS_OPTIONS.find(option => option.type === selectedType);

  return (
    <article className={"luvelo-diagnosis-card" + (index === 0 ? " is-primary" : "")}>
      <div className="luvelo-diagnosis-card-title">
        <span className="luvelo-diagnosis-number">{diagnosis.number}</span>
        <strong>{diagnosis.name}</strong>
      </div>

      {diagnosis.description.length > 0 && (
        <div className="luvelo-diagnosis-description">
          {diagnosis.description.map((line, lineIndex) => (
            <p key={lineIndex}>{line}</p>
          ))}
        </div>
      )}

      {/* Existing matching / non-matching sections stay exactly above Explore. */}
      {diagnosis.sections.map((section, sectionIndex) => (
        <FindingBox key={`${section.label}-${sectionIndex}`} section={section} />
      ))}

      <div className="luvelo-hypothesis-explore-row" style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
        <button
          type="button"
          className="luvelo-hypothesis-explore"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(previous => !previous)}
          style={{ cursor: "pointer", color: "#d24d57", background: "transparent", border: 0, fontWeight: 600, textAlign: "right", padding: "6px 0" }}
        >
          <span>Explore this hypothesis</span>
          <svg
            className={`luvelo-hypothesis-chevron${isExpanded ? " is-open" : ""}`}
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      <div className={`luvelo-hypothesis-expand${isExpanded ? " is-open" : ""}`} hidden={!isExpanded}>
        <div className="luvelo-hypothesis-button-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 10 }}>
          {HYPOTHESIS_OPTIONS.map((option, optionIndex) => (
            <button
              key={option.type}
              type="button"
              onClick={() => void handleHypothesisClick(option)}
              disabled={isLoading}
              aria-pressed={selectedType === option.type}
              className={`luvelo-hypothesis-option${selectedType === option.type ? " is-selected" : ""}`}
              style={{
                gridColumn: optionIndex === 0 ? "1 / -1" : undefined,
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 11px",
                textAlign: "left",
                border: `1px solid ${selectedType === option.type ? "#d24d57" : "#e5e7eb"}`,
                borderRadius: 10,
                background: selectedType === option.type ? "#fff1f2" : "#fff",
                cursor: isLoading ? "wait" : "pointer",
                fontSize: 12
              }}
            >
              <span aria-hidden="true" style={{ color: "#d24d57" }}>{option.symbol}</span>
              <span style={{ flex: 1 }}>{option.label}</span>
              <span aria-hidden="true" style={{ color: "#9ca3af" }}>›</span>
            </button>
          ))}
        </div>

        {selectedType !== null && (
          <div
            className="luvelo-hypothesis-response-container"
            aria-live="polite"
            style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, marginTop: 12, background: "#fff" }}
          >
            <div className="luvelo-hypothesis-response-heading" style={{ fontWeight: 700, marginBottom: 10 }}>
              {activeOption?.label}
            </div>

            {isLoading ? (
              <div className="luvelo-hypothesis-loading" role="status" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="luvelo-hypothesis-spinner" aria-hidden="true">◌</span>
                <span>Exploring hypothesis...</span>
              </div>
            ) : error ? (
              <p role="alert" className="luvelo-hypothesis-error" style={{ color: "#c81935" }}>{error}</p>
            ) : result ? (
              <HypothesisResponse response={result} />
            ) : null}
          </div>
        )}
      </div>
    </article>
  );
}

export default function DiagnosisResults({ content, originalDescription = "", onSubmitClinical, onHypothesisRequest, uploadId = "" }: {
  content: string;
  originalDescription?: string;
  onSubmitClinical?: (content: string) => Promise<void>;
  onHypothesisRequest?: HypothesisRequestHandler;
  uploadId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cleanContent = useMemo(() => parseAgentResponse(content).cleanContent, [content]);
  const parsed = useMemo(() => parseResponse(cleanContent), [cleanContent]);
  async function improve() {
    if (!onSubmitClinical || busy) return;
    if (!originalDescription.trim()) { setError("Original clinical description is unavailable."); return; }
    setBusy(true);
    setError("");
    try {
      await onSubmitClinical(["Original Description:", originalDescription, "", "Diseases:", parsed.diagnoses.map(item => item.name).join(", "), "", "Improve Result: true"].join("\n"));
    } catch { setError("Unable to request follow-up questions. Please try again."); }
    finally { setBusy(false); }
  }
  return (
    <section className="luvelo-diagnosis-ui">
      <div className="luvelo-diagnosis-heading">
        <div className="luvelo-diagnosis-icon">✧</div>
        <div>
          <h3>Diagnosis Results</h3>
          <p>Possible conditions based on the clinical information provided.</p>
        </div>
      </div>
      {parsed.diagnoses.length > 0 ? (
        <>
          {parsed.introduction && <p className="luvelo-diagnosis-intro">{parsed.introduction}</p>}
          <div className="luvelo-diagnosis-list">
            {parsed.diagnoses.map((diagnosis, index) => (
              <DiagnosisCard key={`${diagnosis.number}-${index}`} diagnosis={diagnosis} index={index} uploadId={uploadId} onHypothesisRequest={onHypothesisRequest} />
            ))}
          </div>
          {parsed.conclusion && <div className="luvelo-diagnosis-conclusion">{parsed.conclusion}</div>}
          <div className="luvelo-diagnosis-actions">
            <button type="button" disabled={!onSubmitClinical || busy || !originalDescription.trim()} onClick={improve}>{busy ? "Generating Questions..." : "✧ Improve Results"}</button>
            {error && <p role="alert">{error}</p>}
          </div>
          <p className="luvelo-diagnosis-disclaimer">These are differential diagnoses, not confirmed conditions. Clinical evaluation is required.</p>
        </>
      ) : (
        <div className="luvelo-diagnosis-card"><p className="luvelo-diagnosis-fallback">{parsed.introduction}</p></div>
      )}
    </section>
  );
}
