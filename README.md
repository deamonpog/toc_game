# Classroom Game Lab (Commons Game)

A multiplayer browser game for the classroom. The host creates a room, students join from their phones or laptops with a room code, and everyone plays round by round.

- **Tragedy of the Commons:** everyone extracts from a shared resource that regenerates each round. This mode is working.
- **Prisoner's Dilemma** (random pairing / with reputation): in progress, not finished. See [Work in progress](#work-in-progress).

Built with Node.js, Express and Socket.io. There is no database: all games live in the server's memory.

---

## Quick reference

| What | Where / how |
|---|---|
| Code on GitHub | https://github.com/deamonpog/toc_game |
| Hosting | Render (free plan), service name **commons-game**. Log in at https://dashboard.render.com (probably with your GitHub account). |
| Live URL | `https://commons-game-____.onrender.com`. Write the real one here: find it at the top of the service page in the Render dashboard. |
| Run locally | `npm start` in this folder, then open http://localhost:3000 |
| Deploy an update | Commit and push to GitHub; Render redeploys automatically. |

---

## 1. Running it on your own computer

You need **Node.js 18 or newer**. Check with `node -v`; install it from https://nodejs.org if needed.

```powershell
cd d:\PROJECTS\CommonsGame\commons_game_v2
npm install      # first time only (or after package.json changes)
npm start        # starts the server
```

You should see `Classroom Game Lab running on port 3000`. Open **http://localhost:3000**.

- **Stop the server:** press `Ctrl + C` in the terminal.
- **Use a different port:** `$env:PORT=8080; npm start`
- **Test with several players on one computer:** open extra browser windows (or incognito windows) and join the same room with different names.
- **Let students on the same Wi-Fi join your laptop:**
  1. Run `ipconfig` and find your **IPv4 Address** (for example `192.168.1.25`).
  2. Students open `http://192.168.1.25:3000`.
  3. If Windows Firewall asks, allow Node.js on **private networks**.

  School Wi-Fi often blocks device-to-device connections. If that happens, use the online version.
- **Internet is still needed locally:** the page loads Socket.io and Chart.js from CDNs.

---

## 2. Running a game (in class)

1. **Wake the server first.** On the free plan, Render puts the server to sleep after about 15 minutes with no visitors. The first visit after that takes **30–60 seconds** to load. Open the link a few minutes before class.
2. **Host creates a room:**
   - Open the site, go to the **Create** tab, and enter a room code (for example `ABM101`) and your name.
   - Pick the game type and settings.
   - Choose whether the host also plays ("Host participates as a player"). If not, the host watches in spectator mode.
3. **Students join:** they open the same URL, go to **Join Game**, and enter the room code and their name. Show the URL and room code on the projector.
4. **Start the game:** from the lobby, once at least 2 players have joined.
5. **Play the rounds:** each round, players submit their choice. The host can:
   - advance rounds manually, or turn on auto-advance
   - hide the resource amount from players
   - change the regeneration settings from the lobby
6. **Save the results:** at the end, use the **download** button to save the game data as a JSON file (`commons-game-<room>-<date>.json`). Do this before leaving, because nothing is saved on the server.
7. **Play again:** the host can reset the game to go back to the lobby with the same players.

### Settings (Tragedy of the Commons)

| Setting | Default | Meaning |
|---|---|---|
| Starting Resource | 50 | Size of the shared pool at the start. |
| Max Rounds | 10 | Number of rounds before the game ends. |
| Extraction per player | 1–10 | Fixed in `server.js` (`minExtract` / `maxExtract`). |
| Regen mode: **Threshold** | 40%, +10 / +2 | If the pool is at or above 40% of the starting amount, it grows by 10 per round. Below that, it grows by only 2. |
| Regen mode: **Proportional** | 10% | The pool grows by 10% of its current size each round. |
| Hide resource amount | off | Players can't see how much is left. |

A pool at 0 never regenerates.

### Things to know

- **Restarts wipe all games.** Games are kept only in memory, so a server restart (a new deploy, a Render restart, or the server going to sleep) deletes every room. Don't deploy during class.
- **Empty rooms are deleted.** A room is removed when everyone has left, or 5 minutes after everyone disconnects.
- **Room codes are shared.** Anyone who knows the room code and the URL can join that room.

---

## 3. Project layout

```
commons_game_v2/
├── server.js          # the whole backend: rooms, game rules, round logic, Socket.io events
├── public/            # everything the browser loads (served as-is)
│   ├── index.html     # all screens: join/create, lobby, game, results
│   ├── app.js         # browser logic: talks to the server, updates the screen, charts
│   └── style.css      # styling
├── package.json       # dependencies (express, socket.io) and the start script
├── render.yaml        # Render hosting config (build: npm install, start: node server.js)
└── .gitignore         # keeps node_modules/ and .env out of git
```

### Where to change things

| To change… | Edit |
|---|---|
| Default settings shown on the Create screen | The `value="..."` of the inputs in `public/index.html` (for example `cfg-resource`, `cfg-rounds`) |
| Server-side fallback defaults | `createRoom()` near the top of `server.js` |
| Regeneration formula | `computeRegen()` in `server.js` |
| What happens at the end of a round | `advanceRoundCommons()` / `advanceRoundPD()` in `server.js` |
| Min/max extraction per player | `minExtract` / `maxExtract` in `createRoom()` |
| Prisoner's Dilemma pairing | `generatePairings()` in `server.js` |
| Text, labels, layout | `public/index.html` |
| Colors, fonts, sizes | `public/style.css` |
| Buttons, charts, the downloaded data | `public/app.js` |
| New host actions | Add a `socket.on('...')` handler in `server.js` and a matching `socket.emit('...')` in `public/app.js`. |

### How it works

- **The server is the source of truth.** It holds every room in a `rooms` Map.
- **The browser sends actions** over Socket.io: `create_room`, `join_room`, `start_game`, `submit_choice`, `host_advance`, `reset_game`, and so on.
- **After each change**, the server calls `broadcastState()`, which sends every player their own view of the room through `getRoomState()`. The host sees more than the players.
- **`app.js` redraws the screen** from that state.

### After editing

- **Changed something in `public/`:** refresh the browser.
- **Changed `server.js`:** stop the server (`Ctrl + C`) and run `npm start` again. There is no auto-reload.
- **Need to debug:** open the browser console (F12) for client errors, and watch the terminal for server errors.

---

## 4. Deploying updates online (Render)

Render is connected to the GitHub repo and redeploys every time you push to it.

```powershell
cd d:\PROJECTS\CommonsGame\commons_game_v2
git status                       # see what changed
git add -A
git commit -m "Describe what you changed"
git push
```

Then, in the Render dashboard:

1. Open **commons-game → Events**. A new deploy should start within a minute and take about 1–3 minutes.
2. If it doesn't start, auto-deploy may be off. Click **Manual Deploy → Deploy latest commit**.
3. If the deploy fails, open **Logs** to see the error.

**Test locally before pushing.** A broken push breaks the live site.

### If the Render service is gone (setting up again)

1. Log in at https://dashboard.render.com with GitHub.
2. Click **New → Blueprint**, select the `toc_game` repo, and confirm. Render reads `render.yaml` and creates the service.

   Alternatively, click **New → Web Service** and enter:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `node server.js`
   - Plan: Free
3. Once it's live, copy the new URL into the [Quick reference](#quick-reference) table above.

Render sets the `PORT` environment variable itself, and the server already reads it.

---

## Work in progress

The **Prisoner's Dilemma** modes are partly built: the code was never committed or pushed, as of December 2026.

**Done:**
- **`server.js`:** game types `pd-random` and `pd-reputation`, payoff matrix, pairing with "bye" for odd players, per-player stats.
- **`public/index.html`:** the screens and inputs for PD (game type selector, payoff matrix, PD game section).

**Not done yet:**
- **`public/app.js`** has no PD logic. It doesn't send the chosen game type when creating a room, doesn't show the PD config, and doesn't handle cooperate/defect choices or show PD results.

**Before deploying:**
- Until `app.js` is finished, every room is still created as Tragedy of the Commons.
- Test the Commons game locally before pushing these changes, so that the half-finished PD screens don't break anything online.
