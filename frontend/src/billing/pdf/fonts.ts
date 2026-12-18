// The brand's font for the PDF. Each weight comes in two files, Latin and Latin Extended, so a
// line falls back to the second for letters like ğ, ş and İ.
import { Font } from "@react-pdf/renderer";
import latin400 from "@fontsource/instrument-sans/files/instrument-sans-latin-400-normal.woff?url";
import latin600 from "@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff?url";
import latin700 from "@fontsource/instrument-sans/files/instrument-sans-latin-700-normal.woff?url";
import ext400 from "@fontsource/instrument-sans/files/instrument-sans-latin-ext-400-normal.woff?url";
import ext600 from "@fontsource/instrument-sans/files/instrument-sans-latin-ext-600-normal.woff?url";
import ext700 from "@fontsource/instrument-sans/files/instrument-sans-latin-ext-700-normal.woff?url";

Font.register({
  family: "Instrument Sans",
  fonts: [
    { src: latin400, fontWeight: 400 },
    { src: latin600, fontWeight: 600 },
    { src: latin700, fontWeight: 700 },
  ],
});
Font.register({
  family: "Instrument Sans Ext",
  fonts: [
    { src: ext400, fontWeight: 400 },
    { src: ext600, fontWeight: 600 },
    { src: ext700, fontWeight: 700 },
  ],
});
// Words aren't split across lines with hyphens.
Font.registerHyphenationCallback((word) => [word]);

export const FONT = ["Instrument Sans", "Instrument Sans Ext"];
