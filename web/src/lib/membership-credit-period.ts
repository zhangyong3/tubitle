const DAY_MS = 86_400_000;

/** Monthly anniversaries use the account's local date and time. */
export function membershipCreditPeriod(
  anchor: Date,
  now: Date,
  timeZone: string
) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  });

  // Encode a local wall-clock reading as UTC for calendar arithmetic.
  function wallTime(instant: Date) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(instant)
        .map(({ type, value }) => [type, Number(value)])
    );
    return Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      instant.getUTCMilliseconds()
    );
  }

  const localAnchor = new Date(wallTime(anchor));
  const localNow = new Date(wallTime(now));

  function anniversary(offset: number) {
    if (offset === 0) return anchor;
    const date = new Date(localAnchor);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const lastDay = new Date(date);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(localAnchor.getUTCDate(), lastDay.getUTCDate()));

    const target = +date;
    const candidates = [-DAY_MS, DAY_MS].map((delta) => {
      const probe = target + delta;
      return new Date(target - (wallTime(new Date(probe)) - probe));
    });
    // Use the earlier occurrence on a fall-back overlap; advance through a spring-forward gap.
    const [earliest, latest] = candidates.sort((a, b) => +a - +b);
    return wallTime(earliest) === target ? earliest : latest;
  }

  let offset = Math.max(
    0,
    (localNow.getUTCFullYear() - localAnchor.getUTCFullYear()) * 12 +
      localNow.getUTCMonth() -
      localAnchor.getUTCMonth()
  );
  if (offset > 0 && anniversary(offset) > now) offset--;
  return { start: anniversary(offset), end: anniversary(offset + 1) };
}
