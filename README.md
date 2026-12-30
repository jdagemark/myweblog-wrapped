# Wrapped for flying clubs that use myWebLog

A year summary for a flying club's members, in the style of Spotify Wrapped. Each member logs in with their myWebLog account and sees their own flying year, then the club's year and its awards. The page is in Swedish and made for a phone.

Each club runs its own copy, with its own myWebLog token. Nothing is shared between clubs.

<img src="docs/login.png" alt="The login page, shown as a boarding pass, with the example club's settings" width="300">

- [Install](docs/install.md)
- [Club settings](docs/club-settings.md): the club's name, home field, flight types and colours, and how to check them

Inspired by "VFK Wrapped" from Varbergs Flygklubb. The code, look and texts here are our own.

This is a hobby project. It has no connection to myWebLog or Spotify.

## Try it with made-up data

You need Docker, and no token:

```
docker run --rm -p 3005:3000 -e DEMO=1 -e CLUB_FILE=club.example.json -e DATA_DIR=/tmp/data -v "$PWD:/app:ro" -w /app node:26-slim node server/main.mjs
```

Open http://localhost:3005 and log in as `pilot`, `elev` (a student) or `ny` (no flights this year), with any password.

## How it works

- `server/` is a small Node server with no dependencies. Once a day, a little after four in the morning, it fetches this year's and last year's flight log entries from myWebLog and calculates everything. It only reads. The figures are kept in memory.
- `public/` is the page: plain HTML, CSS and JavaScript.
- Login: the username and password are checked with myWebLog's `POST /login-checks` and then forgotten. The member gets a signed cookie for 30 days.
- Airfield positions come from the open [OurAirports](https://ourairports.com/data/) list, fetched once a week.

## Settings in the environment

| Name | Meaning | If left out |
|---|---|---|
| `YEAR` | The year to sum up | This year from November, otherwise last year |
| `SHOW_COSTS=1` | Shows each member their own costs, and everyone the club's total and average. The token must then also read transactions | Hidden, and never fetched |
| `CLUB_FILE` | The club settings | `club.json` |
| `TOKEN_FILE`, `DATA_DIR`, `PORT`, `TZ` | Where the token and data are, the port and the time zone | As in the container |
| `COOKIE_NAME` | The name of the login cookie | `wrapped_session` |
| `DEMO=1` | Made-up flights | |
| `SECURE_COOKIE=0` | Only for testing over plain http | |

## Tests

```
scripts/check.sh
```

**Never test with wrong passwords against myWebLog.** After 20 failed checks in 10 minutes it refuses all logins with the club's token, and too many can also lock a member's own login. Use `DEMO=1`, or a fake myWebLog as in `test/login.test.mjs`.

## Licence

Copyright (C) 2026 Johannes Dagemark

This program is free software: you can redistribute it and/or modify it under the terms of the [GNU General Public License](LICENSE), version 3. It is distributed in the hope that it will be useful, but without any warranty.

In short: use and change it freely. If you pass it on, changed or not, do so with its source code and under the same licence.
