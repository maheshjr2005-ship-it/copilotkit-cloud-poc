import { useAgentContext } from "@copilotkit/react-core/v2";


// Temporary application context for testing

const clinicalContext = {
    application: "OPD",
    screen: "PatientDetails",
    screenTitle: "Patient Details",
    activeTab: "Laboratory",
};


// Register context with CopilotKit

export default function ClinicalContext() {

    useAgentContext({
        description: "Current clinical application context",
        value: clinicalContext,
    });

    return null;
}