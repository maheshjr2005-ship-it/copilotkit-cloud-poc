import {
    createContext,
    useContext,
    useState,
    useRef,
    useEffect,
    useCallback,
    Profiler,
    type ComponentProps,
    type MutableRefObject,
} from "react";
import {
    CopilotKitProvider,
    CopilotChat,
    CopilotChatInput,
    CopilotChatView,
    CopilotChatMessageView,
    CopilotChatAttachmentQueue,
    useAgent,
    useCopilotKit,
} from "@copilotkit/react-core/v2";
import A2UIResponse, { readA2UI, readMalformedA2UIFallback, isA2UILikeResponse } from "./components/A2UIResponse";
import ClinicalContext from "./ClinicalContext";
import { useClinicalContext } from "./useClinicalContext";
import PatientContextCard from "./components/PatientContextCard";
import WelcomeScreen from "./components/WelcomeScreen";
import SpeechToTextButton from "./components/SpeechToTextButton";
import MedicalQuestionResults from "./components/MedicalQuestionResults";
import FollowUpQuestions from "./components/FollowUpQuestions";
import DiagnosisResults, { parseAgentResponse } from "./components/DiagnosisResults";
import "@copilotkit/react-core/v2/styles.css";
import "./App.css";
import "./AttachmentProgress.css";
import "./ChatPolish.css";
import "./components/PatientHeader.css";
import { luveloCatalog } from "./a2ui/catalog";
import {
    startFrontendTimer,
    stopFrontendTimer,
    cancelFrontendTimer,
} from "./PerformanceLogger";
const AGENT_ID = "patient-care-agent";
const NEGOTIATE_URL = "https://dev.luvelo.org/DxGpt_IS/rest/WebSocket/NegotiateWebSocket";
type ChatInputProps = ComponentProps<typeof CopilotChatInput>;
type ChatViewProps = ComponentProps<typeof CopilotChatView>;
type ChatMessage = NonNullable<ChatViewProps["messages"]>[number];
type MessageFilter = NonNullable<ComponentProps<typeof CopilotKitProvider>["messageFilter"]>;
interface NegotiateResponse {
    IsSuccess: boolean;
    WsUrl: string;
    AccessToken: string;
    UserId: string;
    HubName: string;
    ErrorMessage: string;
}
interface AttachmentSession {
    uuid: string;
    description: string;
    socket: WebSocket | null;
    finalResult: unknown;
}
interface DiagnosisItem {
    diagnosis?: string;
    description?: string;
    symptoms_in_common?: string[];
    symptoms_not_in_common?: string[];
}
function parseJSON(value: unknown): unknown {
    if (typeof value !== "string")
        return value;
    try {
        return JSON.parse(value);
    }
    catch {
        return value;
    }
}
function asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { const dataUrl = reader.result as string; resolve(dataUrl.substring(dataUrl.indexOf(",") + 1)); };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}
function formatFinalResult(value: unknown): string {
    const parsed = parseJSON(value);
    if (typeof parsed === "string")
        return parsed;
    if (parsed == null)
        return "No analysis result was received.";
    const object = asObject(parsed);
    const items = Array.isArray(parsed) ? parsed : Array.isArray(object.data) ? object.data : null;
    if (items && items.length > 0 && items.every(item => typeof asObject(item).diagnosis === "string")) {
        let output = "";
        items.forEach((rawItem, index) => {
            const item = rawItem as DiagnosisItem;
            output += `### ${index + 1}. ${item.diagnosis}\n\n`;
            if (item.description)
                output += item.description + "\n\n";
            if (Array.isArray(item.symptoms_in_common) && item.symptoms_in_common.length) {
                output += "**Matching symptoms:**\n\n";
                item.symptoms_in_common.forEach(symptom => { output += `- ${symptom}\n`; });
                output += "\n";
            }
            if (Array.isArray(item.symptoms_not_in_common) && item.symptoms_not_in_common.length) {
                output += "**Non-matching symptoms:**\n\n";
                item.symptoms_not_in_common.forEach(symptom => { output += `- ${symptom}\n`; });
                output += "\n";
            }
            output += "---\n\n";
        });
        return output;
    }
    for (const field of ["response", "answer", "message", "text", "content"]) {
        const text = object[field];
        if (typeof text === "string" && text.trim())
            return text;
    }
    if (object.data != null)
        return formatFinalResult(object.data);
    return "```json\n" + JSON.stringify(parsed, null, 2) + "\n```";
}
// Render from display copies only. Agent history is never modified.
function getDisplayResponse(raw: string) {
    const parsed = parseAgentResponse(raw);
    const clean = parsed.cleanContent
        .split("\n")
        .filter((line) => {
            const normalized = line.trim().replace(/[*_#]/g, "").trim();
            return !/^API\s*Name\s*:/i.test(normalized);
        })
        .join("\n")
        .trim();

    return { ...parsed, cleanContent: clean };
}

// Keep the toolbar component stable while the chat input value changes.
const SpeechToolbarContext = createContext<{
    onAddFile?: () => void;
    onTranscription: (text: string) => void;
    disabled: boolean;
    active: boolean;
    scope: string;
}>({ onTranscription: () => {}, disabled: true, active: false, scope: "" });

function SpeechToolbar() {
    const { onAddFile } = useContext(SpeechToolbarContext);

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
                type="button"
                className="lv-attachment-button"
                aria-label="Attach file"
                disabled={!onAddFile}
                onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onAddFile?.();
                }}
            >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                </svg>
            </button>
        </div>
    );
}

// Keep the microphone next to the native CopilotKit send button.
function SpeechSendToolbar(
    props: ComponentProps<typeof CopilotChatInput.SendButton>
) {
    const { onTranscription, disabled, active, scope } =
        useContext(SpeechToolbarContext);

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {active && (
                <SpeechToTextButton
                    key={scope}
                    onTranscription={onTranscription}
                    disabled={disabled}
                />
            )}
            <CopilotChatInput.SendButton {...props} />
        </div>
    );
}

const SpeechVisibilityContext = createContext({ active: false, scope: "" });

const AttachmentProgressContext = createContext({
    isProcessing: false,
    progressLabel: "",
});

function AttachmentProgress({ normalRunning = false, attachmentSubmitted = false }: { normalRunning?: boolean; attachmentSubmitted?: boolean }) {
    const { isProcessing, progressLabel } = useContext(AttachmentProgressContext);
    if (isProcessing ? !attachmentSubmitted : !normalRunning) return null;

    return (
        <div className="luvelo-attachment-progress" role="status" aria-live="polite">
            <span className="luvelo-attachment-progress-dot" aria-hidden="true" />
            {isProcessing && <span>{progressLabel || "Analysing attachment..."}</span>}
        </div>
    );
}

// User messages are rendered as plain text by CopilotKit. Use real JSX
// for this one display-only bubble, leaving the agent history untouched.
function FollowUpAnswersBubble({ content }: { content: string }) {
    const [copied, setCopied] = useState(false);
    const entries = content.split(/\r?\n\s*\r?\n(?=\d+[.)]\s)/);

    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: "100%", gap: 8 }}>
            <div style={{ width: "88%", maxWidth: "100%", boxSizing: "border-box", borderRadius: 20, background: "#f2f2f5", padding: "14px 16px", color: "#303749", fontSize: 12, lineHeight: "18px", overflowWrap: "anywhere" }}>
                <b style={{ display: "block", marginBottom: 10 }}>Follow-up Answers</b>
                {entries.map((entry, index) => {
                    const match = entry.match(/^([\s\S]*?)\r?\n[ \t]*Answer[ \t]*:[ \t]*([\s\S]*)$/i);
                    return (
                        <div key={index} style={{ paddingBottom: index === entries.length - 1 ? 0 : 10, marginBottom: index === entries.length - 1 ? 0 : 10, borderBottom: index === entries.length - 1 ? "none" : "1px solid #d9dbe0", whiteSpace: "pre-wrap" }}>
                            {match ? (
                                <>
                                    <b style={{ display: "block", marginBottom: 6 }}>{match[1].trim()}</b>
                                    <div><b>Answer:</b> {match[2].trim()}</div>
                                </>
                            ) : entry}
                        </div>
                    );
                })}
            </div>
            <button type="button" aria-label={copied ? "Copied" : "Copy follow-up answers"} title={copied ? "Copied" : "Copy"}
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText("Follow-up Answers\n\n" + content);
                        setCopied(true);
                    } catch { setCopied(false); }
                }}
                style={{ background: "transparent", border: 0, padding: 4, color: "#777", cursor: "pointer", display: "flex", alignItems: "center" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {copied ? <path d="m5 12 4 4L19 6" /> : <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>}
                </svg>
            </button>
        </div>
    );
}

// Measure initial rendering work for static clinical response components only.
// Do not log message content or clinical data.
function logUIRender(
    id: string,
    phase: string,
    actualDuration: number
): void {
    if (phase !== "mount") return;

    console.log("[Luvelo Performance]", {
        stage: "Static UI Rendering",
        component: id,
        durationMs: Number(actualDuration.toFixed(2)),
        timestamp: new Date().toISOString(),
    });
}

function ChatTranscript({ messages, isRunning, attachmentTurns, localReplies, attachmentDescriptions, submitClinical, requestHypothesis, hiddenRequests }: {
    messages: ChatMessage[];
    isRunning: boolean;
    attachmentTurns: ReadonlySet<string>;
    localReplies: ReadonlySet<string>;
    attachmentDescriptions: ReadonlyMap<string, string>;
    submitClinical: (content: string) => Promise<void>;
    requestHypothesis: (content: string) => Promise<string>;
    hiddenRequests: ReadonlySet<string>;
}) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const followBottom = useRef(true);
    const lastVisibleResponse = useRef<string | undefined>(undefined);
    const [showScrollDown, setShowScrollDown] = useState(false);

    const updateScrollButton = useCallback(() => {
        const element = scrollRef.current;
        if (!element) return;
        const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
        setShowScrollDown(distance > 52);
    }, []);

    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const sync = () => {
            if (followBottom.current) element.scrollTop = element.scrollHeight;
            updateScrollButton();
        };
        sync();
        const observer = new ResizeObserver(sync);
        observer.observe(element);
        const stack = element.firstElementChild;
        if (stack) observer.observe(stack);
        return () => observer.disconnect();
    }, [updateScrollButton]);

    useEffect(() => {
        const element = scrollRef.current;
        if (element && followBottom.current) element.scrollTop = element.scrollHeight;
        updateScrollButton();
    }, [messages, isRunning, updateScrollButton]);

    function scrollToLatest() {
        const element = scrollRef.current;
        if (!element) return;
        followBottom.current = true;
        element.scrollTop = element.scrollHeight;
        updateScrollButton();
    }

    // Keep ordinary messages together so the standard renderer can associate
    // tool calls with tool results. Split only around completed diagnosis cards.
    const rows: Array<
        | { kind: "messages"; key: string; messages: ChatMessage[] }
        | { kind: "diagnosis"; key: string; content: string; originalDescription: string }
        | { kind: "followup"; key: string; content: string; originalDescription: string }
        | { kind: "answers"; key: string; content: string }
        | { kind: "medical"; key: string; content: string }
        | { kind: "a2ui"; key: string; content: string }
    > = [];
    let pending: ChatMessage[] = [];
    const flush = () => {
        if (!pending.length) return;
        rows.push({ kind: "messages", key: pending[0].id, messages: pending });
        pending = [];
    };

    const lastUserIndex = messages.reduce(
        (last, message, index) => message.role === "user" ? index : last,
        -1
    );

    let currentUserId = "";
    let originalDescription = "";
    messages.forEach((message, index) => {
        if (message.role === "user") {
            currentUserId = message.id;
            if (hiddenRequests.has(currentUserId)) return;
            const text = typeof message.content === "string" ? message.content : Array.isArray(message.content) ? message.content.map(part => { const obj = asObject(part); return typeof obj.text === "string" ? obj.text : ""; }).join("\n") : "";
            const improve = text.match(/Original Description:\s*([\s\S]*?)\s*Diseases:/i);
            const refine = text.match(/Refined Diagnosis Request:\s*([\s\S]*?)\s*Refine Diagnosis:\s*true/i);
            originalDescription = improve?.[1]?.trim() || refine?.[1]?.trim() || text.trim();
            if (improve && /Improve Result:\s*true/i.test(text)) {
                pending.push({ ...message, content: "Improve Results" });
                return;
            }
            if (refine) {
                const answers = refine[1].split("Additional Clinical Information:").pop() || "";
                flush();
                rows.push({ kind: "answers", key: message.id, content: answers.trim() });
                return;
            }
        }
        const isLocalReply = localReplies.has(message.id);
        if (hiddenRequests.has(currentUserId) && !isLocalReply) return;
        // The WebSocket supplies the authoritative attachment result. Hide the
        // agent's acknowledgement (and any associated tool transcript) only
        // for attachment turns, even after the WebSocket closes.
        if (attachmentTurns.has(currentUserId) && !isLocalReply &&
            message.role !== "user") {
            return;
        }
        if (message.role !== "assistant" || typeof message.content !== "string") {
            pending.push(message);
            return;
        }

        // Buffer the current reply until the run completes. This prevents even
        // a partially streamed API Name marker from becoming visible.
        if (isRunning && index > lastUserIndex && !isLocalReply) {
            return;
        }

        const parsed = getDisplayResponse(message.content);

        console.log("[A2UI DEBUG]", {
        contentType: typeof message.content,
        detected: Boolean(readA2UI(message.content)),
        isLocalReply,
        isAttachment: attachmentTurns.has(currentUserId),
        apiName: parsed.apiName,
        isDiagnosis: parsed.isDiagnosis
});

        // A2UI is identified by its envelope, not by a single API name.
        // Keep DXGPT control-flag and attachment handling unchanged.
        const a2uiEnvelope = !isLocalReply &&
            !attachmentTurns.has(currentUserId) &&
            !/(?:Improve Result|Refine Diagnosis|Hypothesis):\s*true\b/i.test(originalDescription) &&
            readA2UI(message.content);

        if (a2uiEnvelope) {
            flush();
            rows.push({ kind: "a2ui", key: message.id, content: message.content });
        } else if (!isLocalReply && !attachmentTurns.has(currentUserId) &&
            !/(?:Improve Result|Refine Diagnosis|Hypothesis):\s*true\b/i.test(originalDescription) &&
            isA2UILikeResponse(message.content)) {
            // Malformed A2UI must not leak raw JSON into the doctor's chat.
            // Only display the complete, safely decoded fallback string.
            flush();
            rows.push({
                kind: "messages",
                key: message.id,
                messages: [{ ...message, content: (readMalformedA2UIFallback(message.content) || "Unable to display this response safely. Please try again.") }],
            });
        } else if (parsed.apiName === "medicalquestion" && parsed.cleanContent) {
            flush();
            rows.push({ kind: "medical", key: message.id, content: parsed.cleanContent });
        } else if (parsed.apiName === "followupquestions" && parsed.cleanContent) {
            flush();
            rows.push({ kind: "followup", key: message.id, content: parsed.cleanContent, originalDescription });
        } else if (parsed.isDiagnosis && parsed.cleanContent) {
            flush();
            const json = parseJSON(
                parsed.cleanContent
                    .replace(/^```(?:json)?\s*\n/i, "")
                    .replace(/\n```\s*$/, "")
            );
            const content = typeof json === "string"
                ? parsed.cleanContent
                : formatFinalResult(json);
            const description = parsed.apiName === "attachment"
                ? attachmentDescriptions.get(message.id) || ""
                : originalDescription;
            rows.push({ kind: "diagnosis", key: message.id, content, originalDescription: description });
        } else {
            pending.push({ ...message, content: parsed.cleanContent });
        }
    });
    flush();

    // Track only responses actually rendered in the main transcript.
    // Hidden hypothesis requests and tool acknowledgements do not trigger this.
    let latestResponseId: string | undefined;
    for (const row of rows) {
        if (row.kind === "diagnosis" || row.kind === "medical" || row.kind === "followup" || row.kind === "a2ui") {
            latestResponseId = row.key;
        } else if (row.kind === "messages") {
            for (const message of row.messages) {
                if (message.role === "assistant" && typeof message.content === "string" && message.content.trim()) {
                    latestResponseId = message.id;
                }
            }
        }
    }

    useEffect(() => {
        if (!latestResponseId || latestResponseId === lastVisibleResponse.current) return;
        lastVisibleResponse.current = latestResponseId;
        followBottom.current = true;
        const element = scrollRef.current;
        if (element) element.scrollTop = element.scrollHeight;
        updateScrollButton();
    }, [latestResponseId, updateScrollButton]);

    return (
        <div className="luvelo-transcript-frame">
        <div
            className="luvelo-transcript"
            ref={scrollRef}
            onScroll={() => {
                const element = scrollRef.current;
                if (element) {
                    followBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight <= 24;
                    updateScrollButton();
                }
            }}
            style={{ flex: "1 1 0", minHeight: 0, minWidth: 0, overflowY: "auto", padding: "12px", boxSizing: "border-box" }}
        >
            <div className="luvelo-transcript-stack" style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%", minWidth: 0 }}>
                {rows.map(row => (
                    <div key={row.key} style={{ display: "flow-root", flex: "0 0 auto", width: "100%", minWidth: 0, position: "relative" }}>
                        {row.kind === "diagnosis" ? (
                            <Profiler id="DiagnosisResults" onRender={logUIRender}>
                                <DiagnosisResults content={row.content} originalDescription={row.originalDescription} onSubmitClinical={submitClinical} onHypothesisRequest={requestHypothesis} />
                            </Profiler>
                        ) : row.kind === "a2ui" ? (
                            <A2UIResponse content={row.content} />
                        ) : row.kind === "medical" ? (
                            <Profiler id="MedicalQuestionResults" onRender={logUIRender}>
                                <MedicalQuestionResults content={row.content} />
                            </Profiler>
                        ) : row.kind === "answers" ? (
                            <FollowUpAnswersBubble content={row.content} />
                        ) : row.kind === "followup" ? (
                            <Profiler id="FollowUpQuestions" onRender={logUIRender}>
                                <FollowUpQuestions content={row.content} originalDescription={row.originalDescription} onSubmitClinical={submitClinical} />
                            </Profiler>
                        ) : (
                            <CopilotChatMessageView messages={row.messages} isRunning={false}>
                                {({ messageElements }) => (
                                    <div className="luvelo-native-message-stack" style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%", minWidth: 0 }}>
                                        {messageElements}
                                    </div>
                                )}
                            </CopilotChatMessageView>
                        )}
                    </div>
                ))}
            </div>
        </div>
        {showScrollDown && (
            <div className="luvelo-scroll-latest-row">
            <button type="button" className="luvelo-scroll-latest"
                aria-label="Scroll to latest message" title="Scroll to latest message"
                onClick={scrollToLatest}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14m-6-6 6 6 6-6" />
                </svg>
            </button>
            </div>
        )}
        </div>
    );
}

function LuveloChat({ session }: {
    session: MutableRefObject<AttachmentSession>;
}) {
    const { patient, hasPatientContext } = useClinicalContext();
    const [isOpen, setIsOpen] = useState(false);
    const [isPatientDrawerOpen, setIsPatientDrawerOpen] = useState(false);
    const patientDrawerVisible = hasPatientContext && isPatientDrawerOpen;
    useEffect(() => {
        setIsPatientDrawerOpen(false);
    }, [patient?.patientId, patient?.visitId]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [progressLabel, setProgressLabel] = useState("");
    const welcomeInputRef = useRef<{
        prepareDraft: (text: string) => void;
        openAttachment: () => void;
    } | null>(null);
    const attachmentCountRef = useRef(0);
    const attachmentTurns = useRef(new Set<string>());
    const localReplies = useRef(new Set<string>());
    const attachmentDescriptions = useRef(new Map<string, string>());
    const latestUserId = useRef("");
    const awaitingAttachmentUser = useRef<{ previousId: string } | null>(null);
    const processingRef = useRef(false);
    const submittingRef = useRef(false);
    const timeoutRef = useRef<number | null>(null);
    const { agent } = useAgent({ agentId: AGENT_ID });
    const { copilotkit } = useCopilotKit();
    const submitClinical = useCallback(async (content: string) => {
        if (processingRef.current || submittingRef.current || agent.isRunning) {
            throw new Error("Another request is in progress.");
        }
        submittingRef.current = true;
        try {
            session.current.uuid = crypto.randomUUID();
            agent.addMessage({ id: crypto.randomUUID(), role: "user", content });
            await copilotkit.runAgent({ agent });
        } finally {
            submittingRef.current = false;
        }
    }, [agent, copilotkit, session]);
    const [quickActionRunning, setQuickActionRunning] = useState(false);
    const handleQuickAction = useCallback(async (prompt: string) => {
        if (!hasPatientContext || processingRef.current || submittingRef.current || agent.isRunning) return;
        setQuickActionRunning(true);
        try {
            await submitClinical(prompt);
        } catch {
            console.error("[Luvelo] Quick action failed");
        } finally {
            setQuickActionRunning(false);
        }
    }, [hasPatientContext, agent, submitClinical]);
    const hiddenRequests = useRef(new Set<string>());
    // The hidden request uses the same agent and shared submission lock.
    const requestHypothesis = useCallback(async (content: string): Promise<string> => {
        if (processingRef.current || submittingRef.current || agent.isRunning) {
            throw new Error("Another request is in progress.");
        }
        submittingRef.current = true;
        try {
            session.current.uuid = crypto.randomUUID();
            const requestId = crypto.randomUUID();
            const existingIds = new Set(agent.messages.map(message => message.id));
            hiddenRequests.current.add(requestId);
            agent.addMessage({ id: requestId, role: "user", content });
            await copilotkit.runAgent({ agent });
            const replies = agent.messages.filter(message =>
                !existingIds.has(message.id) && message.role === "assistant"
            );
            const text = replies.map(message => typeof message.content === "string" ? message.content : "")
                .filter(value => value.trim());
            const marked = text.filter(value => getDisplayResponse(value).apiName === "hypothesis");
            const response = marked.length ? marked.map(value => getDisplayResponse(value).cleanContent).join("\n\n") : text[text.length - 1];
            if (!response?.trim()) throw new Error("No hypothesis response received.");
            return getDisplayResponse(response).cleanContent;
        } finally {
            submittingRef.current = false;
        }
    }, [agent, copilotkit, session]);
    const addAssistantMessage = useCallback((content: string) => {
        const id = crypto.randomUUID();
        localReplies.current.add(id);
        if (/^API Name : Attachment/i.test(content)) {
            attachmentDescriptions.current.set(id, session.current.description);
        }
        agent.addMessage({ id, role: "assistant", content });
    }, [agent, session]);
    const clearAnalysisTimeout = useCallback(() => {
        if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
    }, []);
    const resetProcessing = useCallback(() => {
        clearAnalysisTimeout();
        processingRef.current = false;
        setIsProcessing(false);
        setProgressLabel("");
    }, [clearAnalysisTimeout]);
    const closeConnection = useCallback(() => {
        const socket = session.current.socket;
        session.current.socket = null;
        if (socket) {
            socket.onmessage = null;
            socket.onerror = null;
            socket.onclose = null;
            if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
                socket.close();
        }
        resetProcessing();
    }, [session, resetProcessing]);
    const displayFinalResult = useCallback(() => {
        const result = session.current.finalResult;
        if (result == null)
            return;
        session.current.finalResult = null;
        const formatted = formatFinalResult(result);
        // Label the locally generated assistant message for the same renderer.
        addAssistantMessage("API Name : Attachment\n\n" + formatted);
        console.info("[DxGPT] Final response displayed in chat");
        resetProcessing();
    }, [session, addAssistantMessage, resetProcessing]);
    useEffect(() => () => {
        if (timeoutRef.current !== null)
            window.clearTimeout(timeoutRef.current);
        const socket = session.current.socket;
        if (socket) {
            socket.onclose = null;
            socket.onerror = null;
            socket.onmessage = null;
            socket.close();
            session.current.socket = null;
        }
    }, [session]);
    const handleSocketMessage = useCallback(async (event: MessageEvent) => {
        try {
            if (event.currentTarget !== session.current.socket)
                return;
            let rawData = event.data;
            if (rawData instanceof Blob)
                rawData = await rawData.text();
            let message = asObject(parseJSON(rawData));
            if (message.type === "message" && message.data !== undefined)
                message = asObject(parseJSON(message.data));
            const eventType = String(message.type || "").toLowerCase();
            const status = String(message.status || "").toLowerCase();
            const data = asObject(parseJSON(message.data));
            console.info("[DxGPT] Event type:", eventType, "| Status:", status);
            if (eventType === "progress") {
                const step = String(message.step || "Processing");
                const percentage = message.percentage;
                setProgressLabel(typeof percentage === "number" ? `Processing... ${percentage}%` : "Processing medical information...");
                console.info("[DxGPT] Progress:", step, percentage);
                const description = data.description || message.description;
                if (typeof description === "string" && description.trim()) {
                    session.current.description = description.trim();
                    console.info("[DxGPT] Description stored");
                }
                return;
            }
            if ((eventType === "preprocessing" && status === "ready") || eventType === "ready" || status === "ready") {
                const description = data.description || message.description;
                if (typeof description === "string" && description.trim()) {
                    session.current.description = description.trim();
                    console.info("[DxGPT] Preprocessing description stored");
                }
                setProgressLabel("Analysing medical information...");
                return;
            }
            if (eventType === "error" || status === "error" || status === "failed") {
                addAssistantMessage("Attachment analysis failed. Please try again.");
                closeConnection();
                return;
            }
            if (eventType === "result" || eventType === "success" || status === "success") {
                if (eventType === "result" && status && status !== "success") {
                    addAssistantMessage("Attachment analysis could not be completed.");
                    closeConnection();
                    return;
                }
                const finalResult = message.data ?? message.result ?? message.response ?? message.answer;
                if (finalResult == null || finalResult === "") {
                    addAssistantMessage("The analysis completed, but no result was returned.");
                    closeConnection();
                    return;
                }
                session.current.finalResult = parseJSON(finalResult);
                console.info("[DxGPT] Final WebSocket result received");
                clearAnalysisTimeout();
                setProgressLabel("Preparing analysis result...");
                const socket = session.current.socket;
                if (socket && socket.readyState === WebSocket.OPEN)
                    socket.close(1000, "Analysis completed");
                else if (!socket || socket.readyState === WebSocket.CLOSED)
                    displayFinalResult();
                return;
            }
            console.info("[DxGPT] Other WebSocket event:", eventType);
        }
        catch {
            console.error("[DxGPT] Failed to process WebSocket event");
        }
    }, [session, addAssistantMessage, closeConnection, clearAnalysisTimeout, displayFinalResult]);
    const openWebSocket = useCallback(async () => {
        const providerUUID = session.current.uuid;
        if (!providerUUID)
            throw new Error("ProviderUUID is missing");
        session.current.description = "";
        session.current.finalResult = null;
        setProgressLabel("Connecting...");
        console.info("[DxGPT] Starting negotiation");
        const response = await fetch(NEGOTIATE_URL, { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ProviderUUID: providerUUID }), signal: AbortSignal.timeout(30000) });
        if (!response.ok)
            throw new Error("Negotiate API failed: " + response.status);
        const result = await response.json() as NegotiateResponse;
        if (!result.IsSuccess || !result.WsUrl)
            throw new Error("WebSocket negotiation failed");
        console.info("[DxGPT] Negotiation successful");
        const wsUrl = new URL(result.WsUrl);
        if (wsUrl.protocol !== "wss:")
            throw new Error("Insecure WebSocket URL");
        if (result.AccessToken && !wsUrl.searchParams.has("access_token"))
            wsUrl.searchParams.set("access_token", result.AccessToken);
        const socket = new WebSocket(wsUrl.toString());
        session.current.socket = socket;
        socket.onmessage = handleSocketMessage;
        await new Promise<void>((resolve, reject) => {
            const connectionTimeout = window.setTimeout(() => { socket.close(); reject(new Error("WebSocket connection timed out")); }, 20000);
            socket.onopen = () => { window.clearTimeout(connectionTimeout); console.info("[DxGPT] WebSocket connected"); resolve(); };
            socket.onerror = () => { window.clearTimeout(connectionTimeout); reject(new Error("WebSocket connection failed")); };
            socket.onclose = () => { window.clearTimeout(connectionTimeout); reject(new Error("WebSocket closed before connecting")); };
        });
        socket.onerror = () => {
            if (session.current.finalResult != null)
                return;
            addAssistantMessage("The attachment analysis connection encountered an error.");
            closeConnection();
        };
        socket.onclose = event => {
            console.info("[DxGPT] WebSocket closed:", event.code);
            session.current.socket = null;
            if (session.current.finalResult != null) {
                displayFinalResult();
                return;
            }
            if (processingRef.current)
                addAssistantMessage("The connection closed before the final result was received.");
            resetProcessing();
        };
        timeoutRef.current = window.setTimeout(() => { addAssistantMessage("Attachment analysis timed out. Please try again."); closeConnection(); }, 300000);
    }, [session, handleSocketMessage, addAssistantMessage, closeConnection, displayFinalResult, resetProcessing]);
    const CustomChatView = useCallback((props: ChatViewProps) => {
        attachmentCountRef.current = props.attachments?.length ?? 0;
        const messages = props.messages ?? [];
        const lastUser = [...messages].reverse().find(message => message.role === "user");
        if (lastUser) {
            latestUserId.current = lastUser.id;
            const awaiting = awaitingAttachmentUser.current;
            if (awaiting && lastUser.id !== awaiting.previousId) {
                attachmentTurns.current.add(lastUser.id);
                awaitingAttachmentUser.current = null;
            }
        }
        if (messages.length === 0) {
            return <CopilotChatView {...props} />;
        }
        return (
            <CopilotChatView {...props}>
                {({ input, suggestionView }) => (
                    <div
                        onDragOver={props.onDragOver}
                        onDragLeave={props.onDragLeave}
                        onDrop={props.onDrop}
                        style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, width: "100%" }}
                    >
                        <ChatTranscript
                            messages={messages}
                            isRunning={Boolean(props.isRunning)}
                            attachmentTurns={attachmentTurns.current}
                            localReplies={localReplies.current}
                            attachmentDescriptions={attachmentDescriptions.current}
                            submitClinical={submitClinical}
                            requestHypothesis={requestHypothesis}
                            hiddenRequests={hiddenRequests.current}
                        />
                        <div style={{ flexShrink: 0 }}>
                            {suggestionView}
                            <AttachmentProgress
                                attachmentSubmitted={Boolean(lastUser && attachmentTurns.current.has(lastUser.id)) && !props.attachments?.length}
                                normalRunning={Boolean(props.isRunning) && !(lastUser && (attachmentTurns.current.has(lastUser.id) || hiddenRequests.current.has(lastUser.id)))}
                            />
                            {props.attachments && props.attachments.length > 0 && (
                                <CopilotChatAttachmentQueue
                                    attachments={props.attachments}
                                    onRemoveAttachment={(id) => props.onRemoveAttachment?.(id)}
                                />
                            )}
                            {input}
                        </div>
                    </div>
                )}
            </CopilotChatView>
        );
    }, [submitClinical, requestHypothesis]);
    const CustomChatInput = useCallback((props: ChatInputProps) => {
        const { active, scope } = useContext(SpeechVisibilityContext);
        const [localDraft, setLocalDraft] = useState("");
        const controlled = typeof props.value === "string" && typeof props.onChange === "function";
        const draft = controlled ? props.value! : localDraft;
        const draftRef = useRef(draft);
        draftRef.current = draft;
        const changeRef = useRef<(value: string) => void>(() => {});
        changeRef.current = (value) => {
            draftRef.current = value;
            if (!controlled) setLocalDraft(value);
            props.onChange?.(value);
        };
        // Expose the existing composer controls to the welcome cards.
        const addFileRef = useRef(props.onAddFile);
        addFileRef.current = props.onAddFile;
        useEffect(() => {
            const controls = {
                prepareDraft: (text: string) => {
                    if (!processingRef.current && !submittingRef.current) {
                        const previous = draftRef.current.trim();
                        changeRef.current(previous ? previous + "\n" + text : text);
                    }
                },
                openAttachment: () => {
                    if (!processingRef.current && !submittingRef.current) {
                        addFileRef.current?.();
                    }
                }
            };
            welcomeInputRef.current = controls;
            return () => {
                if (welcomeInputRef.current === controls) {
                    welcomeInputRef.current = null;
                }
            };
        }, []);
        const handleTranscription = useCallback((text: string) => {
            const value = text.trim();
            if (!value) return;
            const previous = draftRef.current;
            changeRef.current(previous.trim() ? previous.trimEnd() + " " + value : value);
        }, []);
        const handleSubmit: NonNullable<ChatInputProps["onSubmitMessage"]> = async (...args) => {
            if (processingRef.current || submittingRef.current)
                return;
            const hasAttachment = attachmentCountRef.current > 0;
            // Performance phase 1: measure manual text request preparation only.
            if (!hasAttachment) {
                startFrontendTimer();
            }
            submittingRef.current = true;
            session.current.uuid = crypto.randomUUID();
            awaitingAttachmentUser.current = null;
            console.info("[DxGPT] ProviderUUID:", session.current.uuid);
            console.info("[DxGPT] Attachment count:", attachmentCountRef.current);
            console.info("[DxGPT] Attachment present:", hasAttachment);
            try {
                if (!hasAttachment) {
                    await props.onSubmitMessage?.(...args);
                    return;
                }
                processingRef.current = true;
                setIsProcessing(true);
                setProgressLabel("Connecting...");
                await openWebSocket();
                setProgressLabel("Analysing attachment...");
                console.info("[DxGPT] Sending attachment to AgentFlow");
                awaitingAttachmentUser.current = { previousId: latestUserId.current };
                await props.onSubmitMessage?.(...args);
            }
            catch (error) {
                console.error("[DxGPT] Request failed:", error instanceof Error ? error.name : "Unknown error");
                closeConnection();
                addAssistantMessage(hasAttachment ? "Unable to establish the attachment analysis connection." : "Unable to send your message.");
            }
            finally {
                // Clear any unfinished preparation timer if submission ends early.
                if (!hasAttachment) {
                    cancelFrontendTimer();
                }
                submittingRef.current = false;
            }
        };
        return (
            <SpeechToolbarContext.Provider value={{
                onAddFile: props.onAddFile ? () => {
                    if (!processingRef.current) props.onAddFile?.();
                } : undefined,
                onTranscription: handleTranscription,
                disabled: Boolean(props.isRunning) || processingRef.current || submittingRef.current,
                active,
                scope
            }}>
                <CopilotChatInput
                    {...props}
                    value={draft}
                    onChange={(value) => changeRef.current(value)}
                    onSubmitMessage={async (...args) => {
                        if (processingRef.current || submittingRef.current) return;
                        if (!controlled) changeRef.current("");
                        await handleSubmit(...args);
                    }}
                    addMenuButton={SpeechToolbar}
                    sendButton={SpeechSendToolbar}
                />
            </SpeechToolbarContext.Provider>
        );
    }, [session, openWebSocket, closeConnection, addAssistantMessage]);

    return (
        <div className="luvelo-widget">
            {!isOpen && (
                <button type="button" className="luvelo-launcher" onClick={() => setIsOpen(true)} aria-label="Open Luvelo AI">
                    L
                </button>
            )}
            <div className={`luvelo-panel ${isOpen ? "luvelo-open" : "luvelo-closed"}`} aria-hidden={!isOpen}>
                <header className="luvelo-header">
                    <div className="luvelo-avatar">
                        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M6 3v2M10 3v2" />
                            <path d="M4 5h8v4a4 4 0 0 1-8 0V5Z" />
                            <path d="M8 13v3a5 5 0 0 0 10 0v-3" />
                            <circle cx="18" cy="10" r="3" />
                        </svg>
                    </div>
                    <div className="luvelo-brand">
                        <div className="luvelo-title">Luvelo AI</div>
                        <div className="luvelo-subtitle">
                            <span className="luvelo-status" aria-hidden="true" />
                            Clinical Assistant
                        </div>
                    </div>
                    {hasPatientContext && patient && (
                        <button type="button" className="lv-patient-header-profile"
                            aria-label="View patient profile" aria-expanded={patientDrawerVisible}
                            aria-controls="lv-patient-drawer"
                            onClick={() => setIsPatientDrawerOpen(value => !value)}>
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <rect x="3" y="4" width="18" height="16" rx="3" />
                                <circle cx="9" cy="10" r="2" />
                                <path d="M5.5 16a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3" />
                            </svg>
                        <span className="lv-patient-header-text">
                                <span className="lv-patient-header-name" title={patient.displayName}>{patient.displayName}</span>
                                <span className="lv-patient-header-id" title={patient.healthId}>{patient.healthId || "Health ID unavailable"}</span>
                            </span>
                        </button>
                    )}
                    <button type="button" className="luvelo-collapse" onClick={() => setIsOpen(false)} aria-label="Minimize chatbot">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m6 9 6 6 6-6" />
                        </svg>
                    </button>
                </header>
                {patientDrawerVisible && patient && (
                    <PatientContextCard patient={patient} onClose={() => setIsPatientDrawerOpen(false)} />
                )}
                <main className="luvelo-chat-body" style={patientDrawerVisible ? { display: "none" } : undefined}>
                    <AttachmentProgressContext.Provider value={{ isProcessing, progressLabel }}>
                    <SpeechVisibilityContext.Provider value={{
                        active: isOpen && !patientDrawerVisible,
                        scope: `${patient?.patientId || ""}:${patient?.visitId || ""}`
                    }}>
                    <CopilotChat
                        agentId={AGENT_ID}
                        chatView={CustomChatView}
                        input={CustomChatInput}
                        attachments={{
                            enabled: true,
                            accept: ".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt",
                            maxSize: 20 * 1024 * 1024,
                            maxConcurrentUploads: 1,
                            onUpload: async (file) => {
                                console.info("[DxGPT] Attachment detected");
                                console.info("[DxGPT] MIME type:", file.type);
                                console.info("[DxGPT] File size:", file.size);
                                const base64 = await fileToBase64(file);
                                return {
                                    type: "data",
                                    value: base64,
                                    mimeType: file.type || "application/octet-stream",
                                };
                            },
                            onUploadFailed: () => {
                                console.error("[DxGPT] Attachment upload failed");
                            },
                        }}
                        labels={{ chatInputPlaceholder: "Ask Luvelo AI anything..." }}
                        welcomeScreen={({ input, suggestionView }) => (
                            <WelcomeScreen
                                hasPatientContext={hasPatientContext}
                                disabled={isProcessing || quickActionRunning || agent.isRunning}
                                onMedicalHistory={() => {
                                    if (!hasPatientContext) return;
                                    if (attachmentCountRef.current > 0) {
                                        welcomeInputRef.current?.prepareDraft("Summarize the current patient's available medical history using only documented records.");
                                        return;
                                    }
                                    void handleQuickAction(
                                        "Summarize the current patient's available medical history. Use only available patient records. Do not invent missing information. If medical history is unavailable, say so."
                                    );
                                }}
                                onVisitSummary={() => {
                                    if (attachmentCountRef.current > 0) {
                                        welcomeInputRef.current?.prepareDraft("Summarize the most recent visit for the current patient using available records. Do not invent missing information.");
                                        return;
                                    }
                                    void handleQuickAction("Summarize the most recent visit for the current patient using available records. Do not invent missing information.");
                                }}
                                onDocumentAnalysis={() => {
                                    welcomeInputRef.current?.openAttachment();
                                }}
                            >
                                {suggestionView}
                                {input}
                            </WelcomeScreen>
                        )}
                    />
                    </SpeechVisibilityContext.Provider>
                    </AttachmentProgressContext.Provider>
                </main>
            </div>
        </div>
    );
}

interface AppProps {
    patientHealthId?: string;
}

export default function App({ patientHealthId = "" }: AppProps) {
    const screenPatientHealthId = patientHealthId.trim();
    const session = useRef<AttachmentSession>({ uuid: "", description: "", socket: null, finalResult: null });
    const normalizeMessages: MessageFilter = messages => {
        let lastUserIndex = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === "user") {
                lastUserIndex = i;
                break;
            }
        }
        const normalizedMessages = messages.map((message, index) => {
            if (message.role !== "user")
                return message;
            const content = Array.isArray(message.content) ? "[ATTACHMENT_JSON]" + JSON.stringify(message.content) : message.content ?? "";
            if (index === lastUserIndex) {
                // Preserve the existing clinical and attachment request formats.
                const isClinicalRequest = Array.isArray(message.content)
                    || content.startsWith("[ATTACHMENT_JSON]")
                    || /(?:Improve Result|Refine Diagnosis|Hypothesis):\s*true\b/i.test(content);
                // Supply the existing patient identifier as before. For ordinary
                // requests, also supply the current patient's loaded Medical History.
                // Do not alter attachment, diagnosis refinement, or hypothesis turns.
                let context = screenPatientHealthId && !isClinicalRequest
                    ? "[SCREEN_PATIENT_CONTEXT]" + JSON.stringify({ PatientHealthId: screenPatientHealthId }) + "[/SCREEN_PATIENT_CONTEXT]\n\n"
                    : "";

                if (screenPatientHealthId && !isClinicalRequest) {
                    type ClinicalWindow = Window & {
                        LuveloClinicalContext?: {
                            application?: string;
                            screen?: string;
                            data?: Record<string, unknown>;
                        };
                    };
                    const clinicalContext = (window as ClinicalWindow).LuveloClinicalContext;
                    const datasets = clinicalContext?.data;
                    const patientDetails = datasets?.patientDetails;
                    const medicalHistoryRecords = datasets?.medicalHistory;
                    const patientRecord = Array.isArray(patientDetails)
                        ? asObject(asObject(patientDetails[0]).LocalPatient)
                        : {};
                    const historyRecord = Array.isArray(medicalHistoryRecords)
                        ? asObject(asObject(medicalHistoryRecords[0]).LocalMedicalHistory)
                        : {};
                    const normalizedHealthId = String(patientRecord.HealthID ?? "").trim().toUpperCase();
                    const selectedHealthId = screenPatientHealthId.trim().toUpperCase();
                    const patientId = patientRecord.Id;
                    const historyPatientId = historyRecord.PatientId;
                    const samePatient = clinicalContext?.application === "OPD"
                        && normalizedHealthId !== ""
                        && normalizedHealthId === selectedHealthId
                        && typeof patientId === "number"
                        && typeof historyPatientId === "number"
                        && patientId === historyPatientId;

                    if (samePatient && Object.keys(historyRecord).length > 0) {
                        const conditionFields = [
                            "Diabetes", "Hypertension", "TB", "HeartDisease",
                            "HeartAttack", "Cancer", "ChronicKidney", "Asthma",
                            "Stroke", "Seizures", "EyeHeadInjury", "Obesity",
                            "OtherRespiratory"
                        ];
                        const conditions: Record<string, string> = {};
                        for (const field of conditionFields) {
                            const value = historyRecord[field];
                            conditions[field] = value === 1 ? "Yes" : value === 2 ? "No" : "Unknown";
                        }
                        context += "[AVAILABLE_CLINICAL_CONTEXT]" + JSON.stringify({
                            source: "OutSystemsAggregate",
                            patientHealthId: screenPatientHealthId,
                            availableDatasets: {
                                medicalHistory: {
                                    status: "loaded",
                                    conditions
                                }
                            }
                        }) + "[/AVAILABLE_CLINICAL_CONTEXT]\n\n";
                    }
                }
                const provider = session.current.uuid
                    ? "[PROVIDER_UUID]" + session.current.uuid
                    : "";
                return { ...message, content: provider + context + content };
            }
            return { ...message, content };
        });

        // All messages and context are prepared; HTTP dispatch happens later.
        if (lastUserIndex !== -1) {
            stopFrontendTimer();
        }
        return normalizedMessages;
    };
    return (
        <CopilotKitProvider
            publicApiKey={
                import.meta.env.VITE_COPILOTKIT_PUBLIC_API_KEY
            }
            agentId={AGENT_ID}
            messageFilter={normalizeMessages}

            a2ui={{
                catalog: luveloCatalog,
                includeSchema: true
            }}
        >
            <ClinicalContext />

            <LuveloChat session={session} />

        </CopilotKitProvider>
    );
}
