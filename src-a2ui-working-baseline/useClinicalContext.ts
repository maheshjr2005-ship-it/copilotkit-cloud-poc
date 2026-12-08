import { useEffect, useState } from "react";

import {
    DEFAULT_CLINICAL_CONTEXT,
    type ClinicalApplicationContext,
    type PatientDisplayContext
} from "./ClinicalContext.types";

type DataRecord = Record<string, unknown>;

function getEntityRecord(
    dataset: unknown,
    entityName: string
): DataRecord | null {

    if (!Array.isArray(dataset) || dataset.length !== 1) {
        return null;
    }

    const entity = dataset[0]?.[entityName];

    if (!entity || typeof entity !== "object") {
        return null;
    }

    return entity as DataRecord;
}

function toText(value: unknown): string {
    return value === null || value === undefined
        ? ""
        : String(value).trim();
}

export function getPatientDisplayContext(
    context: ClinicalApplicationContext
): PatientDisplayContext | null {

    const patient = getEntityRecord(
        context.data?.patientDetails,
        "LocalPatient"
    );

    const visit = getEntityRecord(
        context.data?.visitDetails,
        "LocalVisit"
    );

    if (!patient || !visit) {
        return null;
    }

    const patientId = toText(patient.Id);
    const visitPatientId = toText(visit.PatientId);
    const visitId = toText(visit.Id);

    if (
        !patientId ||
        patientId === "0" ||
        !visitId ||
        visitId === "0" ||
        patientId !== visitPatientId
    ) {
        return null;
    }

    const displayName =
        toText(patient.DisplayName) ||
        [
            toText(patient.FirstName),
            toText(patient.LastName)
        ].filter(Boolean).join(" ");

    if (!displayName) {
        return null;
    }

    return {
        patientId,
        displayName,

        healthId: toText(patient.HealthID),

        phoneNumber:
            toText(patient.Phone1) ||
            toText(patient.Phone2),

        birthdate: toText(patient.Birthdate),

        genderId: toText(patient.GenderId),

        visitId,

        visitDate: toText(visit.DateTime),

        application: context.application,

        screenTitle: context.screenTitle
    };
}

export function useClinicalContext() {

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

            setContext(
                customEvent.detail ??
                DEFAULT_CLINICAL_CONTEXT
            );
        };

        window.addEventListener(
            "luvelo:context-updated",
            handleContextUpdate
        );

        setContext(
            window.LuveloClinicalContext ??
            DEFAULT_CLINICAL_CONTEXT
        );

        return () => {
            window.removeEventListener(
                "luvelo:context-updated",
                handleContextUpdate
            );
        };

    }, []);

    const patient = getPatientDisplayContext(context);

    const hasPatientContext = patient !== null;

    return {
        context,
        patient,
        hasPatientContext
    };
}