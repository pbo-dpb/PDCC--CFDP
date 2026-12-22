/**
 * Fake workbooks that share nothing with the real one except the machine_readable contract.
 *
 * Each model has:
 * - `build(assumptions)`: the workbook, written as Excel formulas;
 * - `expected(inputs, assumptions)`: the same maths in plain JavaScript, written separately so that
 *   it can serve as a reference. It must never use src/calculator.
 *
 * Inputs and results are keyed by row id, with one value per year: { revenue: [1, 2, 3] }.
 */
import { column, createBook, range, standardColumns } from "./builder.mjs";

const sum = (values) => values.reduce((a, b) => a + b, 0);
const average = (values) => sum(values) / values.length;
const runningTotals = (values) =>
    values.map((_, i) => sum(values.slice(0, i + 1)));
const zero = () => 0;

/** Everything happens on machine_readable itself: no other sheet exists. */
const singleSheet = {
    name: "single-sheet",
    years: 5,
    inputs: ["revenue", "spending"],
    rows: {
        revenue: 2,
        spending: 3,
        balance: 4,
        charges: 5,
        cumulative: 6,
        rate: 7,
        average_rate: 8,
    },
    yearColumns: ["M", "N", "O", "P", "Q"],
    assumptions: { startYear: 2031, rates: [3.1, 3.25, 3.4, 3.4, 3.55] },
    alternatives: [
        { startYear: 1999, rates: [0, 0, 0, 0, 0] },
        { startYear: 2098, rates: [12, 9.5, 7.125, 5, 0.25] },
        { startYear: 2031, rates: [-0.5, -0.25, 0, 0.25, 0.5] },
    ],

    build({ startYear, rates }) {
        const book = createBook();
        const previous = (i) => this.yearColumns[i - 1];
        book.setMachineReadable({
            columns: standardColumns,
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "revenue",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 3,
                    id: "spending",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 4,
                    id: "balance",
                    type: "outputs",
                    unit: "millions",
                    values: (i, c) => `=${c}2-${c}3`,
                },
                {
                    row: 5,
                    id: "charges",
                    type: "outputs",
                    unit: "millions",
                    values: (i, c) =>
                        i === 0
                            ? `=${c}4/2*${c}7/100`
                            : `=(${previous(i)}6+${c}4/2)*${c}7/100`,
                },
                {
                    row: 6,
                    id: "cumulative",
                    type: "outputs",
                    unit: "millions",
                    values: (i, c) =>
                        i === 0
                            ? `=${c}4+${c}5`
                            : `=${previous(i)}6+${c}4+${c}5`,
                },
                {
                    row: 7,
                    id: "rate",
                    type: "backend",
                    group: "Rates",
                    is_static: true,
                    values: (i) => rates[i],
                },
                {
                    row: 8,
                    id: "average_rate",
                    type: "backend",
                    group: "Rates",
                    values: (i, c) => `=AVERAGE($M7:${c}7)`,
                },
            ],
        });
        return book;
    },

    expected({ revenue, spending }, { rates }) {
        const balance = revenue.map((value, i) => value - spending[i]);
        const charges = [];
        const cumulative = [];
        let stock = 0;
        balance.forEach((amount, i) => {
            charges.push(((stock + amount / 2) * rates[i]) / 100);
            stock += amount + charges[i];
            cumulative.push(stock);
        });
        return {
            balance,
            charges,
            cumulative,
            rate: rates,
            average_rate: rates.map((_, i) => average(rates.slice(0, i + 1))),
        };
    },
};

/**
 * Columns and rows in an unusual order with gaps, three inputs, accented and quoted sheet names,
 * and a quarterly model that passes through four sheets.
 */
const shuffledLayout = {
    name: "shuffled-layout",
    years: 5,
    inputs: ["taxes", "transfers", "operations"],
    rows: {
        debt: 2,
        quarterly_rate: 3,
        operations: 5,
        charges: 7,
        taxes: 9,
        transfers: 12,
        net: 15,
        peak_debt: 20,
    },
    yearColumns: ["B", "C", "D", "E", "F"],
    assumptions: {
        startYear: 2045,
        rates: range(20).map((q) => 2 + q * 0.05),
        openingDebt: 0,
        transferWeight: 0.8,
    },
    alternatives: [
        {
            startYear: 2026,
            rates: range(20).map((q) => 6 - q * 0.2),
            openingDebt: 1500,
            transferWeight: 1,
        },
        {
            startYear: 2060,
            rates: range(20).map(() => 0),
            openingDebt: -300,
            transferWeight: 0,
        },
    ],

    build({ startYear, rates, openingDebt, transferWeight }) {
        const book = createBook();
        const ENTRY = "Données d'entrée";
        const entry = "'Données d''entrée'";
        const MODEL = "Modèle (T1-T4)";
        const model = `'${MODEL}'`;
        const quarter = (q) => column(q + 2);

        book.setMachineReadable({
            columns: {
                label_fr: "A",
                unit: "G",
                type: "H",
                warning_fr: "I",
                id: "K",
                group_name_fr: "L",
                label_en: "M",
                is_static: "N",
                description_en: "P",
                group_name_en: "Q",
                description_fr: "R",
                warning_en: "S",
            },
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "debt",
                    type: "outputs",
                    unit: "millions",
                    values: (i) => `=Résumé!${column(5 - i)}4`,
                },
                {
                    row: 3,
                    id: "quarterly_rate",
                    type: "backend",
                    group: "Taux",
                    values: (i) => `=Résumé!${column(5 - i)}5`,
                },
                {
                    row: 5,
                    id: "operations",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 7,
                    id: "charges",
                    type: "outputs",
                    unit: "millions",
                    values: (i) => `=Résumé!${column(5 - i)}3`,
                },
                {
                    row: 9,
                    id: "taxes",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 12,
                    id: "transfers",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 15,
                    id: "net",
                    type: "outputs",
                    unit: "millions",
                    values: (i) => `=${entry}!C${i + 3}`,
                },
                {
                    row: 20,
                    id: "peak_debt",
                    type: "backend",
                    group: "Dette",
                    values: (i) =>
                        `=MAX(${model}!$C$5:${quarter(i * 4 + 3)}$5)`,
                },
            ],
        });

        // Annual inputs, read down the sheet.
        book.set(ENTRY, "A1", "Weight");
        book.set(ENTRY, "B1", transferWeight);
        this.yearColumns.forEach((c, i) => {
            book.set(
                ENTRY,
                `B${i + 3}`,
                `=machine_readable!${c}9-machine_readable!${c}12*$B$1`,
            );
            book.set(ENTRY, `C${i + 3}`, `=B${i + 3}-machine_readable!${c}5`);
        });

        // Quarterly model, read across.
        book.set(MODEL, "B5", openingDebt);
        for (const q of range(20)) {
            const [here, before] = [quarter(q), column(q + 1)];
            book.set(MODEL, `${here}1`, `T${(q % 4) + 1}`);
            book.set(MODEL, `${here}2`, rates[q]);
            book.set(
                MODEL,
                `${here}3`,
                `=${entry}!$C$${Math.floor(q / 4) + 3}/4`,
            );
            book.set(MODEL, `${here}4`, `=${before}5*${here}2%/4`);
            book.set(MODEL, `${here}5`, `=${before}5-${here}3+${here}4`);
        }

        // Annual summary, with the years from right to left.
        for (const i of range(5)) {
            const here = column(5 - i);
            const [from, to] = [quarter(i * 4), quarter(i * 4 + 3)];
            book.set("Résumé", `${here}3`, `=SUM(${model}!${from}4:${to}4)`);
            book.set("Résumé", `${here}4`, `=${model}!${to}5`);
            book.set(
                "Résumé",
                `${here}5`,
                `=AVERAGE(${model}!${from}2:${to}2)`,
            );
        }
        return book;
    },

    expected(
        { taxes, transfers, operations },
        { rates, openingDebt, transferWeight },
    ) {
        const net = taxes.map(
            (tax, i) => tax - transfers[i] * transferWeight - operations[i],
        );
        const result = {
            net,
            charges: [],
            debt: [],
            quarterly_rate: [],
            peak_debt: [],
        };
        let stock = openingDebt;
        let peak = -Infinity;
        net.forEach((amount, year) => {
            const ofYear = rates.slice(year * 4, year * 4 + 4);
            let charges = 0;
            for (const rate of ofYear) {
                const interest = (stock * rate) / 100 / 4;
                charges += interest;
                stock = stock - amount / 4 + interest;
                peak = Math.max(peak, stock);
            }
            result.charges.push(charges);
            result.debt.push(stock);
            result.quarterly_rate.push(average(ofYear));
            result.peak_debt.push(peak);
        });
        return result;
    },
};

/** Sixty months running down the sheet, matched to fiscal years with SUMIF and SUMPRODUCT. */
const verticalMonths = {
    name: "vertical-months",
    years: 5,
    inputs: ["income", "costs"],
    rows: {
        income: 2,
        costs: 3,
        interest: 4,
        closing_balance: 5,
        deficit_months: 6,
        policy_rate: 7,
    },
    yearColumns: ["M", "N", "O", "P", "Q"],
    assumptions: { startYear: 2019, surplusRate: 1.5, deficitRate: 4.25 },
    alternatives: [
        { startYear: 2033, surplusRate: 0, deficitRate: 10 },
        { startYear: 2019, surplusRate: 3, deficitRate: 3 },
    ],

    build({ startYear, surplusRate, deficitRate }) {
        const book = createBook();
        const months = (c) => `Monthly!$${c}$2:$${c}$61`;
        const sumOverYear = (c) => (i) =>
            `=SUMIF(${months("A")},Setup!$D$${i + 2},${months(c)})`;

        book.setMachineReadable({
            columns: standardColumns,
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "income",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 3,
                    id: "costs",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 4,
                    id: "interest",
                    type: "outputs",
                    unit: "millions",
                    values: sumOverYear("E"),
                },
                {
                    row: 5,
                    id: "closing_balance",
                    type: "outputs",
                    unit: "millions",
                    values: (i) =>
                        `=SUMPRODUCT((${months("A")}=Setup!$D$${i + 2})*(${months("B")}=12)*${months("F")})`,
                },
                {
                    row: 6,
                    id: "deficit_months",
                    type: "backend",
                    group: "Months",
                    values: sumOverYear("G"),
                },
                {
                    row: 7,
                    id: "policy_rate",
                    type: "backend",
                    group: "Rates",
                    unit: "percents",
                    is_static: true,
                    values: () => "=Setup!$B$3/100",
                },
            ],
        });

        book.set("Setup", "A1", "First year");
        book.set("Setup", "B1", startYear);
        book.set("Setup", "A2", "Surplus rate");
        book.set("Setup", "B2", surplusRate);
        book.set("Setup", "A3", "Deficit rate");
        book.set("Setup", "B3", deficitRate);
        this.yearColumns.forEach((c, i) => {
            book.set("Setup", `D${i + 2}`, i === 0 ? "=B1" : `=D${i + 1}+1`);
            book.set(
                "Setup",
                `E${i + 2}`,
                `=machine_readable!${c}2-machine_readable!${c}3`,
            );
        });

        for (const m of range(60)) {
            const row = m + 2;
            book.set(
                "Monthly",
                `A${row}`,
                m === 0
                    ? "=Setup!B1"
                    : `=IF(B${row - 1}=12,A${row - 1}+1,A${row - 1})`,
            );
            book.set(
                "Monthly",
                `B${row}`,
                m === 0 ? 1 : `=IF(B${row - 1}=12,1,B${row - 1}+1)`,
            );
            book.set(
                "Monthly",
                `C${row}`,
                `=SUMPRODUCT((Setup!$D$2:$D$6=A${row})*Setup!$E$2:$E$6)/12`,
            );
            book.set(
                "Monthly",
                `D${row}`,
                m === 0 ? "=0" : `=IF(F${row - 1}<0,Setup!$B$3,Setup!$B$2)`,
            );
            book.set(
                "Monthly",
                `E${row}`,
                m === 0 ? "=0" : `=F${row - 1}*D${row}/1200`,
            );
            book.set(
                "Monthly",
                `F${row}`,
                m === 0 ? "=C2+E2" : `=F${row - 1}+C${row}+E${row}`,
            );
            book.set("Monthly", `G${row}`, `=IF(F${row}<0,1,0)`);
        }
        return book;
    },

    expected({ income, costs }, { surplusRate, deficitRate }) {
        const result = {
            interest: [],
            closing_balance: [],
            deficit_months: [],
            policy_rate: [],
        };
        let balance = 0;
        income.forEach((amount, year) => {
            let interest = 0;
            let deficitMonths = 0;
            for (let month = 0; month < 12; month++) {
                const earned =
                    (balance * (balance < 0 ? deficitRate : surplusRate)) /
                    1200;
                interest += earned;
                balance += (amount - costs[year]) / 12 + earned;
                if (balance < 0) deficitMonths++;
            }
            result.interest.push(interest);
            result.closing_balance.push(balance);
            result.deficit_months.push(deficitMonths);
            result.policy_rate.push(deficitRate / 100);
        });
        return result;
    },
};

/** Three years and one input; rates depend on thresholds, with a cap, a floor and compounding. */
const tieredRates = {
    name: "tiered-rates",
    years: 3,
    inputs: ["borrowing"],
    rows: { borrowing: 2, rate: 3, cost: 4, cumulative_cost: 5, is_large: 6 },
    yearColumns: ["M", "N", "O"],
    assumptions: {
        startYear: 2027,
        limits: [100, 1000],
        rates: [0.02, 0.035, 0.05],
        cap: 25,
        floor: 10,
    },
    alternatives: [
        {
            startYear: 2010,
            limits: [10, 20],
            rates: [0.5, 0.1, 0.9],
            cap: 300,
            floor: 0,
        },
        {
            startYear: 2027,
            limits: [0.5, 1e6],
            rates: [0, 0.01, 0.02],
            cap: 1,
            floor: 1000,
        },
    ],

    build({ startYear, limits, rates, cap, floor }) {
        const book = createBook();
        book.setMachineReadable({
            columns: standardColumns,
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "borrowing",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 3,
                    id: "rate",
                    type: "backend",
                    group: "Rates",
                    unit: "percents",
                    values: (i, c) =>
                        `=IF(OR(${c}2=0,${c}2<0),0,IF(AND(${c}2>0,${c}2<=Tiers!$B$2),Tiers!$C$2,IF(${c}2<=Tiers!$B$3,Tiers!$C$3,Tiers!$C$4)))`,
                },
                {
                    row: 4,
                    id: "cost",
                    type: "outputs",
                    unit: "millions",
                    values: (i, c) =>
                        `=MAX(-Tiers!$B$7,MIN(${c}2*((1+${c}3)^${3 - i}-1)+IF(${c}2<0,${c}2),${c}2*Tiers!$B$6%))`,
                },
                {
                    row: 5,
                    id: "cumulative_cost",
                    type: "outputs",
                    unit: "millions",
                    values: (i, c) => `=SUM($M4:${c}4)`,
                },
                {
                    row: 6,
                    id: "is_large",
                    type: "backend",
                    group: "Flags",
                    values: (i, c) =>
                        `=IF("Tier "&IF(${c}2>Tiers!$B$3,3,1)="tier 3",1,0)`,
                },
            ],
        });
        book.set("Tiers", "A1", "Tier");
        book.set("Tiers", "B1", "Up to");
        book.set("Tiers", "C1", "Rate");
        limits.forEach((limit, i) => book.set("Tiers", `B${i + 2}`, limit));
        book.set("Tiers", "B4", "no limit");
        rates.forEach((rate, i) => book.set("Tiers", `C${i + 2}`, rate));
        book.set("Tiers", "A6", "Cap (% of borrowing)");
        book.set("Tiers", "B6", cap);
        book.set("Tiers", "A7", "Floor");
        book.set("Tiers", "B7", floor);
        return book;
    },

    expected({ borrowing }, { limits, rates, cap, floor }) {
        const rate = borrowing.map((amount) => {
            if (amount <= 0) return 0;
            const tier = limits.findIndex((limit) => amount <= limit);
            return rates[tier === -1 ? 2 : tier];
        });
        const cost = borrowing.map((amount, i) => {
            const compounded =
                amount * ((1 + rate[i]) ** (3 - i) - 1) + Math.min(amount, 0);
            return Math.max(-floor, Math.min(compounded, (amount * cap) / 100));
        });
        return {
            rate,
            cost,
            cumulative_cost: runningTotals(cost),
            is_large: borrowing.map((amount) => (amount > limits[1] ? 1 : 0)),
        };
    },
};

/** Seven years in columns Y to AE; each year zigzags between three sheets laid out differently. */
const zigzag = {
    name: "zigzag",
    years: 7,
    inputs: ["receipts", "outlays"],
    rows: {
        outlays: 2,
        receipts: 3,
        closing: 4,
        interest: 5,
        blended_rate: 6,
        average_blended: 7,
    },
    yearColumns: range(7).map((i) => column(24 + i)),
    assumptions: {
        startYear: 2050,
        shares: [0.35, 0.65],
        shortRates: [1, 1.5, 2, 2.5, 2.5, 2.25, 2],
        longRates: [3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6],
    },
    alternatives: [
        {
            startYear: 2024,
            shares: [1, 0],
            shortRates: [5, 4, 3, 2, 1, 0, -1],
            longRates: range(7).map(() => 99),
        },
        {
            startYear: 2071,
            shares: [0.5, 0.25],
            shortRates: range(7).map(() => 8),
            longRates: range(7),
        },
    ],

    build({ startYear, shares, shortRates, longRates }) {
        const book = createBook();
        const across = (i) => column(i + 1); // Alpha: B to H
        const backwards = (i) => column(7 - i); // Beta: H to B
        const down = (i) => i + 3; // Gamma: rows 3 to 9

        book.setMachineReadable({
            columns: standardColumns,
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "outlays",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 3,
                    id: "receipts",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 4,
                    id: "closing",
                    type: "outputs",
                    unit: "millions",
                    values: (i) => `=Alpha!${across(i)}4`,
                },
                {
                    row: 5,
                    id: "interest",
                    type: "outputs",
                    unit: "millions",
                    values: (i) => `=Gamma!$E$${down(i)}`,
                },
                {
                    row: 6,
                    id: "blended_rate",
                    type: "backend",
                    group: "Rates",
                    values: (i) => `=Beta!${backwards(i)}5`,
                },
                {
                    row: 7,
                    id: "average_blended",
                    type: "backend",
                    group: "Rates",
                    values: (i) => `=AVERAGE(Beta!${backwards(i)}$5:$H$5)`,
                },
            ],
        });

        shares.forEach((share, i) =>
            book.set("Gamma", `${column(i + 1)}1`, share),
        );
        this.yearColumns.forEach((c, i) => {
            book.set(
                "Alpha",
                `${across(i)}2`,
                `=machine_readable!${c}3-machine_readable!${c}2`,
            );
            book.set(
                "Alpha",
                `${across(i)}4`,
                `=SUM(Beta!${backwards(i)}2,${across(i)}2,Gamma!E${down(i)})`,
            );
            book.set(
                "Beta",
                `${backwards(i)}2`,
                i === 0 ? 0 : `=Alpha!${across(i - 1)}4`,
            );
            book.set(
                "Beta",
                `${backwards(i)}5`,
                `=SUMPRODUCT(Gamma!$B$1:$C$1,Gamma!B${down(i)}:C${down(i)})`,
            );
            book.set("Gamma", `B${down(i)}`, shortRates[i]);
            book.set("Gamma", `C${down(i)}`, longRates[i]);
            book.set(
                "Gamma",
                `E${down(i)}`,
                `=(Beta!${backwards(i)}2+Alpha!${across(i)}2/2)*Beta!${backwards(i)}5/100`,
            );
        });
        return book;
    },

    expected({ receipts, outlays }, { shares, shortRates, longRates }) {
        const blended_rate = shortRates.map(
            (rate, i) => shares[0] * rate + shares[1] * longRates[i],
        );
        const interest = [];
        const closing = [];
        receipts.forEach((amount, i) => {
            const net = amount - outlays[i];
            const opening = closing[i - 1] ?? 0;
            interest.push(((opening + net / 2) * blended_rate[i]) / 100);
            closing.push(opening + net + interest[i]);
        });
        return {
            closing,
            interest,
            blended_rate,
            average_blended: blended_rate.map((_, i) =>
                average(blended_rate.slice(0, i + 1)),
            ),
        };
    },
};

/** The smallest workbook the tool accepts: one year, one input, one output. */
const minimal = {
    name: "minimal",
    years: 1,
    inputs: ["amount"],
    rows: { amount: 2, result: 3 },
    yearColumns: ["M"],
    assumptions: { startYear: 2080, factor: 1.5 },
    alternatives: [{ startYear: 2000, factor: -3 }],

    build({ startYear, factor }) {
        const book = createBook();
        book.setMachineReadable({
            columns: standardColumns,
            yearColumns: this.yearColumns,
            startYear,
            rows: [
                {
                    row: 2,
                    id: "amount",
                    type: "input",
                    unit: "millions",
                    values: zero,
                },
                {
                    row: 3,
                    id: "result",
                    type: "outputs",
                    unit: "millions",
                    values: () => `=M2*${factor}`,
                },
            ],
        });
        return book;
    },

    expected: ({ amount }, { factor }) => ({ result: [amount[0] * factor] }),
};

export const models = [
    singleSheet,
    shuffledLayout,
    verticalMonths,
    tieredRates,
    zigzag,
    minimal,
];

/** { revenue: [1, 2] } → { M2: 1, N2: 2 } */
export const toCells = (model, valuesById) =>
    Object.fromEntries(
        Object.entries(valuesById).flatMap(([id, values]) =>
            values.map((value, i) => [
                `${model.yearColumns[i]}${model.rows[id]}`,
                value,
            ]),
        ),
    );
