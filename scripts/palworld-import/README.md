# Palworld Query: repeatable Steam-data import

This Node 22+ tool compares an existing **Palworld Query** release with your local FModel JSON exports. It does not fetch, install, extract, edit a checkout or publish. Normal execution is a dry run. Keep all FModel exports private; only reviewed normalized facts should enter the public repository.

## Dry run (PowerShell)

Export the indicated Unreal data tables from your installed **Palworld** Steam build. Confirm the build ID in Steam's app manifest, record the export tool and mapping version separately, and set these variables to your actual paths:

```powershell
$base = 'C:/path/to/chesteragsamosam/palworld-query'
$data = 'C:/path/to/FModel/Output/Exports/Pal/Content'
$character = "$data/Pal/DataTable/Character"
$waza = "$data/Pal/DataTable/Waza"
$en = "$data/L10N/en/Pal/DataTable/Text"
$importer = '$base/scripts/palworld-import/import-palworld.mjs'

$readOnly = @(
  '--base', "$base/pals.json",
  '--build', '27199634',
  '--monsters', "$character/DT_PalMonsterParameter.json",
  '--names', "$en/DT_PalNameText_Common.json",
  '--base-combos', "$base/json/Pals/combis.json",
  '--combos', "$character/DT_PalCombiUnique.json",
  '--waza', "$waza/DT_WazaDataTable.json",
  '--learnset', "$waza/DT_WazaMasterLevel.json",
  '--skill-names', "$en/DT_SkillNameText_Common.json",
  '--drop-table', "$character/DT_PalDropItem.json",
  '--item-names', "$en/DT_ItemNameText_Common.json"
)
node $importer @readOnly
```

Only `--base`, `--build`, `--monsters` and `--names` are required. Supply options in pairs: `--base-combos`/ `--combos`, `--learnset`/ `--waza`, and `--drop-table`/ `--item-names`. `--skill-names` is optional and additionally resolves partner-skill names by the exact Pal ID or explicit localization override. Waza numeric facts can update exact existing skill ID/level matches without the English skill table. Adding a new skill requires its verified English name and a complete resolved list for that Pal.

A dry run emits JSON with per-file SHA-256 hashes, counts, coverage, actionable warning codes, and a per-Pal field change list. It writes nothing. Pass `--manifest path.json` to enforce an independently recorded extraction manifest of the form `{"steamBuild":"27199634","inputSha256":{"base":"...","monsters":"...","names":"..."}}`. Include every supplied input key (except `manifest` itself) and its original bytes' hash. A build supplied on the command line is a claim from the operator, not an independent attestation; hashes ensure you use the same exact inputs, not that they came from Steam.

## Review, then stage (not a deployment)

1. Review warnings. Confirm base Pal IDs and actual gear/version in the game. Review changed facts and any unknowns separately; do not equate missing data with zero.
2. If ready, pass `--stage C:/path/to/new-candidate-folder`. Stage refuses to write if the directory already exists, if inputs fail validation, or if warnings are present. After reviewing warnings, add `--accept-warnings` for that run only; names/fields still unknown are not filled, and conflicting recipes are still not added.
3. The folder contains normalized candidate files and `import-report.json`. Diff candidate `pals.json` against baseline and, if included, `combis.json`/ `ordinary-breeding.json` against `json/Pals/` in the app. Only move files into the repository after review and app regression tests. Do not ship the raw exports or private extraction manifest.
4. Run `node --test scripts/palworld-import/import-palworld.test.mjs scripts/palworld-import/summarize-pal-encounters.test.mjs`. Separately use the app to verify the Pal detail view and both ordinary/special breeding flows, including the two Katress/Wixen sex orientations and the route planner.

## Conservative rules

- Existing canonical Pal IDs stay unchanged. Exact, case-insensitive source IDs are used; no name, Alpha/boss/variant or nearest-ID joins. New Dex entries are flagged for review rather than admitted automatically. Invalid and missing source fields leave existing fields intact.
- An explicit element `None` is not a type. If both slots are `None`, preserve the data as an empty list and report it. If the types cannot be verified, leave the published value alone. Do not infer a spawn location, passive trait, or behavior from a label. No new game prose, screenshots, icons or other original art are imported.
- Special recipes require a unique catalog tribe and child ID. Exact duplicates collapse; contradictory sex-specific outcomes are reported and the previously published pair is left unchanged. The two supported sex orientations stay distinct. An unresolvable numeric tribe is not an alias until independently verified.
- A version-matched *reviewed* replacement model can be passed with `--ordinary` to stage eligible ordinary offspring and facts in the same run. A changed breeding rank, priority, ignore flag or newly true boss flag is otherwise **held** with a warning to avoid desynchronizing the current ordinary model. This tool cannot establish breeding eligibility or hatch behavior from the raw parameters alone.
- Skill facts use exact `PalId` to `WazaID`/ `WazaType`, display power, cooldown, maximum range and level. Weapon balance may change by build. Skip disabled rows, preserve existing released prose for matching skill IDs, and don't stage a new purported learned list if any row is unresolved.
- Base drop slots use exact `CharacterId` and Level 0. Percentages are explicit 0–100; quantities are inclusive integers. Separate `Area*` slots, higher-level, Alpha and boss variants are not folded into base drops. Previously published drops missing from a partial candidate are held for review.
- Optional `--details` accepts an independently reviewed array of factual additions, keyed by `id`: `partnerSkill.name`, `activeSkills` (`id`, English `name`, `level`, `power`, `cooldown`, and `element`; optional `range` and `category`), and `drops` (`itemId`, English `name`, `rate`, `min`, and `max`). Never provide raw descriptions or asset data. Include the optional detail file in your source review and manifest. The importer discards extra prose and does not replace verified-source joins silently: omit this override for normal game exports.
- On build 27199634, no exact **Astralym** (`WorldTreeDragon`) base learnset or drop row was found, although there are variants. The tool reports those as unknown, not empty gameplay lists. The importer does not derive encounter placement or coordinates.

## Configured overworld encounters (separate report)

From the repository root, use an exact Steam roster together with matching spawner definition and placement exports. The tool writes only to stdout:

~~~powershell
node scripts/palworld-import/summarize-pal-encounters.mjs './pals.json' `
  'C:/path/to/DT_PalWildSpawner.json' 'C:/path/to/DT_PalSpawnerPlacement.json' '27199634'
~~~

Review the counts and compare the normalized JSON with `json/Pals/pal-encounters.json` before copying a candidate into the app. The summary includes unique configured Common Field pools grouped by time, weather and level range. It omits coordinates, underlying pool names, probabilities, and raw exports. A missing entry is not proof that the Pal never spawns; pool counts are not spawn frequency. Dungeon, boss, and other encounter types are not inferred.
