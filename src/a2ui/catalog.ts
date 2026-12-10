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
    LineChart,
    ClinicalList
} from "./renderers";

// Preserve the existing working A2UI v0.9 catalog ID.
export const CATALOG_ID =
    "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";

const clinicalRenderers = {
    Heading: ({ props }) => Heading(props),
    KeyValue: ({ props }) => KeyValue(props),
    StatusBadge: ({ props }) => StatusBadge(props),
    InfoRow: ({ props }) => InfoRow(props),
    Metric: ({ props }) => Metric(props),
    DataTable: ({ props }) => DataTable(props),
    Timeline: ({ props }) => Timeline(props),
    LineChart: ({ props }) => LineChart(props),
    ClinicalList: ({ props }) => ClinicalList(props)
} satisfies import("@copilotkit/a2ui-renderer")
    .CatalogRenderers<typeof clinicalDefinitions>;

export const luveloCatalog = createCatalog(
    clinicalDefinitions,
    clinicalRenderers,
    { catalogId: CATALOG_ID, includeBasicCatalog: true }
);
