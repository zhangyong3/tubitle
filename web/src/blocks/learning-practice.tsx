import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  CircleCheck,
  Headphones,
  Layers,
  ListChecks,
  Moon,
  Sun,
  TextCursorInput,
  X,
} from 'lucide-react';
import { useTheme } from 'next-themes';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { apiGet, apiPost } from '@/lib/api-client';
import type { DictionarySnapshot } from '@/lib/dictionary-snapshots';
import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import { estimateLearningClipEnd } from '@/lib/learning';
import {
  isPracticeRating,
  practiceRatings,
  shuffled,
  type PracticeCard,
  type PracticeOverview,
  type PracticeRating,
  type PracticeSubmission,
} from '@/lib/practice';
import {
  clozeMeaningHint,
  hasPracticeVideo,
  maskPracticeExpression,
  normalizeClozeAnswer,
  practiceClipEnd,
  type ChoiceQuestion,
  type ClozeQuestion,
} from '@/lib/practice-exercises';
import { WORDNET_CREDIT, WORDNET_TERMS } from '@/lib/wordnet';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { useAppearance } from '@/hooks/use-appearance';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { LearningPlayer } from './learning-player';
import { FlashcardPronunciation } from './flashcard-pronunciation';
import { SavedDictionaryCredit, SavedDictionarySource } from './saved-dictionaries';

import '@/styles/practice.css';

const endpoint = '/api/learning/practice';
const queryKey = ['learning-practice'];
const tabs = [
  {
    view: 'stats',
    label: m['tubitle.practice.stats'],
    icon: ChartNoAxesColumn,
  },
  { view: 'flash', label: m['tubitle.practice.flash'], icon: Layers },
  { view: 'choice', label: m['tubitle.practice.choice'], icon: ListChecks },
  { view: 'listen', label: m['tubitle.practice.listening'], icon: Headphones },
  { view: 'cloze', label: m['tubitle.practice.cloze'], icon: TextCursorInput },
] as const;
type View = (typeof tabs)[number]['view'];
type Round<T> = { id: number; items: T[] };

export function LearningPractice() {
  const { data: session } = useSession();
  const [view, setView] = useState<View>('stats');
  const [flash, setFlash] = useState<Round<PracticeCard>>();
  const [listening, setListening] = useState<Round<PracticeCard>>();
  const [choice, setChoice] = useState<Round<ChoiceQuestion>>();
  const [cloze, setCloze] = useState<Round<ClozeQuestion>>();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const { resolvedTheme, setTheme } = useTheme();
  const { colorModeForced } = useAppearance();
  const query = useQuery({
    queryKey: [...queryKey, session?.user.id],
    queryFn: () => apiGet<PracticeOverview>(endpoint),
    enabled: !!session?.user.id,
    refetchInterval: view === 'stats' ? 60_000 : false,
  });
  const overview = query.data;

  function openFlash(cards: PracticeCard[]) {
    setFlash((previous) => ({ id: (previous?.id ?? 0) + 1, items: cards }));
    setView('flash');
  }

  function show(next: View) {
    if (!overview && next !== 'stats') return;
    if (next === 'stats' && view !== 'stats') void query.refetch();
    if (next === 'flash' && !flash?.items.length && overview) {
      openFlash(overview.due ? overview.queue : overview.extra);
      return;
    }
    if (overview) {
      if (next === 'choice' && !choice?.items.length)
        setChoice({ id: 0, items: overview.choice });
      if (next === 'listen' && !listening?.items.length)
        setListening({ id: 0, items: overview.listening });
      if (next === 'cloze' && !cloze?.items.length)
        setCloze({ id: 0, items: overview.cloze });
    }
    setView(next);
  }

  function onTabKey(event: KeyboardEvent, index: number) {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(tabs[next].view);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="tt-practice">
      <div className="p-6">
        <header className="top">
          <div>
            <h1>{m['tubitle.practice.title']()}</h1>
            <p className="small muted">{m['tubitle.practice.subtitle']()}</p>
          </div>
          {!colorModeForced && (
            <button
              type="button"
              className="btn icon"
              aria-label={m['common.nav.toggle_theme']()}
              title={m['common.nav.toggle_theme']()}
              onClick={() =>
                setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
              }
            >
              <Moon className="dark:hidden" aria-hidden />
              <Sun className="hidden dark:block" aria-hidden />
            </button>
          )}
        </header>
        <div
          className="tabs"
          role="tablist"
          aria-label={m['tubitle.practice.title']()}
        >
          {tabs.map(({ view: tab, label, icon: Icon }, index) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`practice-tab-${tab}`}
              aria-controls={`practice-panel-${tab}`}
              aria-selected={view === tab}
              disabled={tab !== 'stats' && !overview}
              tabIndex={view === tab ? 0 : -1}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onClick={() => show(tab)}
              onKeyDown={(event) => onTabKey(event, index)}
            >
              <Icon aria-hidden />
              {label()}
            </button>
          ))}
        </div>
        {tabs.map(({ view: panel }) => (
          <div
            key={panel}
            role="tabpanel"
            className="tab-panel"
            id={`practice-panel-${panel}`}
            aria-labelledby={`practice-tab-${panel}`}
            hidden={view !== panel}
            tabIndex={0}
          >
            {!overview &&
              view === panel &&
              (query.isError ? (
                <PracticeEmpty
                  message={m['tubitle.practice.loadError']()}
                  retry={() => void query.refetch()}
                />
              ) : (
                <p className="loading muted" role="status">
                  {m['tubitle.library.loading']()}
                </p>
              ))}
            {panel === 'stats' && overview && (
              <PracticeStats overview={overview} onStart={openFlash} />
            )}
            {panel === 'flash' && flash && (
              <Flashcards
                key={flash.id}
                cards={flash.items}
                active={view === 'flash'}
                onStats={() => show('stats')}
                onAgain={() => show('choice')}
              />
            )}
            {panel === 'choice' && choice && (
              <Quiz
                key={choice.id}
                kind="choice"
                questions={choice.items}
                active={view === 'choice'}
                onStats={() => show('stats')}
                onAgain={() => setChoice({
                  id: choice.id + 1,
                  items: shuffled(choice.items).map((question) => ({ ...question, options: shuffled(question.options) })),
                })}
              />
            )}
            {panel === 'listen' && listening && (
              <Flashcards
                key={listening.id}
                cards={listening.items}
                active={view === 'listen'}
                listening
                onStats={() => show('stats')}
                onAgain={() => setListening({ id: listening.id + 1, items: listening.items })}
              />
            )}
            {panel === 'cloze' && cloze && (
              <Quiz
                key={cloze.id}
                kind="cloze"
                questions={cloze.items}
                active={view === 'cloze'}
                onStats={() => show('stats')}
                onAgain={() => setCloze({ id: cloze.id + 1, items: shuffled(cloze.items) })}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Progress({
  value,
  total,
  label,
}: {
  value: number;
  total: number;
  label: string;
}) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(1, total)}
      aria-valuenow={value}
    >
      <span style={{ width: `${total ? (value / total) * 100 : 0}%` }} />
    </div>
  );
}

function ExerciseHeader({ title, hint, position, total }: {
  title: string;
  hint: string;
  position: number;
  total: number;
}) {
  return (
    <>
      <header className="exercise-head">
        <div>
          <h2>{title}</h2>
          <p>{hint}</p>
        </div>
        {total > 0 && (
          <span className="count numeric">
            {position < total ? `${position + 1} / ${total}` : m['tubitle.practice.done']()}
          </span>
        )}
      </header>
      {total > 0 && <Progress value={position} total={total} label={title} />}
    </>
  );
}

function PracticeEmpty({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div className="box outcome empty">
      <BookOpen aria-hidden />
      <p className="muted" role={retry ? 'alert' : undefined}>
        {message}
      </p>
      {retry ? (
        <button type="button" className="btn" onClick={retry}>
          {m['tubitle.library.retry']()}
        </button>
      ) : (
        <Link className="btn" href="/learning-library">
          {m['tubitle.library.title']()} <ArrowRight aria-hidden />
        </Link>
      )}
    </div>
  );
}

function PracticeStats({
  overview,
  onStart,
}: {
  overview: PracticeOverview;
  onStart: (cards: PracticeCard[]) => void;
}) {
  const { due, completed, practiced, recall, days, difficult, queue, extra } =
    overview;
  const cards = due ? queue : extra;
  const total = due + completed;
  const activeDays = days.filter((day) => day.count > 0).length;
  const chartMax = Math.max(
    20,
    Math.ceil(Math.max(...days.map((day) => day.count)) / 4) * 4
  );
  const dayFormat = new Intl.DateTimeFormat(getLocale(), {
    month: '2-digit',
    day: '2-digit',
    timeZone: 'UTC',
  });
  const chart = days.map(({ day, count }, index) => ({
    day,
    count,
    label:
      index === days.length - 1
        ? m['tubitle.practice.currentDay']()
        : dayFormat.format(new Date(`${day}T00:00:00Z`)),
  }));
  const stats = [
    {
      label: m['tubitle.practice.practiced'](),
      icon: BookOpen,
      value: practiced,
      note: m['tubitle.practice.distinct'](),
    },
    {
      label: m['tubitle.practice.activeDays'](),
      icon: CalendarCheck,
      value: activeDays,
      unit: m['tubitle.practice.dayCount'](),
      note: m['tubitle.practice.activeNote'](),
    },
    {
      label: m['tubitle.practice.recall'](),
      icon: CircleCheck,
      value: recall ?? '—',
      unit: recall === null ? '' : '%',
      note: m['tubitle.practice.recallNote'](),
    },
  ];
  return (
    <>
      <section className="today box">
        <div>
          <h2>
            <CalendarDays className="title-icon" aria-hidden />
            {m['tubitle.practice.today']()}
          </h2>
          <p className="numeric">
            <strong>{m['tubitle.practice.due']({ count: due })}</strong>
            <span className="muted">
              {m['tubitle.practice.completed']({ count: completed, total })}
            </span>
          </p>
          <Progress
            value={completed}
            total={total}
            label={m['tubitle.practice.today']()}
          />
        </div>
        {cards.length > 0 && (
          <button
            type="button"
            className="btn primary"
            onClick={() => onStart(cards)}
          >
            {due
              ? m['tubitle.practice.start']()
              : m['tubitle.practice.again']()}{' '}
            <ArrowRight aria-hidden />
          </button>
        )}
      </section>
      <section className="metrics" aria-label={m['tubitle.practice.week']()}>
        {stats.map(({ label, icon: Icon, value, unit, note }) => (
          <div key={label} className="metric box">
            <p className="label">
              <Icon aria-hidden /> {label}
            </p>
            <strong className="numeric">
              {value}
              {unit && (
                <span className="small muted">
                  {unit === '%' ? unit : ` ${unit}`}
                </span>
              )}
            </strong>
            <small>{note}</small>
          </div>
        ))}
      </section>
      <div className="details-grid">
        <section className="detail box">
          <header className="section-head">
            <div>
              <h2 className="section-title">{m['tubitle.practice.trend']()}</h2>
              <p className="small muted">{m['tubitle.practice.daily']()}</p>
            </div>
            <span className="small muted">{m['tubitle.practice.week']()}</span>
          </header>
          <div className="chart">
            <div className="ticks" aria-hidden>
              {[4, 3, 2, 1, 0].map((tick) => (
                <span key={tick}>{(chartMax * tick) / 4}</span>
              ))}
            </div>
            <div className="chart-area">
              <div className="gridlines" aria-hidden>
                {[0, 1, 2, 3, 4].map((index) => (
                  <i key={index} />
                ))}
              </div>
              <div
                className="bars"
                role="img"
                aria-label={chart
                  .map(({ label, count }) =>
                    m['tubitle.practice.chartValue']({ day: label, count })
                  )
                  .join(' · ')}
              >
                {chart.map(({ day, label, count }, index) => (
                  <div
                    key={day}
                    className={`bar ${index === 6 ? 'latest' : ''}`}
                    style={{ height: `${(100 * count) / chartMax}%` }}
                    title={m['tubitle.practice.chartValue']({
                      day: label,
                      count,
                    })}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="dates" aria-hidden>
            {chart.map(({ day, label }, index) =>
              index === 6 ? (
                <b key={day}>{label}</b>
              ) : (
                <span key={day}>{label}</span>
              )
            )}
          </div>
        </section>
        <section className="detail box">
          <header>
            <h2 className="section-title">
              {m['tubitle.practice.difficult']()}
            </h2>
            <p className="small muted">
              {m['tubitle.practice.difficultNote']()}
            </p>
          </header>
          {difficult.length ? (
            <div className="wordlist">
              {difficult.map(({ card, forgotten, attempts }) => (
                <div className="wordrow" key={card.id}>
                  <div>
                    <strong
                      className={
                        card.kind === 'sentence' ? 'sentence' : undefined
                      }
                      lang={card.sourceLanguage ?? undefined}
                    >
                      {card.text}
                    </strong>
                    <p>
                      {m['tubitle.practice.forgotten']({
                        count: forgotten,
                        total: attempts,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn ghost"
                    aria-label={m['tubitle.practice.drillItem']({
                      text: card.text,
                    })}
                    onClick={() => onStart([card])}
                  >
                    {m['tubitle.practice.drill']()} <ArrowRight aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="no-activity">{m['tubitle.practice.noDifficult']()}</p>
          )}
        </section>
      </div>
    </>
  );
}

function usePracticeAttempt() {
  const client = useQueryClient();
  const locked = useRef(false);
  const [failed, setFailed] = useState<PracticeSubmission>();
  const mutation = useMutation({
    mutationFn: (input: PracticeSubmission) => apiPost(endpoint, input),
  });

  async function save(recordId: string, result: PracticeSubmission['result']) {
    if (locked.current) return false;
    locked.current = true;
    const input = failed ?? { id: crypto.randomUUID(), recordId, result };
    try {
      await mutation.mutateAsync(input);
      setFailed(undefined);
      void client.invalidateQueries({ queryKey, refetchType: 'none' });
      if (isPracticeRating(result))
        void client.invalidateQueries({ queryKey: ['learning'] });
      return true;
    } catch {
      setFailed(input);
      return false;
    } finally {
      locked.current = false;
    }
  }

  return { save, saving: mutation.isPending, failed };
}

function highlightedContext(context: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pieces = context.split(
    new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])(${escaped})(?![\\p{L}\\p{M}\\p{N}])`,
      'giu'
    )
  );
  return pieces.map((piece, index) =>
    index % 2 ? <b key={index}>{piece}</b> : piece
  );
}

function Flashcards({
  cards,
  active,
  listening = false,
  onStats,
  onAgain,
}: {
  cards: PracticeCard[];
  active: boolean;
  listening?: boolean;
  onStats: () => void;
  onAgain: () => void;
}) {
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [focusStep, setFocusStep] = useState(false);
  const root = useRef<HTMLElement>(null);
  const { save, saving, failed } = usePracticeAttempt();
  const card = cards[position];
  const title = listening ? m['tubitle.practice.listening']() : m['tubitle.practice.flashTitle']();
  const layout = listening ? 'exercise practice-listening' : 'exercise';
  const hint = !card ? m['tubitle.practice.roundDone']()
    : flipped ? m['tubitle.practice.ratingPrompt']()
    : listening ? m['tubitle.practice.listeningPrompt']()
    : card.kind === 'sentence' ? m['tubitle.practice.thinkSentence']()
    : m['tubitle.practice.think']();
  const labels = {
    again: m['tubitle.practice.forgot'](),
    hard: m['tubitle.practice.hard'](),
    remembered: m['tubitle.practice.remembered'](),
  };

  function flip() {
    setFlipped(true);
    setFocusStep(true);
  }

  async function rate(rating: PracticeRating) {
    if (!card || !flipped || saving || !(await save(card.id, rating))) return;
    setPosition((previous) => previous + 1);
    setFlipped(false);
    setFocusStep(true);
  }

  useEffect(() => {
    if (!active) return;
    function keyDown(event: globalThis.KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented ||
        target?.isContentEditable ||
        target?.closest('input, textarea, select, [role="dialog"]')
      )
        return;
      if (
        card &&
        event.code === 'Space' &&
        !flipped &&
        !target?.closest('button, a, summary')
      ) {
        event.preventDefault();
        flip();
      }
      const rating = /^[123]$/.test(event.key)
        ? practiceRatings[Number(event.key) - 1]
        : undefined;
      if (rating && flipped && !failed) {
        event.preventDefault();
        void rate(rating);
      }
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  });

  useEffect(() => {
    if (focusStep && active) {
      root.current
        ?.querySelector<HTMLElement>('[data-practice-focus]')
        ?.focus({ preventScroll: true });
      setFocusStep(false);
    }
  }, [focusStep, active, flipped, position]);

  if (!cards.length)
    return (
      <section className={layout}>
        <PracticeEmpty message={listening ? m['tubitle.practice.emptyListening']() : m['tubitle.practice.emptyFlash']()} />
      </section>
    );
  return (
    <section className={layout} ref={root} aria-busy={saving}>
      <ExerciseHeader title={title} hint={hint} position={position} total={cards.length} />
      {card ? (
        <>
          {listening && active && (
            <div className="practice-question source-video practice-listening-player box">
              {hasPracticeVideo(card) ? (
                <LearningPlayer
                  key={card.id}
                  videoId={card.videoId}
                  seconds={card.startSeconds}
                  clipEnd={practiceClipEnd(card)}
                  playRequest={1}
                  listening={{
                    action: !flipped && <button
                      type="button"
                      className="btn primary"
                      data-practice-focus
                      onClick={flip}
                    >
                      {m['tubitle.practice.listeningReveal']()}
                    </button>,
                  }}
                />
              ) : (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <p className="text-xs text-muted-foreground">
                    {m['tubitle.practice.ttsHint']()}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <FlashcardPronunciation
                      key={card.id}
                      word={card.kind === 'sentence' ? card.text : card.context}
                      language={card.sourceLanguage ?? undefined}
                      active={active}
                    />
                    {!flipped && (
                      <button
                        type="button"
                        className="btn primary"
                        data-practice-focus
                        onClick={flip}
                      >
                        {m['tubitle.practice.listeningReveal']()}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {flipped && (
                <div className="practice-listening-answer" aria-live="polite">
                  <p className="practice-original" lang={card.sourceLanguage ?? undefined} dir="auto">
                    {card.kind === 'sentence' ? card.text : card.context}
                  </p>
                  <p lang={card.answerLanguage ?? undefined} dir="auto">
                    {card.kind === 'sentence' ? card.meaning : (card.contextTranslation || card.meaning)}
                  </p>
                </div>
              )}
            </div>
          )}
          {!listening && <article className="flash-card box" aria-live="polite">
            <div className="face">
              <div className="flash-headword">
                <h3
                  className={card.kind === 'sentence' ? 'sentence' : undefined}
                  dir="auto"
                  lang={card.sourceLanguage ?? undefined}
                >
                  {card.text}
                </h3>
                {card.kind === 'word' && <FlashcardPronunciation
                  key={card.id}
                  word={card.text}
                  language={card.sourceLanguage ?? undefined}
                  active={active}
                />}
              </div>
              {card.kind === 'word' &&
                card.context &&
                card.context !== card.text && (
                  <p
                    className="quote"
                    dir="auto"
                    lang={card.sourceLanguage ?? undefined}
                  >
                    {highlightedContext(card.context, card.text)}
                  </p>
                )}
              {flipped && active && <FlashcardAnswer key={card.id} card={card} />}
            </div>
          </article>}
          {flipped ? (
            <>
              <div className="actions rate">
                {practiceRatings.map((rating, index) => (
                  <button
                    type="button"
                    key={rating}
                    className={rating === 'remembered' ? 'btn primary' : 'btn'}
                    disabled={saving || !!failed}
                    data-practice-focus={index === 0 ? '' : undefined}
                    onClick={() => void rate(rating)}
                  >
                    {labels[rating]}
                  </button>
                ))}
              </div>
              {failed ? (
                <p className="save-error small" role="alert">
                  {m['tubitle.practice.saveError']()}{' '}
                  <button
                    type="button"
                    className="btn"
                    disabled={saving}
                    onClick={() => void rate(failed.result as PracticeRating)}
                  >
                    {m['tubitle.library.retry']()}
                  </button>
                </p>
              ) : !listening && (
                <p className="keyhint small muted">
                  {practiceRatings.map((rating, index) => (
                    <span key={rating}>
                      <kbd>{index + 1}</kbd>
                      {labels[rating]}
                      {index < 2 ? '　' : ''}
                    </span>
                  ))}
                </p>
              )}
            </>
          ) : !listening && (
            <>
              <div className="actions">
                <button
                  type="button"
                  className="btn primary"
                  data-practice-focus
                  onClick={flip}
                >
                  {m['tubitle.practice.reveal']()}
                </button>
              </div>
              <p className="keyhint small muted">
                <kbd>Space</kbd> {m['tubitle.practice.flip']()}
              </p>
            </>
          )}
        </>
      ) : (
        <div className="box outcome">
          <CircleCheck aria-hidden />
          <h3>{listening ? m['tubitle.practice.listeningDone']() : m['tubitle.practice.flashDone']()}</h3>
          <p className="muted">
            {m['tubitle.practice.flashResult']({ count: cards.length })}
          </p>
          <div className="actions">
            <button
              type="button"
              className="btn"
              data-practice-focus
              onClick={onStats}
            >
              {m['tubitle.practice.showStats']()}
            </button>
            <button type="button" className="btn primary" onClick={onAgain}>
              {listening ? m['tubitle.practice.again']() : m['tubitle.practice.tryChoice']()} <ArrowRight aria-hidden />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function FlashcardAnswer({ card }: { card: PracticeCard }) {
  const dictionary = card.dictionaryEntry;
  const hasRepeatedMeaning = dictionary?.senses.some((sense) =>
    sense.definitions.includes(card.meaning) || sense.definitionTranslations?.includes(card.meaning)
  );
  return (
    <PracticeResourceTabs source={card} label={m['tubitle.practice.flashTitle']()}>
      {card.contextTranslation && (
        <p className="context-translation small muted" dir="auto">{card.contextTranslation}</p>
      )}
      {!hasRepeatedMeaning && card.meaning !== card.contextTranslation && (
        <strong dir="auto" lang={card.answerLanguage ?? undefined}>{card.meaning}</strong>
      )}
      <PracticeAnalysis card={card} />
      {dictionary && <div className="flash-dictionary"><SavedDictionarySource source={dictionary} /></div>}
      {card.wordnet && !dictionary && (
        <p className="small muted">
          <a href={WORDNET_TERMS} target="_blank" rel="noreferrer">{WORDNET_CREDIT}</a>
        </p>
      )}
    </PracticeResourceTabs>
  );
}

type PracticeVideoSource = Pick<PracticeCard, 'videoId' | 'startSeconds' | 'endSeconds' | 'context' | 'text'>;

function PracticeResourceTabs({ source, label, children }: {
  source?: PracticeVideoSource;
  label: string;
  children: ReactNode;
}) {
  return (
    <Tabs defaultValue="meaning" className="flash-answer">
      <TabsList variant="line" className="flash-answer-tabs" aria-label={label}>
        <TabsTrigger value="meaning">{m['tubitle.library.meaning']()}</TabsTrigger>
        <TabsTrigger value="video">{m['tubitle.practice.flashVideo']()}</TabsTrigger>
      </TabsList>
      <TabsContent value="meaning" className="meaning">{children}</TabsContent>
      <TabsContent value="video" className="source-video">
        {source && hasPracticeVideo(source) ? <PracticeClipVideo source={source} />
          : <p className="flash-no-video muted">{m['tubitle.practice.flashNoVideo']()}</p>}
      </TabsContent>
    </Tabs>
  );
}

function PracticeClipVideo({ source }: { source: PracticeVideoSource }) {
  const player = useRef<HTMLDivElement>(null);
  const clipEnd = practiceClipEnd(source);
  useEffect(() => {
    player.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <div className="flash-video" ref={player}>
      <LearningPlayer
        videoId={source.videoId}
        seconds={source.startSeconds}
        clipEnd={clipEnd ?? estimateLearningClipEnd(source)}
        playRequest={1}
        boundedClip
      />
      {clipEnd === undefined && <p className="small muted">{m['tubitle.library.estimatedClipEnd']()}</p>}
    </div>
  );
}

function PracticeAnalysis({ card }: { card: PracticeCard }) {
  if (!card.sentenceAnalysis) return null;
  return (
    <div className="flash-analysis" dir="auto" lang={card.answerLanguage ?? undefined}>
      {localizeAnalysisHeadings(card.sentenceAnalysis, {
        翻译: m['tubitle.library.analysis.translation'](),
        结构: m['tubitle.library.analysis.structure'](),
        词汇: m['tubitle.library.analysis.vocabulary'](),
        短语: m['tubitle.library.analysis.phrases'](),
        语境背景: m['tubitle.library.analysis.context'](),
      })}
    </div>
  );
}

type QuizQuestion = ChoiceQuestion | ClozeQuestion;

function Quiz({
  kind,
  questions,
  active,
  onStats,
  onAgain,
}: {
  kind: QuizQuestion['kind'];
  questions: QuizQuestion[];
  active: boolean;
  onStats: () => void;
  onAgain: () => void;
}) {
  const [position, setPosition] = useState(0);
  const [answer, setAnswer] = useState<{ value: string; correct: boolean }>();
  const [correct, setCorrect] = useState(0);
  const [recorded, setRecorded] = useState(false);
  const [entry, setEntry] = useState('');
  const [hintOpen, setHintOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const { save, saving, failed } = usePracticeAttempt();
  const question = questions[position];
  const recordId = question?.kind === 'cloze' ? question.card.id : question?.recordId;
  const title = kind === 'choice' ? m['tubitle.practice.choice']() : m['tubitle.practice.cloze']();
  const root = useRef<HTMLElement>(null);
  const clozeInput = useRef<HTMLInputElement>(null);
  const focusNext = useRef(false);

  async function saveAnswer() {
    if (recordId && await save(recordId, kind)) setRecorded(true);
  }

  function submit(value: string) {
    if (!question || answer || !value.trim()) return;
    const matches = question.kind === 'choice'
      ? value === question.answer
      : normalizeClozeAnswer(value, question.card.sourceLanguage) ===
        normalizeClozeAnswer(question.answer, question.card.sourceLanguage);
    setAnswer({ value, correct: matches });
    setHintOpen(false);
    if (matches) setCorrect((count) => count + 1);
    focusNext.current = true;
    void saveAnswer();
  }

  function next() {
    if (!recorded) return;
    setPosition((current) => current + 1);
    setAnswer(undefined);
    setRecorded(false);
    setEntry('');
    setHintOpen(false);
    setDetails(false);
    setVideoOpen(false);
    focusNext.current = true;
  }

  useEffect(() => {
    if (!active) {
      setVideoOpen(false);
      setHintOpen(false);
    }
    if (!active || !focusNext.current) return;
    const selector = failed ? '[data-quiz-retry]'
      : answer ? '[data-quiz-next]:not(:disabled)' : '[data-quiz-focus]';
    const target = root.current?.querySelector<HTMLElement>(selector);
    if (!target) return;
    target.focus({ preventScroll: true });
    focusNext.current = Boolean(failed);
  }, [active, answer, failed, position, recorded]);

  useEffect(() => {
    if (!active || question?.kind !== 'cloze' || answer) return;

    function typeIntoBlank(event: globalThis.KeyboardEvent) {
      const input = clozeInput.current;
      const target = event.target;
      if (
        !input || document.activeElement === input || event.defaultPrevented ||
        event.isComposing || event.metaKey ||
        ((event.ctrlKey || event.altKey) && !event.getModifierState('AltGraph')) ||
        (target instanceof HTMLElement && (
          target.isContentEditable ||
          target.closest('input, textarea, select, [role="textbox"], [role="dialog"], [role="alertdialog"]')
        ))
      ) return;

      const key = event.key;
      if (key === 'Dead' || key === 'Process') {
        input.focus();
        return;
      }
      // Reserve Space for normal button activation until the blank has focus.
      if (key === ' ' || Array.from(key).length !== 1) return;
      event.preventDefault();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
      setEntry((current) => {
        const next = current + key;
        return next.length <= input.maxLength ? next : current;
      });
    }

    window.addEventListener('keydown', typeIntoBlank);
    return () => window.removeEventListener('keydown', typeIntoBlank);
  }, [active, answer, question]);

  return (
    <section className="exercise" ref={root} aria-busy={saving}>
      <ExerciseHeader
        title={title}
        hint={kind === 'choice' ? m['tubitle.practice.choicePrompt']() : m['tubitle.practice.clozePrompt']()}
        position={position}
        total={questions.length}
      />
      {!questions.length ? (
        <PracticeEmpty message={kind === 'choice' ? m['tubitle.practice.emptyChoice']() : m['tubitle.practice.emptyCloze']()} />
      ) : !question ? (
        <div className="outcome box">
          <CircleCheck aria-hidden />
          <h3>{m['tubitle.practice.roundDone']()}</h3>
          <p className="muted">{m['tubitle.practice.quizScore']({ correct, total: questions.length })}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={onStats}>{m['tubitle.practice.showStats']()}</button>
            <button type="button" className="btn primary" data-quiz-focus onClick={onAgain}>{m['tubitle.practice.again']()}</button>
          </div>
        </div>
      ) : (
        <div className="practice-question box">
          {question.kind === 'choice' ? (
            <>
              {active && (
                <div className="practice-choice-resources">
                  <PracticeResourceTabs
                    key={question.recordId}
                    source={question.video && {
                      ...question.video,
                      context: question.lookup?.context ?? '',
                      text: question.answer,
                    }}
                    label={title}
                  >
                    <ChoiceLookup question={question} revealed={!!answer} />
                  </PracticeResourceTabs>
                </div>
              )}
              <div className="practice-options">
                {question.options.map((option, index) => {
                  const right = !!answer && option === question.answer;
                  const wrong = !!answer && answer.value === option && !right;
                  return (
                    <button
                      type="button"
                      key={option}
                      className={`choice ${right ? 'correct' : wrong ? 'incorrect' : ''}`}
                      data-quiz-focus={index === 0 ? '' : undefined}
                      disabled={!!answer}
                      onClick={() => submit(option)}
                    >
                      <span className="option-letter">{'ABCD'[index]}</span>
                      <strong lang={question.sourceLanguage ?? undefined} dir="auto">{option}</strong>
                      {(right || wrong) && <span className="option-result">
                        {right ? <Check aria-hidden /> : <X aria-hidden />}
                        {right ? m['tubitle.practice.answerCorrect']() : m['tubitle.practice.answerIncorrect']()}
                      </span>}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <form className="practice-cloze" onSubmit={(event) => {
              event.preventDefault();
              submit(entry);
            }}>
              <label htmlFor="practice-cloze-answer" className="sr-only">{m['tubitle.practice.clozePrompt']()}</label>
              <p className="practice-original" lang={question.card.sourceLanguage ?? undefined} dir="auto">
                <span>{question.before}</span>
                <input
                  ref={clozeInput}
                  id="practice-cloze-answer"
                  data-quiz-focus
                  type="text"
                  dir="auto"
                  value={entry}
                  onChange={(event) => setEntry(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={!!answer}
                  maxLength={150}
                  placeholder="…"
                />
                <span>{question.after}</span>
              </p>
              {!answer && (
                <div className="actions">
                  <button type="submit" className="btn primary" disabled={!entry.trim()}>{m['tubitle.practice.submitAnswer']()}</button>
                  <button
                    type="button"
                    className="btn"
                    aria-expanded={hintOpen}
                    aria-controls={hintOpen ? 'practice-cloze-hint' : undefined}
                    onClick={() => setHintOpen(!hintOpen)}
                  >
                    {hintOpen ? m['tubitle.practice.hideHint']() : m['tubitle.practice.showHint']()}
                  </button>
                </div>
              )}
            </form>
          )}
          {!answer && active && hintOpen && question.kind === 'cloze' && <ClozeHint question={question} />}
          {answer && (
            <>
              <div className={`practice-feedback ${answer.correct ? 'good' : 'wrong'}`} role="status">
                <strong>{answer.correct ? m['tubitle.practice.answerCorrect']() : m['tubitle.practice.answerIncorrect']()}</strong>
                {!answer.correct && <span>
                  {m['tubitle.practice.correctAnswer']()}{' '}
                  <strong lang={(question.kind === 'cloze' ? question.card.sourceLanguage : question.sourceLanguage) ?? undefined} dir="auto">{question.answer}</strong>
                </span>}
              </div>
              <div className="actions">
                {question.kind === 'cloze' && (
                  <>
                    <button type="button" className="btn" aria-expanded={details} onClick={() => setDetails(!details)}>
                      {details ? m['tubitle.practice.hideAnswerDetails']() : m['tubitle.practice.moreAnswers']()}
                    </button>
                    {hasPracticeVideo(question.card) && (
                      <button type="button" className="btn" aria-expanded={videoOpen} onClick={() => setVideoOpen(!videoOpen)}>
                        {videoOpen ? m['tubitle.practice.closeVideo']() : m['tubitle.practice.playVideo']()}
                      </button>
                    )}
                  </>
                )}
                <button type="button" className="btn primary" data-quiz-next disabled={!recorded} onClick={next}>
                  {position + 1 === questions.length ? m['tubitle.practice.seeResult']() : m['tubitle.practice.nextQuestion']()}
                </button>
              </div>
              {failed && (
                <p className="save-error small" role="alert">
                  {m['tubitle.practice.saveError']()}{' '}
                  <button type="button" className="btn" disabled={saving} data-quiz-retry onClick={() => void saveAnswer()}>
                    {m['tubitle.library.retry']()}
                  </button>
                </p>
              )}
              {question.kind === 'cloze' && (
                <>
                  {details && <ClozeDetails question={question} />}
                  {videoOpen && active && <div className="source-video practice-cloze-video">
                    <LearningPlayer
                      key={question.card.id}
                      videoId={question.card.videoId}
                      seconds={question.card.startSeconds}
                      clipEnd={practiceClipEnd(question.card)}
                      playRequest={1}
                    />
                  </div>}
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function ChoiceLookup({ question, revealed }: { question: ChoiceQuestion; revealed: boolean }) {
  const { lookup, sourceLanguage, answer } = question;
  const mask = (text: string) => revealed ? text : maskPracticeExpression(text, answer, sourceLanguage);
  if (!lookup) {
    return (
      <>
        <p className="practice-original" lang={question.definitionLanguage ?? undefined} dir="auto">{mask(question.definition)}</p>
        {revealed && question.credit && <SavedDictionaryCredit source={question.credit} />}
      </>
    );
  }
  const showMeaning = lookup.meaning !== lookup.contextTranslation &&
    !lookup.sources.some(({ senses }) => senses.some(({ definitions, definitionTranslations }) =>
      definitions.includes(lookup.meaning) || definitionTranslations?.includes(lookup.meaning)
    ));

  return (
    <div className="practice-lookup">
      {lookup.context && (
        <div className="practice-lookup-context">
          <p lang={sourceLanguage ?? undefined} dir="auto">{mask(lookup.context)}</p>
          {lookup.contextTranslation && <p className="small muted" dir="auto">{mask(lookup.contextTranslation)}</p>}
        </div>
      )}
      {!lookup.context && lookup.contextTranslation && <p className="small muted" dir="auto">{mask(lookup.contextTranslation)}</p>}
      {showMeaning && <p lang={lookup.answerLanguage ?? undefined} dir="auto">{mask(lookup.meaning)}</p>}
      <PracticeDictionarySources sources={lookup.sources} language={sourceLanguage} mask={revealed ? undefined : mask} />
      {lookup.note && <p className="small muted" dir="auto">{mask(lookup.note)}</p>}
    </div>
  );
}

function PracticeDictionarySources({ sources, language, mask }: {
  sources: DictionarySnapshot[];
  language: string | null;
  mask?: (text: string) => string;
}) {
  return sources.map((source, index) => {
    const maskText = (text: string) => mask ? maskPracticeExpression(mask(text), source.lemma, language) : text;
    return (
      <SavedDictionarySource
        key={`${source.provider}-${index}`}
        showLemma={!mask}
        source={mask ? {
          ...source,
          phonetics: source.phonetics?.map(maskText),
          senses: source.senses.map((sense) => ({
            ...sense,
            definitions: sense.definitions.map(maskText),
            definitionTranslations: sense.definitionTranslations?.map((translation) => translation && maskText(translation)),
            examples: sense.examples.map(maskText),
          })),
        } : source}
      />
    );
  });
}

function ClozeHint({ question }: { question: ClozeQuestion }) {
  const { card, answer } = question;
  const sources = question.sources ?? (card.dictionaryEntry ? [card.dictionaryEntry] : []);
  const hint = clozeMeaningHint(question);
  const mask = (text: string) => maskPracticeExpression(
    maskPracticeExpression(text, card.text, card.sourceLanguage), answer, card.sourceLanguage
  );
  return (
    <div id="practice-cloze-hint" className="practice-cloze-hint">
      <PracticeResourceTabs source={card} label={m['tubitle.practice.showHint']()}>
        {sources.length ? (
          <div className="practice-lookup">
            <PracticeDictionarySources sources={sources} language={card.sourceLanguage} mask={mask} />
          </div>
        ) : <p className="practice-hint-text" dir="auto" lang={hint.language ?? undefined}>{hint.text}</p>}
      </PracticeResourceTabs>
    </div>
  );
}

function ClozeDetails({ question }: { question: ClozeQuestion }) {
  const { card, before, answer, after } = question;
  return (
    <section className="practice-answer-details">
      <p className="practice-original" lang={card.sourceLanguage ?? undefined} dir="auto">
        {before}<strong>{answer}</strong>{after}
      </p>
      <p lang={card.answerLanguage ?? undefined} dir="auto">{card.contextTranslation ?? card.meaning}</p>
      <PracticeAnalysis card={card} />
      <PracticeDictionarySources
        sources={question.sources ?? (card.dictionaryEntry ? [card.dictionaryEntry] : [])}
        language={card.sourceLanguage}
      />
    </section>
  );
}
