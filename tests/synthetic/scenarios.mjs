import { range } from "./builder.mjs";

/** Repeatable pseudo-random numbers between 0 and 1. */
function createRandom(seed) {
    let state = seed;
    return () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state / 2147483648;
    };
}

/** The input sets every model is tested with: { name, inputs: { id: [one value per year] } } */
export function scenariosFor(model) {
    const fill = (valueOf) =>
        Object.fromEntries(
            model.inputs.map((id, row) => [
                id,
                range(model.years).map((year) => valueOf(row, year)),
            ]),
        );
    const random = createRandom(2026);

    return [
        { name: "all zeros", inputs: fill(() => 0) },
        { name: "same amount everywhere", inputs: fill(() => 1000) },
        ...model.inputs.map((id, only) => ({
            name: `only ${id}`,
            inputs: fill((row) => (row === only ? 750 : 0)),
        })),
        {
            name: "first year only",
            inputs: fill((row, year) => (year === 0 ? 500 * (row + 1) : 0)),
        },
        {
            name: "last year only",
            inputs: fill((row, year) =>
                year === model.years - 1 ? 500 * (row + 1) : 0,
            ),
        },
        {
            name: "negative amounts",
            inputs: fill((row, year) => -100 * (row + year + 1)),
        },
        {
            name: "alternating surpluses and deficits",
            inputs: fill((row, year) => ((row + year) % 2 ? 4000 : 25)),
        },
        {
            name: "decimals",
            inputs: fill((row, year) => 0.1 * (row + 1) + 0.01 * year),
        },
        {
            name: "very small amounts",
            inputs: fill((row, year) => 1e-6 * (row + year + 1)),
        },
        {
            name: "very large amounts",
            inputs: fill((row, year) => 1e9 * (row + 2 * year + 1)),
        },
        ...range(20).map((i) => ({
            name: `random ${i + 1}`,
            inputs: fill(
                () => Math.round((random() * 80000 - 30000) * 100) / 100,
            ),
        })),
    ];
}
