# Improvements

What was done in December 2026, and what could follow. The system is described in [existing-system.md](existing-system.md).

## Done

**The calculation moved from a Python Lambda to the browser**, still driven directly by the analyst's workbook.

| | Before | After |
| --- | --- | --- |
| Time per calculation | 9.6 to 11 s | 24 ms from click to results (laptop, development build) |
| Testing a new workbook | Deploy it to a dev Lambda | Replace the file and run `npm run dev` |
| Between a deployment and its installation | Maintenance message | No interruption |
| Users' figures | Sent to a server | Stay on their computer |

**An automatic workbook check** now runs before each deployment.

### Evidence

| Test | Result |
| --- | --- |
| 40,748 formula cells in 27 committed workbooks, against the values Excel saved | All match; 10 more cells link to an external file and are reported as unsupported |
| 5,420 results from seven workbooks, against the former Python engine | All match |
| Workbook check on the same 27 versions | Rejects 10, each with a real mistake |

Matches are within a relative tolerance of 1e-9. Most saved workbooks have zero inputs, which makes the Excel comparison less demanding; the Python comparison covers surpluses, deficits and mixed years.

The mistakes found in past versions were:

| Problem | Versions |
| --- | --- |
| Web inputs had no effect on the results | `fcec0ab`, `4043222`, `bcca180`, `6647274`, `bac7367`, `ca365df`, `405954c` |
| Malformed year header, so a year disappears | `bac7367`, `fdbf068` |
| Missing column, ids or types | `a28467e`, `a5298d3` |

Git does not show which of these reached production.

### Alternatives considered

- **Keep the Lambda but compile the workbook once:** 0.6 s per calculation on a laptop, still slow after idle periods, and still a server to deploy.
- **HyperFormula:** version 4.0 is proprietary and adds about 240 kB compressed.
- **LibreOffice in a Lambda container:** closest to Excel, but heavy and still a server. Not tested.
- **Rewrite the model in code:** every update would need a developer.

## Next

### 1. Remove the Lambda from AWS

The code is gone from this repository, but the functions still exist in AWS. Once the new version has been stable in production, and if nothing else calls them:

- delete both Lambda functions and their layer;
- delete the `LAMBDA_FUNCTION_URL_*` and `AWS_LAMBDA_FUNCTION_NAME_*` secrets in GitHub;
- remove Lambda permissions from the AWS keys, which are still used to upload the dev site to S3.

### 2. Fix the display and accessibility

- Show `0` instead of `-0`.
- Format numbers by language: `1,234.5` in English, `1 234,5` in French.
- Show rates with two decimals and a `%` sign. The rates are stored as `2.575`, so the existing `percents` unit would wrongly show 257.5; a new unit is needed.
- Present results as a table instead of read-only input fields, and include the row name in each input's label.
- Correct the intro panel's accessibility attributes.

### 3. Let the analyst preview a workbook

`loadWorkbook(file)` already accepts a file, and `checkWorkbook` can run in the browser. A file picker in the debug bar would let the analyst try a new workbook in the real interface and see the check results, without a developer.

### 4. New features

- Update results while typing, without a Calculate button.
- Compare two or three scenarios side by side.
- Chart the cumulative balance with and without debt charges.
- Export to Excel or CSV. A shareable link is also possible, but it would put the user's figures in the URL.

### Separately

- Remove staff names and the internal path from the workbook before publishing (in Excel: File > Info > Inspect Document).
- Pin the GitHub Actions to fixed versions.
