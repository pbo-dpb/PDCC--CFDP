/** Tests how the page reads workbooks and stores what users enter, without a browser. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { createPinia, setActivePinia } from "pinia";
import { createServer } from "vite";
import { fiscalYear, range } from "./synthetic/builder.mjs";
import { models, toCells } from "./synthetic/models.mjs";
import { scenariosFor } from "./synthetic/scenarios.mjs";

const STORAGE_KEY = "pdcc-user-input";
let server;
let storage;

before(async () => {
    server = await createServer({
        appType: "custom",
        logLevel: "error",
        optimizeDeps: { noDiscovery: true },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    });
});
after(() => server.close());

beforeEach(() => {
    storage = new Map();
    const localStorage = {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
    };
    Object.defineProperty(globalThis, "localStorage", {
        value: localStorage,
        configurable: true,
        writable: true,
    });
    globalThis.window = { localStorage };
});

/** Opens a workbook as a page load would: saved values are read again each time. */
async function open(file) {
    server.moduleGraph.invalidateAll();
    const { useWorkbookStore } = await server.ssrLoadModule(
        "/src/stores/workbook.js",
    );
    setActivePinia(createPinia());
    const store = useWorkbookStore();
    await store.loadWorkbook(new Blob([file]));
    return store;
}

const fixture = (path) => readFileSync(new URL(path, import.meta.url));
const openModel = (model, changes) =>
    open(model.build({ ...model.assumptions, ...changes }).toFile());

function enter(store, inputs) {
    for (const [id, values] of Object.entries(inputs))
        Object.values(store.userValues[id]).forEach((field, i) => {
            // Form fields provide text, not numbers.
            field.value = String(values[i]);
        });
    store.isDirty = true;
}

for (const model of models) {
    describe(`store with fake workbook: ${model.name}`, () => {
        const outputIds = Object.keys(model.rows).filter(
            (id) => !model.inputs.includes(id),
        );

        test("finds the years, rows and groups wherever they are", async () => {
            const store = await open(
                fixture(`./fixtures/synthetic/${model.name}.xlsx`),
            );
            assert.equal(store.error, null);
            assert.equal(store.loading, false);
            assert.deepEqual(
                store.fiscalYears,
                Object.fromEntries(
                    model.yearColumns.map((column, i) => [
                        column,
                        fiscalYear(model.assumptions.startYear + i),
                    ]),
                ),
            );
            assert.deepEqual(
                store.inputs.map((row) => row.id).sort(),
                model.inputs.toSorted(),
            );
            const backend = Object.values(store.backend).flatMap((g) => g.rows);
            assert.deepEqual(
                [...store.outputs, ...backend].map((row) => row.id).sort(),
                outputIds.toSorted(),
            );
            for (const row of store.rows) {
                assert.equal(Number(row.row), model.rows[row.id]);
                assert.equal(row.label.en, `${row.id} (EN)`);
                assert.equal(row.label.fr, `${row.id} (FR)`);
            }
        });

        test("users start from 0 whatever the file contains", async () => {
            const store = await open(
                fixture(`./fixtures/synthetic/${model.name}.xlsx`),
            );
            for (const id of model.inputs)
                assert.deepEqual(
                    Object.values(store.userValues[id]).map((f) => f.value),
                    range(model.years).map(() => 0),
                );
            assert.equal(store.isDirty, false);
            assert.equal(store.processed, null);
        });

        test("calculates what users enter, for several sets of years", async () => {
            for (const startYear of [model.assumptions.startYear, 2034]) {
                const store = await openModel(model, { startYear });
                for (const { name, inputs } of scenariosFor(model)) {
                    enter(store, inputs);
                    store.updateSheet();
                    assert.equal(store.calculationFailed, false, name);
                    const expected = toCells(
                        model,
                        model.expected(inputs, model.assumptions),
                    );
                    const actual = store.processed.outputs;
                    assert.deepEqual(
                        Object.keys(actual).sort(),
                        Object.keys(expected).sort(),
                    );
                    for (const [address, value] of Object.entries(expected))
                        assert.ok(
                            Math.abs(actual[address] - value) <=
                                1e-9 * Math.max(1, Math.abs(value)),
                            `${name}, ${address}: ${actual[address]} instead of ${value}`,
                        );
                }
            }
        });

        test("keeps entries across visits and forgets them when cleared", async () => {
            const { inputs } = scenariosFor(model).at(-1);
            const first = await openModel(model);
            enter(first, inputs);
            first.updateSheet();

            const second = await openModel(model);
            assert.equal(second.isDirty, true);
            for (const id of model.inputs)
                assert.deepEqual(
                    Object.values(second.userValues[id]).map((f) => f.value),
                    inputs[id],
                );

            second.clearUserInput();
            assert.equal(storage.has(STORAGE_KEY), false);
            const third = await openModel(model);
            assert.equal(third.isDirty, false);
        });

        test("marks results as outdated until the next calculation", async () => {
            const store = await openModel(model);
            const id = model.inputs[0];
            store.updateSheet();
            assert.equal(
                store.areCurrentUserInputsDifferentFromProcessed,
                false,
            );
            Object.values(store.userValues[id]).at(-1).value = "12";
            assert.equal(
                store.areCurrentUserInputsDifferentFromProcessed,
                true,
            );
            store.updateSheet();
            assert.equal(
                store.areCurrentUserInputsDifferentFromProcessed,
                false,
            );
        });
    });
}

describe("store", () => {
    const [singleSheet] = models;

    test("a new version of the workbook keeps entries by year, not by column", async () => {
        const before = await openModel(singleSheet, { startYear: 2031 });
        enter(before, { revenue: [1, 2, 3, 4, 5], spending: [6, 7, 8, 9, 10] });
        before.updateSheet();

        const after = await openModel(singleSheet, { startYear: 2033 });
        const values = (id) =>
            Object.values(after.userValues[id]).map((field) => field.value);
        assert.deepEqual(values("revenue"), [3, 4, 5, 0, 0]);
        assert.deepEqual(values("spending"), [8, 9, 10, 0, 0]);
    });

    test("empty fields count as 0", async () => {
        const store = await openModel(singleSheet);
        enter(store, {
            revenue: ["", "", "", "", ""],
            spending: [5, "", 0, "", 0],
        });
        store.updateSheet();
        assert.equal(store.processed.outputs.M4, -5);
        assert.equal(store.processed.outputs.N4, 0);
    });

    test("a failed calculation keeps the entries and can be corrected", async (t) => {
        const log = t.mock.method(console, "error", () => {});
        const store = await openModel(singleSheet);
        const huge = ["1e308", "1e308", "1e308", "1e308", "1e308"];
        enter(store, { revenue: huge, spending: [0, 0, 0, 0, 0] });
        store.updateSheet();
        assert.equal(store.calculationFailed, true);
        assert.equal(store.processed, null);
        assert.equal(store.error, null);
        assert.equal(store.userValues.revenue["2031-2032"].value, "1e308");
        assert.match(log.mock.calls[0].arguments[0].message, /#NUM!/);

        enter(store, { revenue: [1, 1, 1, 1, 1], spending: [0, 0, 0, 0, 0] });
        store.updateSheet();
        assert.equal(store.calculationFailed, false);
        assert.equal(store.processed.outputs.M4, 1);
    });

    test("calculates even when the browser blocks storage", async () => {
        const store = await openModel(singleSheet);
        globalThis.window.localStorage.setItem = () => {
            throw new Error("QuotaExceededError");
        };
        enter(store, { revenue: [9, 0, 0, 0, 0], spending: [0, 0, 0, 0, 0] });
        store.updateSheet();
        assert.equal(store.processed.outputs.M4, 9);
    });

    test("corrupted saved entries are ignored", async () => {
        storage.set(STORAGE_KEY, "{not json");
        const store = await openModel(singleSheet);
        assert.equal(store.error, null);
        assert.equal(store.isDirty, false);
    });

    test("the published workbook loads and gives a number for every result", async () => {
        const store = await open(fixture("../src/assets/payload.xlsx"));
        assert.equal(store.error, null);
        assert.ok(store.inputs.length > 0 && store.outputs.length > 0);
        store.updateSheet();
        assert.equal(store.calculationFailed, false);
        for (const [address, value] of Object.entries(store.processed.outputs))
            assert.ok(Number.isFinite(value), address);
    });
});

test("the update date shown to users is a real date", async () => {
    const { lastUpdated } = await server.ssrLoadModule(
        "/src/static-variables.js",
    );
    assert.match(lastUpdated, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(lastUpdated).toISOString().slice(0, 10), lastUpdated);
});
