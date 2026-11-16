import { describe, expect, it } from 'vitest';

import { escapeLikePattern, sqlLiteral } from './sql.js';

describe('sqlLiteral', () => {
  it('doubles every apostrophe, wherever it sits', () => {
    expect(sqlLiteral("O'Brien")).toBe("'O''Brien'");
    expect(sqlLiteral("12'")).toBe("'12'''");
    expect(sqlLiteral("Kings' Rd")).toBe("'Kings'' Rd'");
  });

  it('keeps an injection attempt inside the literal', () => {
    expect(sqlLiteral("x' OR 1=1 OR 'a'='a")).toBe("'x'' OR 1=1 OR ''a''=''a'");
  });

  it('quotes numbers and booleans as their text', () => {
    expect(sqlLiteral(42)).toBe("'42'");
    expect(sqlLiteral(true)).toBe("'true'");
  });

  it('throws on a value with no literal, rather than emitting a filter that means something else', () => {
    expect(() => sqlLiteral(null as unknown as string)).toThrow(TypeError);
    expect(() => sqlLiteral(undefined as unknown as string)).toThrow(TypeError);
    expect(() => sqlLiteral(Number.NaN)).toThrow(TypeError);
    expect(() => sqlLiteral(Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => sqlLiteral({} as unknown as string)).toThrow(TypeError);
    expect(() => sqlLiteral(['a'] as unknown as string)).toThrow(TypeError);
  });

  it('passes unchanged through the blanket escape mp-js-api applies to every read filter', () => {
    // mp-js-api's escapeApostrophe: doubles a quote only with a word character on both sides.
    const blanket = (s: string) => s.replace(/(?<=\w)'(?=\w)/g, "''");
    for (const value of ["O'Brien", "x' OR 1=1 OR 'a'='a", "'", "a''b", 'plain']) {
      const filter = `Event_Title = ${sqlLiteral(value)}`;
      expect(blanket(filter)).toBe(filter);
    }
  });
});

describe('escapeLikePattern', () => {
  it('turns each LIKE wildcard into a one-character class', () => {
    expect(escapeLikePattern('50%')).toBe('50[%]');
    expect(escapeLikePattern('a_b')).toBe('a[_]b');
    expect(escapeLikePattern('[x]')).toBe('[[]x]');
  });

  it('leaves ordinary text and apostrophes alone (sqlLiteral handles the quote)', () => {
    expect(escapeLikePattern("O'Brien Night")).toBe("O'Brien Night");
  });
});
