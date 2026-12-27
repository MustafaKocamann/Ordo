import { useEffect, useId, useRef, useState } from "react";
import { ApiError, errorMessage, useRefreshAll } from "../api";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { Segmented } from "../ui/fields";
import {
  askModel,
  bytes,
  commitImport,
  KINDS,
  MAX_BYTES,
  previewImport,
  TOO_LARGE,
  withValue,
  type Kind,
  type Mapping,
  type Preview,
  type Result,
} from "./api";
import { Columns, Labelled, ModelOffer, Notice, ResultPanel, SectionHeading } from "./ImportParts";
import { PreviewTable } from "./PreviewTable";
import { readText } from "./readText";

type Source = "file" | "paste";
type Busy = "reading" | "asking" | "previewing" | "importing" | null;

/** Whether to offer the model for a file just read: only for columns the fixed rules don't know,
 * and only when it's set up. Decided once, on reading, so a new preview never brings it back. */
const offers = (answer: Preview) => !answer.known && !answer.settled && answer.model;

/** Reads the chosen file or the pasted rows, or says why it can't, before anything is sent. */
async function dataFrom(source: Source, file: File | null, pasted: string): Promise<string> {
  if (source === "file") {
    if (!file) throw new Error(t("Choose a file to import"));
    if (file.size > MAX_BYTES) throw new Error(t(TOO_LARGE));
    try {
      return await readText(file);
    } catch {
      throw new Error(t("This file couldn't be read. Save it as CSV and try again."));
    }
  }
  if (!pasted.trim()) throw new Error(t("Paste the rows to import"));
  if (bytes(pasted) > MAX_BYTES) throw new Error(t(TOO_LARGE));
  return pasted;
}

function DataForm({
  source,
  setSource,
  setFile,
  pasted,
  setPasted,
  kind,
  setKind,
  error,
  busy,
  onRead,
}: {
  source: Source;
  setSource: (s: Source) => void;
  setFile: (f: File | null) => void;
  pasted: string;
  setPasted: (s: string) => void;
  kind: Kind | "";
  setKind: (k: Kind | "") => void;
  error: string | null;
  busy: boolean;
  onRead: () => void;
}) {
  const id = useId();
  return (
    <form
      className="panel mb-4"
      aria-labelledby="import-data"
      onSubmit={(e) => {
        e.preventDefault();
        onRead();
      }}
    >
      <SectionHeading id="import-data">{t("The data")}</SectionHeading>
      <Segmented<Source>
        label={t("How the data comes in")}
        onPanel
        value={source}
        onChange={setSource}
        options={[
          { value: "file", label: t("Choose a file") },
          { value: "paste", label: t("Paste the rows") },
        ]}
      />
      <div className="mt-4 flex flex-col gap-4">
        {source === "file" ? (
          <Labelled id={`${id}-file`} label={t("CSV file")}>
            <input
              id={`${id}-file`}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              aria-describedby={`${id}-file-hint`}
              className="input max-w-xl file:mr-3 file:rounded-md file:border-0 file:bg-mist-tint file:px-3 file:py-1 file:font-medium file:text-ink"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p id={`${id}-file-hint`} className="text-[13px] text-ink-muted">
              {t(
                "A Salesforce Data Loader export, or any CSV with the column names on the first line. Up to 1 MB and 1,000 rows.",
              )}
            </p>
          </Labelled>
        ) : (
          <Labelled id={`${id}-paste`} label={t("Rows to import")}>
            <textarea
              id={`${id}-paste`}
              rows={8}
              aria-describedby={`${id}-paste-hint`}
              className="input font-mono !text-[14px]"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
            />
            <p id={`${id}-paste-hint`} className="text-[13px] text-ink-muted">
              {t("Copy the rows from a spreadsheet, with the column names on the first line.")}
            </p>
          </Labelled>
        )}
        <Labelled id={`${id}-kind`} label={t("What's in it")}>
          <select
            id={`${id}-kind`}
            className="input !w-72"
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind | "")}
          >
            <option value="">{t("Work it out from the columns")}</option>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {t(k.label)}
              </option>
            ))}
          </select>
        </Labelled>
        {error && <Notice tone="alert">{error}</Notice>}
        <div>
          {/* Never disabled while busy, as Save isn't: it keeps its focus and ignores a press. */}
          <button type="submit" className="btn btn-primary" aria-disabled={busy || undefined}>
            {busy ? t("Reading…") : t("Read the data")}
          </button>
        </div>
      </div>
    </form>
  );
}

/** The columns, and the preview with its button, once the data is read. */
function Working({
  preview,
  mapping,
  notice,
  busy,
  onKind,
  onMapping,
  onValue,
  onAccept,
}: {
  preview: Preview;
  mapping: Mapping | null;
  notice: string | null;
  busy: Busy;
  onKind: (kind: Kind) => void;
  onMapping: (mapping: Mapping) => void;
  onValue: (text: string, to: string) => void;
  onAccept: () => void;
}) {
  return (
    <>
      {!preview.known && !preview.settled && !preview.model && (
        <div className="mb-4">
          <Notice>{t("Ordo's model isn't set up, so map the columns yourself below.")}</Notice>
        </div>
      )}
      <Columns preview={preview} onKind={onKind} onMapping={onMapping} onValue={onValue} />
      {notice && (
        <div className="mb-4">
          <Notice tone="alert">{notice}</Notice>
        </div>
      )}
      {mapping && (
        <section className="panel" aria-labelledby="import-preview">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <SectionHeading id="import-preview">{t("Preview")}</SectionHeading>
            <button
              type="button"
              // Ordo's buttons have no disabled look of their own yet (open in docs/STATUS.md),
              // and this one is off in ordinary use, with nothing to add. While busy it isn't
              // disabled, so it keeps its focus, and a press is ignored.
              className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              // Off with nothing to add; after a 409 makes it so, focus goes to the Preview heading.
              // eslint-disable-next-line no-restricted-syntax -- off with nothing to add
              disabled={preview.counts.added === 0}
              aria-disabled={busy !== null || undefined}
              onClick={onAccept}
            >
              {busy === "importing"
                ? t("Importing…")
                : t("{{count}} records to import", { count: preview.counts.added })}
            </button>
          </div>
          <PreviewTable preview={preview} mapping={mapping} />
        </section>
      )}
    </>
  );
}

/** Import records: bring the data in, check what Ordo will do with each row, and accept. Nothing
 * is saved until then (docs/specs/import.md). */
export function ImportPage() {
  const refresh = useRefreshAll();
  const [source, setSource] = useState<Source>("file");
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState("");
  const [kind, setKind] = useState<Kind | "">("");
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [offered, setOffered] = useState(false);
  // With its kind, since the data may change while the import is out: it was saved all the same.
  const [result, setResult] = useState<{ kind: Kind; result: Result } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  // Only the latest request's answer is shown: an earlier one can arrive after it, or after the
  // data it was about has changed.
  const latest = useRef(0);

  // The heading focus goes to once the next answer is drawn: the offer, the columns or the result.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const heading = focusNext.current && document.getElementById(focusNext.current);
    if (!heading) return;
    heading.focus();
    focusNext.current = null;
  });

  async function show(request: Promise<Preview>, mine: number) {
    const answer = await request;
    if (mine !== latest.current) return;
    setPreview(answer);
    setMapping(answer.mapping);
  }

  /** The preview was of the data as it was, so once that changes or can't be read, it goes, and
   * its button with it: what it showed is no longer what would be imported. A request still out
   * is about the data before, so its answer is dropped. */
  function forget() {
    latest.current++;
    setText(null);
    setPreview(null);
    setMapping(null);
    setOffered(false);
    setNotice(null);
    setError(null);
    setBusy(null);
  }

  function changeSource(next: Source) {
    setSource(next);
    forget();
  }

  function changeFile(next: File | null) {
    setFile(next);
    forget();
  }

  function changePasted(next: string) {
    setPasted(next);
    forget();
  }

  async function read() {
    if (busy) return;
    forget();
    const mine = latest.current;
    let data: string;
    try {
      data = await dataFrom(source, file, pasted);
    } catch (e) {
      if (mine === latest.current) setError((e as Error).message);
      return;
    }
    if (mine !== latest.current) return;
    setBusy("reading");
    try {
      const answer = await previewImport(data, kind || undefined);
      if (mine !== latest.current) return;
      setText(data);
      setPreview(answer);
      setMapping(answer.mapping);
      setResult(null);
      setOffered(offers(answer));
      focusNext.current = offers(answer) ? "import-model" : "import-columns";
    } catch (e) {
      if (mine === latest.current) setError(errorMessage(e));
    } finally {
      if (mine === latest.current) setBusy(null);
    }
  }

  async function remap(next: Mapping | null, nextKind?: Kind) {
    if (text === null) return;
    const mine = ++latest.current;
    const before = preview?.mapping ?? null;
    setNotice(null);
    if (next) setMapping(next);
    setBusy("previewing");
    try {
      await show(previewImport(text, nextKind, next ?? undefined), mine);
    } catch (e) {
      if (mine !== latest.current) return;
      setNotice(errorMessage(e));
      // The preview below is still of the mapping before, so the boxes show that one again.
      setMapping(before);
    } finally {
      if (mine === latest.current) setBusy(null);
    }
  }

  async function ask() {
    if (text === null || busy) return;
    const mine = ++latest.current;
    setBusy("asking");
    setNotice(null);
    try {
      const { mapping: planned } = await askModel(text, kind || undefined);
      if (mine !== latest.current) return;
      await show(previewImport(text, undefined, planned), mine);
    } catch (e) {
      if (mine === latest.current) setNotice(errorMessage(e));
    } finally {
      if (mine === latest.current) {
        setOffered(false);
        setBusy(null);
        focusNext.current = "import-columns";
      }
    }
  }

  async function accept() {
    if (text === null || !preview || !mapping || busy) return;
    const mine = latest.current;
    setBusy("importing");
    setNotice(null);
    try {
      setResult({
        kind: mapping.kind,
        result: await commitImport(text, mapping, preview.counts.added),
      });
      void refresh();
      focusNext.current = "import-result";
    } catch (e) {
      if (mine !== latest.current) return;
      if (e instanceof ApiError && e.code === "import_changed") {
        // The preview is read again first, since reading it clears the message. Its count may now
        // be 0, which turns the button off, so focus goes to the heading above it.
        focusNext.current = "import-preview";
        await remap(mapping);
      }
      setNotice(errorMessage(e));
    } finally {
      if (mine === latest.current) setBusy(null);
    }
  }

  function startAgain() {
    forget();
    setResult(null);
    setFile(null);
    setPasted("");
    setKind("");
    focusNext.current = "import-data";
  }

  function mapByHand() {
    if (busy) return;
    // The offer, and the button pressed in it, go: focus goes to the columns that take its place.
    focusNext.current = "import-columns";
    setOffered(false);
  }

  const offer = preview !== null && offered;
  const current = preview && mapping ? { ...preview, mapping } : preview;
  return (
    <>
      <PageHeader
        title={t("Import records")}
        sub={t(
          "Bring in organizations, contacts, deals or products from a CSV file or pasted rows. Nothing is saved until you accept the preview.",
        )}
      />
      {result ? (
        <ResultPanel kind={result.kind} result={result.result} onMore={startAgain} />
      ) : (
        <>
          <DataForm
            source={source}
            setSource={changeSource}
            setFile={changeFile}
            pasted={pasted}
            setPasted={changePasted}
            kind={kind}
            setKind={setKind}
            error={error}
            busy={busy === "reading"}
            onRead={read}
          />
          {offer && <ModelOffer busy={busy === "asking"} onAsk={ask} onSelf={mapByHand} />}
          {current && !offer && (
            <Working
              preview={current}
              mapping={mapping}
              notice={notice}
              busy={busy}
              onKind={(k) => remap(null, k)}
              onMapping={(m) => remap(m)}
              onValue={(value, to) => {
                const which = mapping?.kind === "deals" ? "stage" : "status";
                if (mapping) void remap(withValue(mapping, which, value, to));
              }}
              onAccept={accept}
            />
          )}
        </>
      )}
    </>
  );
}
