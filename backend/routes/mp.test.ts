import express from 'express';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildEventsFilter, mpRouter } from './mp.js';

/**
 * Lex a `$filter` the way T-SQL does: a string literal is `'...'` with `''` as an escaped quote. Returns the
 * filter with every literal replaced by `?` (its SQL shape) and the decoded literal values. Two inputs that
 * yield the same shape added no condition, operator or column to the query, whatever their values hold.
 */
function lexFilter(filter: string): { shape: string; literals: string[] } {
  const literals: string[] = [];
  const shape = filter.replace(/'((?:[^']|'')*)'/g, (_, body: string) => {
    literals.push(body.replace(/''/g, "'"));
    return '?';
  });
  return { shape, literals };
}

describe('buildEventsFilter', () => {
  const from = '2026-11-09';
  const to = '2026-12-16';

  it('filters on the date window alone when there is no search term', () => {
    expect(buildEventsFilter(from, to)).toBe("Event_Start_Date >= '2026-11-09' AND Event_Start_Date <= '2026-12-16'");
    expect(buildEventsFilter(from, to, '')).toBe(buildEventsFilter(from, to));
  });

  it('matches a title containing the term', () => {
    expect(buildEventsFilter(from, to, 'Revival')).toBe(
      "Event_Start_Date >= '2026-11-09' AND Event_Start_Date <= '2026-12-16' AND Event_Title LIKE '%Revival%'"
    );
  });

  it('keeps an injection payload inside one LIKE pattern: no extra condition', () => {
    const payload = "x%' OR 1=1 OR Event_Title LIKE '";
    const benign = lexFilter(buildEventsFilter(from, to, 'Revival'));
    const attack = lexFilter(buildEventsFilter(from, to, payload));
    expect(attack.shape).toBe(benign.shape);
    expect(attack.shape).not.toContain("'");
    // Its `%` and `_` are wildcard-escaped too: the whole payload is matched as literal title text.
    expect(attack.literals).toEqual([from, to, "%x[%]' OR 1=1 OR Event[_]Title LIKE '%"]);
  });

  it("matches o'brien as written", () => {
    const filter = buildEventsFilter(from, to, "o'brien");
    expect(filter).toContain("Event_Title LIKE '%o''brien%'");
    expect(lexFilter(filter).literals[2]).toBe("%o'brien%");
  });

  it('matches %, _ and [ in the term literally, never as wildcards', () => {
    const { literals } = lexFilter(buildEventsFilter(from, to, '100% [VIP]_night'));
    expect(literals[2]).toBe('%100[%] [[]VIP][_]night%');
  });
});

/**
 * The route itself, over real HTTP. A search term that is not a string is refused before any MinistryPlatform
 * call: sqlLiteral would throw on an object, and a 500 would blame the server for the client's request.
 */
describe('POST /mp/events', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(mpRouter);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it.each([{ searchTerm: { $ne: '' } }, { searchTerm: ['a'] }, { searchTerm: 5 }])(
    'refuses a non-string search term with 400: %j',
    async (body) => {
      const response = await fetch(`${base}/mp/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'searchTerm must be a string.' });
    }
  );
});
