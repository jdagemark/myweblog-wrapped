# Install

You need:

- a server with Docker that can be reached from the internet on ports 80 and 443
- a web address that points to it, for example `wrapped.example.com`
- a token for myWebLog's Main API, version 5. An administrator of the club creates it in myWebLog. It needs to **read** flight logs, login checks and users, and nothing else. See https://api.myweblog.se/

## 1. The token

In the project's folder, save the token in a file named `myweblog-token`: the token on line 1 and the client id on line 2. Git ignores the file. Never share it: it can read the whole club's flight log.

```
chmod 600 myweblog-token
```

## 2. The club's settings

```
scripts/check-club.sh
```

It reads the flight log and suggests settings. Save them as `club.json`, correct them, and run it again until nothing is left to change. See [Club settings](club-settings.md).

## 3. Start

The app runs as user 1000 in its container, and must be able to read the token. Give the file to that user from inside a container, as this works with every kind of Docker installation:

```
docker run --rm -v "$PWD/myweblog-token:/t" node:26-slim chown 1000 /t
```

Afterwards you may not be able to read the file yourself, but the app and `scripts/check-club.sh` can. To change the token, delete the file, create it again and run the command again.

```
echo "SITE_ADDRESS=wrapped.example.com" > .env
docker compose up --detach --build --wait
```

Caddy gets the HTTPS certificate by itself. Then log in once, with the right password.

If it does not start, `docker compose logs app` says why. After a change in `club.json`, run `docker compose restart app`.

If you already have a web server with HTTPS, remove `proxy` from `compose.yaml` and send the traffic to port 3000 of `app`. Your web server must replace the header `X-Forwarded-For` with the visitor's address, as the limit for failed logins uses it. Port 3000 must not be reachable in any other way.

## Update

Security fixes for Node and Caddy, and new versions of the Wrapped:

```
git pull
docker compose build --pull
docker compose pull proxy
docker compose up --detach --wait
```

## Members' data

The club is responsible for its members' personal data, also here. Think through this before you start, and tell the members:

- Logged-in members see **each other's names** as winners of awards, students included.
- The password passes through your server on its way to myWebLog. It is not saved or logged.
- Flights are kept in memory only.
- With `"recordUsage": true`, the server saves each member's name and the days they used the page, for 90 days. It is off from the start. The login page tells members about it, unless `usageNotice` is `false`; then tell them in another way. `docker compose exec app node server/usage-report.mjs` shows the list.
