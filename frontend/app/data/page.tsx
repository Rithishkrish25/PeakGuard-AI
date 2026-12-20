"use client";
import { useRef, useState } from "react";
import { CheckCircle2, Download, FileUp, RefreshCw, XCircle } from "lucide-react";
import { api, downloadUrls, type RetrainResult, type UploadResult } from "@/lib/api";
import { fmtNum, fmtPct } from "@/lib/format";
import { InlineError } from "@/components/states";
import { Badge, Button, Card, CardHeader, TableWrap, Td, Th, cx } from "@/components/ui/primitives";

const SCHEMA: [string, string, string][] = [
  ["timestamp", "Yes", "ISO 8601 with timezone, e.g. 2026-12-14T09:15:00+05:30. 15-minute intervals match DISCOM demand metering."],
  ["load_kw", "Yes*", "Active power in kW. (*Or provide load_kva.)"],
  ["load_kva", "Yes*", "Apparent power in kVA — this is what demand charges are billed on. (*Or provide load_kw + power_factor.)"],
  ["power_factor", "Recommended", "0–1. Used to convert between kW and kVA."],
  ["temperature_c", "Recommended", "Ambient temperature — drives chiller / HVAC load."],
  ["production_level_pct", "Optional", "Factory utilisation 0–100%. Helps separate production peaks from weather peaks."],
  ["machine_group loads", "Optional", "Per-group kW columns (compressors, looms, chillers…) improve load-shift recommendations."],
];

export default function DataPage() {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrain, setRetrain] = useState<RetrainResult | null>(null);
  const [retraining, setRetraining] = useState(false);
  const [retrainError, setRetrainError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function doUpload(f: File) {
    setUploading(true); setError(null); setResult(null);
    try { setResult(await api.upload(f)); }
    catch (e) { setError(e instanceof Error ? e.message : "Upload failed."); }
    finally { setUploading(false); }
  }
  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    void doUpload(f);
  }
  async function doRetrain() {
    setRetraining(true); setRetrainError(null);
    try { setRetrain(await api.retrain()); }
    catch (e) { setRetrainError(e instanceof Error ? e.message : "Retrain request failed."); }
    finally { setRetraining(false); }
  }

  const previewCols = result?.preview[0] ? Object.keys(result.preview[0]) : result?.columns ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Data Upload</h2>
        <p className="mt-0.5 text-sm text-slate-400">Bring your own meter data. The file is validated by the API first — nothing is trained on invalid data.</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Expected CSV schema" sub="One row per metering interval"
            action={<a href={downloadUrls.sampleCsv} download className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-600/60 bg-slate-700/30 px-3 text-xs font-medium text-slate-100 hover:bg-slate-700/60"><Download className="h-3.5 w-3.5" aria-hidden /> Sample CSV</a>} />
          <TableWrap>
            <thead><tr><Th>Column</Th><Th>Required</Th><Th>Notes</Th></tr></thead>
            <tbody>
              {SCHEMA.map(([col, req, note]) => (
                <tr key={col} className="hover:bg-slate-700/20">
                  <Td><code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-teal-200">{col}</code></Td>
                  <Td>{req}</Td>
                  <Td className="text-xs leading-relaxed text-slate-400">{note}</Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Upload meter data" sub="CSV, validated server-side" />
            <div className="px-4 py-4 sm:px-5">
              <div
                role="button" tabIndex={0} aria-label="Choose or drop a CSV file to upload"
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files[0]); }}
                className={cx("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors",
                  dragging ? "border-teal-400 bg-teal-500/10" : "border-slate-600/70 bg-[#0d1420] hover:border-slate-500")}>
                <FileUp className="h-8 w-8 text-teal-300" aria-hidden />
                <p className="mt-3 text-sm font-semibold text-slate-100">{file ? file.name : "Drop your CSV here, or click to browse"}</p>
                <p className="mt-1 text-xs text-slate-400">{uploading ? "Uploading and validating…" : "Validation checks columns, timestamps, duplicates and numeric quality."}</p>
              </div>
              <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file"
                onChange={(e) => pick(e.target.files?.[0])} />
              {error ? <div className="mt-3"><InlineError message={error} onRetry={file ? () => void doUpload(file) : undefined} /></div> : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Retrain model" sub="Train on the latest accepted data" />
            <div className="space-y-3 px-4 py-4 sm:px-5">
              <p className="text-sm leading-relaxed text-slate-400">Retraining runs on the backend. The status below is exactly what the API reports — if it only queues a job, it will say so.</p>
              <Button onClick={() => void doRetrain()} disabled={retraining}>
                <RefreshCw className={cx("h-4 w-4", retraining && "animate-spin")} aria-hidden />
                {retraining ? "Requesting retrain…" : "Retrain model"}
              </Button>
              {retrainError ? <InlineError message={retrainError} onRetry={() => void doRetrain()} /> : null}
              {retrain ? (
                <p role="status" className="rounded-lg border border-slate-700/50 bg-[#111a2a] px-3 py-2.5 text-sm text-slate-200">
                  <Badge tone="teal" className="mr-2">{retrain.status}</Badge>
                  {retrain.message}{retrain.job_id ? <> · job <code className="text-teal-200">{retrain.job_id}</code></> : null}
                </p>
              ) : null}
            </div>
          </Card>
        </div>
      </div>

      {result ? (
        <Card>
          <CardHeader title="Validation result"
            sub={`${fmtNum(result.rows)} rows · ${result.columns.length} columns`}
            action={result.valid
              ? <Badge tone="teal"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Valid</Badge>
              : <Badge tone="critical"><XCircle className="h-3.5 w-3.5" aria-hidden /> Invalid</Badge>} />
          <div className="grid grid-cols-2 gap-3 px-4 py-4 sm:px-5 lg:grid-cols-4">
            {[
              ["Missing values", fmtPct(result.quality.missing_pct)],
              ["Duplicate timestamps", fmtNum(result.quality.duplicate_timestamps)],
              ["Date range", typeof result.quality.date_range === "string" ? result.quality.date_range : result.quality.date_range ? `${result.quality.date_range.start} → ${result.quality.date_range.end}` : "—"],
              ["Numeric columns", result.quality.numeric_columns_ok ? "OK" : "Problems found"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-700/50 bg-[#111a2a] px-3 py-2.5">
                <p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">{label}</p>
                <p className="mt-1 truncate text-sm font-bold tabular-nums text-slate-100" title={value}>{value}</p>
              </div>
            ))}
          </div>
          {result.issues.length ? (
            <div className="px-4 pb-4 sm:px-5">
              <p className="text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Issues</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-200">
                {result.issues.map((i) => <li key={i}>{i}</li>)}
              </ul>
            </div>
          ) : <p className="px-4 pb-4 text-sm text-teal-300 sm:px-5">No issues found. You can retrain the model on this data.</p>}
          {result.preview.length ? (
            <>
              <p className="border-t border-slate-700/40 px-4 pt-3 text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase sm:px-5">Preview (first rows)</p>
              <TableWrap>
                <thead><tr>{previewCols.map((c) => <Th key={c}>{c}</Th>)}</tr></thead>
                <tbody>
                  {result.preview.slice(0, 10).map((row, i) => (
                    <tr key={i} className="hover:bg-slate-700/20">
                      {previewCols.map((c) => <Td key={c}>{row[c] == null ? "—" : String(row[c])}</Td>)}
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
