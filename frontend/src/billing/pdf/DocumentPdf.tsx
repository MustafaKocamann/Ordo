// The quote or invoice as a PDF page: laid out with @react-pdf/renderer's own elements.
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { PdfData } from "../documents/api";
import { PRINT } from "../../ui/tokens";
import { FONT } from "./fonts";

const INK = PRINT.ink;
const MUTED = PRINT.muted;
const RULE = PRINT.rule;
const SHADE = PRINT.shade;

const s = StyleSheet.create({
  page: { fontFamily: FONT, fontSize: 10, color: INK, padding: 48, paddingBottom: 64 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 22, marginBottom: 14 },
  bar: { width: 6, borderRadius: 2 },
  title: { fontSize: 26, fontWeight: 700 },
  number: { fontSize: 12, fontWeight: 600, color: MUTED, marginTop: 4 },
  dates: { alignItems: "flex-end", gap: 6, paddingTop: 6 },
  dateRow: { flexDirection: "row", gap: 10 },
  dateLabel: { color: MUTED, width: 80, textAlign: "right" },
  dateValue: { fontWeight: 600, width: 84, textAlign: "right" },
  recipient: { marginTop: 32, marginBottom: 24 },
  label: { fontSize: 9, fontWeight: 600, color: MUTED, marginBottom: 4 },
  organization: { fontSize: 13, fontWeight: 600 },
  head: {
    flexDirection: "row",
    backgroundColor: SHADE,
    borderRadius: 4,
    paddingVertical: 7,
    paddingHorizontal: 8,
    fontSize: 9,
    fontWeight: 600,
    color: MUTED,
  },
  row: {
    flexDirection: "row",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: RULE,
  },
  description: { flex: 1, paddingRight: 12 },
  quantity: { width: 50, textAlign: "right" },
  unitPrice: { width: 90, textAlign: "right" },
  amount: { width: 96, textAlign: "right" },
  totalRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: 14, paddingRight: 8 },
  totalLabel: { fontSize: 11, fontWeight: 600, marginRight: 24 },
  total: { fontSize: 14, fontWeight: 700, width: 120, textAlign: "right" },
  notes: { marginTop: 32, lineHeight: 1.45 },
  footer: { position: "absolute", left: 48, right: 48, bottom: 32, fontSize: 8, color: MUTED },
});

export function DocumentPdf({ data }: { data: PdfData }) {
  return (
    <Document title={data.number ? `${data.title} ${data.number}` : data.title}>
      <Page size="A4" style={s.page}>
        <View style={s.top}>
          <View>
            <View style={s.bars}>
              <View style={[s.bar, { height: 12, backgroundColor: PRINT.seaGreen }]} />
              <View style={[s.bar, { height: 18, backgroundColor: PRINT.marigold }]} />
              <View style={[s.bar, { height: 22, backgroundColor: PRINT.coral }]} />
            </View>
            <Text style={s.title}>{data.title}</Text>
            {data.number && <Text style={s.number}>{data.number}</Text>}
          </View>
          <View style={s.dates}>
            {data.dates.map((d) => (
              <View key={d.label} style={s.dateRow}>
                <Text style={s.dateLabel}>{d.label}</Text>
                <Text style={s.dateValue}>{d.value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={s.recipient}>
          <Text style={s.label}>{data.recipientLabel}</Text>
          <Text style={s.organization}>{data.organization ?? "–"}</Text>
          {data.contact && <Text>{data.contact}</Text>}
        </View>

        <View style={s.head} fixed>
          <Text style={s.description}>{data.headings.description}</Text>
          <Text style={s.quantity}>{data.headings.quantity}</Text>
          <Text style={s.unitPrice}>{data.headings.unitPrice}</Text>
          <Text style={s.amount}>{data.headings.amount}</Text>
        </View>
        {data.lines.map((line, i) => (
          <View key={i} style={s.row} wrap={false}>
            <Text style={s.description}>{line.description}</Text>
            <Text style={s.quantity}>{line.quantity}</Text>
            <Text style={s.unitPrice}>{line.unitPrice}</Text>
            <Text style={s.amount}>{line.amount}</Text>
          </View>
        ))}
        <View style={s.totalRow} wrap={false}>
          <Text style={s.totalLabel}>{data.totalLabel}</Text>
          <Text style={s.total}>{data.total}</Text>
        </View>

        {data.notes && (
          <View style={s.notes} wrap={false}>
            <Text style={s.label}>{data.notesLabel}</Text>
            <Text>{data.notes}</Text>
          </View>
        )}
        <Text style={s.footer} fixed>
          {data.footer}
        </Text>
      </Page>
    </Document>
  );
}
