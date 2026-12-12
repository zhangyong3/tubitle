import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  CircleCheck,
  Combine,
  Layers,
  Moon,
  Play,
  Sun,
  X,
  Youtube,
} from 'lucide-react';
import { useTheme } from 'next-themes';

import { useSession } from '@/core/auth/client';
import { Link } from '@/core/i18n/navigation';
import { apiGet, apiPost } from '@/lib/api-client';
import { localizeAnalysisHeadings } from '@/lib/analysis-headings';
import { formatVideoTime } from '@/lib/learning';
import {
  practiceRatings,
  shuffled,
  type PracticeCard,
  type PracticeOverview,
  type PracticeRating,
  type PracticeSubmission,
} from '@/lib/practice';
import { WORDNET_CREDIT, WORDNET_TERMS } from '@/lib/wordnet';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { useAppearance } from '@/hooks/use-appearance';

import { LearningPlayer } from './learning-player';
import { FlashcardPronunciation } from './flashcard-pronunciation';
import { SavedDictionarySource } from './saved-dictionaries';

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
  { view: 'match', label: m['tubitle.practice.match'], icon: Combine },
] as const;
type View = (typeof tabs)[number]['view'];

export function LearningPractice() {
  const { data: session } = useSession();
  const [view, setView] = useState<View>('stats');
  const [flash, setFlash] = useState<{ id: number; cards: PracticeCard[] }>();
  const [video, setVideo] = useState<{ roundId: number; card: PracticeCard }>();
  const [match, setMatch] = useState<{
    id: number;
    cards: PracticeCard[];
    meanings: PracticeCard[];
  }>();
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
    setVideo(undefined);
    setFlash((previous) => ({ id: (previous?.id ?? 0) + 1, cards }));
    setView('flash');
  }

  function openMatch(cards: PracticeCard[]) {
    const meanings = shuffled(cards);
    // Keep the two columns from starting in the same order.
    if (
      meanings.length &&
      meanings.every((card, index) => card.id === cards[index].id)
    ) {
      meanings.push(meanings.shift()!);
    }
    setMatch((previous) => ({ id: (previous?.id ?? 0) + 1, cards, meanings }));
    setView('match');
  }

  function show(next: View) {
    if (!overview && next !== 'stats') return;
    if (next !== 'flash') setVideo(undefined);
    if (next === 'stats' && view !== 'stats') void query.refetch();
    if (next === 'flash' && !flash?.cards.length && overview) {
      openFlash(overview.due ? overview.queue : overview.extra);
    } else if (next === 'match' && !match?.cards.length && overview) {
      openMatch(overview.match);
    } else {
      setView(next);
    }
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
              <div className="flash-workspace">
                <div className="flash-columns">
                  <Flashcards
                    key={flash.id}
                    cards={flash.cards}
                    active={view === 'flash'}
                    videoOpen={!!video}
                    onToggleVideo={(card) =>
                      setVideo((current) =>
                        current ? undefined : { roundId: flash.id, card }
                      )
                    }
                    onCloseVideo={() =>
                      setVideo((current) =>
                        current?.roundId === flash.id ? undefined : current
                      )
                    }
                    onStats={() => show('stats')}
                    onMatch={() => show('match')}
                  />
                  <aside className="source-video">
                    <LearningPlayer
                      videoId={video?.card.videoId ?? ''}
                      seconds={video?.card.startSeconds ?? 0}
                      playRequest={video ? 1 : 0}
                      idleMessage={m['tubitle.practice.videoIdle']()}
                    />
                    {video?.card.videoTitle && (
                      <p className="small muted" dir="auto">
                        {video.card.videoTitle}
                      </p>
                    )}
                  </aside>
                </div>
              </div>
            )}
            {panel === 'match' && overview && match && (
              <Matching
                key={match.id}
                cards={match.cards}
                meanings={match.meanings}
                active={view === 'match'}
                onStats={() => show('stats')}
                onReplay={async () => {
                  const result = await query.refetch();
                  if (result.isError || !result.data)
                    throw new Error('Unable to load a matching round');
                  openMatch(result.data.match);
                }}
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
      if (result !== 'matched')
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
  videoOpen,
  onToggleVideo,
  onCloseVideo,
  onStats,
  onMatch,
}: {
  cards: PracticeCard[];
  active: boolean;
  videoOpen: boolean;
  onToggleVideo: (card: PracticeCard) => void;
  onCloseVideo: () => void;
  onStats: () => void;
  onMatch: () => void;
}) {
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [focusStep, setFocusStep] = useState(false);
  const root = useRef<HTMLElement>(null);
  const { save, saving, failed } = usePracticeAttempt();
  const card = cards[position];
  const dictionary = card?.dictionaryEntry?.provider === 'free-dictionary' ? card.dictionaryEntry : undefined;
  const hasRepeatedMeaning = dictionary?.senses.some(sense =>
    sense.definitions.includes(card.meaning) || sense.definitionTranslations?.includes(card.meaning)
  );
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
    onCloseVideo();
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
      <section className="exercise">
        <PracticeEmpty message={m['tubitle.practice.emptyFlash']()} />
      </section>
    );
  return (
    <section className="exercise" ref={root} aria-busy={saving}>
      <div className="exercise-head">
        <div>
          <h2>{m['tubitle.practice.flashTitle']()}</h2>
          <p>
            {!card
              ? m['tubitle.practice.roundDone']()
              : flipped
                ? m['tubitle.practice.ratingPrompt']()
                : card.kind === 'sentence'
                  ? m['tubitle.practice.thinkSentence']()
                  : m['tubitle.practice.think']()}
          </p>
        </div>
        <span className="count numeric">
          {card
            ? `${position + 1} / ${cards.length}`
            : m['tubitle.practice.done']()}
        </span>
      </div>
      <Progress
        value={position}
        total={cards.length}
        label={m['tubitle.practice.flashTitle']()}
      />
      {card ? (
        <>
          <article className="flash-card box" aria-live="polite">
            <div className="meta">
              {card.videoId && (
                <>
                  <Youtube aria-hidden />
                  {m['tubitle.practice.original']()} <span aria-hidden>·</span>
                </>
              )}
              {card.partOfSpeech ||
                (card.kind === 'sentence'
                  ? m['tubitle.library.sentence']()
                  : m['tubitle.library.word']())}
            </div>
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
              {flipped && (
                <div className="meaning">
                  {card.contextTranslation && (
                    <p className="context-translation small muted" dir="auto">
                      {card.contextTranslation}
                    </p>
                  )}
                  {!hasRepeatedMeaning && <strong dir="auto" lang={card.answerLanguage ?? undefined}>{card.meaning}</strong>}
                  {card.sentenceAnalysis && (
                    <div className="flash-analysis" dir="auto" lang={card.answerLanguage ?? undefined}>
                      {localizeAnalysisHeadings(card.sentenceAnalysis, {
                        翻译: m['tubitle.library.analysis.translation'](),
                        结构: m['tubitle.library.analysis.structure'](),
                        词汇: m['tubitle.library.analysis.vocabulary'](),
                        短语: m['tubitle.library.analysis.phrases'](),
                        语境背景: m['tubitle.library.analysis.context'](),
                      })}
                    </div>
                  )}
                  {dictionary && <div className="flash-dictionary"><SavedDictionarySource source={dictionary} /></div>}
                  {card.wordnet && (
                    <p className="small muted">
                      <a href={WORDNET_TERMS} target="_blank" rel="noreferrer">
                        {WORDNET_CREDIT}
                      </a>
                    </p>
                  )}
                </div>
              )}
            </div>
            {flipped && card.videoId && (
              <div className="source">
                <button
                  type="button"
                  className="btn ghost"
                  aria-expanded={videoOpen}
                  onClick={() => onToggleVideo(card)}
                >
                  {videoOpen ? <X aria-hidden /> : <Play aria-hidden />}
                  {videoOpen
                    ? m['tubitle.practice.closeVideo']()
                    : m['tubitle.practice.playVideo']()}
                  {!videoOpen && (
                    <span className="numeric muted">
                      {formatVideoTime(card.startSeconds)}
                    </span>
                  )}
                </button>
              </div>
            )}
          </article>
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
              ) : (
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
          ) : (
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
          <h3>{m['tubitle.practice.flashDone']()}</h3>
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
            <button type="button" className="btn primary" onClick={onMatch}>
              {m['tubitle.practice.doMatching']()} <ArrowRight aria-hidden />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

type MatchSide = 'word' | 'meaning';
type Pair = Partial<Record<MatchSide, string>>;

function Matching({
  cards,
  meanings,
  active,
  onStats,
  onReplay,
}: {
  cards: PracticeCard[];
  meanings: PracticeCard[];
  active: boolean;
  onStats: () => void;
  onReplay: () => Promise<void>;
}) {
  const [pairs, setPairs] = useState<string[]>([]);
  const [selected, setSelected] = useState<Pair>({});
  const [incorrect, setIncorrect] = useState<Pair>();
  const [misses, setMisses] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [replaying, setReplaying] = useState(false);
  const [replayError, setReplayError] = useState(false);
  const [video, setVideo] = useState<{ card: PracticeCard; request: number }>();
  const activeRef = useRef(active);
  activeRef.current = active;
  const root = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { save, saving, failed } = usePracticeAttempt();
  const done = cards.length > 0 && pairs.length === cards.length;
  const displayNames = new Intl.DisplayNames([getLocale()], {
    type: 'language',
    languageDisplay: 'standard',
  });
  const languageName = (language: string | null | undefined) =>
    language ? displayNames.of(new Intl.Locale(language).language) : undefined;
  const sourceName = languageName(cards[0]?.sourceLanguage);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!active) setVideo(undefined);
  }, [active]);

  async function accept(id: string) {
    if (!(await save(id, 'matched'))) return;
    setPairs((previous) => [...previous, id]);
    setSelected({});
    setFeedback(m['tubitle.practice.correct']());
    const card = cards.find((item) => item.id === id);
    if (activeRef.current) {
      setVideo((previous) =>
        card?.videoId
          ? { card, request: (previous?.request ?? 0) + 1 }
          : undefined
      );
    }
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLElement>(
          'button.choice:not(:disabled), .match-dictionary-select:not(:disabled), .feedback .btn'
        )
        ?.focus({ preventScroll: true })
    );
  }

  function pick(side: MatchSide, id: string) {
    if (saving || failed || pairs.includes(id)) return;
    clearTimeout(timer.current);
    setIncorrect(undefined);
    const next = {
      ...selected,
      [side]: selected[side] === id ? undefined : id,
    };
    setSelected(next);
    if (!next.word || !next.meaning) {
      setFeedback(
        next.word
          ? m['tubitle.practice.chooseMeaning']()
          : next.meaning
            ? m['tubitle.practice.chooseWord']()
            : ''
      );
      return;
    }
    if (next.word === next.meaning) {
      void accept(id);
      return;
    }
    setIncorrect(next);
    setSelected({});
    setMisses((previous) => previous + 1);
    setFeedback(m['tubitle.practice.incorrect']());
    timer.current = setTimeout(() => setIncorrect(undefined), 750);
  }

  async function replay() {
    if (replaying) return;
    setReplaying(true);
    setReplayError(false);
    try {
      await onReplay();
    } catch {
      setReplayError(true);
    } finally {
      setReplaying(false);
    }
  }

  const columns = [
    {
      side: 'word',
      title: sourceName
        ? m['tubitle.practice.languageExpressions']({ language: sourceName })
        : m['tubitle.practice.expressionColumn'](),
      items: cards,
    },
    {
      side: 'meaning',
      title: m['tubitle.practice.definitionColumn'](),
      items: meanings,
    },
  ] as const;

  return (
    <div className="flash-workspace">
      <div className="flash-columns match-columns">
        <section
          className="exercise"
          ref={root}
          aria-busy={saving || replaying}
        >
          <div className="exercise-head">
            <div>
              <h2>{m['tubitle.practice.matchTitle']()}</h2>
              <p>{m['tubitle.practice.matchHelp']()}</p>
            </div>
            {cards.length > 0 && (
              <span className="count numeric">
                {m['tubitle.practice.pairProgress']({
                  count: pairs.length,
                  total: cards.length,
                })}
              </span>
            )}
          </div>
          {cards.length ? (
            <>
              <Progress
                value={pairs.length}
                total={cards.length}
                label={m['tubitle.practice.matchTitle']()}
              />
              <div className="box match-box">
                <div className="match-grid">
                  {columns.map(({ side, title, items }) => (
                    <div className={`match-col match-col-${side}`} key={side}>
                      <h3>{title}</h3>
                      <div className="match-options">
                        {items.map((card) => {
                          const matched = pairs.includes(card.id);
                          const wrong = incorrect?.[side] === card.id;
                          const choiceState = matched
                            ? 'correct'
                            : wrong
                              ? 'incorrect'
                              : '';
                          const pressed = selected[side] === card.id;
                          const disabled = matched || saving || !!failed;
                          const marker = matched ? (
                            <Check aria-hidden />
                          ) : wrong ? (
                            <X aria-hidden />
                          ) : null;
                          if (side === 'meaning') {
                            if (!card.dictionaryEntry) return null;
                            const labelId = `match-entry-${card.id}`;
                            return (
                              <div
                                key={card.id}
                                className={`choice match-dictionary ${choiceState}`}
                                data-selected={pressed}
                              >
                                <div
                                  id={labelId}
                                  className="match-dictionary-content"
                                >
                                  <SavedDictionarySource
                                    source={card.dictionaryEntry}
                                    showTranslations={false}
                                    showLemma={matched}
                                  />
                                </div>
                                <button
                                  type="button"
                                  className="match-dictionary-select"
                                  aria-labelledby={labelId}
                                  aria-pressed={pressed}
                                  disabled={disabled}
                                  onClick={() => pick(side, card.id)}
                                />
                                {marker}
                              </div>
                            );
                          }
                          return (
                            <button
                              key={card.id}
                              type="button"
                              className={`choice expression ${choiceState}`}
                              aria-pressed={pressed}
                              lang={card.sourceLanguage ?? undefined}
                              disabled={disabled}
                              onClick={() => pick(side, card.id)}
                            >
                              <span dir="auto">{card.text}</span>
                              {marker}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  className={`feedback ${failed || replayError || incorrect ? 'wrong' : done ? 'good' : ''}`}
                >
                  <span role="status">
                    {failed
                      ? m['tubitle.practice.saveError']()
                      : replayError
                        ? m['tubitle.practice.loadError']()
                        : saving
                          ? m['tubitle.practice.saving']()
                          : done
                            ? m['tubitle.practice.matchDone']({
                                count: cards.length,
                              }) +
                              (misses
                                ? m['tubitle.practice.misses']({
                                    count: misses,
                                  })
                                : '')
                            : feedback || m['tubitle.practice.eitherColumn']()}
                  </span>
                  {failed && (
                    <button
                      type="button"
                      className="btn"
                      disabled={saving}
                      onClick={() => void accept(failed.recordId)}
                    >
                      {m['tubitle.library.retry']()}
                    </button>
                  )}
                  {done && (
                    <button
                      type="button"
                      className="btn"
                      disabled={replaying}
                      onClick={() => void replay()}
                    >
                      {m['tubitle.practice.again']()}
                    </button>
                  )}
                </div>
              </div>
              {done && (
                <div className="actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={onStats}
                  >
                    {m['tubitle.practice.showStats']()}
                  </button>
                </div>
              )}
            </>
          ) : (
            <PracticeEmpty message={m['tubitle.practice.emptyMatch']()} />
          )}
        </section>
        {cards.length > 0 && (
          <aside className="source-video">
            <LearningPlayer
              videoId={active ? (video?.card.videoId ?? '') : ''}
              seconds={video?.card.startSeconds ?? 0}
              playRequest={active ? (video?.request ?? 0) : 0}
              idleMessage={m['tubitle.practice.matchVideoIdle']()}
            />
            {video?.card.videoTitle && (
              <p className="small muted" dir="auto">
                {video.card.videoTitle}
              </p>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
