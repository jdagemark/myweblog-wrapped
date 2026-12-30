# Club settings

Everything that belongs to one club is in `club.json`. The server checks it at the start, and stops with a list of the mistakes if something is wrong.

## Start

1. Save the club's myWebLog token in the file `myweblog-token`, see [Install](install.md).
2. Run `scripts/check-club.sh`, without a `club.json`. It suggests settings from the club's own flight log.
3. Save them as `club.json`, and run the command again until there is nothing left to change.

The command only reads, saves nothing, and prints no members' names. `YEAR=2025 scripts/check-club.sh` looks at another year.

## The settings

Only `club`, `home.code` and `home.name` are required.

| Setting | Meaning | If left out |
|---|---|---|
| `club` | The club's name | |
| `title` | The heading on the page | `club` |
| `short` | A short name, for the top bar and the boarding pass | `home.name` |
| `home.code` | The home field, as it is written in the flight log | |
| `home.name` | Its name on the page | |
| `home.lat`, `home.lon`, `home.country` | Its position, for example `59.0`, `15.0` and `"SE"` | From OurAirports, if `home.code` is there |
| `home.aliases` | Other spellings of the home field in the log | None |
| `fields` | Fields that OurAirports does not have. Each has `name`, `lat`, `lon`, `country` and maybe `aliases` | None |
| `aliases` | Other names of fields, for example `{ "VISBY": "ESSV" }` | None |
| `flightTypes.school` | The flight types that are school flights | None, and no school figures |
| `flightTypes.intro` | The flight types that are introduction flights | None |
| `flightTypes.ignore` | The flight types that do not count at all | None |
| `flightTime` | The time that counts: `airborne`, `block`, `tach` or `hobbs` | `airborne` |
| `landings` | `number_of_flights` if the club writes its landings there, or `none` to leave landings out | `number_of_flights` |
| `timeZone` | The club's time zone | `Europe/Stockholm` |
| `recordUsage` | `true` to record which members use the Wrapped, and when. See [Install](install.md#members-data) | `false` |
| `usageNotice` | Whether the login page tells members about that recording | `true` |
| `colours` | `night`, `ink`, `sign`, `grass`, `sock` and `paper`, as `"#0e1a2b"` | As in `public/style.css` |
| `texts` | The club's own wording. The names and standard texts are in `defaultTexts` in `server/club.mjs` | Standard texts |

Upper and lower case do not matter in names of fields and flight types. Simulator sessions never count.

The year is not in the file. It is this year from November, otherwise last year. Set `YEAR` in the environment for another one.

Try the settings with made-up flights by starting the Wrapped with `DEMO=1`, see the [README](../README.md).
