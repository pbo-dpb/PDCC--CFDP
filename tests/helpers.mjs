import { readFileSync } from "node:fs";
import { read, utils } from "xlsx";

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

export const loadWorkbook = (name) =>
    read(readFileSync(fixture(`${name}.xlsx`)));

export const loadReferences = (name) =>
    JSON.parse(readFileSync(fixture(`${name}.json`), "utf8"));

/** Builds a one-sheet workbook from { A1: 5, A2: "=A1*2" }. */
export function workbookFrom(cells, sheetName = "machine_readable") {
    const sheet = { "!ref": "A1:Z50" };
    for (const [address, value] of Object.entries(cells)) {
        const isFormula = typeof value === "string" && value.startsWith("=");
        sheet[address] = isFormula
            ? { t: "n", f: value.slice(1) }
            : {
                  t: { string: "s", boolean: "b", number: "n" }[typeof value],
                  v: value,
              };
    }
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, sheetName);
    return workbook;
}
