import type { PatientDisplayContext } from "../ClinicalContext.types";
import "./PatientContextCard.css";

interface Props {
    patient: PatientDisplayContext;
    onClose: () => void;
}

function getAge(birthdate: string): string {
    if (!birthdate) return "";
    const birth = new Date(birthdate);
    const now = new Date();
    if (Number.isNaN(birth.getTime()) || birth > now || birth.getFullYear() < 1900) return "";
    let age = now.getFullYear() - birth.getFullYear();
    if (now.getMonth() < birth.getMonth() ||
        (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
    return `${age} years`;
}

export default function PatientContextCard({ patient, onClose }: Props) {
    const initials = patient.displayName.trim().split(/\s+/).slice(0, 2)
        .map(word => word[0]?.toUpperCase()).join("");
    const age = getAge(patient.birthdate);
    const rows = [
        { label: "Patient Health ID", value: patient.healthId, path: "M4 7h16v12H4zM8 7V4h8v3M8 12h3M8 15h3M15 12h2M15 15h2" },
        { label: "Phone number", value: patient.phoneNumber, path: "M5 3h4l2 5-3 2a14 14 0 0 0 6 6l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 2-2z" },
        { label: "Visit ID", value: patient.visitId, path: "M4 6h16v15H4zM8 3v6M16 3v6M4 11h16" },
        { label: "Application", value: patient.application, path: "M4 21V5h16v16M9 21v-5h6v5M9 9h6M12 6v6" },
        { label: "Current screen", value: patient.screenTitle, path: "M3 4h18v13H3zM12 17v4M8 21h8" }
    ];
    return (
        <section className="lv-patient-drawer" id="lv-patient-drawer" aria-label="Patient profile">
            <div className="lv-patient-drawer-heading">
                <h3>Patient profile</h3>
                <button type="button" onClick={onClose} aria-label="Close patient profile">×</button>
            </div>
            <div className="lv-patient-profile">
                <div className="lv-patient-initials">{initials}</div>
                <div>
                    <h2>{patient.displayName}</h2>
                    <p>{[age, patient.application].filter(Boolean).join(" · ")}</p>
                </div>
            </div>
            <div className="lv-patient-fields">
                {rows.map(row => (
                    <div className="lv-patient-field" key={row.label}>
                        <span className="lv-patient-field-icon">
                            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={row.path}/></svg>
                        </span>
                        <div><span>{row.label}</span><strong>{row.value || "Not available"}</strong></div>
                    </div>
                ))}
            </div>
            <button className="lv-patient-return" type="button" onClick={onClose}>Return to chat</button>
        </section>
    );
}
