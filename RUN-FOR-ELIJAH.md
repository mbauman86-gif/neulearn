# Running Slice 1 for Elijah

## Start it

```
npm run dev
```

Then open `http://localhost:5000` in a browser (a tablet works too, on the same network, using this machine's IP instead of `localhost`).

Needs `DATABASE_URL` and `OPENAI_API_KEY` set (see `ENV.md`). If you already ran this app before on this machine, those are already set and you can skip straight to the command above.

## One-time setup (you do this part, not Elijah)

1. Go to `/parent/login`, sign up (or log in if you already have an account).
2. Add Elijah as a child: name, grade K, a username, and a 4 digit PIN. Pick an avatar for him if you want one that looks like him.
3. Visit the parent home page once (you're probably already there). This caches Elijah's avatar and username to this device, which is what lets him log in by tapping his picture instead of typing.
4. Log out (or just open `/child/login` in a new tab).

## Then hand it to Elijah

Open `/child/login`. He should be able to do the rest completely on his own:

1. Tap his picture.
2. Tap his four secret numbers (his PIN) on the number pad.
3. Tap the one thing waiting for him on his path (math).
4. Listen and tap his way through it. Everything is read aloud; nothing needs to be typed or read silently.

If he gets stuck, the app already has an "I'm stuck" button inside the activity. You shouldn't need to type anything for him either.

## What "done" looks like

He lands back on his path screen having finished the math activity. That's the whole check. No further evidence needed from you, it's a good sign if he did it without asking what to do next.
