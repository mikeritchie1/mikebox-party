# Siegefall balance testing

In the lobby press **Add bot**. Each bot takes the first free branch and is randomly assigned one of the unused ranks. A full roster has each rank exactly once. Remove a bot using its seat. Bots buy towers during preparation and battle, so allow about 30 seconds for a full opening build. The player starts each ten-wave set.

Bots get their own 500 gold and 20 tower slots. Each branch pays its kill rewards to its builder’s gold balance. The Bank’s wave completion reward is divided among the human players on occupied branches. Human players share wood, the highest completed Research Center, and the highest completed Forge damage bonus. Each player can build one of each support building. A Trade Center lets human players send gold to one another. Towers and saved bot budgets stay with their branch when changing the roster. Use a new world for a clean comparison.

| Rank | Strategy | Approach |
| --- | --- | --- |
| 1 | Rookie | Scattered placement and basic towers |
| 2 | Rows | Straight walls with alternating openings and basic upgrades |
| 3 | Sharpshooter | A longer zigzag with sniper coverage |
| 4 | Venom | Closer zigzag turns with poison and sniper coverage |
| 5 | Barrage | Five walls with fire and ricochets |
| 6 | Lockdown | Tighter switchbacks with beam and sniper coverage |
| 7 | Architect | Closely spaced walls with overlapping tower coverage |

Bots rotate the same layout for each of the four approaches. When both branches of an approach are occupied, they use different stretches of the shared road.

## Reviewing a game

Each wave saves automatically. Open **Options → Reports** and select **Download JSON**. The file contains the world's history including retries. Enemy kills and leaks follow the spawn branch. Damage follows the bot that built the tower, even on a shared road. Lives lost are counted before checkpoint healing. The next regular wave starts 15 seconds after the last enemy spawns, even if earlier enemies are still on the map. Boss waves still end the set. Each occupied gate spawns one enemy every 0.6 seconds, with one enemy per gate on a boss wave. Eight occupied gates with a swarm quota of 40 spawn 320 enemies in total.

Each wave raises the base bounty and starting HP budgets per gate. The spawn quota determines each enemy’s share, so a swarm has smaller bounties and less HP per enemy than a comparable tank wave. The wave completion reward is paid separately. Workers bring gold from deposits to a Town Hall.

Run the following from the project root. Replace the filename with your download.

```sh
node scripts/siege-review.js report.json
```

The review ranks the ten waves with the highest fraction of leaking branches. It excludes unresolved branches and waves ending in God mode or Infinite gold. Short of gold means the bot could not afford its next planned purchase at resolution. That can also happen when the bot just spent its gold. Check remaining enemy HP and tower coverage before changing prices.

## Simulating campaigns

```sh
node scripts/siege-balance.js siege-balance.json
node scripts/siege-balance.js siege-all.json all 42
node scripts/siege-review.js siege-all.json
```

The first command runs seven solo campaigns on West A. The second runs all seven strategies on each branch, using the seed plus branch index for critical hits. Replace `all` with 0 through 7 for a single branch. Append a rank after the seed to rerun just that strategy. Each run uses the server's combat ticks with 30 seconds of preparation per checkpoint and no rendering or AI calls. The output file is overwritten each run.

Compare the same branches and seeds before and after tuning. Keep the opening demanding, aim for beginner builds to fall off before the end, and use the middle and upper ranks to check how far stronger defenses can go. The simulation summary shows the median wave reached and campaign wins for each rank. The simulator flags waves where at least 70% of tested runs leak. Inspect specific runs for close calls and compare with shared games. A leak across several builds suggests an area to investigate. It does not prove a wave is impossible.
