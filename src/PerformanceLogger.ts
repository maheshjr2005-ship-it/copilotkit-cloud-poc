// Phase 1: frontend message preparation for one manual text request at a time.
// No clinical data or message content is logged.
let frontendStart: number | null = null;

export function startFrontendTimer(): void {
    frontendStart = performance.now();

    console.log("[Luvelo Performance]", {
        stage: "Frontend Started",
        timestamp: new Date().toISOString(),
    });
}

export function stopFrontendTimer(): void {
    if (frontendStart === null) {
        return;
    }

    const durationMs = Number((performance.now() - frontendStart).toFixed(2));
    frontendStart = null;

    console.log("[Luvelo Performance]", {
        stage: "Frontend Preparation Completed",
        timestamp: new Date().toISOString(),
        durationMs,
    });
}

export function cancelFrontendTimer(): void {
    if (frontendStart === null) {
        return;
    }

    frontendStart = null;
    console.warn("[Luvelo Performance]", {
        stage: "Frontend Preparation Not Measured",
        timestamp: new Date().toISOString(),
    });
}
