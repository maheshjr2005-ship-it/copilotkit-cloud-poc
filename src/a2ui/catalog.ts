
import { createCatalog } from "@copilotkit/a2ui-renderer";

import { clinicalDefinitions } from "./definitions";

import {
    Heading,
    KeyValue,
    StatusBadge,
    InfoRow,
    Metric,
    DataTable,
    Timeline,
    LineChart
} from "./renderers";


// ---------------------------------------------
// EXISTING WORKING CATALOG ID
// ---------------------------------------------

export const CATALOG_ID =
    "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";


// ---------------------------------------------
// REGISTER CUSTOM REACT RENDERERS
// ---------------------------------------------

const clinicalRenderers = {

    Heading: ({ props }) => Heading(props),

    KeyValue: ({ props }) => KeyValue(props),

    StatusBadge: ({ props }) => StatusBadge(props),

    InfoRow: ({ props }) => InfoRow(props),

    Metric: ({ props }) => Metric(props),

    DataTable: ({ props }) => DataTable(props),

    Timeline: ({ props }) => Timeline(props),

    LineChart: ({ props }) => LineChart(props)

} satisfies import("@copilotkit/a2ui-renderer")
    .CatalogRenderers<typeof clinicalDefinitions>;


// ---------------------------------------------
// CREATE LUVELO A2UI CATALOG
// ---------------------------------------------

export const luveloCatalog = createCatalog(

    clinicalDefinitions,

    clinicalRenderers,

    {
        catalogId: CATALOG_ID,

        includeBasicCatalog: true
    }

);
