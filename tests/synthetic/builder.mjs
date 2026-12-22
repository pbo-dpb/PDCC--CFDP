import { read, utils, write } from "xlsx";

export const column = utils.encode_col;
export const range = (length) => Array.from({ length }, (_, i) => i);

export const ATTRIBUTES = [
    "id",
    "type",
    "label_en",
    "label_fr",
    "group_name_en",
    "group_name_fr",
    "description_en",
    "description_fr",
    "warning_en",
    "warning_fr",
    "is_static",
    "unit",
];

/** Same positions as the real workbook: attributes in A to L, years from M. */
export const standardColumns = Object.fromEntries(
    ATTRIBUTES.map((name, i) => [name, column(i)]),
);

export const fiscalYear = (start) => `${start}-${start + 1}`;

/** Collects cells by sheet. A string starting with "=" is a formula. */
export function createBook() {
    const sheets = {};
    return {
        set(sheet, address, value) {
            (sheets[sheet] ??= {})[address] = value;
        },

        /**
         * Adds the machine_readable sheet.
         * @param rows [{ row, id, type, group, unit, is_static, values: (yearIndex, yearColumn) => value }]
         */
        setMachineReadable({ columns, yearColumns, startYear, rows }) {
            const set = (address, value) =>
                this.set("machine_readable", address, value);
            for (const name of ATTRIBUTES) set(`${columns[name]}1`, name);
            yearColumns.forEach((c, i) =>
                set(`${c}1`, fiscalYear(startYear + i)),
            );

            for (const { row, values, group, ...attributes } of rows) {
                const all = {
                    label_en: `${attributes.id} (EN)`,
                    label_fr: `${attributes.id} (FR)`,
                    ...(group && {
                        group_name_en: group,
                        group_name_fr: `${group} (FR)`,
                    }),
                    ...attributes,
                };
                for (const [name, value] of Object.entries(all))
                    set(`${columns[name]}${row}`, value);
                yearColumns.forEach((c, i) => set(`${c}${row}`, values(i, c)));
            }
        },

        /**
         * Returns a workbook as SheetJS would read it from disk.
         * @param saved Values to store with the formulas, as Excel does: { "Sheet!A1": 5 }
         * @param rename Changes sheet names and formulas; only needed by generate.mjs
         */
        toFile(saved = {}, rename = (text) => text) {
            const workbook = utils.book_new();
            for (const [name, cells] of Object.entries(sheets)) {
                const sheet = {};
                const bounds = { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
                for (const [address, value] of Object.entries(cells)) {
                    const { r, c } = utils.decode_cell(address);
                    bounds.e.r = Math.max(bounds.e.r, r);
                    bounds.e.c = Math.max(bounds.e.c, c);
                    const isFormula =
                        typeof value === "string" && value.startsWith("=");
                    const shown = isFormula
                        ? (saved[`${name}!${address}`] ?? 0)
                        : value;
                    sheet[address] = {
                        t: { number: "n", string: "s", boolean: "b" }[
                            typeof shown
                        ],
                        v: shown,
                        ...(isFormula && { f: rename(value.slice(1)) }),
                    };
                }
                sheet["!ref"] = utils.encode_range(bounds);
                utils.book_append_sheet(workbook, sheet, rename(name));
            }
            return write(workbook, { type: "buffer", bookType: "xlsx" });
        },

        toWorkbook(saved) {
            return read(this.toFile(saved));
        },
    };
}
