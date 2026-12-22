/**
 * Regenerates the fake workbooks in tests/fixtures/synthetic after a change to models.mjs.
 *
 * The values saved in the files and the reference results are computed by the Python "formulas"
 * library, not by the calculator under test. Usage, with tests/synthetic/requirements.txt installed:
 *   PYTHON=path/to/python node tests/synthetic/generate.mjs
 */
import { execFileSync } from "node:child_process";
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { read } from "xlsx";
import { models, toCells } from "./models.mjs";
import { scenariosFor } from "./scenarios.mjs";

const SHEET = "machine_readable";
const target = fileURLToPath(
    new URL("../fixtures/synthetic/", import.meta.url),
);
const script = fileURLToPath(new URL("./recalculate.py", import.meta.url));

// The Python library cannot resolve sheet names that contain an apostrophe, which Excel allows.
const withoutApostrophes = (text) => text.replaceAll("'", "");
const forPython = (text) =>
    text.replace(
        /'((?:[^']|'')+)'!/g,
        (_, sheet) => `'${withoutApostrophes(sheet)}'!`,
    );

const folder = mkdtempSync(join(tmpdir(), "pdcc-"));

try {
    const prepared = models.map((model) => {
        const book = model.build(model.assumptions);
        // Saved with non-zero inputs, as the workbook check recommends.
        const savedInputs = scenariosFor(model).find(({ name }) =>
            name.startsWith("alternating"),
        ).inputs;
        for (const [address, value] of Object.entries(
            toCells(model, savedInputs),
        ))
            book.set(SHEET, address, value);

        const file = book.toFile();
        const workbook = read(file);
        const formulas = workbook.SheetNames.flatMap((sheet) =>
            Object.entries(workbook.Sheets[sheet])
                .filter(([, cell]) => cell.f !== undefined)
                .map(([address]) => `${sheet}!${address}`),
        );
        const scenarios = scenariosFor(model).map(({ name, inputs }) => ({
            name,
            inputs: toCells(model, inputs),
        }));
        const outputs = formulas.filter((cell) => cell.startsWith(`${SHEET}!`));

        writeFileSync(
            join(folder, `${model.name}.xlsx`),
            book.toFile({}, (text) =>
                text.includes("!") ? forPython(text) : withoutApostrophes(text),
            ),
        );
        writeFileSync(
            join(folder, `${model.name}.json`),
            JSON.stringify({
                formulas: formulas.map(withoutApostrophes),
                outputs,
                scenarios: scenarios.map(({ inputs }) => inputs),
            }),
        );
        return { model, book, formulas, scenarios };
    });

    execFileSync(
        process.env.PYTHON ?? "python3",
        ["-W", "ignore", script, folder],
        {
            stdio: ["ignore", "inherit", "inherit"],
        },
    );

    mkdirSync(target, { recursive: true });
    for (const { model, book, formulas, scenarios } of prepared) {
        const result = JSON.parse(
            readFileSync(join(folder, `${model.name}.out.json`), "utf8"),
        );
        const saved = Object.fromEntries(
            formulas.map((cell) => [
                cell,
                result.saved[withoutApostrophes(cell)],
            ]),
        );
        for (const values of [saved, ...result.scenarios])
            for (const [cell, value] of Object.entries(values))
                if (value === null || String(value).startsWith("#"))
                    throw new Error(
                        `${model.name}, ${cell}: Python returned ${value}`,
                    );

        writeFileSync(join(target, `${model.name}.xlsx`), book.toFile(saved));
        const references = scenarios.map((scenario, i) => ({
            ...scenario,
            outputs: Object.fromEntries(
                Object.entries(result.scenarios[i]).map(([cell, value]) => [
                    cell.split("!")[1],
                    value,
                ]),
            ),
        }));
        writeFileSync(
            join(target, `${model.name}.json`),
            `[\n${references.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`,
        );
        console.log(`${model.name}: ${formulas.length} formulas`);
    }
} finally {
    rmSync(folder, { recursive: true, force: true });
}
