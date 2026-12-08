import { createRoot, type Root } from "react-dom/client";
import App from "./App";

const roots = new Map<string, Root>();


// Mount CopilotKit

export function mount(
    containerId: string,
    patientHealthId: string = ""
) {
    const container = document.getElementById(containerId);

    if (!container) {
        console.error(
            "CopilotKit container not found:",
            containerId
        );

        return;
    }

    // Normalize PatientHealthId

    const normalizedPatientHealthId = patientHealthId.trim();


    // Update an existing React application

    const existingRoot = roots.get(containerId);

    if (existingRoot) {

        existingRoot.render(
            <App
                key={normalizedPatientHealthId}
                patientHealthId={normalizedPatientHealthId}
            />
        );

        return;
    }


    // Create a new React application

    const root = createRoot(container);

    roots.set(containerId, root);

    root.render(
        <App
            key={normalizedPatientHealthId}
            patientHealthId={normalizedPatientHealthId}
        />
    );
}


// Unmount CopilotKit

export function unmount(containerId: string) {

    const root = roots.get(containerId);

    if (root) {

        root.unmount();

        roots.delete(containerId);
    }
}