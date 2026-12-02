# JARVIS Mobile (PWA)

Installable phone version of JARVIS. **No API key required.**

## Features
- Voice in/out (browser Web Speech, Hindi/Hinglish) with an animated arc-reactor core (GSAP)
- Notes, timers, reminders, calculator, time/date (all on-device, works offline)
- Crypto price + price alerts (Binance public data, no key). Alerts only; **no trading**
- Weather (Open-Meteo, no key), Google/YouTube/Maps/WhatsApp links
- Billing helper: `bill 12 x 4500 gst 18`, `gst 18 on 25000` (CGST/SGST split)
- Anything it can't answer → "Claude se pucho" opens the Claude app with the question pre-filled (no key)

## Run / install
Needs an https URL for mic + install (any static host). Open in Android Chrome → menu → *Install app / Add to Home Screen*.
Locally: `npx serve .` and open on `localhost`.

## Limits
- Reminders/alerts fire only while the app is open or in background (no push server).
- Data (notes/reminders/alerts) is stored only in the phone's localStorage.

## Tests
`npm i --no-save jsdom@24 && node tests/commands.test.cjs`

## Status
Code written + headless-tested. **Not yet tested on a real device.** Voice/mic area overlaps ChatGPT's voice module — needs ChatGPT security review before integration.
