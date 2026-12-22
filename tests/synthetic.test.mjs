/** Runs the calculator and the workbook check against fake workbooks. See synthetic/models.mjs. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createCalculator } from "../src/calculator/calculator.js";
import { checkWorkbook } from "../src/calculator/checkWorkbook.js";
import { loadReferences, loadWorkbook } from "./helpers.mjs";
import { fiscalYear, range } from "./synthetic/builder.mjs";
import { models, toCells } from "./synthetic/models.mjs";
import { scenariosFor } from "./synthetic/scenarios.mjs";

/** Relative comparison, with an absolute margin proportional to the amounts involved. */
function assertClose(actual, expected, context) {
    const addresses = Object.keys(expected);
    assert.deepEqual(Object.keys(actual), addresses);
    const scale = Math.max(...addresses.map((a) => Math.abs(expected[a])));
    for (const address of addresses) {
        const [a, b] = [actual[address], expected[address]];
        assert.ok(
            typeof a === "number" &&
                Math.abs(a - b) <= 1e-9 * Math.abs(b) + 1e-12 * scale,
            `${context}, ${address}: ${a} instead of ${b}`,
        );
    }
}

const yearsIn = (workbook, model) =>
    model.yearColumns.map((c) => workbook.Sheets.machine_readable[`${c}1`].v);

for (const model of models) {
    const load = () => loadWorkbook(`synthetic/${model.name}`);
    const scenarios = scenariosFor(model);

    describe(`fake workbook: ${model.name}`, () => {
        test("is accepted by the workbook check", () => {
            const { errors, warnings } = checkWorkbook(load());
            assert.deepEqual(errors, []);
            assert.equal(warnings.length, model.years === 5 ? 0 : 1);
        });

        test("the file matches its definition in models.mjs", () => {
            const definition = model.build(model.assumptions).toWorkbook();
            const file = load();
            assert.deepEqual(file.SheetNames, definition.SheetNames);
            const formulas = (workbook) =>
                createCalculator(workbook).cells.map((c) => [c.key, c.formula]);
            assert.deepEqual(formulas(file), formulas(definition));
        });

        test("every formula matches the value saved in the file", () => {
            const calculator = createCalculator(load());
            const valueAt = calculator.recalculate();
            const cells = calculator.cells.filter((c) => c.formula);
            assert.ok(cells.length > 0);
            for (const cell of cells) {
                const address = cell.key.slice(cell.sheet.length + 1);
                assertClose(
                    { [cell.key]: valueAt(cell.sheet, address) },
                    { [cell.key]: cell.saved },
                    "saved value",
                );
            }
        });

        const references = loadReferences(`synthetic/${model.name}`);
        const calculator = createCalculator(load());

        test("references cover the current scenarios", () => {
            assert.deepEqual(
                references.map(({ name, inputs }) => ({ name, inputs })),
                scenarios.map(({ name, inputs }) => ({
                    name,
                    inputs: toCells(model, inputs),
                })),
            );
        });

        for (const { name, inputs, outputs } of references) {
            test(`matches the Python engine: ${name}`, () => {
                assertClose(
                    calculator.calculate(inputs, Object.keys(outputs)),
                    outputs,
                    name,
                );
            });
        }

        [model.assumptions, ...model.alternatives].forEach((assumptions, i) => {
            const label = i === 0 ? "original" : `alternative ${i}`;

            test(`matches the plain JavaScript model: ${label} assumptions`, () => {
                const workbook = model.build(assumptions).toWorkbook();
                const calculator = createCalculator(workbook);
                assert.deepEqual(calculator.unsupported, []);
                assert.deepEqual(
                    yearsIn(workbook, model),
                    range(model.years).map((y) =>
                        fiscalYear(assumptions.startYear + y),
                    ),
                );
                for (const { name, inputs } of scenarios) {
                    const expected = toCells(
                        model,
                        model.expected(inputs, assumptions),
                    );
                    assertClose(
                        calculator.calculate(
                            toCells(model, inputs),
                            Object.keys(expected),
                        ),
                        expected,
                        name,
                    );
                }
            });
        });

        test("changing hard-coded assumptions changes the results", () => {
            const { inputs } = scenarios.find((s) =>
                s.name.startsWith("alternating"),
            );
            const resultsWith = (assumptions) => {
                const outputs = Object.keys(references[0].outputs);
                return createCalculator(
                    model.build(assumptions).toWorkbook(),
                ).calculate(toCells(model, inputs), outputs);
            };
            const original = resultsWith(model.assumptions);
            for (const alternative of model.alternatives)
                assert.notDeepEqual(resultsWith(alternative), original);
        });

        test("changing only the fiscal years does not change the results", () => {
            const { inputs } = scenarios.at(-1);
            const outputs = Object.keys(references[0].outputs);
            for (const startYear of [1998, 2000, 2025, 2099]) {
                const workbook = model
                    .build({ ...model.assumptions, startYear })
                    .toWorkbook();
                assert.equal(
                    yearsIn(workbook, model)[0],
                    fiscalYear(startYear),
                );
                assertClose(
                    createCalculator(workbook).calculate(
                        toCells(model, inputs),
                        outputs,
                    ),
                    calculator.calculate(toCells(model, inputs), outputs),
                    fiscalYear(startYear),
                );
            }
        });

        test("results do not depend on the order of calculations", () => {
            const run = ({ inputs, outputs }) =>
                calculator.calculate(inputs, Object.keys(outputs));
            const forwards = references.map(run);
            const backwards = references.toReversed().map(run).toReversed();
            assert.deepEqual(backwards, forwards);
        });

        describe("the workbook check rejects", () => {
            const errorsAfter = (change) => {
                const workbook = load();
                change(workbook.Sheets.machine_readable, workbook);
                return checkWorkbook(workbook).errors.join("\n");
            };
            const [firstYear] = model.yearColumns;
            const inputCell = `${firstYear}${model.rows[model.inputs[0]]}`;
            const formulaCells = createCalculator(load()).cells.filter(
                (cell) => cell.formula,
            );
            const samples = new Set([
                formulaCells[0],
                formulaCells[Math.floor(formulaCells.length / 2)],
                formulaCells.at(-1),
            ]);

            test("a short year header", () => {
                assert.match(
                    errorsAfter(
                        (sheet) => (sheet[`${firstYear}1`].v = "2029-30"),
                    ),
                    /not a valid fiscal year/,
                );
            });

            test("a year that does not span one year", () => {
                assert.match(
                    errorsAfter(
                        (sheet) => (sheet[`${firstYear}1`].v = "2029-2031"),
                    ),
                    /does not span one year/,
                );
            });

            test("a formula in an input cell", () => {
                assert.match(
                    errorsAfter((sheet) => (sheet[inputCell].f = "1+1")),
                    new RegExp(`not formulas: ${inputCell}`),
                );
            });

            test("text in an input cell", () => {
                assert.match(
                    errorsAfter(
                        (sheet) => (sheet[inputCell] = { t: "s", v: "n/a" }),
                    ),
                    new RegExp(`${inputCell}: an input must be a number`),
                );
            });

            test("an input that nothing reads", () => {
                const row = 40;
                assert.match(
                    errorsAfter((sheet) => {
                        const from = model.rows[model.inputs[0]];
                        for (const [address, cell] of Object.entries(sheet))
                            if (address.replace(/\D/g, "") === String(from))
                                sheet[address.replace(/\d+/, row)] = {
                                    ...cell,
                                };
                        const idCell = Object.keys(sheet).find(
                            (a) => sheet[a].v === "id",
                        );
                        sheet[idCell.replace("1", row)].v = "unused";
                        sheet["!ref"] = "A1:AZ60";
                    }),
                    new RegExp(`no effect on the results: ${firstYear}${row}`),
                );
            });

            for (const { key, sheet, formula } of samples) {
                const address = key.slice(sheet.length + 1);

                test(`an unsupported function in ${key}`, () => {
                    const errors = errorsAfter((_, { Sheets }) => {
                        Sheets[sheet][address].f = `ROUND(${formula},2)`;
                    });
                    assert.ok(errors.includes(`${key}: the web tool cannot`));
                    assert.match(errors, /unsupported function: ROUND/);
                });

                test(`a link to another file in ${key}`, () => {
                    const errors = errorsAfter((_, { Sheets }) => {
                        Sheets[sheet][address].f = "[1]Rates!A1";
                    });
                    assert.ok(errors.includes(`${key}: the web tool cannot`));
                    assert.match(errors, /another workbook/);
                });

                test(`an outdated saved value in ${key}`, () => {
                    const errors = errorsAfter((_, { Sheets }) => {
                        Sheets[sheet][address].v += 0.5;
                    });
                    assert.ok(
                        errors.includes("differ from those saved by Excel"),
                    );
                    assert.ok(errors.includes(`${key} (Excel:`));
                });

                test(`a circular reference in ${key}`, () => {
                    assert.match(
                        errorsAfter((_, { Sheets }) => {
                            Sheets[sheet][address].f = `${address}+1`;
                        }),
                        /circular reference/,
                    );
                });
            }
        });
    });
}
