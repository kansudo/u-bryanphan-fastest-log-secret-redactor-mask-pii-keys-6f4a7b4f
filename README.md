# Fastest Log Secret Redactor: Mask PII & Keys

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/kansudo/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/kansudo/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

Entry for the [make.fun bounty](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f):
read the raw log in `/input/<id>.in`, write it to `/output/<id>.out`
with API keys, email addresses and 16-digit card numbers masked as
`[KEY]`, `[EMAIL]` and `[CARD]` in the brief's exact order, every
other byte untouched. Node 22, standard library only, one file:
`main.ts`.

## Method

Benchmarking the brief's three `replace` calls on the kit's 1.8 MB
practice log (3,452 keys, 2,508 emails, 2,307 cards) shows about
105 ms in-process, roughly 92 ms of it in the email pattern alone:
its local-part run is tried at almost every word and backtracks when
no `@` follows, so it pays for the whole text rather than for the
addresses in it. This entry keeps the same three passes in the same
order — what an earlier pass writes is what the later passes see —
and removes that cost:

- **latin1 text, one char per byte.** Every pattern names only
  ASCII, and `\b`/`\d` are ASCII-only without the `u` flag, so
  matches land on the same bytes as on decoded UTF-8, non-ASCII
  bytes pass through untouched, no multi-byte character can be cut,
  and the UTF-8 decode/encode cost is skipped.
- **Keys** in one native replace, `/(?:[sp]k|mfk)_[A-Za-z0-9_-]{12,}/g`.
- **Emails driven by the `@` positions** (`indexOf`, a native scan).
  A match starts at the beginning of the local-part run ending at
  that `@`, never before the previous match's end; its domain is
  read as the pattern's greedy domain run backtracks — the rightmost
  dot with a domain character before it and two or more letters
  after it, ending after those letters. A failed `@` cannot match
  with a shorter local part, so the scan moves on. This is the
  pattern's leftmost-match reading, without trying it at every word.
- **Cards** in one native replace with the brief's pattern as
  written; it anchors on digits and was already cheap.

Measured locally: about 13 ms in-process for the three passes on the
practice log against the reference shape's 105 ms, and byte-identical
output on all four public examples plus 60,000 fuzzed tricky inputs
(keys inside words and emails, second `@`, digit-stopped domains,
five-group cards, non-ASCII neighbours, CR LF) checked against the
brief's three replaces.
