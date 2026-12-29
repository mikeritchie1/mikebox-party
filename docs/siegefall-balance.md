# Siegefall balance testing

In the lobby choose a strategy and press **Add bot**. Each bot takes the first free branch. Remove a bot using its seat. Bots buy towers during preparation and battle, so allow about 30 seconds for a full opening build. The player starts each ten-wave set.

Bots get their own 500 gold and 20 tower slots. Each branch pays its kill rewards to its bot or the human team. Towers and saved bot budgets stay with their branch when changing the roster. Bots that use advanced towers build and upgrade their own Research Centers. Human players share their highest completed Research Center. Use a new world for a clean comparison. Research Centers, Forges, Town Halls and their structural upgrades become available at campaign milestones.

| Strategy | Approach |
| --- | --- |
| Rookie | Loose clusters and early cannons |
| Rows | Straight lines and Ballista upgrades |
| Sharpshooter | Long sight lines and early sniper upgrades |
| Barrage | Alternating walls with glaives and fire |
| Venom | Poison, slowing and long-range support |
| Lockdown | Roots and slows to extend beam damage |
| Architect | Switchbacks with beams, ricochets and corrosion |

## Reviewing a game

Each wave saves automatically. Open **Reports** and select **Download JSON**. The file contains the world's history including retries. Enemy kills and leaks follow the spawn branch. Damage follows the bot that built the tower, even on a shared road. Lives lost are counted before checkpoint healing. The next regular wave starts 15 seconds after the last enemy spawns, even if earlier enemies are still on the map. Boss waves still end the set. Each boss wave sends one boss. Each occupied gate receives the full regular-wave quota and spawns one enemy every 0.6 seconds. Eight occupied gates with a swarm quota of 40 spawn 320 enemies in total.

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

The first command runs seven solo campaigns on West A. The second runs all seven strategies on each branch, using the seed plus branch index for critical hits. Replace `all` with 0 through 7 for a single branch. Each run uses the server's combat ticks with 30 seconds of preparation per checkpoint and no rendering or AI calls. The output file is overwritten each run.

Compare the same branches and seeds before and after tuning. The simulator flags waves where at least 70% of tested runs leak. Inspect specific runs for close calls and compare with shared games. A leak across several builds suggests an area to investigate. It does not prove a wave is impossible.
