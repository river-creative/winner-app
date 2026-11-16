/**
 * T-SQL helpers for MinistryPlatform's `$filter`, which is raw T-SQL rather than a parameterized
 * query: a value pasted between quotes by hand (`Event_Title LIKE '%${term}%'`) can close the literal
 * and append its own conditions.
 *
 * mp-js-api's own `escapeApostrophe` (applied to every read query) is NOT a guard: it runs over the
 * whole assembled filter and doubles an apostrophe only between two word characters, so it cannot tell
 * a value's apostrophe from the quotes around the value.
 */

/** The value types `sqlLiteral` accepts. */
export type SqlLiteralValue = string | number | boolean;

/**
 * A value as one complete, quoted T-SQL string literal: `filter: \`ID_Card = ${sqlLiteral(idCard)}\``.
 *
 * A copy of mp-js-api's `sqlLiteral` export (river-creative/mp-api 535efbf), which no published
 * release contains yet; this app moves to the export with the release that does. Identical
 * semantics: every apostrophe doubled (T-SQL has no backslash escape), and a throw on null/undefined
 * (write `IS NULL`), a non-finite number or any other type, so a bad value fails at the call instead of
 * producing a filter that silently means something else.
 *
 * Place it after a non-word character (`=`, a space, `(` or `,`), never glued to one: mp-js-api's blanket
 * escape doubles a quote that has a word character on both sides. Under LIKE, `%`, `_` and `[` are
 * wildcards and this does not escape them; wrap outside input in `escapeLikePattern` first.
 */
export function sqlLiteral(value: SqlLiteralValue): string {
  if (value === null || value === undefined)
    throw new TypeError(`sqlLiteral: got ${value}. A NULL comparison is written 'IS NULL', not as a literal.`);

  if (typeof value === 'number' && !Number.isFinite(value))
    throw new TypeError(`sqlLiteral: got the number ${value}, which has no T-SQL literal.`);

  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
    throw new TypeError(`sqlLiteral: expected a string, number or boolean, got ${Object.prototype.toString.call(value)}.`);

  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Text for a LIKE pattern that matches itself literally: `%`, `_` and `[` each become a one-character
 * bracket class (`[%]`, `[_]`, `[[]`). `]` needs nothing outside a class. The result still has to be
 * quoted with `sqlLiteral`: `LIKE ${sqlLiteral(`%${escapeLikePattern(term)}%`)}`.
 */
export function escapeLikePattern(text: string): string {
  return text.replace(/[%_[]/g, (wildcard) => `[${wildcard}]`);
}
