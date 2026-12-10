import { z } from "zod3";
import { clinicalDefinitions } from "./definitions";

import "./ClinicalA2UI.css";


// ---------------------------------------------
// COMPONENT PROPERTY TYPES
// ---------------------------------------------

type HeadingProps =
    z.infer<typeof clinicalDefinitions.Heading.props>;

type KeyValueProps =
    z.infer<typeof clinicalDefinitions.KeyValue.props>;

type StatusBadgeProps =
    z.infer<typeof clinicalDefinitions.StatusBadge.props>;

type InfoRowProps =
    z.infer<typeof clinicalDefinitions.InfoRow.props>;

type MetricProps =
    z.infer<typeof clinicalDefinitions.Metric.props>;

type DataTableProps =
    z.infer<typeof clinicalDefinitions.DataTable.props>;

type TimelineProps =
    z.infer<typeof clinicalDefinitions.Timeline.props>;

type LineChartProps =
    z.infer<typeof clinicalDefinitions.LineChart.props>;

type ClinicalListProps =
    z.infer<typeof clinicalDefinitions.ClinicalList.props>;


// ---------------------------------------------
// 1. HEADING
// ---------------------------------------------

export function Heading({
    title,
    subtitle
}: HeadingProps) {

    return (

        <div className="lv-gen-heading">

            <div className="lv-gen-heading-title">
                {title}
            </div>

            {subtitle && (

                <div className="lv-gen-heading-subtitle">
                    {subtitle}
                </div>

            )}

        </div>

    );
}


// ---------------------------------------------
// 2. KEY VALUE
// ---------------------------------------------

export function KeyValue({
    label,
    value
}: KeyValueProps) {

    return (

        <div className="lv-gen-key-value">

            <span className="lv-gen-label">
                {label}
            </span>

            <span className="lv-gen-value">
                {value}
            </span>

        </div>

    );
}


// ---------------------------------------------
// 3. STATUS BADGE
// ---------------------------------------------

export function StatusBadge({
    label,
    status
}: StatusBadgeProps) {

    return (

        <span
            className={
                `lv-gen-badge lv-gen-badge-${status}`
            }
        >

            <span className="lv-gen-badge-dot" aria-hidden="true" />

            {label}

        </span>

    );
}


// ---------------------------------------------
// 4. INFORMATION ROW
// ---------------------------------------------

export function InfoRow({
    title,
    value,
    description
}: InfoRowProps) {

    return (

        <div className="lv-gen-info-row">

            <div className="lv-gen-info-title">
                {title}
            </div>

            <div className="lv-gen-info-value">
                {value}
            </div>

            {description && (

                <div className="lv-gen-info-description">
                    {description}
                </div>

            )}

        </div>

    );
}


// ---------------------------------------------
// 5. METRIC
// ---------------------------------------------

export function Metric({
    label,
    value,
    unit
}: MetricProps) {

    return (

        <div className="lv-gen-metric">

            <div className="lv-gen-metric-label">
                {label}
            </div>

            <div className="lv-gen-metric-value">

                {value}

                {unit && (

                    <span className="lv-gen-metric-unit">
                        {unit}
                    </span>

                )}

            </div>

        </div>

    );
}


// ---------------------------------------------
// 6. DATA TABLE
// ---------------------------------------------

export function DataTable({
    title,
    columns,
    rows
}: DataTableProps) {

    return (

        <div className="lv-gen-table-container">

            {title && (

                <div className="lv-gen-section-title">
                    {title}
                </div>

            )}

            <div className="lv-gen-table-scroll" tabIndex={0} role="region" aria-label={title || "Clinical data table"}>

                <table className="lv-gen-table">

                    <thead>

                        <tr>

                            {columns.map((column, index) => (

                                <th key={index} scope="col">
                                    {column}
                                </th>

                            ))}

                        </tr>

                    </thead>

                    <tbody>

                        {rows.map((row, rowIndex) => (

                            <tr key={rowIndex}>

                                {columns.map((_, colIndex) => (

                                    <td key={colIndex}>

                                        {row[colIndex] ??
                                            "Not documented"}

                                    </td>

                                ))}

                            </tr>

                        ))}

                        {rows.length === 0 && (

                            <tr>

                                <td className="lv-gen-empty" colSpan={columns.length}>

                                    No records available.

                                </td>

                            </tr>

                        )}

                    </tbody>

                </table>

            </div>

        </div>

    );
}


// ---------------------------------------------
// 7. TIMELINE
// ---------------------------------------------

export function Timeline({
    title,
    items
}: TimelineProps) {

    return (

        <div className="lv-gen-timeline-container">

            {title && (

                <div className="lv-gen-section-title">
                    {title}
                </div>

            )}

            <div className="lv-gen-timeline">

                {items.map((item, index) => (

                    <div
                        className="lv-gen-timeline-item"
                        key={index}
                    >

                        <div className="lv-gen-timeline-dot" aria-hidden="true" />

                        <div className="lv-gen-timeline-date">
                            {item.date}
                        </div>

                        <div className="lv-gen-timeline-title">
                            {item.title}
                        </div>

                        {item.description && (

                            <div
                                className={
                                    "lv-gen-timeline-description"
                                }
                            >
                                {item.description}
                            </div>

                        )}

                    </div>

                ))}

                {items.length === 0 && (

                    <div className="lv-gen-empty">
                        No recorded events available.
                    </div>

                )}

            </div>

        </div>

    );
}


// ---------------------------------------------
// 8. LINE CHART
// ---------------------------------------------

export function LineChart({
    title,
    unit,
    points
}: LineChartProps) {

    if (points.length < 2) {

        return (

            <div className="lv-gen-empty">
                Insufficient data to display a trend.
            </div>

        );
    }

    const width = 360;
    const height = 220;

    const paddingLeft = 60;
    const paddingRight = 30;
    const paddingTop = 20;
    const paddingBottom = 44;

    const chartWidth =
        width - paddingLeft - paddingRight;

    const chartHeight =
        height - paddingTop - paddingBottom;

    const values = points.map(point => point.value);

    const minimum = Math.min(...values);
    const maximum = Math.max(...values);

    const extra = maximum === minimum
        ? Math.max(Math.abs(maximum) * 0.05, 1)
        : (maximum - minimum) * 0.1;

    const min = minimum - extra;
    const max = maximum + extra;

    const range = max - min;

    const coordinates = points.map((point, index) => ({

        x: paddingLeft +
            (index / (points.length - 1)) * chartWidth,

        y: paddingTop +
            chartHeight -
            ((point.value - min) / range) * chartHeight,

        value: point.value,

        label: point.label

    }));

    const polyline = coordinates
        .map(point => `${point.x},${point.y}`)
        .join(" ");

    const ticks = Array.from(
        { length: 5 },
        (_, index) => min + (range / 4) * index
    );

    const labelInterval = Math.max(
        1,
        Math.ceil(points.length / 4)
    );

    return (

        <div className="lv-gen-chart-container">

            <div className="lv-gen-section-title">
                {title}
            </div>

            <div className="lv-gen-chart-unit">
                {unit ? `${unit} · ` : ""}Ordered observations · equal spacing
            </div>

            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="lv-gen-chart"
                role="img"
                aria-label={title}
            >

                {ticks.map((tick, index) => {

                    const y =
                        paddingTop +
                        chartHeight -
                        ((tick - min) / range) *
                        chartHeight;

                    return (

                        <g key={index}>

                            <line
                                x1={paddingLeft}
                                y1={y}
                                x2={width - paddingRight}
                                y2={y}
                                stroke="#e5e7eb"
                                strokeDasharray="4 4"
                            />

                            <text
                                x={paddingLeft - 8}
                                y={y + 4}
                                textAnchor="end"
                                fontSize="10"
                                fill="#64748b"
                            >

                                {Number(tick.toPrecision(4))}

                            </text>

                        </g>

                    );

                })}

                <polyline
                    points={polyline}
                    fill="none"
                    stroke="#BE1230"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                />

                {coordinates.map((point, index) => (

                    <g key={index}>

                        <circle
                            cx={point.x}
                            cy={point.y}
                            r="3.5"
                            fill="#BE1230"
                        >

                            <title>

                                {point.label}: {point.value}
                                {unit ? ` ${unit}` : ""}

                            </title>

                        </circle>

                        {(
                            index % labelInterval === 0 ||
                            index === points.length - 1
                        ) && (

                            <text
                                x={point.x}
                                y={height - 12}
                                textAnchor="middle"
                                fontSize="9"
                                fill="#64748b"
                            >
                                {point.label.length > 10
                                    ? `${point.label.slice(0, 9)}…`
                                    : point.label}
                            </text>

                        )}

                    </g>

                ))}

            </svg>

            <details className="lv-gen-chart-data">

                <summary>View recorded values</summary>

                {points.map((point, index) => (

                    <KeyValue
                        key={index}
                        label={point.label}
                        value={
                            `${point.value}${unit
                                ? ` ${unit}`
                                : ""}`
                        }
                    />

                ))}

            </details>

        </div>

    );
}


// ---------------------------------------------
// 9. CLINICAL LIST
// ---------------------------------------------

export function ClinicalList({
    title,
    items
}: ClinicalListProps) {
    return (
        <section className="lv-gen-clinical-list" aria-label={title || "Clinical records"}>
            {title && (
                <div className="lv-gen-section-title">{title}</div>
            )}

            {items.length === 0 ? (
                <div className="lv-gen-empty">No records available.</div>
            ) : (
                <div className="lv-gen-clinical-list-items">
                    {items.map((item, index) => (
                        <div className="lv-gen-clinical-list-item" key={index}>
                            <span className="lv-gen-clinical-list-marker" aria-hidden="true" />
                            <div className="lv-gen-clinical-list-content">
                                <div className="lv-gen-clinical-list-label">{item.label}</div>
                                {item.value && (
                                    <div className="lv-gen-clinical-list-value">{item.value}</div>
                                )}
                                {item.description && (
                                    <div className="lv-gen-clinical-list-description">{item.description}</div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
