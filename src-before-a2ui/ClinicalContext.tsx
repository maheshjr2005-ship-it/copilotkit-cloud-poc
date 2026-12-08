import { useEffect, useState } from "react";
import { useAgentContext } from "@copilotkit/react-core/v2";

import {
    DEFAULT_CLINICAL_CONTEXT,
    type ClinicalApplicationContext
} from "./ClinicalContext.types";

export default function ClinicalContext() {

    const [context, setContext] =
        useState<ClinicalApplicationContext>(
            () =>
                window.LuveloClinicalContext ??
                DEFAULT_CLINICAL_CONTEXT
        );

    useEffect(() => {

        const handleContextUpdate = (event: Event) => {

            const customEvent =
                event as CustomEvent<ClinicalApplicationContext>;

            setContext(customEvent.detail);
        };

        window.addEventListener(
            "luvelo:context-updated",
            handleContextUpdate
        );

        if (window.LuveloClinicalContext) {
            setContext(window.LuveloClinicalContext);
        }

        return () => {
            window.removeEventListener(
                "luvelo:context-updated",
                handleContextUpdate
            );
        };

    }, []);

    useAgentContext({
    description: "Current clinical application context",
    value: JSON.stringify(context)
});

    return null;
}