# Existing system

How the Public Debt Charges Calculator works. Possible next steps are in [improvements.md](improvements.md).

## Overview

The calculator is a Vue 3 web component, `<pbotool-pdcc>`, embedded in the PBO website. Users enter revenue and spending measures for five fiscal years. The tool returns the resulting debt charges, surplus or deficit, and key assumptions.

The model lives in one Excel workbook, `src/assets/payload.xlsx`, maintained by a PBO analyst. The browser downloads it, builds the interface from it, and evaluates its formulas. **There is no server, and what users enter never leaves their computer.**

## Repository map

| Path | Role |
| --- | --- |
| `src/main.js` | Registers the custom element and injects the CSS into its shadow root |
| `src/App.ce.vue` | Page layout: intro, inputs, Calculate button, outputs |
| `src/stores/workbook.js` | Reads the workbook, holds user values and results |
| `src/calculator/` | Formula evaluator and workbook check; independent of Vue |
| `src/stores/localizations.js` | EN/FR strings; the language comes from `<html lang>` |
| `src/models/Row.js` | One row of the `machine_readable` sheet |
| `src/components/` | Presentation components; `DebugBar` appears only with the `debug` attribute |
| `src/WrapperEventDispatcher.js` | Sends the page title to the host page (`navigation-context-update` event) |
| `src/static-variables.js` | `lastUpdated`, the date shown to users; edited by hand |
| `src/assets/payload.xlsx` | The live workbook |
| `src/assets/payload-archive.xlsx` | Previous workbook, kept by hand; no code uses it |
| `scripts/check-workbook.mjs` | Command-line version of the workbook check |
| `tests/` | Automated tests, using two past workbooks and six fake ones (see [Tests](#tests)) |
| `.github/workflows/deploy.yml` | Deployment |

## The workbook

Seven sheets and 1,965 formulas. They use only `SUM`, `IF`, `MAX`, `MIN`, `AND`, `SUMPRODUCT` and `AVERAGE`. There are no macros, named ranges, external links or circular references.

| Sheet | Contents |
| --- | --- |
| How to interface with Web tool | Instructions for the analyst |
| `machine_readable` | **The contract with the web tool** (see below) |
| For user (EN) | Readable summary; passes the inputs to the model |
| Model | Annual results, aggregated from the quarterly model |
| Model Quarterly | The calculation itself (1,145 formulas) |
| Decomposition | Debt composition, from the Debt Management Strategy |
| Fiscal Model Import | Interest rate projections and issuance shares |

Data flows as follows:

```
machine_readable (inputs) → For user (EN) → Model Quarterly → Model → machine_readable (outputs)
                                                 ▲
                  Decomposition → Fiscal Model Import
```

### What the model does

Each quarter, `Model Quarterly`:

1. Takes a quarter of the annual net change (revenues minus spending).
2. Adds interest on that change at the marginal effective rate, and interest on the previous cumulative balance at a running average rate.
3. Derives the new financing requirement.
4. If there is debt outstanding, allocates new and maturing debt across treasury bills and 2-year, 3-year, 5-year and long-term bonds.
5. Updates the running interest rate from the resulting mix.

### The `machine_readable` contract

Row 1 holds the headers. Each later row is one line in the interface.

| Column | Use |
| --- | --- |
| `id` | Unique identifier. For inputs: letters, digits and underscores only |
| `type` | `input`, `outputs` (plural) or `backend`. Any other value hides the row |
| `label_en`, `label_fr` | Label |
| `group_name_en`, `group_name_fr` | Section heading for `backend` rows, grouped on the English name |
| `description_*`, `warning_*` | Optional notes, rendered as Markdown |
| `is_static` | `TRUE` greys the values out |
| `unit` | `millions`, `percents` (multiplies by 100) or blank |
| `YYYY-YYYY` | One column per fiscal year |

The [workbook check](#the-workbook-check) enforces these rules, among others:

- **Year headers must use the `YYYY-YYYY` format.** The tool ignores a year written as `2029-30`.
- **Input cells must be the source of the model's inputs.** If they are formulas pointing to another sheet, or if the model reads its inputs from elsewhere, the tool ignores what users enter.
- Every header in row 1 must be text.

Currently rows 2–3 are inputs, 4–8 outputs and 9–26 backend, with years in columns M to Q. The code finds the years and rows from the headers, so they can move.

## What happens in the browser

1. The component loads the workbook, builds the rows, prepares the formulas and restores saved inputs from `localStorage` (`pdcc-user-input`).
2. **Calculate** saves the inputs to `localStorage` and evaluates the workbook.
3. Results are displayed with 0 decimals, or 1 when key assumptions are shown. Changing an input afterwards greys out the results until the next calculation.

If a calculation fails, a message appears, the inputs are kept, and details go to the browser console.

## The calculator

| File in `src/calculator/` | Role |
| --- | --- |
| `parser.js` | Turns a formula's text into a syntax tree |
| `functions.js` | Excel functions and operators |
| `calculator.js` | Evaluates the cells needed for the requested results |
| `checkWorkbook.js` | The workbook check |

Supported functions: `SUM`, `IF`, `MAX`, `MIN`, `AVERAGE`, `AND`, `OR`, `SUMPRODUCT` and `SUMIF` (numeric criteria only). These cover every workbook since 2023.

**The calculator never guesses.** An unsupported function, a link to another file, a circular reference or an Excel error such as `#DIV/0!` stops the calculation and names the cell.

To add a function, add it to `FUNCTIONS` in `functions.js`, with tests in `tests/excelBehaviour.test.mjs`.

## The workbook check

```bash
npm run check-workbook
```

To check a file that is not in the project yet:

```bash
npm run check-workbook -- path/to/workbook.xlsx
```

It verifies the structure of `machine_readable`, that every formula is supported, that **each input affects the results**, and that recalculated values match those saved by Excel. Errors block deployment; warnings do not.

The comparison with Excel is only meaningful if the workbook was saved with some non-zero inputs. This does not affect users, who always start from 0.

## Running it locally

```bash
npm install
```

```bash
npm run dev
```

The tool then runs entirely from the local `payload.xlsx`, so a new workbook can be tried by replacing that file. No AWS access or `.env` file is needed.

```bash
npm test
```

## Tests

`npm test` runs everything in a few seconds, without AWS, Excel or Python.

| File in `tests/` | What it covers |
| --- | --- |
| `excelBehaviour.test.mjs` | One formula per test, with the result Excel gives, and everything the calculator must refuse |
| `calculator.test.mjs` | Two real past workbooks, compared with Excel and the former Python engine |
| `synthetic.test.mjs` | Six fake workbooks: results, changed assumptions and years, and mistakes the check must reject |
| `checkWorkbook.test.mjs` | Mistakes introduced into a real workbook |
| `store.test.mjs` | What the page does with a workbook: finding years and rows, saving entries, errors |

None of the expected results depend on the current `payload.xlsx`, so updating it does not break the tests.

### Fake workbooks

They share nothing with the real workbook except the `machine_readable` rules, to prove that the tool does not depend on a particular layout.

| File in `tests/fixtures/synthetic/` | What is different |
| --- | --- |
| `single-sheet.xlsx` | All formulas are on `machine_readable`; no other sheet |
| `shuffled-layout.xlsx` | Columns and rows in another order with gaps, three inputs, accents and apostrophes in sheet names, quarterly model |
| `vertical-months.xlsx` | 60 months running down the sheet, matched to years with `SUMIF` and `SUMPRODUCT` |
| `tiered-rates.xlsx` | Three years, one input, nested conditions, compounding, cap and floor |
| `zigzag.xlsx` | Seven years in columns Y to AE; each year passes through three sheets, one from right to left |
| `minimal.xlsx` | One year, one input, one result |

Each is defined in `tests/synthetic/models.mjs`, once as Excel formulas and once as plain JavaScript. The calculator must agree with that JavaScript and with the Python engine. The files were not saved by Excel: their stored values come from the Python engine.

After changing `models.mjs` or `scenarios.mjs`, regenerate the files. This is the only step that needs Python, in an environment prepared with:

```bash
pip install -r tests/synthetic/requirements.txt
```

Then:

```bash
PYTHON=path/to/python node tests/synthetic/generate.mjs
```

## Updating the workbook

1. Save the workbook in Excel with a few non-zero inputs, and replace `src/assets/payload.xlsx`.
2. Run `npm run check-workbook`.
3. Update `lastUpdated` in `src/static-variables.js`.
4. Deploy to dev, then to prod.

## Deployment

`deploy.yml` is started manually. It runs the tests and the workbook check, and stops if either fails. Any `deployment_environment` value other than `prod` deploys to dev.

- **dev:** the build is uploaded to the S3 dev bucket, under `dev/`.
- **prod:** `dist.zip` is attached to the `latest` GitHub release. How it reaches the website is not described in this repository.

## The former Lambda

Until December 2026, a Python Lambda recalculated the workbook with the `formulas` library. It took about 10 seconds per request, mostly because it recompiled every formula each time. Its code was removed from this repository but remains in the git history, up to commit `dc002b0`.

The functions in AWS were not touched: **the version of the site that used them needs them until the new `dist.zip` is installed.** The tests still use the same Python library as an independent reference.

## Known issues

**Confirmed by running the tool or the code**

| Issue | Location |
| --- | --- |
| Small negative amounts are displayed as `-0` | `Output.vue` |
| The intro panel's accessibility attributes point to elements that do not exist, caused by `uid = '-panel'` where `uid + '-panel'` was intended | `CollapsibleIntro.vue` |
| Input fields are labelled only by year, so a screen reader cannot tell revenues from spending | `Field.vue`, `App.ce.vue` |
| Interest rates are rounded to one decimal and have no `%` sign: 2.575 appears as `2.6` | `Output.vue`, workbook `unit` column |
| `collect.js` is installed but never used | `package.json` |

**Found by reading the code**

- `<html lang>` must be exactly `en` or `fr`. A value such as `en-CA` finds no strings.
- The deployment uses third-party GitHub Actions pinned to `@master` or `@latest`, one of which receives AWS keys.
- The public can download the full workbook, since the page loads it. Its metadata includes staff names and an internal SharePoint path.
- The instructions sheet in the workbook asks for inputs to be 0 by default. Non-zero inputs are now preferable, as explained above.
- The README still refers to the October outlook.
