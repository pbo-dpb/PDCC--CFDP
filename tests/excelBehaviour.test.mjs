/** One formula per test, with the result Excel gives. Cells are listed in CELLS. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createCalculator } from "../src/calculator/calculator.js";
import { workbookFrom } from "./helpers.mjs";

const CELLS = {
    A1: 10,
    A2: -4,
    A3: 0,
    A5: 2.5, // A4 is empty
    B1: 1,
    B2: 2,
    B3: 3,
    B4: 4,
    B5: 5,
    C1: "note",
    C2: "NOTE",
    C3: true,
    C4: false,
    C5: "7",
    D1: "=A1*2",
    D2: "=D1+A2",
    D3: "=A4",
    D4: "=A1>5",
};

const evaluate = (formula) =>
    createCalculator(workbookFrom({ ...CELLS, Z1: `=${formula}` })).calculate(
        {},
        ["Z1"],
    ).Z1;

const EXPECTED = {
    arithmetic: {
        "1+2-3*4/8": 1.5,
        "(1+2)*(3-4)": -3,
        "2*(3+(4-1))^2": 72,
        "10/4/5": 0.5,
        "--5": 5,
        "+5": 5,
        "-A2": 4,
        "2*-3": -6,
        "-3^2": 9,
        "2-3^2": -7,
        "4^0.5": 2,
        "0^2": 0,
        "10%": 0.1,
        "200*5%": 10,
        "50%%": 0.005,
        "A1%^2": 0.01,
        "1.5E3+.5": 1500.5,
        "2E-2": 0.02,
        " 1 +  2 ": 3,
    },
    references: {
        A1: 10,
        "$A$1+A$2+$A3": 6,
        "machine_readable!A1": 10,
        "'machine_readable'!A1": 10,
        "MACHINE_READABLE!A1": 10,
        A4: 0,
        "A4*5": 0,
        "D3+1": 1,
        D2: 16,
        C1: "note",
    },
    comparisons: {
        "A1=10": true,
        "A1<>10": false,
        "A2<A3": true,
        "A3<=0": true,
        "A1>=10.5": false,
        "A4=0": true,
        'A4=""': true,
        "C1=C2": true,
        '"a"<"b"': true,
        '"9">10': true,
        "C3>999": true,
        "1+1=2": true,
        "A1>A2=C3": true,
    },
    text: {
        '"a"&"b"': "ab",
        '"say ""hi"""': 'say "hi"',
        '"x"&A1': "x10",
        '"x"&A4': "x",
        '"n"&1+1=C1': false,
    },
    conditions: {
        "IF(A1>5,1,2)": 1,
        "IF(A2>5,1,2)": 2,
        "IF(A3,1,2)": 2,
        "IF(A4,1,2)": 2,
        "IF(C3,1,2)": 1,
        "IF(FALSE,1)": false,
        "IF(TRUE,,2)": 0,
        "IF(A1>5,IF(A2>0,1,2),3)": 2,
        "IF(TRUE,1,1/0)": 1,
        "IF(FALSE,1/0,2)": 2,
        "AND(A1>5,A2<0)": true,
        "AND(A1>5,A2>0)": false,
        "AND(1,2,3)": true,
        "AND(B1:B5)": true,
        "AND(A1:A3)": false,
        "OR(A1>50,A2>0)": false,
        "OR(A1:A3)": true,
        "OR(C4,D4)": true,
        "AND(C1:C3)": true,
    },
    aggregates: {
        "SUM(A1:A5)": 8.5,
        "SUM(A1:B2)": 9,
        "SUM(A1,B1:B5,100)": 125,
        "SUM(C1:C5)": 0,
        "SUM(A1:A2,C1)": 6,
        "SUM(TRUE,1)": 2,
        "SUM(A2:A1)": 6,
        "SUM(D1:D3)": 36,
        "SUM(A1:A2)*2": 12,
        "SUM(IF(A1>5,A1,0),1)": 11,
        "AVERAGE(A1:A5)": 2.125,
        "AVERAGE(B1:B5)": 3,
        "AVERAGE(A1,A2)": 3,
        "MAX(A1:A5)": 10,
        "MAX(A2,A3)": 0,
        "MAX(-5,-3)": -3,
        "MAX(C1:C2)": 0,
        "MIN(A1:A5)": -4,
        "MIN(5,3,4)": 3,
        "MIN(MAX(A1,3),B5)": 5,
    },
    "sums of products and conditional sums": {
        "SUMPRODUCT(B1:B5)": 15,
        "SUMPRODUCT(A1:A3,B1:B3)": 2,
        "SUMPRODUCT(A1:A5,B1:B5)": 14.5,
        "SUMPRODUCT(B1:B3,B1:B3,B1:B3)": 36,
        "SUMPRODUCT(B1:B5*2)": 30,
        "SUMPRODUCT((B1:B5>2)*B1:B5)": 12,
        "SUMPRODUCT((B1:B5>1)*(B1:B5<5)*B1:B5)": 9,
        "SUMPRODUCT(B1:B5>2,B1:B5)": 0,
        "SUMPRODUCT(A1,B2)": 20,
        "SUMPRODUCT(C1:C2,B1:B2)": 0,
        'SUMIF(B1:B5,">2")': 12,
        'SUMIF(B1:B5,"<=2",A1:A5)': 6,
        'SUMIF(B1:B5,"<>3")': 12,
        'SUMIF(B1:B5,"=4")': 4,
        'SUMIF(C1:C5,"<>3",B1:B5)': 15,
        'SUMIF(A1:A5,"<>0",B1:B5)': 12,
        "SUMIF(B1:B5,B2)": 2,
        'SUMIF(A1:A5,"<0",B1:B5)': 2,
        'SUMIF(A1:A5,"=0",B1:B5)': 3,
        'SUMIF(B1:B5,">100")': 0,
    },
};

for (const [group, cases] of Object.entries(EXPECTED))
    describe(`Excel ${group}`, () => {
        for (const [formula, expected] of Object.entries(cases))
            test(`=${formula}`, () => {
                const actual = evaluate(formula);
                if (typeof expected === "number")
                    assert.ok(
                        Math.abs(actual - expected) < 1e-12,
                        `${actual} instead of ${expected}`,
                    );
                else assert.equal(actual, expected);
            });
    });

const REFUSED = {
    "1/0": /#DIV\/0!/,
    "1/A4": /#DIV\/0!/,
    "AVERAGE(C1:C2)": /#DIV\/0!/,
    "C1*2": /#VALUE!/,
    'SUM("a",1)': /#VALUE!/,
    "IF(C1,1,2)": /#VALUE!/,
    "AND(C1:C2)": /#VALUE!/,
    "(-8)^0.5": /#NUM!/,
    "10^400": /#NUM!/,
    "A1:A3": /several values/,
    "A1:A3*2": /range used/,
    "IF(A1:A3,1,2)": /range used/,
    "SUMPRODUCT(B1:B5,B1:B4)": /differ in size/,
    "SUMPRODUCT(B1:B2,B1:C1)": /differ in size/,
    'SUMIF(B1:B5,">1",A1:A4)': /differ in size/,
    'SUMIF(C1:C5,"note",B1:B5)': /unsupported SUMIF criterion/,
    Z1: /circular reference/,
    "1+": /incomplete formula/,
    "SUM(1,2": /expected "\)"/,
    "1 2": /unexpected text/,
    "#REF!+1": /unsupported syntax/,
    "SUM(1:3)": /unsupported syntax/,
    "Sheet9!A1": /unknown sheet/,
    "{1,2}": /unsupported syntax/,
    "NOW()": /unsupported function: NOW/,
    "IFERROR(1/0,0)": /unsupported function: IFERROR/,
    "_xlfn.IFS(TRUE,1)": /unsupported function: IFS/,
    "OFFSET(A1,1,0)": /unsupported function: OFFSET/,
};

describe("the calculator refuses rather than guessing", () => {
    for (const [formula, message] of Object.entries(REFUSED))
        test(`=${formula}`, () =>
            assert.throws(() => evaluate(formula), message));

    test("a cell holding an Excel error", () => {
        const workbook = workbookFrom({ A1: 1, B1: "=A1+1" });
        workbook.Sheets.machine_readable.A1 = { t: "e", v: 7, w: "#DIV/0!" };
        assert.throws(
            () => createCalculator(workbook).calculate({}, ["B1"]),
            /A1: #DIV\/0!/,
        );
    });

    test("an unsupported formula blocks only the results that need it", () => {
        const calculator = createCalculator(
            workbookFrom({ A1: 1, B1: "=NOW()", B2: "=A1+1", B3: "=B1+1" }),
        );
        assert.deepEqual(calculator.calculate({}, ["B2"]), { B2: 2 });
        assert.throws(() => calculator.calculate({}, ["B3"]), /B1: .*NOW/);
        assert.equal(calculator.unsupported.length, 1);
    });
});
