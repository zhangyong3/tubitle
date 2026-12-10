import { useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';

import { ApiError, apiGet, apiPost } from '@/lib/api-client';
import { normalizeCreditVideos } from '@/lib/credit-video';
import type { LearningItem } from '@/lib/learning';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Button } from '@/components/ui/button';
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

function dateInputValue(date: Date) {
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return parts
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

export function LearningExportDialog() {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [today, setToday] = useState('');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [empty, setEmpty] = useState(false);
  const pdfRequest = useRef<{ range: string; id: string } | null>(null);
  const download = useMutation({
    mutationFn: async ({
      start,
      end,
      format,
    }: {
      start: string;
      end: string;
      format: ExportFormat;
    }) => {
      const exclusiveEnd = new Date(`${end}T00:00:00`);
      exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
      const params = new URLSearchParams({
        start: new Date(`${start}T00:00:00`).toISOString(),
        end: exclusiveEnd.toISOString(),
      });
      const records = await apiGet<LearningItem[]>(
        `/api/learning/export?${params}`
      );
      if (!records.length) return false;

      if (format === 'anki') {
        const { downloadLearningAnki } = await import('@/lib/learning-anki');
        downloadLearningAnki(records, start, end);
      } else {
        const { downloadLearningPdf } = await import('@/lib/learning-pdf');
        const range = `${start}/${end}`;
        if (pdfRequest.current?.range !== range)
          pdfRequest.current = { range, id: crypto.randomUUID() };
        const requestId = pdfRequest.current.id;
        await downloadLearningPdf(
          records,
          start,
          end,
          getLocale(),
          async () => {
            await apiPost('/api/credits', {
              requestId,
              videos: normalizeCreditVideos(records),
            });
          }
        );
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
      setEmpty(false);
      download.reset();
    }
    setOpen(nextOpen);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!download.isPending && start && end && start <= end) {
      setEmpty(false);
      download.mutate({ start, end, format });
    }
  };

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
              <p className="text-muted-foreground text-sm">
                {m['tubitle.library.anki.instructions']()}
              </p>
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
          {empty && <p role="status">{m['tubitle.library.pdf.empty']()}</p>}
          {download.isError && (
            <p role="alert" className="text-destructive">
              {format === 'anki'
                ? m['tubitle.library.anki.error']()
                : download.error instanceof ApiError &&
                    download.error.message === 'INSUFFICIENT_CREDITS'
                  ? m['settings.credits.insufficient']()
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
              disabled={!start || !end || start > end || download.isPending}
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
