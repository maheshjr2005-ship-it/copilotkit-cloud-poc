
import {
    Component,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode
} from "react";

import {
    A2UIProvider,
    A2UIRenderer,
    useA2UIActions,
    useA2UIError,
    createCatalog
} from "@copilotkit/a2ui-renderer";

import "./A2UIResponse.css";


// --------------------------------------------------
// A2UI CATALOG CONFIGURATION
// --------------------------------------------------

const CATALOG =
    "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";

const luveloCatalog = createCatalog(
    {},
    {},
    {
        catalogId: CATALOG,
        includeBasicCatalog: true
    }
);


// --------------------------------------------------
// SUPPORTED OUTPATIENT APIs
// --------------------------------------------------

const APIS = new Set([
    "GetPatientDetailsAPI",
    "GetPatientHIVDetailsAPI",
    "GetPatientMedicalHistoryAPI",
    "GetPatientRegimenDetailsAPI",
    "GetPatientSurgeryDetailsAPI",
    "GetPatientVisitsAPI"
]);


// --------------------------------------------------
// HELPER FUNCTIONS
// --------------------------------------------------

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj =>
    v && typeof v === "object" && !Array.isArray(v)
        ? v as Obj
        : {};

const exact = (v: Obj, keys: string[]) =>
    Object.keys(v).length === keys.length &&
    keys.every(k =>
        Object.prototype.hasOwnProperty.call(v, k)
    );

const id = (v: unknown): v is string =>
    typeof v === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(v);


// --------------------------------------------------
// DETECT A2UI RESPONSE
// --------------------------------------------------

export function readA2UI(content: string): Obj | null {

    if (content.length > 200000) {
        return null;
    }

    try {

        const cleaned = content
            .trim()
            .replace(/^```(?:json|a2ui)?\s*\n/i, "")
            .replace(/\n```\s*$/, "");

        const data = obj(JSON.parse(cleaned));

        return APIS.has(String(data.api_name)) &&
            typeof data.text_fallback === "string" &&
            Object.prototype.hasOwnProperty.call(
                data,
                "a2ui_operations"
            )
            ? data
            : null;

    } catch {

        return null;

    }
}


// --------------------------------------------------
// VALIDATE A2UI SCHEMA
// --------------------------------------------------

function validate(data: Obj) {

    const ops = data.a2ui_operations;

    if (
        !exact(data, [
            "api_name",
            "text_fallback",
            "a2ui_operations"
        ]) ||
        !Array.isArray(ops) ||
        ops.length !== 2
    ) {
        throw new Error("Invalid A2UI envelope");
    }

    const first = obj(ops[0]);
    const second = obj(ops[1]);

    const create = obj(first.createSurface);
    const update = obj(second.updateComponents);

    if (
        !exact(first, ["version", "createSurface"]) ||
        !exact(second, ["version", "updateComponents"]) ||
        first.version !== "v0.9" ||
        second.version !== "v0.9" ||
        !exact(create, ["surfaceId", "catalogId"]) ||
        !exact(update, ["surfaceId", "components"]) ||
        !id(create.surfaceId) ||
        create.catalogId !== CATALOG ||
        update.surfaceId !== create.surfaceId
    ) {
        throw new Error("Invalid A2UI surface");
    }

    const nodes = update.components;

    if (
        !Array.isArray(nodes) ||
        !nodes.length ||
        nodes.length > 50
    ) {
        throw new Error("Invalid A2UI components");
    }

    const edges = new Map<string, string[]>();

    for (const value of nodes) {

        const n = obj(value);

        if (!id(n.id) || edges.has(n.id)) {
            throw new Error("Invalid component ID");
        }

        let children: string[] = [];

        switch (n.component) {

            case "Card":

                if (
                    !exact(n, [
                        "id",
                        "component",
                        "child"
                    ]) ||
                    !id(n.child)
                ) {
                    throw new Error("Invalid Card");
                }

                children = [n.child];

                break;


            case "Column":
            case "Row":

                if (
                    !exact(n, [
                        "id",
                        "component",
                        "children"
                    ]) ||
                    !Array.isArray(n.children) ||
                    !n.children.every(id)
                ) {
                    throw new Error("Invalid layout");
                }

                children = n.children;

                break;


            case "Text":

                if (
                    !exact(n, [
                        "id",
                        "component",
                        "text"
                    ]) ||
                    typeof n.text !== "string" ||
                    n.text.length > 20000
                ) {
                    throw new Error("Invalid Text");
                }

                break;


            case "Divider":

                if (
                    !exact(n, [
                        "id",
                        "component",
                        "axis"
                    ]) ||
                    n.axis !== "horizontal"
                ) {
                    throw new Error("Invalid Divider");
                }

                break;


            default:

                throw new Error(
                    "Unsupported A2UI component"
                );

        }

        edges.set(n.id, children);

    }


    // Validate the complete component tree.

    const seen = new Set<string>();

    function walk(key: string, depth: number) {

        if (
            depth > 20 ||
            seen.has(key) ||
            !edges.has(key)
        ) {
            throw new Error(
                "Invalid A2UI component tree"
            );
        }

        seen.add(key);

        edges.get(key)!.forEach(
            child => walk(child, depth + 1)
        );

    }

    walk("root", 0);

    if (seen.size !== edges.size) {
        throw new Error("Unreachable A2UI component");
    }

    return {
        operations: ops,
        surfaceId: create.surfaceId
    };

}


// --------------------------------------------------
// ERROR BOUNDARY
// --------------------------------------------------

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
        failed: false
    };

    static getDerivedStateFromError() {

        return {
            failed: true
        };

    }

    componentDidCatch() {

        console.error(
            "[A2UI] React rendering failed."
        );

    }

    render() {

        return this.state.failed
            ? this.props.fallback
            : this.props.children;

    }

}


// --------------------------------------------------
// A2UI SURFACE RENDERER
// --------------------------------------------------

function Surface({
    operations,
    surfaceId,
    fallback
}: {
    operations: unknown[];
    surfaceId: string;
    fallback: ReactNode;
}) {

    const { processMessages } = useA2UIActions();

    const error = useA2UIError();

    const [failed, setFailed] = useState(false);

    const processedRef = useRef(false);


    // Monitor renderer errors.

    useEffect(() => {

        if (error) {

            console.error(
                "[A2UI] Renderer reported an error."
            );

        }

    }, [error]);


    // Process the generated A2UI operations.

    useEffect(() => {

        if (processedRef.current) {
            return;
        }

        processedRef.current = true;

        try {

            console.info(
                "[A2UI] Processing generated surface."
            );

            processMessages(
                operations as Parameters<
                    typeof processMessages
                >[0]
            );

            console.info(
                "[A2UI] Surface operations processed."
            );

        } catch {

            console.error(
                "[A2UI] processMessages failed."
            );

            setFailed(true);

        }

    }, [operations, processMessages]);


    // Fall back to the original answer on error.

    if (error || failed) {

        return <>{fallback}</>;

    }


    return (

        <A2UIRenderer surfaceId={surfaceId} />

    );

}


// --------------------------------------------------
// MAIN GENERATIVE UI COMPONENT
// --------------------------------------------------

export default function A2UIResponse({
    content
}: {
    content: string;
}) {

    const data = useMemo(
        () => readA2UI(content),
        [content]
    );


    const schema = useMemo(() => {

        try {

            if (!data) {
                return null;
            }

            return validate(data);

        } catch {

            console.warn(
                "[A2UI] Schema validation failed."
            );

            return null;

        }

    }, [data]);


    // Preserve the original agent response.

    const fallback = (

        <div className="lv-a2ui-fallback">

            {typeof data?.text_fallback === "string"

                ? data.text_fallback.replace(
                    /\n?API Name:[^\n]*\s*$/i,
                    ""
                )

                : "Unable to display the structured response."

            }

        </div>

    );


    if (!schema) {

        return fallback;

    }


    return (

        <div className="lv-a2ui-response">

            <RenderBoundary
                key={content}
                fallback={fallback}
            >

                <A2UIProvider catalog={luveloCatalog}>

                    <Surface
                        {...schema}
                        fallback={fallback}
                    />

                </A2UIProvider>

            </RenderBoundary>


            <details className="lv-a2ui-text">

                <summary>
                    View original answer
                </summary>

                {fallback}

            </details>

        </div>

    );

}
