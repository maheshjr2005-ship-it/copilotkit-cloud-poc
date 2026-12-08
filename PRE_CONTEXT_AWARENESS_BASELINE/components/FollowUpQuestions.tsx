import { useId, useMemo, useState } from "react";
import "./FollowUpQuestions.css";

type Props = {
  content: string;
  originalDescription: string;
  onSubmitClinical: (content: string) => Promise<void>;
};

function parseQuestions(content: string): string[] {
  const questions: string[] = [];
  let current = "";
  for (const raw of content.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim().replace(/\*\*/g, "").replace(/^#{1,6}\s+/, "").trim();
    if (!line || /^API\s*Name\s*:/i.test(line) || /^Follow[- ]?Up Questions\s*:?$/i.test(line) || /^---+$/.test(line)) continue;
    const match = line.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
    if (match) {
      if (current) questions.push(current);
      current = match[1];
    } else if (current) {
      current += " " + line;
    }
  }
  if (current) questions.push(current);
  return questions;
}

export default function FollowUpQuestions({ content, originalDescription, onSubmitClinical }: Props) {
  const questions = useMemo(() => parseQuestions(content), [content]);
  const id = useId();
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const allAnswered = questions.length > 0 && questions.every((_, i) => Boolean(answers[i]?.trim()));

  async function handleSubmit() {
    if (!allAnswered || isSubmitting || submitted) return;
    if (!originalDescription.trim()) {
      setError("The original diagnosis description could not be found.");
      return;
    }
    const questionAnswers = questions.map((question, index) =>
      `${index + 1}. ${question}\nAnswer : ${answers[index].trim()}`
    ).join("\n\n");
    const agentMessage = [
      "Refined Diagnosis Request:", "", "Original Clinical Description:",
      originalDescription, "", "Additional Clinical Information:", questionAnswers,
      "", "Refine Diagnosis: true"
    ].join("\n");
    setIsSubmitting(true);
    setError("");
    try {
      await onSubmitClinical(agentMessage);
      setSubmitted(true);
    } catch {
      setError("Unable to submit answers. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="luvelo-followup-ui">
      <div className="luvelo-followup-header">
        <div className="luvelo-followup-icon">✧</div>
        <div>
          <h3>Improve Diagnosis Results</h3>
          <p>Answer the follow-up questions to help refine the diagnosis.</p>
        </div>
      </div>
      {questions.length > 0 ? (
        <>
          <div className="luvelo-followup-list">
            {questions.map((question, index) => (
              <div key={index} className="luvelo-followup-question">
                <label className="luvelo-followup-label" htmlFor={`${id}-${index}`}>
                  <span className="luvelo-followup-number">{index + 1}</span>
                  <span>{question}</span>
                </label>
                <textarea id={`${id}-${index}`} className="luvelo-followup-textarea" rows={3}
                  value={answers[index] ?? ""} placeholder="Type your answer..."
                  disabled={isSubmitting || submitted}
                  onChange={event => {
                    const value = event.target.value;
                    setAnswers(previous => previous.map((answer, i) => i === index ? value : answer));
                  }} />
              </div>
            ))}
          </div>
          {error && <p className="luvelo-followup-error" role="alert">{error}</p>}
          {submitted && <p className="luvelo-followup-success">Answers submitted for diagnosis refinement.</p>}
          <button type="button" className="luvelo-followup-submit" onClick={handleSubmit}
            disabled={!allAnswered || isSubmitting || submitted || !originalDescription.trim()}>
            {isSubmitting ? "Updating Diagnosis..." : submitted ? "Submitted" : "Submit Answers"}
          </button>
          {!originalDescription.trim() && <p className="luvelo-followup-error">Original clinical description is unavailable.</p>}
        </>
      ) : <p className="luvelo-followup-error">No follow-up questions could be extracted from the response.</p>}
    </section>
  );
}
