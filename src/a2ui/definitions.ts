import { z } from "zod3";

// Preserve the original eight schemas for existing agent responses.
export const clinicalDefinitions = {
    Heading: {
        description: "A primary section title with optional supporting subtitle.",
        props: z.object({
            title: z.string(),
            subtitle: z.string().optional()
        })
    },
    KeyValue: {
        description: "A documented attribute and its corresponding value.",
        props: z.object({
            label: z.string(),
            value: z.string()
        })
    },
    StatusBadge: {
        description: "A documented clinical state. Positive and negative are findings, not good/bad outcomes; never infer a state.",
        props: z.object({
            label: z.string(),
            status: z.enum(["positive", "negative", "warning", "neutral", "unknown"])
        })
    },
    InfoRow: {
        description: "A descriptive row with title, primary value and optional context.",
        props: z.object({
            title: z.string(),
            value: z.string(),
            description: z.string().optional()
        })
    },
    Metric: {
        description: "A numeric measurement or documented count; never invent values or units.",
        props: z.object({
            label: z.string(),
            value: z.string(),
            unit: z.string().optional()
        })
    },
    DataTable: {
        description: "Compare structured clinical records in columns; each row should match column count.",
        props: z.object({
            title: z.string().optional(),
            columns: z.array(z.string()).min(1).max(8),
            rows: z.array(z.array(z.string())).max(100)
        })
    },
    Timeline: {
        description: "Chronological documented events with dates and optional descriptions; do not invent events or dates.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                date: z.string(),
                title: z.string(),
                description: z.string().optional()
            })).max(100)
        })
    },
    LineChart: {
        description: "Trend across at least two actual, comparable numerical observations with consistent units; no invented values.",
        props: z.object({
            title: z.string(),
            unit: z.string().optional(),
            points: z.array(z.object({
                label: z.string(),
                value: z.number().finite()
            })).min(2).max(100)
        })
    },
    ClinicalList: {
        description: "A clean clinical list for documented allergies, medications, diagnoses, conditions, or other records. Each item has a label and optional value and description. Do not invent findings.",
        props: z.object({
            title: z.string().optional(),
            items: z.array(z.object({
                label: z.string(),
                value: z.string().optional(),
                description: z.string().optional()
            })).max(100)
        })
    }
};
