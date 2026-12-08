import type { ReactNode } from "react";
import "./WelcomeScreen.css";

interface WelcomeScreenProps {
    hasPatientContext: boolean;
    onMedicalHistory: () => void;
    onVisitSummary: () => void;
    onDocumentAnalysis: () => void;
    disabled?: boolean;
    children?: ReactNode;
}

function ActivityIcon({ type }: { type: "history" | "visit" | "clinical" | "document" }) {
    return (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true">
            {type === "history" && <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>}
            {type === "visit" && <><rect x="5" y="4" width="14" height="17" rx="2" /><rect x="9" y="2" width="6" height="4" rx="1" /><path d="M9 11h6M9 15h6" /></>}
            {type === "clinical" && <><path d="M6 3v2M10 3v2M4 5h8v4a4 4 0 0 1-8 0V5ZM8 13v3a5 5 0 0 0 10 0v-3" /><circle cx="18" cy="10" r="3" /></>}
            {type === "document" && <><path d="M13 3H5v18h14V9ZM13 3v6h6" /><circle cx="11" cy="14" r="3" /><path d="m13 16 3 3" /></>}
        </svg>
    );
}

function ActivityCard({ title, description, icon, onClick, disabled }: {
    title: string;
    description: string;
    icon: ReactNode;
    onClick: () => void;
    disabled?: boolean;
}) {
    return (
        <button type="button" className="lv-welcome-card" onClick={onClick} disabled={disabled}>
            <div className="lv-welcome-card-icon">{icon}</div>
            <div className="lv-welcome-card-content">
                <span className="lv-welcome-card-title">{title}</span>
                <span className="lv-welcome-card-description">{description}</span>
            </div>
        </button>
    );
}

export default function WelcomeScreen({
    hasPatientContext,
    onMedicalHistory,
    onVisitSummary,
    onDocumentAnalysis,
    disabled = false,
    children
}: WelcomeScreenProps) {
    return (
        <div className="lv-welcome-dashboard">
            {/* Welcome introduction */}
            <div className="lv-welcome-intro">
                <div className="lv-welcome-orb">
                    <div className="lv-welcome-orb-icon"><ActivityIcon type="clinical" /></div>
                </div>
                <h2>Hello! I'm Luvelo AI.</h2>
                <p>How can I help you today?</p>
            </div>

            <div className="lv-welcome-activities">
                {/* Patient-specific activities */}
                {hasPatientContext && (
                    <section className="lv-welcome-section">
                        <div className="lv-welcome-section-title">CURRENT PATIENT</div>
                        <div className="lv-welcome-grid">
                                <ActivityCard title="Medical History"
                                    description="Review past conditions and clinical history."
                                    icon={<ActivityIcon type="history" />}
                                    onClick={onMedicalHistory} disabled={disabled} />
                            <ActivityCard title="Summarize Recent Visit" description="Review the most recent encounter."
                                icon={<ActivityIcon type="visit" />} onClick={onVisitSummary} disabled={disabled} />
                        </div>
                    </section>
                )}

                {/* Only Document Analysis remains among the DxGPT shortcuts */}
                <section className="lv-welcome-section">
                    <div className="lv-welcome-section-title">CLINICAL ASSISTANCE</div>
                    <button type="button" className="lv-welcome-document" onClick={onDocumentAnalysis} disabled={disabled}>
                        <div className="lv-welcome-card-icon"><ActivityIcon type="document" /></div>
                        <div className="lv-welcome-card-content">
                            <span className="lv-welcome-card-title">Document Analysis</span>
                            <span className="lv-welcome-card-description">Upload a clinical document for analysis.</span>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                            className="lv-welcome-chevron" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                    </button>
                </section>
            </div>

            {/* Existing CopilotKit composer */}
            <div className="lv-welcome-bottom">
                <div className="lv-welcome-divider"><span /><small>or</small><span /></div>
                {children}
            </div>
        </div>
    );
}
