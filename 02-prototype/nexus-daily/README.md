# Nexus Daily

A daily review page for the **Nexus (NXS)** initiative in Jira. One screen shows:

- **Today's to-do**: comments that @mention you and that you haven't replied to yet, epics and stories missing information, and NXS issues assigned to you.
- **Epic progress**: every NXS epic you are PM on or watch, with a progress bar (done / in progress / to do), % done, points, due-date health and how many gaps it has. Click a row to see its stories.
- **Quick links**: the NXS portfolio plan plus ready-made Jira searches (my epics, mentions, stories missing acceptance criteria, unestimated stories, overdue epics).

It is **read-only**: it never changes anything in Jira. Your ticks and snoozes are saved in your browser only.

![Demo screenshot](../nexus-daily-demo.png)

## Run it

Needs Node 18 or newer, and no `npm install`.

**Demo mode** (sample data, no Jira needed):

```bash
node server.js --demo
```

**Live mode** (your NXS data; you must be on the VPN):

1. Create a Personal Access Token in Jira: profile → **Personal Access Tokens**.
2. Start the server with the token in an environment variable. Don't put it in `config.json` or commit it.

```bash
export JIRA_PAT='<your token>'
```

```bash
node server.js
```

Open <http://localhost:4321>. The server listens on your machine only (127.0.0.1), and the token stays in the server process: it is never sent to the browser.

## How "needs my attention" is decided

| Section | Rule |
|---|---|
| Mentioned you | An NXS issue updated in the last `lookbackDays` (14) with a comment containing `[~your-username]` by someone else, and no comment from you after it. Ticking it hides it until someone mentions you again. |
| Epics missing information | One of your epics (PM or watching) with no description, no goal / exit criteria, no due date, no stories, or a due date in the past. |
| Stories missing information | An open story in one of those epics with no description, no acceptance criteria or no story points. |
| Assigned to you | Open NXS issues assigned to you, soonest due first. |

Text shorter than 20 characters, or placeholder text such as "TBD" or "Change me", counts as missing. Items you tick come back the next day if the information is still missing, so the list keeps nudging until the ticket is fixed. **Snooze 3d** hides an item for three days.

An epic is **at risk** when it is due within 14 days and less than 70% of its child issues are done, and **overdue** when its due date has passed.

## Configure

Everything is in `config.json`:

- `scope.jql`: which issues count as Nexus. Default `project = NXS`. If Nexus spans other projects, widen it, e.g. `project in (NXS, ABC) OR labels = nexus`.
- `pmField.jqlName`: the JQL name of the field that holds an epic's PM. **Check this first**: the default `Product Manager` is a guess. If it's wrong, the page shows a warning and only watched epics load. To find the right name, open an NXS epic, and in Jira's issue search type the field's name to see it autocomplete.
- `fields`: custom field ids for story points, epic link, acceptance criteria and goal. The defaults are the ones used on jira.medallia.com.
- `rules`: switch individual completeness checks on or off.
- `atRisk`: the due-date window and % done threshold for "at risk".
- `quickLinks`: add any board, dashboard or report URL, with a `group` to put it under.

## Files

| File | What it does |
|---|---|
| `server.js` | Serves the page and passes read-only searches (`/rest/api/2/search`, `/myself`) to Jira with your token. GET only. |
| `public/index.html` | Layout and styles (light and dark mode). |
| `public/app.js` | Queries, completeness rules, to-do list and progress table. |
| `public/demo-data.js` | Made-up sample data for demo mode. |
| `config.json` | Scope, field ids, rules and quick links. |

## Known limits (prototype)

- Mentions are found with a text search on your username, then checked comment by comment. A mention inside an issue description (not a comment) is not picked up.
- Progress counts child issues, not story points. Points are shown alongside.
- Epics with more than ~3,000 child issues in total are truncated.
- Review any change before you rely on it for production planning.
