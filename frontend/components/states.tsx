"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { API_BASE } from "@/lib/api";

export interface AsyncState<T> {
  data: T | null; error: string | null; loading: boolean; reload: () => void;
}

/** Client-side fetch hook: loading → data | honest error. Never fabricates. */
export function useApi<T>(fetcher: () => Promise<T>, deps: readonly unknown[] = []): AsyncState<T> {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => { fetcherRef.current = fetcher; });
  const key = `${JSON.stringify(deps)}#${tick}`;

  useEffect(() => {
    let alive = true;
    fetcherRef.current().then(
      (data) => { if (alive) setResult({ key, data, error: null }); },
      (e: unknown) => {
        if (alive) setResult({ key, data: null, error: e instanceof Error ? e.message : "Unexpected error while contacting the API." });
      },
    );
    return () => { alive = false; };
  }, [key]);

  const fresh = result?.key === key;
  return {
    data: result?.data ?? null,
    error: fresh ? result.error : null,
    loading: !fresh,
    reload: () => setTick((t) => t + 1),
  };
}

export function ErrorState({ message, onRetry, title = "PeakGuard API unavailable" }: {
  message: string; onRetry: () => void; title?: string;
}) {
  return (
    <Card className="mx-auto max-w-xl p-6 text-center sm:p-8">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40">
        <WifiOff className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="text-base font-semibold text-slate-50">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">{message}</p>
      <p className="mt-3 text-xs text-slate-500">
        No placeholder data is shown. Start the FastAPI backend (expected at{" "}
        <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{API_BASE}</code>) and retry.
      </p>
      <Button onClick={onRetry} className="mt-5"><RefreshCw className="h-4 w-4" aria-hidden /> Retry connection</Button>
    </Card>
  );
}

export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry ? <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Retry</Button> : null}
    </div>
  );
}

export function PageSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading live data" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: cards }).map((_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-72" />
      <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-400">{body}</p>
    </div>
  );
}
