
import { z } from "zod3";

// ---------------------------------------------
// CUSTOM A2UI COMPONENT DEFINITIONS
// ---------------------------------------------

export const clinicalDefinitions = {

    Heading: {

        description:
            "Creates a clear visual hierarchy within a generated interface. Supports a primary title and an optional subtitle to introduce, organize or contextualize information. Can be combined with any other registered component.",

        props: z.object({

            title: z.string(),

            subtitle: z.string().optional()

        })
    },


    KeyValue: {

        description:
            "Presents a meaningful relationship between an attribute and its value in a compact, readable format. Supports textual and formatted numerical values. Multiple instances can be combined to organize related information without unnecessary repetition.",

        props: z.object({

            label: z.string(),

            value: z.string()

        })
    },


    StatusBadge: {

        description:
            "Provides a compact visual representation of an explicitly documented state or condition. Supports positive, negative, warning, neutral and unknown states. The label must clearly communicate the actual documented status. Never infer a status from missing information or assume that a positive clinical finding is beneficial.",

        props: z.object({

            label: z.string(),

            status: z.enum([
                "positive",
                "negative",
                "warning",
                "neutral",
                "unknown"
            ])

        })
    },


    InfoRow: {

        description:
            "Presents structured descriptive information using a title, a primary value and optional supporting context. Creates a readable separation between related pieces of information and supports varying levels of detail within a generated interface.",

        props: z.object({

            title: z.string(),

            value: z.string(),

            description: z.string().optional()

        })
    },


    Metric: {

        description:
            "Visually emphasizes a meaningful numerical value, measurement, count or calculated summary. Supports a descriptive label and optional measurement unit. Values must originate from actual returned data or valid calculations based on that data. Never estimate unavailable numerical values.",

        props: z.object({

            label: z.string(),

            value: z.string(),

            unit: z.string().optional()

        })
    },


    DataTable: {

        description:
            "Organizes structured information into clearly defined rows and columns. Supports reading, scanning and comparing records that share meaningful attributes. Column labels must accurately describe the represented values. Each row must contain the same number of values as the column count.",

        props: z.object({

            title: z.string().optional(),

            columns: z.array(
                z.string()
            ).min(1).max(8),

            rows: z.array(
                z.array(z.string())
            ).max(100)

        })
    },


    Timeline: {

        description:
            "Visualizes the sequence and progression of documented events over time. Each event supports a recorded date, a meaningful title and optional supporting details. Events can be presented in ascending or descending chronological order according to the user's intent. Never invent dates or events.",

        props: z.object({

            title: z.string().optional(),

            items: z.array(

                z.object({

                    date: z.string(),

                    title: z.string(),

                    description: z.string().optional()

                })

            ).max(100)

        })
    },


    LineChart: {

        description:
            "Visualizes changes, patterns and relationships across an ordered sequence of numerical observations. Supports labeled data points and an optional measurement unit. Requires at least two comparable numerical observations. Data points must be ordered meaningfully and use consistent units. Never generate fictional, estimated or unsupported values.",

        props: z.object({

            title: z.string(),

            unit: z.string().optional(),

            points: z.array(

                z.object({

                    label: z.string(),

                    value: z.number().finite()

                })

            ).min(2).max(100)

        })
    }

};
