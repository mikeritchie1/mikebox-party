# Mikebox Party

A local party-game platform: one computer runs the server, everyone joins in their phone browser. Play Durak, Drawing Game, or Pandemic. A TV is optional.

## Start the server

Install **Node.js 22 or newer**, open PowerShell in this folder, then run:

```powershell
npm install
npm start
```

Dependencies are already installed in this workspace, so `npm start` is enough here. Leave the terminal running; press **Ctrl+C** to stop it.

- **This computer:** <http://localhost:3000>
- **Phones and TV:** use the `Phone / TV` address printed in your terminal, for example `http://192.168.1.171:3000`. All devices must be on the same local network.
- Your computer's address can change when you change Wi-Fi. The terminal and lobby show the current address.

Do not use `localhost` on the phone: that means the phone itself. If a phone cannot connect, allow Node.js through Windows Firewall for **Private networks**, check the computer and phone are on the same Wi-Fi, and avoid a guest network that isolates devices. Keep the computer awake while playing.

To change the port:

```powershell
$env:PORT = '3001'
npm start
```

For automatic server restart while developing, use `npm run dev`. Restarting clears existing rooms.

## Play

1. Choose a name and one of ten human avatars from the dashboard. The first avatar option is **+**: use **Take photo** or **Choose file** for a custom photo. Photos are center-cropped and resized to 192 x 192, saved in this browser, and shown in room lists and shared with players and spectators in your room. Robot avatars are reserved for bots.

   Camera previews request video permission on localhost/HTTPS. On the local HTTP phone link, Take photo uses the device camera picker where supported. File selection works as a fallback. Camera streams stop when the photo window closes.
2. Choose a game to browse its rooms. The first tile is **Host game**, which creates a lobby as a player. Other tiles show active rooms on this server and join them directly. Games already playing, or full rooms, open as spectators. **Join room** beside your profile opens the room-code form; your saved name is used automatically and can be edited.
3. The green **Playing** button switches to orange **Spectating** when you choose to watch. Spectators do not consume a game's player seats (eight for Durak/Drawing Game, four for Pandemic). A spectator host keeps host controls.
4. Players click **Ready**; gray means not ready and green means ready. Bots are ready automatically. The host adds bots by clicking empty player slots. Only the host can click **Play game**, and starting requires at least two players with everyone ready and connected. Switching from spectator to player requires getting ready again.
5. Tap highlighted cards to play. Use **Take**, **Pass**, or **Done** when needed. The last person holding cards is the Durak.
6. The phone/table icon switches between the shared board and hand-only mode. The game remains in a sideways landscape layout when a phone is held vertically. Fullscreen is available from the top bar where supported.
7. The right-side controls switch card order between **Numbers** (default) and **Suits** and open ten emoji reactions. Reactions and basic card sounds are shared through the local game session.
8. The arrow at the top left slides the information bar away and brings it back. Help contains quick rules; edit your profile directly from the header.
9. After leaving, your last active room is listed immediately after Host game. Returning to the site reopens that game's room list if the room is still active. Room tiles show the host, all player avatars/names, player count, and lobby/game status.
10. After a game, the host can choose **Lobby** for another game; human players must ready up again.

The same tab can reconnect and recover its seat or spectator-host controls. Offline player seats can be replaced by bots using the host's bot control. Explicitly leaving a running game hands your seat to a bot. If a host disconnects, controls can move to another connected human after 15 seconds. Bots play while someone is connected, including a spectator.

## Codenames

Open **Codenames** in the library for a 4–8 player spy word game. Empty seats can be filled with bots. Everyone can see the 20 words during setup. The host can randomize the board, shuffle teams and tap a player to make them their team's clue-giver. **OK** locks the words and picks a starting team.

Both clue-givers see the secret key on their phones. Give one word about the meaning of your targets, then choose how many words it connects. Leave the text field empty for a spoken clue. Type clues for bot guessers, who use a small built-in vocabulary and guess randomly if they don't recognize the clue.

To supply a local word list, set `CODENAMES_WORD_FILE` or put the full path to a UTF-8 text file in `games/dead-drop-word-source.local` and restart the server. Use one entry per line and at least 40 distinct entries. When a list is configured, every board draws from that file. Bot clues use the built-in associations for entries they recognize.

The lobby defaults to **Normal**. To enable **Not safe for work**, configure a separate list with `CODENAMES_ADULT_WORD_FILE` or `games/dead-drop-adult-word-source.local` and restart the server. The host can select either list in the lobby. Randomizing and replaying use the room's selected deck.

Discuss as a team. The highlighted guesser taps a word and confirms the flip. Teammates take turns guessing up to the clue count and can stop after any successful guess. The board has six red agents, six blue agents, seven neutrals and one assassin. Each agent counts for its own team. Finding an opposing agent ends your turn. A neutral ends your turn without scoring. Find all six of your agents to win. Reveal the assassin and your team loses immediately.

## Hitster

Choose **Hitster → Host game** for 2–5 players, then share the room code or invite link. Everyone marks themselves ready, then the host starts.

The lobby defaults to **General**. The host can also choose **Rock Playlist**, **Pop Punk**, or **All Songs**, which includes the full catalog. Set the winning timeline size from 3 to 10 cards (default 10) and the clip length to 1, 5, 10, 15, 20, 25, or 30 seconds (default 15). Playlist membership is defined in [public/rewind/packs.json](public/rewind/packs.json).

Another player or a spectator opens YouTube or Spotify for the guesser. Keep the player screen out of sight. In a room with one connected human and a bot, the bot opens a YouTube tab for the human's turns. Tap **Open YouTube** if the browser blocks the tab. YouTube opens at the configured timestamp. For Spotify, use the cue shown when the timer starts. Tap **Restart timer** when the song begins if playback was delayed. At the beep, pause the music manually and return to the room. The DJ can replay the clip before the placement is locked in.

Everyone starts with one random face-up card and two tokens. Players take turns from top to bottom in a shuffled order. Choose Before, After, or Between to check the placement, then guess the year, artist, and title aloud. A correct placement adds the card to the timeline. Either side of a matching year counts. Naming both the artist and title earns one token, up to five. Spend one to swap the song before a guess is locked in, or three to add a random card before a clip starts. The first player to reach the card target wins.

The shared catalog is [public/rewind/records.json](public/rewind/records.json). Each row stores the title, artist, release year, both external links, `startTime` and `duration` in seconds, and a `genre` label. Games use the lobby clip length. Restart the server after changing the catalog.

Multiplayer rooms on the server share a song rotation. Starting a mystery song marks it played in every playlist that contains it. Alternate versions of the same song share a history entry. A playlist opens a new rotation once all its songs have played. The server saves the rotation to `hitster-data/song-rotation.json`. Set `HITSTER_HISTORY_FILE` to a path on a persistent volume when deploying to a host with ephemeral storage.

## Drawing Game

Everyone starts a booklet with an untimed word or phrase. Once everyone clicks **Ready**, booklets pass one seat left each round: draw the previous phrase, then describe the previous drawing, alternating until every player has contributed once to each booklet. The host chooses one limit for all later turns: 30 seconds, 1 minute (default), 1.5 minutes, 2 minutes, or no time limit. Everyone ready advances early; otherwise a timed turn advances automatically and saves unfinished drafts.

The drawing canvas uses a 4096 × 4096 ink layer. Draw directly on the booklet page or choose **Draw mode** for a larger canvas. Draw with one finger or a mouse. Use two fingers or the hand tool to pan, and pinch, scroll, or use +/− to zoom. Brush and eraser have independent sizes. **Back** fits the remaining ink into the booklet page. On phones, play in landscape with the drawing tools in a left sidebar. Guesses share the bottom row with the page number.

Booklets pass left between rounds and return to their owners after the last submission. Anyone can select **Show my booklet** when the table is free. Everyone sees it move from that player's seat to the table. The presenter turns pages with **Back** and **Next**, or swipes across the page. **Finish showing** returns the booklet to its seat so the next person can volunteer. The host can also present booklets for bots or disconnected players. After all books, the player row and final page remain visible behind the shared result window. Only the host can restart or return the room to the lobby. Drawing Game supports 2–8 players.

## Durak rules used here

Individual throw-in Durak with configurable house rules. The traditional rules were based on [Pagat](https://www.pagat.com/beating/podkidnoy_durak.html); joker transfers below are this project's custom rules.

- **Deck:** 36 ordinary cards for 2-6 players, or 52 for 7-8. Two jokers are included by default; the host can turn them off.
- **Starting hand:** six by default. The host adjusts it with minus/plus; hands refill to that same size after bouts, starting with the original attacker and moving clockwise through every seat. Hands already at or above that size do not draw. Nobody goes out until this refill is complete and the stock is empty. A deal that needs more cards than the deck is marked red and cannot start.
- **Attackers:** by default only the defender's two active neighbors can add matching ranks. Both may add while cards remain undefended, without waiting for one another; outstanding attacks cannot exceed the defender?s remaining hand. The host can instead enable everyone attacking. A bout has at most six ordinary attack cards, reduced when the defender cannot handle that many. The defender can cover any outstanding attack; clicking a card prefers a same-suit target before spending it as a trump.
- **Defense:** cover with a higher card of the same suit or a trump; higher trump beats lower trump. The exposed final stock card determines trump and is always an ordinary card. Taking collects the attack/defense cards; successful defense discards them.
- **Matching-rank pass-on:** before any card has been defended, the defender may add a card of the opening rank and send all attacks to the next active player on the left. They must have enough cards to cover the resulting attacks, up to the normal six-attack limit. This can chain until someone defends or takes. A matching trump offers a Defend / Pass on choice. Passing recalculates the attackers and resets the defense timer; refill still starts with the original opening attacker.
- **Joker transfer:** while defending an uncovered attack, select a joker and then an eligible player. The target must have enough cards for all outstanding attacks. Already-covered pairs stay on the table. The new defender's permitted attackers are recalculated. Jokers cannot beat ordinary cards directly.
- **Chained transfers:** the second joker can redirect the attack again. After the bout, the first joker player leads next, skipping them only if they have already finished. Transfer jokers are discarded at the end of the bout, including when the final defender takes.
- **Joker-only lead:** if an attacker holds only jokers, they may play one or both, then click Pass. Played jokers discard, hands refill if stock remains, and the turn moves clockwise.
- **Timers:** turns have 30 seconds by default, and the lobby can change or disable the limit. Each played card resets the clock. Once every attack is covered, attackers can add a matching card or Pass; all eligible attackers passing ends the bout immediately. Missing an opening skips that player. Defense expiry takes the table, and adding-time expiry discards a covered table.
- **Drawing:** hands refill clockwise from the original attacker. The exposed trump is the final stock card, included in the deck count; draw animations show it moving into its owner?s hand.
- **End:** once stock is empty, players with empty hands are out. The last person holding cards is the Durak; a final bout leaving nobody with cards is a draw. No teams.

The host controls lobby options; changing them clears human readiness so everyone can accept the new setup. All rule checks happen on the server.

## Card skins and profile

The profile stays at the right edge of the header in the dashboard, lobby, and game. The customization button beside the avatar is available throughout the site. Open it, then the Durak icon, to extend six card-back choices to the left: classic red, classic blue, midnight, emerald, cosmic, and gold. This preference is local to each browser and survives refresh. It changes stock/discard backs, opponents' card backs, and decorative card backs; face-up card values are unchanged.

Option bars close when clicking elsewhere. The spectator bar is the exception: it stays open until its button is clicked again, lists connected spectators, and shows their reactions dropping below their avatars (or below its button while collapsed). Players can see green defender rings and red attacker rings, with matching outlines on their own hand.

Hosts can select Public or Private in the lobby. Public is the default; private rooms disappear from room discovery and remain accessible by room code.

## Project layout

`server.js` serves the site and owns rooms and player sessions with Socket.IO. `games/index.js` registers game engines and public catalog metadata. `game.js` is the Durak engine; `games/drawing.js` is the Drawing Game engine. `public/` contains the responsive interface. Socket updates include only the receiving player's hand, public player counts, and the shared table; the server validates every move. QR codes are generated locally. No external AI service or keys are required. Google Fonts is optional; system fonts work without internet.

Rooms are held **in memory** and disappear when the server restarts. Rooms with no connected humans expire after two hours. This version is for local game nights; it does not include accounts, persistent storage, or public internet hosting. The home page contains the game library. Selecting a game opens its host tile and live room tiles.

A finished game shows the Durak?s avatar and name. Only the host can restart with the same seats and options, or return everyone to the lobby. Lobby return preserves player order and spectators and clears human readiness. Dashboard tiles animate on entry and when switching library views; reduced-motion preferences are respected.

## Adding a game

1. Add an independent engine in `games/`. Follow `games/drawing.js`: expose `createGame`, `gameView`, `act`, `turnClock`, `expireTurn`, `legalActions` and `botAction`. Optional `saveDraft` supports private autosaving. `gameView` must return only information that viewer may see. Increment `activity` when the current deadline should restart, and set `finished` when host restart/lobby controls are allowed.
2. Register its ID, title, symbol, defaults, minimum players, option validator and deal validator in `games/index.js`. The shared server routes actions, clocks, bots, private state, sessions and discovery through that adapter. The catalog automatically adds its library tile and filters room lists by game.
3. Add a browser renderer and CSS under `public/games/`, load them in `public/index.html`, and register the screen adapter in `public/app.js`. Its callbacks provide tile art, lobby options, help and the play screen. Keep game logic in the engine; use the shared lobby for seats, profiles, readiness, privacy, invites and host controls.
4. Include new browser assets in the `clientAssets` list in `server.js` so open clients refresh when they change. Add engine, socket and browser coverage for the new rules and private views.

Room game IDs are fixed at creation. Existing clients that omit a game ID create Durak rooms. All games use the same create/join/move/start/restart/back-to-lobby events and room layout; game-specific drafts are sent privately with `game-draft`.

### Shithead

Shithead uses the shared lobby, bots, invites, spectators, reconnects, reactions, leave confirmation and rematch controls, with a plum felt theme and ivory cards. Its rules follow the requested house variant rather than every convention in [Pagat’s Shithead rules](https://www.pagat.com/beating/shithead.html).

- A 52-card deck supports 2–8 players. Each gets three face-down and three face-up cards. Auto deals `floor(52 / players) - 6` hand cards each, setting aside the remainder. There is no draw pile. At eight players this means zero hand cards and play begins with face-up cards. The host can choose 0–20 hand cards; an impossible deal disables starting until the hand size or lobby changes.
- Play matching or higher ranks, selecting one or several cards of the same rank. Clear your hand, then your face-up cards, then choose face-down cards one at a time. An unplayable blind flip adds the revealed card and entire pile to your hand. Picking up ends your turn and starts the next player on an empty pile.
- Twos reset; fives are invisible; sevens require seven or lower; tens burn and give another turn. Twos, fives and tens are always playable. Four physically consecutive cards of the same rank burn and give another turn; an intervening five breaks a run of another rank.
- An ace chooses an opponent. Aces and fives return the attack within that same pair. Two ends the exchange and resumes clockwise play; ten burns and lets its player lead; pickup also ends the exchange. Only A, 2, 5 or 10 can defend an ace. Target selection happens after an ace is revealed, including blind aces.
- Players go out immediately when their hand and table are empty, including on an ace or five. If an ace return is aimed at an out player, it continues clockwise to the next remaining opponent and that becomes the new return pair. A player whose final ace leaves more than one opponent still chooses its initial target. The default win condition is “First player out wins”: the game ends immediately when anyone clears all their cards. The host can choose “Last player left loses” to keep playing until only one player has cards. Out players skip later turns in that mode.
- Turns last 30 seconds. A missed turn picks up the pile, or opens an empty pile automatically. A missed ace-target choice selects an active opponent.

Engine: `games/shithead.js`; renderer and theme: `public/games/shithead.js` and `public/games/shithead.css`. Private hands, unplayed face-down cards and set-aside card identities stay server-side. Rules and complete bot games are covered by `test/shithead.test.js`; browser coverage is in `test/browser/shithead.spec.js`.

## Love Letter

Love Letter uses the original 2012 Tempest edition in the [requested rulebook](https://world-of-board-games.com.sg/docs/Love-Letter.pdf): 2–4 players, 16 cards, ranks 1–8 and five Guards. Each player starts with one character; the next player's card is drawn automatically at the start of their turn. They discard one of their two cards, resolve that card's effect, and keep the other. The last survivor wins, or the highest held character wins after the final drawn card's turn has resolved. Equal ranks use the rulebook's discard-total tie-break; a remaining exact tie shares the win. Each round winner earns one token. The host selects **1, 3, 5 (default), or 10 tokens to win**, replacing the printed player-count targets as requested. All eight character effects, forced Countess plays, protection and the Prince's reserve replacement are enforced. Both Baron players receive private comparison snapshots, including when the target's turn begins immediately afterward. The first player is randomized; subsequent round winners lead. The host advances rounds and can restart or return everyone to the lobby during play.

The burgundy table shares the card games' hand renderer, hold/flick gestures, reactions, animations, sounds and phone hand-only switch. Love Letter uses a larger responsive scale: hand cards, played cards, held-card backs and the draw pile all have matching dimensions within the table view. Played cards sit directly below their owner's avatar rather than repeating the player's name in the middle of the board. Your played cards and tokens sit to the right of your hand. Tokens are heart seals arranged five across before starting another row; numeric score fractions are omitted. Hand-only mode enlarges your cards further. Tap a card to enlarge its artwork on the left side of the table. A playable hand card offers **Play** and **Cancel** beneath the artwork. Tap elsewhere to clear the selection, or swipe up on a playable hand card to skip confirmation. When a played card needs a target, the choices appear beneath the enlarged artwork. Public cards and the **Cards** reference open for reading. Opponent cards stay hidden until a round ends; spectators never receive private hands. Bots use legal moves and public card counts. There is no turn deadline in this edition.

Original artwork is bundled at `public/games/love-letter/cards.jpg` ([front scan sheet](https://i.imgur.com/tysJ4C9.jpg), with 300 × 419-pixel card faces) and `public/games/love-letter/back.jpg` ([illustrated Princess back](https://i.imgur.com/YhHoTYN.jpg)). Both come from the [classic 16-card Tabletop Simulator mod](https://steamcommunity.com/sharedfiles/filedetails/?id=412185866) linked in [Vinícius Garcia's scan article](https://vgarciasc.github.io/blog/posts/2020/01/05/loveletter.html). The Princess back is used on the draw pile, opponent hands and deal animations; a [2013 physical-edition review](https://yetanotherfriggingamingblog.blogspot.com/2013/08/courting-her-royal-hawtness-love-letter.html) also describes these illustrated backs. The new front sheet replaces the earlier 153 × 212-pixel scan. Effect descriptions are also rendered as text in the enlarged preview. The dashboard cover is extracted from the supplied rulebook's cover illustration, with the title rendered separately by the app. Love Letter was designed by Seiji Kanai; original artwork is by Andrew Hepworth and Jeffrey Himmelman, © 2012 Alderac Entertainment Group. These are third-party game assets, not project-created or openly licensed illustrations.

Engine, socket integration and complete bot games: `test/love-letter.test.js` and `test/love-letter-server.test.js`. Desktop, phone, private views, round controls, restart and lobby coverage: `test/browser/love-letter.spec.js`.

The dashboard shows up to eight games per page: four columns in landscape/desktop and two columns in phone portrait. Phone tiles use the available width with a small safe-area-aware inset, and their height adapts to fit two landscape or four portrait rows. See [dashboard asset notes](docs/dashboard-assets.md) for the Drawing Game cover's generation prompt.

Every game lobby shows its supported player range once beneath the game title. The occupied-slot count above the seats and Love Letter's edition/deck-size note are omitted; readiness and the available slots still show who can join and whether play can begin.

## Verification

```powershell
npm test
npm run test:browser
```

Engine and server tests cover rules, 210 complete bot games across 2–8 players, card conservation, host permissions, room capacity/isolation, reconnects, and private hand delivery. Playwright checks spectator hosting, a separate phone player, private spectator views, full-room spectating, reconnect recovery, and the hand-only toggle. On Windows the browser tests use installed Google Chrome; on other platforms install Playwright's Chromium with `npx playwright install chromium` first. Screenshots are saved to `test-results/`. Browser tests start a separate server on port 3100 so they do not share rooms with your running game; set `MIKEBOX_TEST_PORT` to use a different test port.

The library and room browser share a compact four-column, two-row layout on desktop and landscape phones. Each room page contains Host game and up to seven rooms, with arrow buttons for more rooms. Opponent names sit above their larger avatars, and card backs pack into equal-width columns without scrolling. Avatar menus scroll vertically with overflow arrows, reactions stay open for repeated use, and countdown bars turn red near expiry.

On touch devices, hold a card and slide across the hand to preview cards. Swipe upward while holding a playable card to play it; simply releasing does not play a card. Tapping a playable card still plays it, and ambiguous trump cards keep their Defend / Pass on choice. Hand layers always follow left-to-right order, and the right-side controls stay above the cards. Each animated deal plays a short card sound.

Drawing Game shares the right-aligned game header, opponent seating row and reactions control. Brush and eraser cursors show the current on-screen brush diameter; the hand tool uses a grab cursor. Game browsing keeps the colorful dashboard, while lobbies and game screens use their own contrasting palettes. Customization drawers follow their button colors.

The Durak result is displayed in the clear center of the table, keeping player hands and seats visible. Player and spectator reactions remain available after the result, including the expanded spectator bar. Only the host can restart or return everyone to the lobby.

## Pandemic

An unofficial implementation of the standard 2-4 player base-game mechanics, with original graphics and wording. It is not affiliated with or sponsored by Z-Man Games or Asmodee. Pandemic was designed by Matt Leacock; the game names and marks belong to their respective owners. Official commercial board/card images are not bundled.

Rules reference: [official base-game rulebook](https://cdn.svc.asmodee.net/production-zman/uploads/2024/09/Pandemic_Rulebook.pdf). The [publisher IP policy](https://www.zmangames.com/ip-policy/) does not offer a reusable digital-game sprite pack. Map geography comes from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) (public domain), projected and styled locally. No runtime map/CDN service, AI key, database or paid hosting service is needed.

The game has all 48 cities and 93 connections, seven randomly assigned roles, 48 city/player cards, five events, infection cards, difficulty-dependent epidemics, 24 cubes per disease, six research stations, cures, eradication, outbreak chains, and team win/loss conditions. Difficulty selects 4, 5 or 6 epidemic cards. Open hands are the introductory default; choosing Standard or Heroic initially switches to private hands, and the host may allow open hands explicitly.

Use **Actions** for every legal move and role ability. Select a city to inspect it or travel there. City cards open their travel options; event cards can be played out of turn. Sharing and moving another player's pawn request that person's agreement. The Researcher chooses which eligible card to give when another player requests one. Hand limits pause the turn until the receiving player discards or plays an event. The Contingency Planner's stored event is outside the hand limit.

After four actions (or **End actions**), the active player chooses **Draw 2 cards**. Epidemics resolve bottom-card infection first, then offer an event window before **Intensify**. Two epidemics have separate windows. Each **Infect city** resolves one full infection/outbreak chain, allowing events between cards. This deliberately uses visible manual resolution steps rather than racing through event opportunities. Forecast reveals its top cards only to the event owner, who reorders and confirms them. No turn timer is imposed on cooperative planning.

Desktop starts with the whole map; small screens start near your pawn. Drag to pan, pinch/wheel or use +/- to zoom, and use **Fit world map** or **Find city** as needed. Public discard piles and recent game history are available under **Decks**. Spectators see the shared map and public information, and everyone can send reactions. The host alone can restart or return the team to its existing lobby seats. Practice bots use simple legal-move heuristics, not an external strategic AI.

Engine: `games/pandemic.js`; shared map/card/role metadata: `public/games/pandemic/data.json`; renderer/theme: `public/games/pandemic.js` and `public/games/pandemic.css`. Game-specific maximum player counts now flow through discovery, join checks, lobby placeholders and bot capacity, so new games do not inherit an incorrect eight-seat limit.
