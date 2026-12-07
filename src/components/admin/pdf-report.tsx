"use client"

import { Document, Page, Text, View, StyleSheet, Svg, Circle, Path, Font } from "@react-pdf/renderer"
import { format } from "date-fns"
import { SPICE_LEVELS } from "@/lib/utils"
import type { TotalItem } from "./kitchen-summary"

// Liberation Sans (SIL OFL, in public/fonts) looks like Helvetica but, unlike the PDF's built-in
// Helvetica, has letters such as ı, ł, ş or Cyrillic, so every guest's name prints correctly.
const FONT_DIR = typeof window === "undefined" ? "public/fonts" : "/fonts"
Font.register({
    family: "Liberation Sans",
    fonts: [
        { src: `${FONT_DIR}/LiberationSans-Regular.ttf` },
        { src: `${FONT_DIR}/LiberationSans-Bold.ttf`, fontWeight: "bold" },
        { src: `${FONT_DIR}/LiberationSans-Italic.ttf`, fontStyle: "italic" },
        { src: `${FONT_DIR}/LiberationSans-BoldItalic.ttf`, fontWeight: "bold", fontStyle: "italic" },
    ],
})
// Names are printed whole, not split with hyphens
Font.registerHyphenationCallback((word) => [word])

// The app's palette (globals.css), so the PDF looks like the rest of ZestOrder
const C = {
    ink: "#111111",
    text: "#333333",
    muted: "#6b6b6b",
    label: "#8c8c8c",
    line: "#e2e2e0",
    hair: "#ecebe8",
    panel: "#f5f4f1",
    zest: "#e8590c",
    spice: "#8a3b12",
    spiceBg: "#fbede4",
}

const s = StyleSheet.create({
    page: { paddingTop: 40, paddingBottom: 64, paddingHorizontal: 44, fontFamily: "Liberation Sans", fontSize: 9.5, color: C.text, backgroundColor: "#ffffff" },

    // Brand row
    brandRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.hair, borderBottomStyle: "solid" },
    brand: { flexDirection: "row", alignItems: "center", gap: 6 },
    brandName: { fontSize: 11, fontWeight: "bold", color: C.ink, letterSpacing: -0.3 },
    generated: { fontSize: 8, color: C.label },

    // Title block
    titleBlock: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 26, gap: 24 },
    eyebrow: { fontSize: 7.5, fontWeight: "bold", color: C.zest, textTransform: "uppercase", letterSpacing: 1.4 },
    title: { fontSize: 26, fontWeight: "bold", color: C.ink, letterSpacing: -0.8, marginTop: 6, lineHeight: 1.1 },
    eventTitle: { fontSize: 11, color: C.muted, marginTop: 4 },
    venue: { alignItems: "flex-end", maxWidth: 210 },
    venueLabel: { fontSize: 7.5, color: C.label, textTransform: "uppercase", letterSpacing: 1 },
    venueName: { fontSize: 11, fontWeight: "bold", color: C.ink, marginTop: 3, textAlign: "right" },
    venueAddress: { fontSize: 8.5, color: C.muted, marginTop: 2, lineHeight: 1.4, textAlign: "right" },

    // Stats
    stats: { flexDirection: "row", gap: 8, marginTop: 22 },
    stat: { flex: 1, backgroundColor: C.panel, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
    statLabel: { fontSize: 7.5, color: C.label, textTransform: "uppercase", letterSpacing: 1 },
    statValue: { fontSize: 16, fontWeight: "bold", color: C.ink, marginTop: 4, letterSpacing: -0.3 },

    // Sections
    sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 30, marginBottom: 6 },
    sectionTitle: { fontSize: 8, fontWeight: "bold", color: C.ink, textTransform: "uppercase", letterSpacing: 1.4 },
    sectionHint: { fontSize: 8, color: C.label },

    // Kitchen summary table
    th: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line, borderBottomStyle: "solid" },
    thText: { fontSize: 7.5, color: C.label, textTransform: "uppercase", letterSpacing: 0.8 },
    row: { flexDirection: "row", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.hair, borderBottomStyle: "solid" },
    colQty: { width: 38 },
    colCode: { width: 48 },
    colDish: { flex: 1 },
    qtyBig: { fontSize: 12, fontWeight: "bold", color: C.zest },
    code: { fontSize: 8.5, color: C.label, marginTop: 2 },
    dish: { fontSize: 10, fontWeight: "bold", color: C.ink, marginTop: 1 },
    option: { fontWeight: "normal", color: C.muted },
    pref: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5, marginTop: 4 },
    prefGuest: { fontSize: 8, color: C.muted },
    spiceTag: { fontSize: 7, color: C.spice, backgroundColor: C.spiceBg, borderRadius: 6, paddingVertical: 1.5, paddingHorizontal: 5 },
    noteText: { fontSize: 8, color: C.text, fontStyle: "italic" },
    totalRow: { flexDirection: "row", paddingTop: 8 },
    totalLabel: { fontSize: 9.5, fontWeight: "bold", color: C.ink },

    // Guest orders
    guest: { borderWidth: 1, borderColor: C.line, borderStyle: "solid", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, marginTop: 8 },
    guestHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 6, marginBottom: 2, borderBottomWidth: 1, borderBottomColor: C.hair, borderBottomStyle: "solid" },
    guestName: { fontSize: 11, fontWeight: "bold", color: C.ink },
    guestNum: { color: C.label, fontWeight: "normal" },
    guestMeta: { fontSize: 8, color: C.muted },
    line: { flexDirection: "row", paddingTop: 5 },
    lineQty: { width: 26, fontSize: 9.5, fontWeight: "bold", color: C.zest },
    lineCode: { width: 40, fontSize: 8.5, color: C.label, marginTop: 1 },
    lineBody: { flex: 1 },
    lineName: { fontSize: 9.5, color: C.ink },
    linePrice: { width: 56, fontSize: 9, color: C.muted, textAlign: "right" },
    orderNote: { marginTop: 8, backgroundColor: C.panel, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 9 },
    orderNoteLabel: { fontSize: 7, color: C.label, textTransform: "uppercase", letterSpacing: 1 },
    orderNoteText: { fontSize: 8.5, color: C.text, marginTop: 2, lineHeight: 1.4 },

    empty: { marginTop: 10, fontSize: 9.5, color: C.muted },

    footer: { position: "absolute", left: 44, right: 44, bottom: 28, flexDirection: "row", justifyContent: "space-between", paddingTop: 8, borderTopWidth: 1, borderTopColor: C.hair, borderTopStyle: "solid", fontSize: 7.5, color: C.label },
})

const euro = (n: number) => `${n.toFixed(2).replace(".", ",")} €`

/** The price a guest paid for one of this line: the price saved with the order, else the menu's */
function unitPrice(item: any) {
    if (item.priceSnapshot > 0) return item.priceSnapshot
    if (item.optionPrice > 0) return item.optionPrice
    return item.menuItem?.price || item.bundle?.price || 0
}

function ZestMark({ size = 14 }: { size?: number }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            <Circle cx="12" cy="12" r="9.5" stroke={C.zest} strokeWidth={1.8} fill="none" />
            <Path d="M12 2.5v19M2.5 12h19M5.3 5.3l13.4 13.4M18.7 5.3 5.3 18.7" stroke={C.zest} strokeWidth={1.8} fill="none" />
        </Svg>
    )
}

/** "German · Spicy" (the same wording as the kitchen summary) */
function spiceLabel(scale: string, level: number) {
    const key = scale === "INDIAN" ? "INDIAN" : "GERMAN"
    return `${key === "INDIAN" ? "Indian" : "German"} · ${SPICE_LEVELS[key][level] ?? level}`
}

function SpiceTag({ scale, level }: { scale: string; level: number }) {
    return <Text style={s.spiceTag}>{spiceLabel(scale, level)}</Text>
}

export function MasterOrderPDF({ event, totals = [], orders = [] }: { event: any; totals?: TotalItem[]; orders?: any[] }) {
    const generated = format(new Date(), "d MMM yyyy, HH:mm")
    const dishes = totals.reduce((n, t) => n + t.qty, 0)
    const orderTotal = (order: any) => order.items.reduce((sum: number, item: any) => sum + unitPrice(item) * item.qty, 0)
    const grandTotal = orders.reduce((sum, o) => sum + orderTotal(o), 0)
    const heading = event.pdfHeaderTitle || "New Party Order"

    return (
        <Document title={`${heading} – ${event.title}`} author="ZestOrder" creator="ZestOrder" producer="ZestOrder">
            <Page size="A4" style={s.page}>
                <View style={s.brandRow}>
                    <View style={s.brand}>
                        <ZestMark />
                        <Text style={s.brandName}>ZestOrder</Text>
                    </View>
                    <Text style={s.generated}>Generated {generated}</Text>
                </View>

                <View style={s.titleBlock}>
                    <View style={{ flex: 1 }}>
                        <Text style={s.eyebrow}>{event.pdfReportTitle || "Master order summary"}</Text>
                        <Text style={s.title}>{heading}</Text>
                        {event.title && event.title !== heading && <Text style={s.eventTitle}>{event.title}</Text>}
                    </View>
                    {(event.restaurantName || event.pdfAddress) && (
                        <View style={s.venue}>
                            <Text style={s.venueLabel}>{event.pdfRestaurantLabel || "Restaurant"}</Text>
                            {event.restaurantName && <Text style={s.venueName}>{event.restaurantName}</Text>}
                            {event.pdfAddress && <Text style={s.venueAddress}>{event.pdfAddress}</Text>}
                        </View>
                    )}
                </View>

                <View style={s.stats}>
                    {[
                        ["Guests", String(orders.length)],
                        ["Dishes", String(dishes)],
                        ["Total", euro(grandTotal)],
                    ].map(([label, value]) => (
                        <View key={label} style={s.stat}>
                            <Text style={s.statLabel}>{label}</Text>
                            <Text style={s.statValue}>{value}</Text>
                        </View>
                    ))}
                </View>

                {/* What the kitchen makes, all guests together */}
                <View style={s.sectionHead}>
                    <Text style={s.sectionTitle}>Kitchen summary</Text>
                    <Text style={s.sectionHint}>All guests together</Text>
                </View>
                {totals.length === 0 ? (
                    <Text style={s.empty}>No orders yet.</Text>
                ) : (
                    <View>
                        <View style={s.th}>
                            <Text style={[s.thText, s.colQty]}>Qty</Text>
                            <Text style={[s.thText, s.colCode]}>Code</Text>
                            <Text style={[s.thText, s.colDish]}>Dish and requests</Text>
                        </View>
                        {totals.map((t, i) => (
                            <View key={i} style={s.row} wrap={false}>
                                <Text style={[s.qtyBig, s.colQty]}>{t.qty}×</Text>
                                <Text style={[s.code, s.colCode]}>{t.code}</Text>
                                <View style={s.colDish}>
                                    <Text style={s.dish}>
                                        {t.name}
                                        {t.optionLabel ? <Text style={s.option}>{`  ·  ${t.optionLabel}`}</Text> : null}
                                    </Text>
                                    {t.notes.map((n, j) => (
                                        <View key={j} style={s.pref}>
                                            <Text style={s.prefGuest}>{n.guest}</Text>
                                            {n.spice > 0 && <SpiceTag scale={n.scale} level={n.spice} />}
                                            {n.note && <Text style={s.noteText}>“{n.note}”</Text>}
                                        </View>
                                    ))}
                                </View>
                            </View>
                        ))}
                        <View style={s.totalRow} wrap={false}>
                            <Text style={[s.qtyBig, s.colQty, { color: C.ink }]}>{dishes}×</Text>
                            <Text style={s.colCode} />
                            <Text style={[s.totalLabel, s.colDish, { marginTop: 2 }]}>Dishes in total</Text>
                        </View>
                    </View>
                )}

                {/* Each guest's order */}
                {orders.length > 0 && (
                    <View>
                        <View style={s.sectionHead} minPresenceAhead={80}>
                            <Text style={s.sectionTitle}>{event.pdfSectionTitle || "Detailed orders"}</Text>
                            <Text style={s.sectionHint}>{orders.length} {orders.length === 1 ? "guest" : "guests"}</Text>
                        </View>
                        {orders.map((order: any, idx: number) => {
                            const count = order.items.reduce((n: number, i: any) => n + i.qty, 0)
                            return (
                                <View key={order.id ?? idx} style={s.guest} wrap={false}>
                                    <View style={s.guestHead}>
                                        <Text style={s.guestName}>
                                            <Text style={s.guestNum}>{idx + 1}.  </Text>
                                            {order.guestName}
                                        </Text>
                                        <Text style={s.guestMeta}>
                                            {count} {count === 1 ? "dish" : "dishes"}  ·  {euro(orderTotal(order))}
                                        </Text>
                                    </View>
                                    {order.items.map((item: any, i: number) => (
                                        <View key={i} style={s.line}>
                                            <Text style={s.lineQty}>{item.qty}×</Text>
                                            <Text style={s.lineCode}>{item.codeSnapshot}</Text>
                                            <View style={s.lineBody}>
                                                <Text style={s.lineName}>
                                                    {item.nameSnapshot}
                                                    {item.optionLabel ? <Text style={s.option}>{`  ·  ${item.optionLabel}`}</Text> : null}
                                                </Text>
                                                {(item.spiceLevel > 0 || item.note) && (
                                                    <View style={s.pref}>
                                                        {item.spiceLevel > 0 && <SpiceTag scale={item.spiceScale} level={item.spiceLevel} />}
                                                        {item.note && <Text style={s.noteText}>“{item.note}”</Text>}
                                                    </View>
                                                )}
                                            </View>
                                            <Text style={s.linePrice}>{euro(unitPrice(item) * item.qty)}</Text>
                                        </View>
                                    ))}
                                    {order.notes && (
                                        <View style={s.orderNote}>
                                            <Text style={s.orderNoteLabel}>Note</Text>
                                            <Text style={s.orderNoteText}>{order.notes}</Text>
                                        </View>
                                    )}
                                </View>
                            )
                        })}
                    </View>
                )}

                <View style={s.footer} fixed>
                    <Text>{[event.title, event.restaurantName].filter(Boolean).join("  ·  ")}  ·  Made with ZestOrder</Text>
                    <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
                </View>
            </Page>
        </Document>
    )
}
