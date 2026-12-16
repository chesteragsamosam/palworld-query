# Pal data from Steam build 27199634

The local Steam client was read with FModel and a USMAP generated from the same build. No game archives, raw tables, or new art are included.

- 288 localized Dex entries, including Hangyu and Hangyu Cryst after case-insensitive key matching. The displayed stats and work levels come from the game exports; skills, spawns and drops were not refreshed.
- 193 explicit recipes are shown where both parents are listed. The original table has 266 records; 73 reference unlisted parents. Two Katress/Wixen recipes retain their required genders.
- Ordinary base breeding uses the 1.1 source ranks with the earlier [PalCalc native assessment](https://github.com/tylercamp/palcalc/blob/main/docres/research/palworld-breeding/assessments/1.0.5.102999/assessment.md#child-species): ceiling-average rank, then closest eligible child, then higher priority. Candidates exclude bosses, IgnoreCombi rows and children from all 266 original recipes. The flag does not block parents. If the exact game row order would decide an otherwise indistinguishable tie, the calculator does not guess.
- This is a prediction for ordinary base eggs, without items, Alpha outcomes, or mutations. The Steam 1.1 game executable and in-game hatch outcomes were not verified.
