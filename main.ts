// Fastest Log Secret Redactor: Mask PII & Keys (Node 22, standard library only).
//
// Reads the one file in /input (raw log text) and writes it to
// /output/<id>.out with, in the brief's exact order: API tokens
// /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g -> [KEY], then email addresses
// /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> [EMAIL], then
// 16-digit card sequences /\b(?:\d{4}[- ]?){3}\d{4}\b/g -> [CARD].
// Every other byte is left as it was. Locally, MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR stand in for /input and /output.
//
// Design, from benchmarking the brief's three replace calls on the
// kit's 1.8 MB practice log: they take about 105 ms in-process here,
// and about 92 ms of that is the email pattern alone. Its local-part
// run is tried at almost every word in the log and backtracks when no
// "@" follows, so the pattern pays for the whole text, not for the
// addresses in it. This program keeps the same three passes in the
// same order (what an earlier pass writes is what the later passes
// see) but drives the email pass from the "@" characters instead:
//
//  - The file is decoded as latin1, one char per byte. Every pattern
//    names only ASCII, and \b/\d are ASCII-only without the u flag,
//    so matches land on the same bytes as on the decoded UTF-8 text,
//    while non-ASCII bytes pass through untouched and no multi-byte
//    character can be cut. Writing back as latin1 restores the exact
//    bytes. This also skips the UTF-8 decode/encode cost.
//  - Keys: one replace with /(?:[sp]k|mfk)_[A-Za-z0-9_-]{12,}/g, the
//    brief's pattern with the capture group dropped.
//  - Emails: indexOf finds each "@" (a native scan). The match, if
//    any, starts at the beginning of the run of local-part characters
//    ending at that "@" — never before the end of the previous match,
//    since matches do not overlap — and its domain is read the way
//    the pattern's greedy [A-Za-z0-9.-]+ backtracks: take the whole
//    domain-character run, then the rightmost dot that has at least
//    one domain character before it and at least two letters after
//    it; the match ends after those letters. A failed "@" cannot
//    match with a shorter local part (the domain does not depend on
//    where the local part starts), so the scan moves to the next "@".
//    That is exactly the leftmost-match reading of the pattern.
//  - Cards: one replace with the brief's pattern as written.
//
// On the practice log this runs the three passes in about 13 ms
// in-process against the reference shape's 105 ms; the key and card
// patterns, which anchor on rare prefixes and digits, were already
// cheap and are left to the native regex engine.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const files = readdirSync(inputDir);
const name = files.find((f) => f.endsWith('.in')) ?? files[0];

let text = readFileSync(inputDir + '/' + name, 'latin1');

// Pass 1: API keys.
text = text.replace(/(?:[sp]k|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');

// Pass 2: email addresses, driven by the "@" positions.
let at = text.indexOf('@');
if (at >= 0) {
  const LOCAL = new Uint8Array(256);
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._%+-') {
    LOCAL[c.charCodeAt(0)] = 1;
  }
  const DOMAIN = new Uint8Array(256);
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-') {
    DOMAIN[c.charCodeAt(0)] = 1;
  }
  const LETTER = new Uint8Array(256);
  for (let i = 65; i <= 90; i++) LETTER[i] = 1;
  for (let i = 97; i <= 122; i++) LETTER[i] = 1;
  const s = text;
  const parts = [];
  let last = 0; // end of the previous match; copied up to here
  const n = s.length;
  while (at >= 0) {
    let start = at;
    while (start > last && LOCAL[s.charCodeAt(start - 1)]) start--;
    let end = -1;
    if (start < at) {
      // One forward scan of the domain run, remembering the last dot
      // that could end the match: at least one domain character
      // before it and at least two letters right after it. That is
      // the dot the pattern's backtracking settles on.
      let run = at + 1;
      let dot = -1;
      let letters = 0;
      while (run < n) {
        const c = s.charCodeAt(run);
        if (!DOMAIN[c]) break;
        if (c === 46) { // '.'
          if (letters >= 2 && dot > at + 1) end = dot + 1 + letters;
          dot = run;
          letters = 0;
        } else if (LETTER[c]) {
          letters++;
        } else {
          if (letters >= 2 && dot > at + 1) end = dot + 1 + letters;
          dot = -1;
          letters = 0;
        }
        run++;
      }
      if (letters >= 2 && dot > at + 1) end = dot + 1 + letters;
    }
    if (end > 0) {
      parts.push(s.slice(last, start), '[EMAIL]');
      last = end;
      at = s.indexOf('@', end);
    } else {
      at = s.indexOf('@', at + 1);
    }
  }
  if (parts.length) {
    parts.push(text.slice(last));
    text = parts.join('');
  }
}

// Pass 3: card numbers.
text = text.replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');

writeFileSync(outputDir + '/' + name.replace(/\.in$/, '.out'), text, 'latin1');
