import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, Sparkles } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { ankiExportCredits } from '@/config/learning-plans';
import { ApiError, apiGet, apiPost } from '@/lib/api-client';
import { deterministicPdfRequestId, learningPdfFingerprint } from '@/lib/pdf-request-id';
import { normalizeCreditVideos } from '@/lib/credit-video';
import {
  LEARNING_SOURCE_TYPES,
  type LearningItem,
  type LearningSourceType,
} from '@/lib/learning';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type ExportFormat = 'pdf' | 'anki';
type ExportKind = LearningItem['kind'];

const ALL_KINDS: readonly ExportKind[] = ['word', 'sentence'];
const ALL_SOURCES: readonly LearningSourceType[] = LEARNING_SOURCE_TYPES;

function toggleItem<T>(list: T[], value: T, checked: boolean) {
  if (checked) return list.includes(value) ? list : [...list, value];
  return list.filter((item) => item !== value);
}

function dateInputValue(date: Date) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

function dateRangeIso(start: string, end: string) {
  const exclusiveEnd = new Date(`${end}T00:00:00`);
  exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
  return {
    startIso: new Date(`${start}T00:00:00`).toISOString(),
    endIso: exclusiveEnd.toISOString(),
  };
}

function filterExportRecords(
  records: readonly LearningItem[],
  kinds: readonly ExportKind[],
  sources: readonly LearningSourceType[]
) {
  return records.filter((item) => {
    const sourceType =
      item.sourceType || (item.videoId ? 'youtube' : 'dictionary');
    return kinds.includes(item.kind) && sources.includes(sourceType);
  });
}

const PAID_LEARNING_PDF_KEY = 'tubitle.library.paidPdfIds';

function readPaidPdfIds(): Set<string> {
  try {
    const raw = localStorage.getItem(PAID_LEARNING_PDF_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function recordPaidPdfId(id: string): Set<string> {
  const next = readPaidPdfIds();
  next.delete(id);
  next.add(id);
  const trimmed = [...next].slice(-200);
  try {
    localStorage.setItem(PAID_LEARNING_PDF_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors; server-side idempotency still prevents double-charging.
  }
  return new Set(trimmed);
}

export function LearningExportDialog() {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [today, setToday] = useState('');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [kinds, setKinds] = useState<ExportKind[]>([...ALL_KINDS]);
  const [sources, setSources] = useState<LearningSourceType[]>([
    ...ALL_SOURCES,
  ]);
  const [empty, setEmpty] = useState(false);
  const [paidPdfIds, setPaidPdfIds] = useState<Set<string>>(() => new Set());
  const [currentPdfRequestId, setCurrentPdfRequestId] = useState<string | null>(
    null
  );
  const pdfRequest = useRef<{ range: string; id: string } | null>(null);
  const validRange = Boolean(start && end && start <= end);
  useEffect(() => {
    if (open) setPaidPdfIds(readPaidPdfIds());
  }, [open]);
  const preview = useQuery({
    queryKey: ['learning-export-preview', start, end],
    enabled: open && validRange,
    staleTime: 30_000,
    queryFn: async () => {
      const { startIso, endIso } = dateRangeIso(start, end);
      const params = new URLSearchParams({ start: startIso, end: endIso });
      return apiGet<LearningItem[]>(`/api/learning/export?${params}`);
    },
  });
  const matchedRecords = useMemo(
    () =>
      preview.data ? filterExportRecords(preview.data, kinds, sources) : null,
    [preview.data, kinds, sources]
  );
  const matchedCount = matchedRecords?.length ?? 0;
  const currentLocale = getLocale();
  useEffect(() => {
    if (!open || format !== 'pdf' || !matchedRecords?.length) {
      setCurrentPdfRequestId(null);
      return;
    }
    let cancelled = false;
    void deterministicPdfRequestId(
      learningPdfFingerprint(currentLocale, matchedRecords)
    ).then((id) => {
      if (!cancelled) setCurrentPdfRequestId(id);
    });
    return () => {
      cancelled = true;
    };
  }, [open, format, currentLocale, matchedRecords]);
  const isPaidPdf =
    format === 'pdf' &&
    Boolean(currentPdfRequestId && paidPdfIds.has(currentPdfRequestId));
  const requiredCredits =
    format === 'anki'
      ? ankiExportCredits(matchedCount)
      : matchedCount > 0 && !isPaidPdf
        ? 1
        : 0;

  const download = useMutation({
    mutationFn: async ({
      start,
      end,
      format,
      kinds,
      sources,
    }: {
      start: string;
      end: string;
      format: ExportFormat;
      kinds: ExportKind[];
      sources: LearningSourceType[];
    }) => {
      const { startIso, endIso } = dateRangeIso(start, end);
      const params = new URLSearchParams({ start: startIso, end: endIso });
      const records =
        preview.data ??
        (await apiGet<LearningItem[]>(`/api/learning/export?${params}`));
      const filtered = filterExportRecords(records, kinds, sources);
      if (!filtered.length) return false;

      const range = `${format}/${start}/${end}/${kinds.join(',')}/${sources.join(',')}`;
      if (pdfRequest.current?.range !== range)
        pdfRequest.current = { range, id: crypto.randomUUID() };
      const requestId = pdfRequest.current.id;

      if (format === 'anki') {
        await apiPost('/api/credits', {
          requestId,
          action: 'anki',
          exportFilter: {
            start: startIso,
            end: endIso,
            kinds,
            sources,
          },
          videos: normalizeCreditVideos(filtered),
        });
        const { downloadLearningAnki } = await import('@/lib/learning-anki');
        downloadLearningAnki(filtered, start, end);
      } else {
        const locale = getLocale();
        const pdfRequestId = await deterministicPdfRequestId(
          learningPdfFingerprint(locale, filtered)
        );
        const { downloadLearningPdf } = await import('@/lib/learning-pdf');
        await downloadLearningPdf(
          filtered,
          start,
          end,
          locale,
          async () => {
            await apiPost('/api/credits', {
              requestId: pdfRequestId,
              action: 'pdf',
              videos: normalizeCreditVideos(filtered),
            });
          }
        );
        setPaidPdfIds(recordPaidPdfId(pdfRequestId));
      }
      return true;
    },
    onSuccess: (downloaded) => {
      setEmpty(!downloaded);
      if (downloaded) {
        pdfRequest.current = null;
        setOpen(false);
      }
    },
  });

  const onOpenChange = (nextOpen: boolean) => {
    if (download.isPending) return;
    if (nextOpen) {
      const now = new Date();
      const lastWeek = new Date(now);
      lastWeek.setDate(now.getDate() - 6);
      setToday(dateInputValue(now));
      setStart(dateInputValue(lastWeek));
      setEnd(dateInputValue(now));
      setKinds([...ALL_KINDS]);
      setSources([...ALL_SOURCES]);
      setEmpty(false);
      download.reset();
    }
    setOpen(nextOpen);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !download.isPending &&
      start &&
      end &&
      start <= end &&
      kinds.length > 0 &&
      sources.length > 0
    ) {
      setEmpty(false);
      download.mutate({ start, end, format, kinds, sources });
    }
  };

  const kindOptions: Array<{ value: ExportKind; label: string }> = [
    { value: 'word', label: m['tubitle.library.word']() },
    { value: 'sentence', label: m['tubitle.library.sentence']() },
  ];

  const sourceOptions: Array<{ value: LearningSourceType; label: string }> = [
    { value: 'youtube', label: m['tubitle.library.sourceYoutube']() },
    { value: 'web', label: m['tubitle.library.sourceWeb']() },
    { value: 'epub', label: m['tubitle.library.sourceEpub']() },
    { value: 'dictionary', label: m['tubitle.library.sourceDictionary']() },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        type="button"
        className="tt-export"
        aria-label={m['tubitle.library.export']()}
        title={m['tubitle.library.export']()}
      >
        <Download size={17} />
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{m['tubitle.library.export']()}</DialogTitle>
          <DialogDescription>
            {m['tubitle.library.pdf.description']()}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={submit}
          aria-busy={download.isPending}
        >
          <div className="grid gap-1.5">
            <label htmlFor="learning-export-format">
              {m['tubitle.library.export.format']()}
            </label>
            <Select<ExportFormat>
              value={format}
              disabled={download.isPending}
              onValueChange={(value) => {
                if (!value) return;
                setFormat(value);
                download.reset();
              }}
            >
              <SelectTrigger id="learning-export-format" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pdf">PDF</SelectItem>
                <SelectItem value="anki">Anki (.tsv)</SelectItem>
              </SelectContent>
            </Select>
            {format === 'pdf' && (
              <p className="text-muted-foreground text-sm">
                {m['tubitle.library.pdf.cost']()}
              </p>
            )}
            {format === 'anki' && (
              <>
                <p className="text-muted-foreground text-sm">
                  {m['tubitle.library.anki.cost']()}
                </p>
                <p className="text-muted-foreground text-sm">
                  {m['tubitle.library.anki.instructions']()}
                </p>
              </>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              {m['tubitle.library.pdf.start']()}
              <Input
                type="date"
                required
                value={start}
                max={end || today}
                disabled={download.isPending}
                onChange={(event) => {
                  setStart(event.target.value);
                  setEmpty(false);
                  download.reset();
                }}
              />
            </label>
            <label className="grid gap-1.5">
              {m['tubitle.library.pdf.end']()}
              <Input
                type="date"
                required
                value={end}
                min={start || undefined}
                max={today}
                disabled={download.isPending}
                onChange={(event) => {
                  setEnd(event.target.value);
                  setEmpty(false);
                  download.reset();
                }}
              />
            </label>
          </div>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">
              {m['tubitle.library.export.kinds']()}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {kindOptions.map((option) => {
                const checked = kinds.includes(option.value);
                return (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm transition-colors hover:border-primary/50"
                  >
                    <Checkbox
                      checked={checked}
                      disabled={download.isPending}
                      onCheckedChange={(next) => {
                        setKinds((prev) =>
                          toggleItem(prev, option.value, Boolean(next))
                        );
                        setEmpty(false);
                        download.reset();
                      }}
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">
              {m['tubitle.library.export.sources']()}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {sourceOptions.map((option) => {
                const checked = sources.includes(option.value);
                return (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm transition-colors hover:border-primary/50"
                  >
                    <Checkbox
                      checked={checked}
                      disabled={download.isPending}
                      onCheckedChange={(next) => {
                        setSources((prev) =>
                          toggleItem(prev, option.value, Boolean(next))
                        );
                        setEmpty(false);
                        download.reset();
                      }}
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {matchedRecords !== null && (
            <div className="grid gap-2">
              <div
                role="status"
                className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
              >
                {matchedCount > 0
                  ? isPaidPdf
                    ? m['tubitle.library.pdf.freeRedownload']({
                        count: matchedCount,
                      })
                    : m['tubitle.library.anki.preview']({
                        count: matchedCount,
                        credits: requiredCredits,
                      })
                  : m['tubitle.library.pdf.empty']()}
              </div>
              {format === 'anki' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Sparkles
                      className="size-3.5 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>{m['tubitle.library.anki.freePracticeHint']()}</span>
                  </span>
                  <Link
                    href="/settings/practice"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <span>{m['tubitle.library.anki.freePracticeCta']()}</span>
                    <ArrowRight className="size-3" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          )}
          {empty && matchedRecords === null && (
            <p role="status">{m['tubitle.library.pdf.empty']()}</p>
          )}
          {download.isError && (
            <p role="alert" className="text-destructive">
              {download.error instanceof ApiError &&
              download.error.message === 'INSUFFICIENT_CREDITS'
                ? m['settings.credits.insufficient']()
                : format === 'anki'
                  ? m['tubitle.library.anki.error']()
                  : m['tubitle.library.pdf.error']()}
            </p>
          )}
          <DialogFooter>
            <DialogClose
              render={
                <Button
                  variant="outline"
                  type="button"
                  disabled={download.isPending}
                />
              }
            >
              {m['common.confirm.cancel']()}
            </DialogClose>
            <Button
              type="submit"
              disabled={
                !validRange ||
                kinds.length === 0 ||
                sources.length === 0 ||
                (matchedRecords !== null && matchedCount === 0) ||
                download.isPending
              }
            >
              {format === 'anki'
                ? download.isPending
                  ? m['tubitle.library.anki.preparing']()
                  : m['tubitle.library.anki.title']()
                : download.isPending
                  ? m['tubitle.library.pdf.preparing']()
                  : m['tubitle.library.pdf.title']()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
