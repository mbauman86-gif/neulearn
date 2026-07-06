# Archive: original Replit export

`replit-export/` is the working tree of the original `colin247/Neulearn` Replit
repl, exported via the browser .zip endpoint on 2026-07-06 and extracted here
unchanged (its own `.git` directory removed, since a nested repo can't be
tracked as plain files; see the bundle below for that).

`replit-original-history.bundle` is a full `git bundle --all` of that repl's own
`.git`, taken before the nested `.git` was removed. It carries the repl's real
commit history (`main` and `replit-agent` branches) and every object, byte for
byte. To restore it as a real, clonable git repo:

```
git clone C:\path\to\this\checkout\archive\replit-original-history.bundle restored-repl
cd restored-repl
git log --oneline --all
```

This branch (`replit-export-archive`) exists only to preserve this snapshot. It
is not meant to be merged into the rebuild's branches; see STATUS.md on
`slice-1-talking-login` (or later) for what, if anything, got ported from here.
