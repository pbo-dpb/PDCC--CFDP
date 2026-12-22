# Public Debt Charges Calculator

This tool is designed to provide an estimate of the interest costs resulting from new policy proposals and budgetary measures.

To use the tool, simply enter the revenue and expense amounts that are expected from the proposal or measure. The PBO's projected interest rates are then applied to the difference between the revenues and expenses. This will show you the cumulative surplus/deficit including the interest costs on public debt from one or more measures. The results are reported over a 5-year horizon.

For example, if a measure is proposed and its cost is financed by public debt, then interest charges will be added to the total cost of that measure. Similarly, if a measure is proposed and generates new revenues, then these revenues will reduce the public debt and thus reduce the interest costs paid on it.

The tool has been updated to reflect the new interest rate projections from our October Economic and Fiscal Outlook (EFO).

[Live version](https://www.pbo-dpb.ca/en/research--recherches/tools--outils/public-debt-charges-calculator--calculateur-frais-dette-publique)

---

Technical documentation: [how the system works](docs/existing-system.md) and [improvements](docs/improvements.md).

## Setup

### Project setup

```
npm install
```

### Compiles and hot-reloads for development

```
npm run dev
```

### Compiles and minifies for production

```
npm run build
```

### Runs the tests

```
npm test
```

## Updating the spreadsheet

Results are calculated in the browser from the formulas in `src/assets/payload.xlsx`. New formulas, values, labels, rows and fiscal years all come from that file, so **updating the tool normally requires no code changes**.

1. In Excel, save the spreadsheet with a few non-zero inputs. This lets step 3 compare results with Excel; users still start from 0.

2. Replace `src/assets/payload.xlsx`, keeping the same file name.

3. Check that the spreadsheet will work in the tool:

    ```
    npm run check-workbook
    ```

    Errors must be fixed in Excel. Warnings do not prevent publication. To check a file before replacing the current one, run `npm run check-workbook -- path/to/file.xlsx`.

4. Update the date shown to users in `src/static-variables.js`.

5. Try the new version locally with `npm run dev`.

6. Deploy (see [Deployment](#deployment)), or build the assets with `npm run build`.

> **Note:** `npm run build` does not check the spreadsheet. Always run step 3 first. The deployment action runs the check itself and stops if there are errors.

### When a code change is needed

- **The spreadsheet uses an unsupported function.** The supported functions are `SUM`, `IF`, `MAX`, `MIN`, `AVERAGE`, `AND`, `OR`, `SUMPRODUCT` and `SUMIF` (numeric criteria only). For any other, the check names the cell and the function. Either rewrite the formula in Excel, or add the function to `src/calculator/functions.js` with a test in `tests/excelBehaviour.test.mjs`.
- **The `machine_readable` sheet needs a new unit, row type or column.**

Named ranges, Excel tables, whole-column references (`A:A`) and links to other files are not supported. Use ordinary cell references instead.

The rules for the `machine_readable` sheet are described in the [technical documentation](docs/existing-system.md#the-machine_readable-contract).

## Deployment

A GitHub action tests the calculator, checks the workbook and builds the assets. This action can be triggered manually on demand. See `.github/workflows/deploy.yml`.
