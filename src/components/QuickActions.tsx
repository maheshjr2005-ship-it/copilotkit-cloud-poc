import type {
    ClinicalApplicationContext
} from "../ClinicalContext.types";

import "./QuickActions.css";


interface QuickActionsProps {

    context: ClinicalApplicationContext;

    hasPatientContext: boolean;

    disabled?: boolean;

    onAction: (prompt: string) => void;

}


interface QuickAction {

    label: string;

    dataKey: string;

    prompt: string;

}


const QUICK_ACTIONS: QuickAction[] = [

    {
        label: "Patient Details",
        dataKey: "patientDetails",
        prompt: "Show the current patient's available details."
    },

    {
        label: "Summarize Recent Visit",
        dataKey: "visitDetails",
        prompt: "Summarize the current patient visit using the available context."
    },

    {
        label: "Outpatient Details",
        dataKey: "outpatientTiles",
        prompt: "Summarize the available outpatient details."
    },

    {
        label: "Vitals",
        dataKey: "vitals",
        prompt: "Review the current patient's available vital signs."
    },

    {
        label: "Lab Results",
        dataKey: "labResults",
        prompt: "Show the current patient's available laboratory results."
    },

    {
        label: "Medications",
        dataKey: "medications",
        prompt: "Summarize the patient's available medication information."
    },

    {
        label: "Medical History",
        dataKey: "medicalHistory",
        prompt: "Summarize the patient's available medical history."
    },

    {
        label: "Allergies",
        dataKey: "allergies",
        prompt: "Show the patient's recorded allergies."
    }

];


function hasAvailableData(value: unknown): boolean {

    if (Array.isArray(value)) {

        return value.length > 0;

    }

    if (value && typeof value === "object") {

        return Object.keys(value).length > 0;

    }

    return false;

}


export default function QuickActions({

    context,

    hasPatientContext,

    disabled = false,

    onAction

}: QuickActionsProps) {


    // Hide all tags when patient context is unavailable

    if (!hasPatientContext) {

        return null;

    }


    // Display only actions with available datasets

    const availableActions = QUICK_ACTIONS.filter(

        action => hasAvailableData(
            context.data?.[action.dataKey]
        )

    );


    if (availableActions.length === 0) {

        return null;

    }


    return (

        <div className="lv-quick-actions">

            {availableActions.map(action => (

                <button

                    key={action.dataKey}

                    type="button"

                    className="lv-quick-action-tag"

                    disabled={disabled}

                    onClick={() => onAction(action.prompt)}

                >

                    {action.label}

                </button>

            ))}

        </div>

    );

}