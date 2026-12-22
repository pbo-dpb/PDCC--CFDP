import assert from "node:assert/strict";
import { test } from "node:test";
import { createCalculator } from "../src/calculator/calculator.js";
import { loadReferences, loadWorkbook, workbookFrom } from "./helpers.mjs";

function evaluate(formula, cells = {}) {
    const calculator = createCalculator(
        workbookFrom({ ...cells, Z1: `=${formula}` }),
    );
    return calculator.calculate({}, ["Z1"]).Z1;
}

const isClose = (a, b) =>
    Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

// The references were produced by the former Lambda engine (server/, Python "formulas" 1.3.4).
for (const name of ["2023-12-01", "2026-07-14"]) {
    test(`matches the former Python engine: workbook ${name}`, () => {
        const calculator = createCalculator(loadWorkbook(name));
        assert.deepEqual(calculator.unsupported, []);
        for (const { inputs, outputs } of loadReferences(name)) {
            const results = calculator.calculate(inputs, Object.keys(outputs));
            for (const [address, expected] of Object.entries(outputs))
                assert.ok(
                    isClose(results[address], expected),
                    `${address}: ${results[address]} instead of ${expected}`,
                );
        }
    });

    test(`matches the values saved by Excel: workbook ${name}`, () => {
        const calculator = createCalculator(loadWorkbook(name));
        const valueAt = calculator.recalculate();
        const formulas = calculator.cells.filter((cell) => cell.formula);
        assert.ok(formulas.length > 500);
        for (const cell of formulas) {
            const value = valueAt(cell.sheet, cell.key.split("!").pop());
            assert.ok(
                typeof value === "number"
                    ? isClose(value, cell.saved)
                    : value === cell.saved,
                `${cell.key}: ${value} instead of ${cell.saved}`,
            );
        }
    });
}

test("calculations do not affect one another", () => {
    const calculator = createCalculator(loadWorkbook("2026-07-14"));
    const before = calculator.calculate({ M2: 0, M3: 0 }, ["M7", "Q8"]);
    calculator.calculate({ M2: 9000, M3: 1 }, ["M7", "Q8"]);
    assert.deepEqual(
        calculator.calculate({ M2: 0, M3: 0 }, ["M7", "Q8"]),
        before,
    );
});

test("operators follow Excel's precedence", () => {
    assert.equal(evaluate("1+2*3"), 7);
    assert.equal(evaluate("-2^2"), 4);
    assert.equal(evaluate("0-2^2"), -4);
    assert.equal(evaluate("2^3^2"), 64);
    assert.equal(evaluate("2^-1"), 0.5);
    assert.equal(evaluate("10-4-3"), 3);
    assert.equal(evaluate("50%*4"), 2);
    assert.equal(evaluate('"a"&1+1'), "a2");
    assert.equal(evaluate('"A"="a"'), true);
});

test("empty cells and text are treated as in Excel", () => {
    const cells = { A1: 4, A2: "note", A4: 2, A5: true };
    assert.equal(evaluate("SUM(A1:A5)", cells), 6);
    assert.equal(evaluate("SUM(A2,A5,1)", cells), 1);
    assert.equal(evaluate("AVERAGE(A1:A5)", cells), 3);
    assert.equal(evaluate("MAX(A2:A3)", cells), 0);
    assert.equal(evaluate("MIN(A1:A5)", cells), 2);
    assert.equal(evaluate("A3+1", cells), 1);
    assert.equal(evaluate("A3", cells), 0);
    assert.equal(evaluate("A3=0", cells), true);
});

test("IF evaluates only the branch it returns", () => {
    assert.equal(evaluate("IF(A1=0,0,1/A1)", { A1: 0 }), 0);
    assert.equal(evaluate("IF(1>2,5)"), false);
    assert.equal(evaluate("IF(1>2,5,)"), 0);
});

test("SUMPRODUCT and SUMIF", () => {
    const cells = { A1: 1, A2: 2, A3: -3, B1: 10, B2: 20, B3: 30 };
    assert.equal(evaluate("SUMPRODUCT(A1:A3,B1:B3)", cells), -40);
    assert.equal(evaluate("SUMPRODUCT((A1:A3>0)*B1:B3)", cells), 30);
    assert.equal(evaluate('SUMIF(A1:A3,">0",B1:B3)', cells), 30);
    assert.equal(evaluate("SUMIF(A1:A3,2)", cells), 2);
});

test("anything unsupported or invalid throws, naming the cell", () => {
    const cells = { A1: "text", A2: 0, A3: 1, B1: "=B2", B2: "=B1" };
    const cases = {
        "VLOOKUP(1,A1:A3,1)": /Z1: unsupported function: VLOOKUP/,
        "_xlfn.XLOOKUP(1,A1:A3,A1:A3)": /unsupported function: XLOOKUP/,
        "[1]Sheet!A1": /another workbook/,
        "'[1]My sheet'!A1": /another workbook/,
        "Table1[Rate]": /table/,
        "MyName+1": /unsupported syntax/,
        "SUM(A:A)": /unsupported syntax/,
        "Missing!A1": /unknown sheet/,
        "A1+1": /#VALUE!/,
        "1/A2": /#DIV\/0!/,
        "1E308*10": /#NUM!/,
        "A2:A3+1": /range used where a single value/,
        "A2:A3": /several values/,
        'SUMIF(A1:A3,"te*")': /unsupported SUMIF criterion/,
        "SUMPRODUCT(A1:A3,A1:A2)": /differ in size/,
        B1: /circular reference/,
    };
    for (const [formula, message] of Object.entries(cases))
        assert.throws(() => evaluate(formula, cells), message, formula);
});
