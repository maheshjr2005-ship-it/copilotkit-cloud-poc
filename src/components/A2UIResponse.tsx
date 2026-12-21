
import {
    Component,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";

import {
    A2UIProvider,
    A2UIRenderer,
    useA2UIActions,
    useA2UIError,
} from "@copilotkit/a2ui-renderer";

import {
    luveloCatalog,
    CATALOG_ID,
} from "../a2ui/catalog";

import { clinicalDefinitions } from "../a2ui/definitions";

import "./A2UIResponse.css";

type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
        ? (value as Obj)
        : {};

const exact = (value: Obj, keys: string[]) =>
    Object.keys(value).length === keys.length &&
    keys.every((key) =>
        Object.prototype.hasOwnProperty.call(value, key)
    );

const id = (value: unknown): value is string =>
    typeof value === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(value);

/* =========================================
   EXTRACT A2UI JSON
========================================= */

export function readA2UI(content: unknown): Obj | null {
    if (
        typeof content !== "string" ||
        !content.trim() ||
        content.length > 200000
    ) {
        return null;
    }

    const candidates: Obj[] = [];

    let start = -1;
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = 0; i < content.length; i++) {
        const char = content[i];

        if (start === -1) {
            if (char === "{") {
                start = i;
                depth = 1;
                inString = false;
                escaped = false;
            }

            continue;
        }

        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (char === "\\") {
                escaped = true;
            } else if (char === '"') {
                inString = false;
            }

            continue;
        }

        if (char === '"') {
            inString = true;
            continue;
        }

        if (char === "{") {
            depth++;
        } else if (char === "}") {
            depth--;
        }

        if (depth === 0) {
            const jsonText = content.slice(start, i + 1);

            start = -1;

            try {
                const parsed = obj(JSON.parse(jsonText));

                // Detect an A2UI envelope by its contract, not by API names.
                // The strict validator below still checks operations and nodes.
                const hasAPIName =
                    typeof parsed.api_name === "string" &&
                    parsed.api_name.trim().length > 0;
                const hasFallback =
                    typeof parsed.text_fallback === "string";
                const hasOperations =
                    Object.prototype.hasOwnProperty.call(
                        parsed,
                        "a2ui_operations"
                    );

                if (
                    hasAPIName &&
                    hasFallback &&
                    hasOperations
                ) {
                    candidates.push(parsed);
                }
            } catch {
                // Ignore invalid or unrelated JSON.
            }
        }
    }

    if (candidates.length !== 1) {
        return null;
    }

    return candidates[0];
}

/* =========================================
   SAFE FALLBACK FOR MALFORMED A2UI JSON
   Extract only a complete JSON-encoded text_fallback string.
   Never reconstruct clinical information from broken operations.
========================================= */

/** Detect A2UI-like envelopes even when the JSON is broken. */
export function isA2UILikeResponse(content: unknown): boolean {
    if (typeof content !== "string") return false;
    return /["'](?:a2ui_operations|text_fallback)["']\s*:/.test(content) &&
        /["'](?:api_name|a2ui_operations|text_fallback)["']\s*:/.test(content);
}

export function readMalformedA2UIFallback(content: unknown): string | null {
    if (typeof content !== "string" || !content.trim() || content.length > 200000) {
        return null;
    }

    // Valid envelopes are handled by the normal A2UI renderer.
    if (readA2UI(content)) return null;

    // Require the recognizable A2UI envelope, not arbitrary JSON or DXGPT.
    if (!isA2UILikeResponse(content)) return null;
    if (!/"text_fallback"\s*:/.test(content)) {
        return "Unable to display this response safely. Please try again.";
    }

    const key = /"text_fallback"\s*:/g;
    const match = key.exec(content);
    if (!match) return "Unable to display this response safely. Please try again.";

    let i = match.index + match[0].length;
    while (i < content.length && /\s/.test(content[i])) i++;
    if (content[i] !== '"') return "Unable to display this response safely. Please try again.";

    const start = i;
    i++;
    let escaped = false;
    for (; i < content.length; i++) {
        const char = content[i];
        if (escaped) {
            escaped = false;
        } else if (char === "\\") {
            escaped = true;
        } else if (char === '"') {
            try {
                const value: unknown = JSON.parse(content.slice(start, i + 1));
                if (typeof value !== "string" || !value.trim()) return "Unable to display this response safely. Please try again.";
                return value.replace(/\n?API Name:[^\n]*\s*$/i, "").trim();
            } catch {
                return "Unable to display this response safely. Please try again.";
            }
        }
    }
    return "Unable to display this response safely. Please try again.";
}

/* =========================================
   VALIDATE CUSTOM COMPONENTS
========================================= */

function validateCustomComponent(node: Obj): void {
    const component = node.component;

    if (
        typeof component !== "string" ||
        !Object.prototype.hasOwnProperty.call(
            clinicalDefinitions,
            component
        )
    ) {
        throw new Error("Unsupported component");
    }

    const definition =
        clinicalDefinitions[
            component as keyof typeof clinicalDefinitions
        ];

    const props = Object.fromEntries(
        Object.entries(node).filter(
            ([key]) =>
                key !== "id" &&
                key !== "component"
        )
    );

    const result = definition.props
        .strict()
        .safeParse(props);

    if (!result.success) {
        throw new Error(
            `Invalid properties for ${component}`
        );
    }

    if (component === "DataTable") {
        const columns = props.columns;
        const rows = props.rows;

        if (
            !Array.isArray(columns) ||
            !Array.isArray(rows) ||
            !rows.every(
                (row) =>
                    Array.isArray(row) &&
                    row.length === columns.length
            )
        ) {
            throw new Error("Invalid table structure");
        }
    }
}

/* =========================================
   VALIDATE A2UI ENVELOPE
========================================= */

function validate(data: Obj) {
    const operations = data.a2ui_operations;

    if (
        !exact(data, [
            "api_name",
            "text_fallback",
            "a2ui_operations",
        ]) ||
        !Array.isArray(operations) ||
        operations.length !== 2
    ) {
        throw new Error("Invalid A2UI envelope");
    }

    // Normalize only recognized v0.9 operation shapes.
    // Missing versions default to the catalog's supported version;
    // explicitly supplied versions must still pass validation below.
    const rawFirst = obj(operations[0]);
    const rawSecond = obj(operations[1]);

    function normalizeOperation(
        raw: Obj,
        name: "createSurface" | "updateComponents",
        fields: string[]
    ): Obj {
        const hasVersion = Object.prototype.hasOwnProperty.call(raw, "version");
        const version = hasVersion ? raw.version : "v0.9";
        const versionKeys = hasVersion ? ["version"] : [];

        if (exact(raw, [...versionKeys, name])) {
            return hasVersion ? raw : { ...raw, version };
        }

        if (
            exact(raw, ["operation", ...versionKeys, ...fields]) &&
            raw.operation === name
        ) {
            return {
                version,
                [name]: Object.fromEntries(fields.map(field => [field, raw[field]])),
            };
        }

        // Unknown shapes remain unchanged and are rejected below.
        return raw;
    }

    const first = normalizeOperation(rawFirst, "createSurface", ["surfaceId", "catalogId"]);
    const second = normalizeOperation(rawSecond, "updateComponents", ["surfaceId", "components"]);

    const create = obj(first.createSurface);
    const update = obj(second.updateComponents);

    if (!exact(first, ["version", "createSurface"])) {
        console.warn("[A2UI SURFACE DEBUG]", {
            firstOperationKeys: Object.keys(rawFirst),
            secondOperationKeys: Object.keys(rawSecond),
            hasVersion: "version" in rawFirst,
            hasCreateSurface: "createSurface" in rawFirst,
            // Compare names without logging arbitrary agent-generated values.
            operationMatches: rawFirst.operation === "createSurface",
        });
        throw new Error("Invalid createSurface structure");
    }

    if (!exact(second, ["version", "updateComponents"])) {
        throw new Error("Invalid updateComponents structure");
    }

    if (first.version !== "v0.9" || second.version !== "v0.9") {
        throw new Error("Invalid A2UI version");
    }

    if (!exact(create, ["surfaceId", "catalogId"])) {
        throw new Error("Invalid createSurface properties");
    }

    if (!exact(update, ["surfaceId", "components"])) {
        throw new Error("Invalid updateComponents properties");
    }

    if (!id(create.surfaceId)) {
        throw new Error("Invalid surface ID");
    }

    if (create.catalogId !== CATALOG_ID) {
        throw new Error("Catalog ID mismatch");
    }

    if (update.surfaceId !== create.surfaceId) {
        throw new Error("Surface IDs do not match");
    }

    if (first !== rawFirst || second !== rawSecond) {
        console.info("[Luvelo A2UI] Operation format/version normalized.");
    }

    const nodes = update.components;

    if (
        !Array.isArray(nodes) ||
        nodes.length === 0 ||
        nodes.length > 50
    ) {
        throw new Error("Invalid component collection");
    }

    const edges = new Map<string, string[]>();
    const normalizedNodes: Obj[] = [];

    /* =====================================
       VALIDATE INDIVIDUAL COMPONENTS
    ===================================== */

    for (const value of nodes) {
        const node = obj(value);

        if (!id(node.id)) {
            throw new Error("Invalid component ID");
        }

        if (edges.has(node.id)) {
            throw new Error("Duplicate component ID");
        }

        let children: string[] = [];
        let normalizedNode: Obj = { ...node };

        switch (node.component) {
            case "Card": {
                if (
                    !exact(node, [
                        "id",
                        "component",
                        "child",
                    ]) ||
                    !id(node.child)
                ) {
                    throw new Error("Invalid Card");
                }

                children = [node.child];

                break;
            }

            case "Column":
            case "Row": {
                if (
                    !exact(node, [
                        "id",
                        "component",
                        "children",
                    ]) ||
                    !Array.isArray(node.children) ||
                    !node.children.every(id)
                ) {
                    throw new Error("Invalid layout");
                }

                children = node.children;

                /*
                 * Prevent horizontal overflow.
                 * Convert oversized Rows to Columns.
                 */

                if (
                    node.component === "Row" &&
                    children.length > 2
                ) {
                    normalizedNode = {
                        ...node,
                        component: "Column",
                    };
                }

                break;
            }

            case "Text": {
                if (
                    !exact(node, [
                        "id",
                        "component",
                        "text",
                    ]) ||
                    typeof node.text !== "string" ||
                    node.text.length > 20000
                ) {
                    throw new Error("Invalid Text");
                }

                break;
            }

            case "Divider": {
                if (
                    !exact(node, [
                        "id",
                        "component",
                        "axis",
                    ]) ||
                    node.axis !== "horizontal"
                ) {
                    throw new Error("Invalid Divider");
                }

                break;
            }

            default: {
                validateCustomComponent(node);
                break;
            }
        }

        edges.set(node.id, children);
        normalizedNodes.push(normalizedNode);
    }

    /* =====================================
       VALIDATE CHILD REFERENCES
    ===================================== */

    const parentCounts = new Map<string, number>();

    for (const key of edges.keys()) {
        parentCounts.set(key, 0);
    }

    for (const children of edges.values()) {
        for (const child of children) {
            if (!edges.has(child)) {
                throw new Error(
                    "Referenced component does not exist"
                );
            }

            const count =
                (parentCounts.get(child) ?? 0) + 1;

            parentCounts.set(child, count);

            if (count > 1) {
                throw new Error(
                    "Repeated component reference"
                );
            }
        }
    }

    /* =====================================
       AUTOMATIC ROOT DETECTION

       The agent may generate a valid root
       component with a different ID.
    ===================================== */

    const rootCandidates = Array.from(
        parentCounts.entries()
    )
        .filter(([, count]) => count === 0)
        .map(([key]) => key);

    if (rootCandidates.length === 0) {
        throw new Error(
            "No root component or circular references"
        );
    }

    if (rootCandidates.length > 1) {
        throw new Error(
            "Multiple disconnected root components"
        );
    }

    const actualRoot = rootCandidates[0];

    /* =====================================
       VALIDATE COMPLETE COMPONENT TREE
    ===================================== */

    const seen = new Set<string>();
    const active = new Set<string>();

    function walk(key: string, depth: number): void {
        if (depth > 20) {
            throw new Error(
                "Maximum tree depth exceeded"
            );
        }

        if (active.has(key)) {
            throw new Error(
                "Circular component reference"
            );
        }

        if (seen.has(key)) {
            throw new Error(
                "Repeated component reference"
            );
        }

        if (!edges.has(key)) {
            throw new Error(
                "Referenced component does not exist"
            );
        }

        seen.add(key);
        active.add(key);

        const children = edges.get(key) || [];

        children.forEach((child) => {
            walk(child, depth + 1);
        });

        active.delete(key);
    }

    walk(actualRoot, 0);

    if (seen.size !== edges.size) {
        throw new Error(
            "Disconnected or circular components"
        );
    }

    /* =====================================
       NORMALIZE ROOT COMPONENT ID

       A2UI expects the root component
       to have the ID "root".
    ===================================== */

    let finalNodes = normalizedNodes;

    if (actualRoot !== "root") {
        if (edges.has("root")) {
            throw new Error(
                "Reserved root ID assigned to a child"
            );
        }

        finalNodes = normalizedNodes.map((node) =>
            node.id === actualRoot
                ? {
                      ...node,
                      id: "root",
                  }
                : node
        );

        console.info(
            "[Luvelo A2UI] Root component normalized."
        );
    }

    /* =====================================
       RETURN NORMALIZED OPERATIONS
    ===================================== */

    const normalizedOperations = [
        {
            ...first,
            createSurface: {
                ...create,
            },
        },
        {
            ...second,
            updateComponents: {
                ...update,
                components: finalNodes,
            },
        },
    ];

    return {
        operations: normalizedOperations,
        surfaceId: create.surfaceId,
    };
}

/* =========================================
   DECLARATIVE UI PERFORMANCE TIMING
   Local to each response; no patient data in logs.
========================================= */

type A2UITiming = {
    startedAt: number;
    parsingMs: number;
    validationMs: number;
    validationFinishedAt: number;
    operationsProcessingMs: number | null;
    operationsProcessed: boolean;
    reported: boolean;
};

type A2UITimingStatus = "success" | "fallback" | "not_observed";

function reportA2UITiming(
    timing: A2UITiming,
    status: A2UITimingStatus,
    reason?: string
): void {
    if (timing.reported) return;
    const endedAt = performance.now();
    timing.reported = true;
    const round = (ms: number) => Number(ms.toFixed(2));

    console.log("[Luvelo Performance]", {
        stage: "Declarative UI Rendering",
        component: "A2UIResponse",
        status,
        ...(reason ? { reason } : {}),
        parsingMs: round(timing.parsingMs),
        validationMs: round(timing.validationMs),
        operationsProcessingMs: timing.operationsProcessingMs === null
            ? null
            : round(timing.operationsProcessingMs),
        processingAndRenderingMs: round(endedAt - timing.validationFinishedAt),
        durationMs: round(endedAt - timing.startedAt),
        timestamp: new Date().toISOString(),
    });
}

// Record a fallback only after it has committed to the DOM.
function TimedA2UIFallback({
    text,
    timing,
    reason,
}: {
    text: string;
    timing: A2UITiming;
    reason: string;
}) {
    useLayoutEffect(() => {
        reportA2UITiming(timing, "fallback", reason);
    }, [timing, reason]);

    return <div className="lv-a2ui-fallback">{text}</div>;
}

/* =========================================
   ERROR BOUNDARY
========================================= */

class RenderBoundary extends Component<
    {
        fallback: ReactNode;
        children: ReactNode;
    },
    {
        failed: boolean;
    }
> {
    state = {
        failed: false,
    };

    static getDerivedStateFromError() {
        return {
            failed: true,
        };
    }

    render() {
        if (this.state.failed) {
            return this.props.fallback;
        }

        return this.props.children;
    }
}

/* =========================================
   A2UI SURFACE RENDERER
========================================= */

function Surface({
    operations,
    surfaceId,
    fallback,
    timing,
}: {
    operations: unknown[];
    surfaceId: string;
    fallback: ReactNode;
    timing: A2UITiming;
}) {
    const { processMessages } = useA2UIActions();

    const error = useA2UIError();

    const [failed, setFailed] = useState(false);

    const processed = useRef(false);

    useEffect(() => {
        if (processed.current) {
            return;
        }

        processed.current = true;

        const processingStart = performance.now();
        try {
            processMessages(
                operations as Parameters<
                    typeof processMessages
                >[0]
            );
            timing.operationsProcessingMs = performance.now() - processingStart;
            timing.operationsProcessed = true;
        } catch {
            timing.operationsProcessingMs = performance.now() - processingStart;
            setFailed(true);

            console.warn(
                "[Luvelo A2UI] Unable to process surface."
            );
        }
    }, [operations, processMessages, timing]);

    if (error || failed) {
        return <>{fallback}</>;
    }

    return (
        <A2UIRenderer surfaceId={surfaceId} />
    );
}

/* =========================================
   MAIN A2UI RESPONSE COMPONENT
========================================= */

export default function A2UIResponse({
    content,
}: {
    content: string;
}) {
    const { data, schema, timing } = useMemo(() => {
        const startedAt = performance.now();
        const data = readA2UI(content);
        const parsingFinishedAt = performance.now();

        let schema: ReturnType<typeof validate> | null = null;
        if (data) {
            try {
                schema = validate(data);
            } catch (error) {
                console.warn(
                    "[Luvelo A2UI] Validation failed:",
                    error instanceof Error
                        ? error.message
                        : "Unknown validation error"
                );
            }
        }
        const validationFinishedAt = performance.now();
        const timing: A2UITiming = {
            startedAt,
            parsingMs: parsingFinishedAt - startedAt,
            validationMs: data ? validationFinishedAt - parsingFinishedAt : 0,
            validationFinishedAt,
            operationsProcessingMs: null,
            operationsProcessed: false,
            reported: false,
        };
        return { data, schema, timing };
    }, [content]);

    const responseRef = useRef<HTMLDivElement>(null);

    // A2UIRenderer initially may render nothing. Observe the existing wrapper
    // instead of timing its first mount, which could be an empty surface.
    // No extra DOM wrapper or changes to the component catalog are required.
    useLayoutEffect(() => {
        const element = responseRef.current;
        if (!schema || !element || timing.reported) return;

        let timeoutId: number | undefined;
        const observer = new MutationObserver(checkRendered);

        function cleanup() {
            observer.disconnect();
            if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        }

        function checkRendered() {
            if (timing.reported) {
                cleanup();
                return;
            }
            if (!timing.operationsProcessed || !element?.isConnected) return;
            if (element.querySelector(".lv-a2ui-fallback, [aria-busy='true']")) return;

            // First nonempty renderer DOM: text or a graphical element.
            // This is a DOM-observed milestone, not a browser paint measurement.
            const hasContent = Boolean(element.textContent?.trim()) ||
                Boolean(element.querySelector("svg, canvas, img, hr"));
            if (!hasContent) return;

            reportA2UITiming(timing, "success");
            cleanup();
        }

        observer.observe(element, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ["aria-busy"],
        });
        checkRendered();

        // Diagnostic only: never force a UI change on timeout.
        if (!timing.reported) {
            timeoutId = window.setTimeout(() => {
                checkRendered();
                if (!timing.reported) {
                    reportA2UITiming(timing, "not_observed", "no_nonempty_surface_observed");
                }
                cleanup();
            }, 10000);
        }
        return cleanup;
    }, [schema, timing]);

    /* =====================================
       SAFE TEXT FALLBACK
    ===================================== */

    const fallbackText =
        typeof data?.text_fallback === "string" && data.text_fallback.trim()
            ? data.text_fallback
                  .replace(/\n?API Name:[^\n]*\s*$/i, "")
                  .trim()
            : readMalformedA2UIFallback(content) ||
              "Unable to display this response safely. Please try again.";

    const fallback = (
        <TimedA2UIFallback
            text={fallbackText}
            timing={timing}
            reason={!data ? "parse_failed" : !schema ? "validation_failed" : "renderer_fallback"}
        />
    );

    if (!schema) {
        return fallback;
    }

    /* =====================================
       RENDER GENERATED UI
    ===================================== */

    return (
        <div className="lv-a2ui-response" ref={responseRef}>
            <RenderBoundary
                key={content}
                fallback={fallback}
            >
                <A2UIProvider catalog={luveloCatalog}>
                    <Surface
                        operations={schema.operations}
                        surfaceId={schema.surfaceId}
                        fallback={fallback}
                        timing={timing}
                    />
                </A2UIProvider>
            </RenderBoundary>

            {/* <details className="lv-a2ui-text">
                <summary>
                    View original answer
                </summary>

                {fallback}
            </details> */}
        </div>
    );
}
