import assert from "node:assert/strict";
import { test } from "node:test";
import { checkWorkbook } from "../src/calculator/checkWorkbook.js";
import { loadWorkbook } from "./helpers.mjs";

/** Checks the July 2026 workbook after introducing a mistake. */
function errorsAfter(change) {
    const workbook = loadWorkbook("2026-07-14");
    change(workbook.Sheets.machine_readable, workbook.Sheets, workbook);
    return checkWorkbook(workbook).errors.join("\n");
}

test("valid workbooks are accepted", () => {
    assert.deepEqual(checkWorkbook(loadWorkbook("2026-07-14")), {
        errors: [],
        warnings: [],
    });
    assert.deepEqual(checkWorkbook(loadWorkbook("2023-12-01")).errors, []);
});

test("a workbook saved with inputs at 0 gives a warning only", () => {
    const { errors, warnings } = checkWorkbook(loadWorkbook("2023-12-01"));
    assert.deepEqual(errors, []);
    assert.match(warnings.join(), /all inputs at 0/);
});

test("missing sheet or column", () => {
    assert.match(
        errorsAfter((_, sheets) => delete sheets.machine_readable),
        /missing or empty/,
    );
    assert.match(
        errorsAfter((sheet) => delete sheet.K1),
        /missing from row 1: is_static/,
    );
});

test("fiscal year headers", () => {
    assert.match(
        errorsAfter((sheet) => (sheet.P1.v = "2029-30")),
        /P1: "2029-30" is not a valid fiscal year/,
    );
    assert.match(
        errorsAfter((sheet) => (sheet.P1 = { t: "n", v: 2029 })),
        /P1: the header 2029 must be text/,
    );
    assert.match(
        errorsAfter((sheet) => (sheet.P1.v = "2028-2029")),
        /not consecutive/,
    );
});

test("incomplete or mistyped rows", () => {
    assert.match(
        errorsAfter((sheet) => delete sheet.A10),
        /Row 10: no id/,
    );
    assert.match(
        errorsAfter((sheet) => delete sheet.D10),
        /Row 10: no label_fr/,
    );
    assert.match(
        errorsAfter((sheet) => (sheet.B4.v = "output")),
        /Row 4: unknown type "output"/,
    );
    assert.match(
        errorsAfter((sheet) => (sheet.A5.v = sheet.A4.v)),
        /Row 5: the id .* already used by row 4/,
    );
    assert.match(
        errorsAfter((sheet) => (sheet.L4.v = "billions")),
        /unknown unit "billions"/,
    );
});

test("inputs that are formulas or that the model does not read", () => {
    assert.match(
        errorsAfter((sheet) => (sheet.M2.f = "'For user (EN)'!D4")),
        /plain numbers, not formulas: M2/,
    );
    assert.match(
        errorsAfter((_, sheets) => delete sheets["For user (EN)"].E4.f),
        /no effect on the results: N2\./,
    );
});

test("formulas the web tool cannot calculate", () => {
    assert.match(
        errorsAfter(
            (_, sheets) => (sheets.Model.E10.f = "XLOOKUP(1,A1:A2,B1:B2)"),
        ),
        /Model!E10: the web tool cannot calculate this \(unsupported function: XLOOKUP/,
    );
});

test("results that differ from Excel's", () => {
    assert.match(
        errorsAfter((_, sheets) => (sheets.Model.E10.v += 0.01)),
        /differ from those saved by Excel: Model!E10/,
    );
});
