// Stress test visual (after the EV pies on index.html): how each population group's
// PM2.5 exposure gap changes when some of the commute emissions are removed.
//
// One full-screen section (<div class="maps" id="stress-view"> in index.html) with the chart on the
// left (one panel each for Race/Ethnicity, Income, Poverty and Education) and, on the right, the legend and the
// choices, in three numbered steps:
//   Step 1. Select the Emission Reduction Type:
//     Receptor Block Groups based Emission Removal = cut the target block groups' own emissions (the receptor
//                                                    emissions file), in those block groups only
//     Home Block Groups based Emission Removal     = cut the target block groups' residents' emissions from
//                                                    every receptor block group (the origin-receptor matrix)
//   Step 2. Select Target Block Groups (the block groups that pass all three sliders; every % is a share of
//   RESIDENTS, not of block groups, like the income quintiles):
//     Top emitters = the highest-emitting block groups, until they hold X% of residents (100% = all of
//                    them): their primary PM2.5 emissions per km² (receptor block groups), or their
//                    residents' commute PM2.5 per resident (home block groups; see HOME_RANK_COLUMNS)
//     Income range = block groups whose median household income puts their residents in this range,
//                    from the lowest income up (0-100% = all of them, even those with no income estimate)
//     EV adoption  = the same for the share of electric cars (BEV + PHEV) among the light-duty vehicles
//                    registered in the block group (EMFAC fleet database, 2022). Only with home block
//                    groups based removal: with receptor block groups it is greyed out and set to 0-100%
//   Step 3. Choose Reduction Amount for the Selected Block Groups:
//     Reduction = how much, in %
// Three reference tests are settings of these: top 10% emitters with all incomes; all emitters with
// the 0-20% income range (lowest income); all emitters with 80-100% (highest income).
// An "i" after Step 1's title, Step 2's title and the Top Emitters label explains each in a tooltip (STRESS_INFO and
// topInfo in STRESS_MODES: what Top Emitters means depends on the removal type).
// Each row of the chart is a group: the hollow dot is its gap before the cut and the filled dot
// its gap after (the line at 0 is the Bay Area average). The grey track behind them runs from the
// hollow dot to where the group would land if those block groups were cut by 100%, so it shows
// every place the cut slider can take the filled dot (the gap moves one way only as the cut grows).
// ranges.js draws a second section right after it (<div class="maps" id="stress-range-view">) with the same
// layout and data (drawStressView, drawStressFrame and drawStressSide here) and choices of its own.
//
// The data: bg_impacts.csv from stress_tests.ipynb, one row per block group with its place in the
// two orders (emission_rank, income_rank) and, for each group, how much its full emissions add to
// the group's exposure: the sum over the block groups where people live of (the group's people
// there) × (the PM2.5 there from this block group's emissions). The ISRM is linear, so cutting the
// chosen block groups by Y% gives, for each group,
//     PM2.5 after = (people × PM2.5 before, summed − Y/100 × the chosen block groups' impacts, summed)
//                   ÷ the group's people
// This file does that, with the baseline (bg_pm25.csv) and the same groups and numbers as the story's
// charts, and works out every group's gap from the Bay Area average before and after.
//
// The section is drawn at one fixed size (STRESS_WIDTH x STRESS_VIEW_HEIGHT) and its viewBox scales it to
// fit the window, like the maps, so it looks the same on any screen. The sliders are drawn in the
// SVG too, so they scale with it and show up in a saved SVG. Moving a slider redraws the chart.
//
// Home block groups based removal works the same way with bg_impacts_home.csv (from the origin-receptor
// matrix of home and receptor block groups): one row per home block group, whose impacts are those of its residents' cars wherever they
// drive.
//
// Uses pm25Rows and BAY_COUNTIES from pm25map.js, raceRowByGeoid and RACE_GROUPS from race.js,
// incomeData, QUINTILE_NAMES and POVERTY_GROUPS from income.js, and EDUCATION_GROUPS and
// educationByGeoid from education.js (so load it after education.js).
// To remove this visual, delete <div id="stress-view"> in index.html, this file and its
// <script> line, and the "Stress test visual" styles in style.css.

const IMPACT_FILE = "Dataset/Stress Tests/bg_impacts.csv";
// The same for the cars of each block group's residents, wherever they drive: one row per home block
// group (92 of them outside the 9 counties), with the same income ranks as bg_impacts.csv
const HOME_IMPACT_FILE = "Dataset/Stress Tests/bg_impacts_home.csv";
// Residents' commute emissions by home block group (kg/yr); the exposure heatmap's columns use them too
const ORIGIN_FILE = "Dataset/Emissions/origin_bg_emissions.csv";
const ORIGIN_ID = "origin_block_group";
const ORIGIN_COLUMNS = ["PM25", "SOx", "NOX", "VOC", "NH3"];
// What ranks the home block groups' top emitters: their residents' commute emissions of these pollutants
// per resident. ["PM25"] = primary PM2.5, the same pollutant as the receptor ranking (PM2.5 per km²).
// ORIGIN_COLUMNS = the kg of all five added up (76% of those kg are VOC), like the exposure heatmap's columns.
const HOME_RANK_COLUMNS = ["PM25"];
// Light-duty vehicles (P, T1, T2, T3) registered in 2022 in each block group, from the EMFAC fleet database
// (one export per county, added up by trim_dataset.py): vehicles = all of them, evs = the electric ones
// (BEV + PHEV, by fuel technology, since the export lists PHEVs under fuel type Gasoline), and the same
// two counted only at addresses with 1-3 vehicles (household_vehicles, household_evs). Rows whose block
// group is "Scrubbed" or "Unknown" are left out.
const EV_FILE = "Dataset/Stress Tests/bg_ev_counts.csv";
// A block group with more than FLEET_PER_RESIDENT vehicles per resident is mostly company fleets or
// rental lots (one in Fremont is 77% EV), so its EV share counts only the addresses with 1-3 vehicles
// (households)
const FLEET_PER_RESIDENT = 3;

// Whose emissions the reduction removes: the radio button's label (a string for one line, or a list of
// strings, one per line), the top emitters slider's label, whether the EV
// adoption slider applies (EV adoption is about the block group's residents' cars, so it only makes
// sense when those are the cars cut), and topInfo = what Top Emitters means with this choice, shown when the
// mouse is over the "i" after the slider's label
const STRESS_MODES = [
    { key: "roads", label: "Receptor Block Groups based Emission Removal", top: "Top Emitters (PM2.5 per km²)",
      ev: false,
      topInfo: "The block groups are ranked by their primary PM2.5 emissions per km². "
          + "The reduction removes those block groups' emissions only." },
    { key: "residents", label: "Home Block Groups based Emission Removal",
      top: HOME_RANK_COLUMNS.join() === "PM25" ? "Top Emitters (PM2.5 per Resident)" : "Top Emitters (Emissions per Resident)",
      ev: true,
      topInfo: "The block groups are ranked by their primary PM2.5 emissions per resident. "
          + "The reduction removes those residents' emissions from every receptor block group using the origin-receptor matrix." },
];
// The tooltips of the "i" after Step 1's and Step 2's titles: one paragraph per string; bold = which ones are bold
const STRESS_INFO = {
    mode: {
        lines: [
            "Receptor Block Groups based Emission Removal",
            "This reduction type removes the selected block groups' emissions from those block groups only.",
            "Home Block Groups based Emission Removal",
            "This reduction type removes the selected block groups' residents' emissions from every receptor block group "
                + "using the origin-receptor matrix.",
        ],
        bold: [0, 2],
    },
    target: { lines: ["These three sliders work together to select an intersection set of the block groups."], bold: [] },
};
// Shown in place of the EV adoption slider's value while it is greyed out
const STRESS_EV_ONLY = "Home Block Groups based only";

// The choices when the page opens (the top 10% emitters test), the slider labels, and the three step titles
// (each wraps onto a second line if it is wider than the column)
const STRESS_START = { top: 10, income: [0, 100], ev: [0, 100], cut: 50, mode: "roads" };
const STRESS_SLIDERS = {
    mode: "Step 1. Select the Emission Reduction Type",      // over the radio buttons
    target: "Step 2. Select Target Block Groups",            // over the sliders that pick the block groups
    income: "Income Range",
    ev: "EV Adoption",
    rangeEnds: ["Lowest", "Highest"],                        // the ends of the income and EV adoption ranges
    reduction: "Step 3. Choose Reduction Amount for the Selected Block Groups",   // over the cut slider
    cut: "Reduction",
};
// The income range moves in 5% steps but skips 95%: the top 8.5% of residents all live in block groups
// whose median income is listed as "$250,000+", so an edge at 95% would split them by GEOID, not by income
const INCOME_STOPS = d3.range(0, 101, 5).filter(v => v !== 95);

// Heading at the top of the section (on its thin white band), centred over the panels like the
// title and the Bay Area change under it
const STRESS_HEADING = "Changes in PM2.5 Exposure when Emissions are Selectively Lowered";

// The education category's name: its groups count adults aged 25 and over, the others count everyone
const STRESS_EDUCATION = "Education (Adults 25+)";

// The legend, and the colour of the filled dot and its line: the group's exposure decreases or
// increases relative to the Bay Area average. A change under NO_CHANGE percentage points (it shows
// as 0.0) gets no filled dot, so only the hollow one shows. track = the legend's words for the grey track.
const STRESS_COLORS = { decreases: "#43c2ad", increases: "#d66d4d" };
const STRESS_LEGEND = {
    before: "Previously",
    decreases: "Exposure Decreases",
    increases: "Exposure Increases",
    track: "Full Range of Emission Reduction",
};
const NO_CHANGE = 0.05;
// The legend's keys, top to bottom (drawStressSide draws them): a hollow dot, the two filled dots, the grey track.
// right = where the key ends (its words start 7 after it).
const STRESS_LEGEND_KEYS = [
    { label: STRESS_LEGEND.before, right: 17, draw: item => item.append("circle").attr("class", "stress-before").attr("cx", 7).attr("r", 7) },
    { label: STRESS_LEGEND.decreases, right: 17, draw: item => item.append("circle").attr("class", "stress-after")
        .attr("cx", 7).attr("r", 7).attr("fill", STRESS_COLORS.decreases) },
    { label: STRESS_LEGEND.increases, right: 17, draw: item => item.append("circle").attr("class", "stress-after")
        .attr("cx", 7).attr("r", 7).attr("fill", STRESS_COLORS.increases) },
    { label: STRESS_LEGEND.track, right: 17, draw: item => item.append("line").attr("class", "stress-track")
        .attr("x1", 4).attr("x2", 10).attr("stroke-width", 14) },   // with its round ends: from -3 to 17, 14 high
];

// The size the section is drawn at, before its viewBox scales it to the window. Font sizes in
// style.css are in these units, so at this size on screen they are the sizes in style.css.
// STRESS_HEIGHT is the size of the other fixed-size visuals (under their white heading band);
// this section draws its own thinner band (STRESS_BAND), so it fills the whole window and is drawn
// STRESS_VIEW_HEIGHT high (the other band's 75 more), at the same scale.
const STRESS_WIDTH = 1440;
const STRESS_HEIGHT = 700;
const STRESS_VIEW_HEIGHT = 775;
const SIDE_WIDTH = 360;     // the column on the right with the legend and sliders
const SIDE_DROP = 24;       // how far the column's bottom sits below the last panel's tick labels
const STRESS_SPREAD = 30;   // in a window wider than the section, how far the chart moves left and the column right
const TICK_SPACING = 40;    // at least 40 units between x-axis ticks, so their labels don't touch
const STRESS_BAND = 52;                          // the white band behind the heading (thinner than the other visuals')
const HEADING_Y = 26, TITLE_Y = 72, BAY_Y = 100;  // the heading, the title and the Bay Area change (their middles)
const PANELS_TOP = 122;                          // top of the first panel
const PANELS_BOTTOM = STRESS_VIEW_HEIGHT - 44;   // bottom of the last panel's tick labels
const TICK_ROW = 24;                        // room for the tick labels under each panel
const PANEL_GAP = 31;                       // from one panel's tick labels to the next panel (room for its header)

// The groups, top to bottom, in four categories. The labels are also the names of their columns in
// bg_impacts.csv. people(d) = the group's number of people in block group d (see stressBlockGroups).
const STRESS_GROUPS = [
    ...RACE_GROUPS.map(g => ({ category: "Race/Ethnicity", label: g.label, people: d => d3.sum(g.columns, c => +d.row[c]) })),
    { category: "Race/Ethnicity", label: "People of color", people: d => +d.row.B03002_001E - +d.row.B03002_003E },
    // Q5 at the top, like the income chart; everyone in a block group counts in its quintile
    ...QUINTILE_NAMES.map((label, i) => ({ category: "Income", label, people: d => d.quintile === i ? d.pop : 0 })).reverse(),
    // "In poverty" at the top, like the poverty chart
    ...[...POVERTY_GROUPS].reverse().map(g => ({ category: "Poverty", label: g.bar, people: d => d.poverty ? g.people(d.poverty) : 0 })),
    // Adults 25+ (ACS B15003), least schooling at the top, like the education chart (education.js)
    ...EDUCATION_GROUPS.map((g, i) => ({ category: STRESS_EDUCATION, label: g.bar, people: d => d.education ? d.education[i] : 0 })),
];
const BAY_COLUMN = "Bay Area";   // the column of bg_impacts.csv for everyone

// Read a file of block-group PM2.5 (GEOID, PM25) into a Map: GEOID -> PM2.5

// Read bg_impacts.csv: one record per block group with its GEOID, its places in the two orders
// (null when it has none) and its impacts, in the order of STRESS_GROUPS (impacts) and on everyone (bay)
const readImpacts = file => d3.csv(file, d => ({
    geoid: d.GEOID,
    emissionRank: d.emission_rank === "" ? null : +d.emission_rank,
    incomeRank: d.income_rank === "" ? null : +d.income_rank,
    bay: +d[BAY_COLUMN],
    impacts: STRESS_GROUPS.map(g => +d[g.label]),
}));

// Read bg_ev_counts.csv: GEOID -> [vehicles, EVs, vehicles at households, EVs at households]
const readEvCounts = file => d3.csv(file, d => [d.GEOID, [+d.vehicles, +d.evs, +d.household_vehicles, +d.household_evs]])
    .then(rows => new Map(rows));

// Read everything once, add up each group's exposure before the cut, then draw when the page is ready.
// stressReady gives { test, blockGroups, origin, startDomain } to the visuals that use the same data (ranges.js,
// scatter.js, evPies.js, exposureHeatmap.js; origin = the rows of ORIGIN_FILE; startDomain = the x scale the
// chart starts with). test.listeners = functions called whenever a choice changes.
const stressReady = Promise.all([
    raceRowByGeoid,
    incomeData,
    pm25Rows.then(rows => new Map(rows.map(d => [d.GEOID, d.PM25]))),   // baseline PM2.5 by GEOID
    readImpacts(IMPACT_FILE),
    readImpacts(HOME_IMPACT_FILE),
    d3.csv(ORIGIN_FILE),
    readEvCounts(EV_FILE),
    educationByGeoid,
    new Promise(resolve => window.addEventListener("DOMContentLoaded", resolve)),
]).then(([rowByGeoid, income, baseline, roadSources, homeSources, origin, evCounts, education]) => {
    const blockGroups = stressBlockGroups(rowByGeoid, income, baseline, education);
    const popByGeoid = new Map(blockGroups.map(d => [d.geoid, d.pop]));

    // Where each block group falls in the four orders, as a share of residents (see stressPlaces):
    //   topAt    = receptor top emitters: bg_impacts.csv's emission rank (PM2.5 per km², highest first)
    //              or home block groups: commute emissions (HOME_RANK_COLUMNS) per resident, highest first
    //   incomeAt = median household income, lowest first (bg_impacts.csv's income rank)
    //   evAt     = EV share, lowest first (block groups with residents and registered vehicles)
    const byRank = key => roadSources.filter(s => s[key] !== null).sort((a, b) => a[key] - b[key]).map(s => s.geoid);
    const originKg = new Map(origin.map(row => [row[ORIGIN_ID], d3.sum(HOME_RANK_COLUMNS, c => +row[c])]));
    const { shares: evShare, vehicles: evVehicles } = stressEvShares(evCounts, popByGeoid);
    const roadTopAt = stressPlaces(byRank("emissionRank"), popByGeoid);
    const residentTopAt = stressPlaces(stressOrder(blockGroups, d => (originKg.get(d.geoid) || 0) / d.pop, d3.descending), popByGeoid);
    const incomeAt = stressPlaces(byRank("incomeRank"), popByGeoid);
    const evAt = stressPlaces(stressOrder(blockGroups.filter(d => evShare.has(d.geoid)), d => evShare.get(d.geoid), d3.ascending), popByGeoid);
    const place = (map, geoid) => map.has(geoid) ? map.get(geoid) : null;
    for (const s of roadSources) s.topAt = place(roadTopAt, s.geoid);
    for (const s of homeSources) s.topAt = place(residentTopAt, s.geoid);
    for (const s of [...roadSources, ...homeSources]) {
        s.incomeAt = place(incomeAt, s.geoid);
        s.evAt = place(evAt, s.geoid);
    }

    // The sources each removal choice cuts
    const modes = { roads: { sources: roadSources }, residents: { sources: homeSources } };
    const test = {
        ...stressTotals(blockGroups),
        modes,
        mode: STRESS_START.mode,
        ...modes[STRESS_START.mode],                    // sources (see setStressMode)
        evShare,
        evVehicles,                                     // GEOID -> [vehicles, EVs] (evPies.js)
        popByGeoid,
        top: STRESS_START.top,
        income: [...STRESS_START.income],
        ev: [...STRESS_START.ev],
        cut: STRESS_START.cut,
        listeners: [],
    };
    // The x scale fits the three reference tests (with their tracks), so it stays put for most slider
    // values; it only grows when the choices take the dots past it
    const REFERENCE_TESTS = [
        { top: 10, income: [0, 100], ev: [0, 100] },   // top 10% emitters
        { top: 100, income: [0, 20], ev: [0, 100] },   // lowest-income 20%
        { top: 100, income: [80, 100], ev: [0, 100] }, // highest-income 20%
    ];
    const startDomain = niceDomain(REFERENCE_TESTS.flatMap(t => stressRows({ ...test, ...t }).flatMap(r => [r.before, r.after, r.full])));
    drawStressView(document.querySelector("#stress-view"), test, startDomain);
    return { test, blockGroups, origin, startDomain };
});

// Switch the removal choice: "roads" or "residents" (see STRESS_MODES)
function setStressMode(test, mode) {
    Object.assign(test, test.modes[mode], { mode });
}

// The GEOIDs of `list` sorted by value(d), in d3.ascending or d3.descending order, ties by GEOID
function stressOrder(list, value, order) {
    return list.map(d => ({ geoid: d.geoid, value: value(d) }))
        .sort((p, q) => order(p.value, q.value) || d3.ascending(p.geoid, q.geoid))
        .map(d => d.geoid);
}

// Where each block group falls in an order (GEOIDs, first to last), as a share of residents: a Map
// GEOID -> (residents of the block groups before it + half of its own) ÷ residents of all of them, from 0
// to 1. So the sliders count residents, not block groups, like the income quintiles (populationQuintiles
// in income.js): "top 10%" = the first block groups in the order, until they hold 10% of the residents.
// A block group with no residents (roads only) takes up no room: it is in once the ones before it are.
function stressPlaces(geoids, popByGeoid) {
    const total = d3.sum(geoids, g => popByGeoid.get(g) || 0);
    const places = new Map();
    let running = 0;
    for (const g of geoids) {
        const pop = popByGeoid.get(g) || 0;
        places.set(g, (running + pop / 2) / total);
        running += pop;
    }
    return places;
}

// Each block group's EV share (0-1) from the EV counts (GEOID -> [vehicles, EVs, vehicles at households,
// EVs at households]). Block groups with more than FLEET_PER_RESIDENT vehicles per resident count only
// their households.
// Returns { shares: GEOID -> share, vehicles: GEOID -> [vehicles, EVs] counted for that share }.
function stressEvShares(counts, popByGeoid) {
    const shares = new Map(), counted = new Map();
    for (const [geoid, [vehicles, evs, households, householdEvs]] of counts) {
        const fleet = vehicles > FLEET_PER_RESIDENT * (popByGeoid.get(geoid) || 0);
        const [all, electric] = fleet ? [households, householdEvs] : [vehicles, evs];
        if (all > 0) {
            shares.set(geoid, electric / all);
            counted.set(geoid, [all, electric]);
        }
    }
    return { shares, vehicles: counted };
}

// In the 9 Bay Area counties
const inBayArea = geoid => geoid.startsWith("06") && BAY_COUNTIES.includes(geoid.slice(2, 5));

// One record per Bay Area block group with residents and a baseline PM2.5 value: its GEOID,
// ACS race row and population, income quintile, poverty counts, adults 25+ in each education group
// and baseline PM2.5 (pm)
function stressBlockGroups(rowByGeoid, income, baseline, education) {
    const blockGroups = [];
    for (const [geoid, pm] of baseline) {
        const row = rowByGeoid.get(geoid);
        const pop = row ? +row.B03002_001E : 0;
        if (inBayArea(geoid) && pop > 0) {
            const medianIncome = income.incomeByGeoid.get(geoid);
            blockGroups.push({
                geoid, row, pop, pm,
                quintile: medianIncome === undefined ? undefined : income.quintile(medianIncome),
                poverty: income.povertyByGeoid.get(geoid),
                education: education.get(geoid),
            });
        }
    }
    return blockGroups;
}

// Before the cut, for everyone (bay) and each group (groups, in the order of STRESS_GROUPS):
// people = how many, exposure = people × PM2.5, summed over the block groups
function stressTotals(blockGroups) {
    const totals = people => ({
        people: d3.sum(blockGroups, people),
        exposure: d3.sum(blockGroups, d => people(d) * d.pm),
    });
    return { bay: totals(d => d.pop), groups: STRESS_GROUPS.map(g => totals(g.people)) };
}

// The sources the choices pick (receptor block groups, or home block groups' residents): in the top `top`%
// by emissions, and in the income and EV adoption ranges, all as % of residents (see stressPlaces; 0-100%
// also keeps the block groups with no value). Top 100% with both ranges at 0-100% = every source,
// including, for residents' cars, those of commuters who live outside the 9 counties.
function stressChosen(test) {
    const whole = range => range[0] === 0 && range[1] === 100;
    if (test.top === 100 && whole(test.income) && whole(test.ev)) return test.sources;
    const within = (range, at) => whole(range) || (at !== null && at >= range[0] / 100 && at < range[1] / 100);
    return test.sources.filter(s => s.topAt !== null && s.topAt < test.top / 100
        && within(test.income, s.incomeAt) && within(test.ev, s.evAt));
}

// The chart's rows at the slider values: each group with its gap before, after, and with a 100%
// cut of the same block groups (full, the far end of its grey track), all in % from the Bay Area
// average. Also: rows.bayChange = the % change of the Bay Area average, rows.chosen = how many
// block groups are cut and rows.residents = the % of Bay Area residents who live in them.
// If the cut leaves no PM2.5 from commuting at all (every block group cut by 100%), there are no
// gaps after: after = NaN. The cut is then the same everywhere, so no gap changes and full = before.
function stressRows(test) {
    const chosen = stressChosen(test);
    const removedBay = d3.sum(chosen, s => s.bay);                                 // impacts of the chosen block groups, summed
    const removed = STRESS_GROUPS.map((g, i) => d3.sum(chosen, s => s.impacts[i]));
    const average = (totals, removedHere, cut) => (totals.exposure - cut * removedHere) / totals.people;
    const bayBefore = average(test.bay, 0, 0);
    const gapsAt = cut => {
        const bay = average(test.bay, removedBay, cut);
        return {
            bay,
            nothingLeft: bay < bayBefore * 0.001,
            gaps: test.groups.map((totals, i) => (average(totals, removed[i], cut) / bay - 1) * 100),
        };
    };
    const before = gapsAt(0), after = gapsAt(test.cut / 100), full = gapsAt(1);
    const rows = STRESS_GROUPS.map((g, i) => ({
        ...g,
        before: before.gaps[i],
        after: after.nothingLeft ? NaN : after.gaps[i],
        full: full.nothingLeft ? before.gaps[i] : full.gaps[i],
    }));
    rows.bayChange = (after.bay / bayBefore - 1) * 100;
    rows.chosen = chosen.filter(s => inBayArea(s.geoid)).length;   // Bay Area block groups only
    rows.residents = d3.sum(chosen, s => test.popByGeoid.get(s.geoid) || 0) / test.bay.people * 100;
    return rows;
}

// The chart title for the choices, one string per line: how many block groups the sliders pick, and
// the share of Bay Area residents who live in them (the sliders themselves say which ones)
function stressTitle(test, rows) {
    const share = rows.residents < 1 && rows.residents > 0 ? "<1" : d3.format(".0f")(rows.residents);
    const count = d3.format(",")(rows.chosen);
    return [`${count} Selected Block Groups, Home to ${share}% of Bay Area Residents`];
}

// From the lowest to the highest value, widened to multiples of 5%
function niceDomain(values) {
    const [low, high] = d3.extent(values.filter(Number.isFinite));
    const STEP = 5;
    return [Math.floor((low - 0.5) / STEP) * STEP, Math.ceil((high + 0.5) / STEP) * STEP];
}


// ---------- Drawing ----------
// The section: the chart (with the heading over it) on the left, the legend and sliders on the right. startDomain =
// the starting x scale (it grows if the values go past it). Moving a slider moves the marks smoothly to their new
// places. drawChart draws the chart (drawStressChart here; ranges.js passes its own) and legend = the legend's keys.
function drawStressView(section, test, startDomain, { drawChart = drawStressChart, legend = STRESS_LEGEND_KEYS } = {}) {
    const svg = d3.select(section).select(".stress-chart")
        .attr("viewBox", [0, 0, STRESS_WIDTH, STRESS_VIEW_HEIGHT])
        .attr("preserveAspectRatio", "xMidYMid meet");
    svg.selectAll("*").remove();
    // The heading on its white band (across the whole window, past the section's own edges) is in an svg of its
    // own over the chart's top, svg.stress-sticky, which stays at the window's top while the section scrolls past
    // (style.css). spread() below gives it the chart's units.
    let strip = d3.select(section).select("svg.stress-sticky");
    if (strip.empty()) strip = d3.select(section).insert("svg", ".stress-chart").attr("class", "stress-sticky");
    strip.selectAll("*").remove();
    strip.append("rect")
        .attr("class", "heading-band")
        .attr("x", -STRESS_WIDTH).attr("width", 3 * STRESS_WIDTH)
        .attr("y", -STRESS_VIEW_HEIGHT).attr("height", STRESS_VIEW_HEIGHT + STRESS_BAND);
    const headingLayer = strip.append("g");
    const chart = svg.append("g"), side = svg.append("g");
    const update = drawChart(chart, test, startDomain, headingLayer);
    drawStressSide(side, test, legend, () => {
        update(true);
        test.listeners.forEach(listener => listener());   // the other visuals that follow these sliders
    });
    update(false);
    // The section is scaled to the window keeping its shape, so a window wider than the section leaves a margin
    // on both sides: the chart moves left and the column on the right moves right into it (up to STRESS_SPREAD
    // each, keeping 10 from the window's edges), again when the window is resized
    const spread = () => {
        const box = svg.node().getBoundingClientRect();
        if (!box.width || !box.height) return;
        const scale = Math.min(box.width / STRESS_WIDTH, box.height / STRESS_VIEW_HEIGHT);   // pixels per unit
        const d = Math.max(0, Math.min(STRESS_SPREAD, (box.width / scale - STRESS_WIDTH) / 2 - 10));
        chart.attr("transform", `translate(${-d}, 0)`);
        headingLayer.attr("transform", `translate(${-d}, 0)`);
        side.attr("transform", `translate(${d}, 0)`);
        // the heading's svg: from the section's top down to the band's bottom, in the chart's units (the chart's
        // units start below the section's top where the window is wider than the section's shape)
        const top = (box.height - STRESS_VIEW_HEIGHT * scale) / 2;
        const height = top + STRESS_BAND * scale;
        const unitsWide = box.width / scale;
        strip.attr("viewBox", [(STRESS_WIDTH - unitsWide) / 2, STRESS_BAND - height / scale, unitsWide, height / scale])
            .attr("preserveAspectRatio", "none")
            .style("height", `${height}px`)
            .style("margin-bottom", `${-height}px`);           // laid over the chart, not above it
    };
    spread();
    window.addEventListener("resize", spread);
}

// The chart: one row per group with its dumbbell, in the frame (drawStressFrame). Draws everything that stays put
// and returns update(animate), which puts the dots, tracks, axes and numbers where the slider values say.
function drawStressChart(g, test, startDomain, headingLayer) {
    const frame = drawStressFrame(g, test, startDomain, headingLayer, { rows: STRESS_GROUPS, heading: STRESS_HEADING });
    for (const p of frame.panels) {
        // Under the 0 line: the grey tracks (before to a 100% cut), so they don't hide it
        p.tracks = p.back.selectAll("line")
            .data(p.rows)
            .join("line")
                .attr("class", "stress-track")
                .attr("stroke-width", 2 * frame.radius)
                .attr("y1", frame.y)
                .attr("y2", frame.y);
        // Over it, one row per group: a line from before to after, hollow dot = before, filled dot = after
        p.marks = p.g.selectAll("g.stress-row")
            .data(p.rows)
            .join("g")
                .attr("class", "stress-row")
                .attr("transform", d => `translate(0, ${frame.y(d)})`);
        p.marks.append("line").attr("class", "stress-change");
        p.marks.append("circle").attr("class", "stress-before").attr("r", frame.radius);
        p.marks.append("circle").attr("class", "stress-after").attr("r", frame.radius);
        p.marks.append("title");                        // shown when the mouse is over the row
    }

    return animate => {
        const { groups, x, move } = frame.update(animate);
        const changed = r => Math.abs(r.after - r.before) >= NO_CHANGE;   // false for NaN too
        const color = r => r.after < r.before ? STRESS_COLORS.decreases : STRESS_COLORS.increases;
        const afterX = r => x(Number.isNaN(r.after) ? r.before : r.after);
        const byLabel = new Map(groups.map(r => [r.label, r]));
        const gap = stressGap;
        for (const p of frame.panels) {
            move(p.tracks)
                .attr("x1", d => x(byLabel.get(d.label).before))
                .attr("x2", d => x(byLabel.get(d.label).full));
            p.marks.each(function (d) {
                const r = byLabel.get(d.label);
                const row = d3.select(this);
                // The colour switches at once (a fade from one to the other passes through brown); the rest glides
                move(row.select(".stress-change").attr("stroke", color(r)))
                    .attr("x1", x(r.before))
                    .attr("x2", afterX(r))
                    .attr("opacity", changed(r) ? 1 : 0);
                move(row.select(".stress-before")).attr("cx", x(r.before));
                move(row.select(".stress-after").attr("fill", color(r)))
                    .attr("cx", afterX(r))
                    .attr("opacity", changed(r) ? 1 : 0);
                row.select("title").text(Number.isNaN(r.after)
                    ? `${r.label}: ${gap(r.before)} before`
                    : `${r.label}: ${gap(r.before)} before, ${gap(r.after)} after, ${gap(r.full)} with a 100% cut`);
            });
        }
    };
}

// A gap in %, one decimal, never ending in ".0": "+18.5%", "−6%", "0%"
const stressPercent = d => d === 0 ? "0%" : `${d3.format("+")(d)}%`;
const stressGap = v => stressPercent(+v.toFixed(1));

// The frame both stress sections share (ranges.js draws the second): the heading (in headingLayer), the title and
// the Bay Area change, one panel per category (a white card with the category's name over it and its rows' names
// on the left), and the axis title. rows = the chart's rows, top to bottom ({ category, label }).
// The rows share out the room between PANELS_TOP and PANELS_BOTTOM, panelGap apart from one panel's tick labels to
// the next panel; a row takes maxBand at most, and then the panels sit together in the middle of that room.
// Each panel gets, bottom to top: its grid and tick labels (axis), back (for marks under the 0 line), the 0 line
// (zero), then whatever is added to its g. titleDrop = how much lower than TITLE_Y and BAY_Y the title and the Bay
// Area change go. Returns { panels, y(row), radius, left, right, update(animate) }:
// update puts the title, the Bay Area change and the axes where the slider values say and returns
// { groups (stressRows), x (the scale), move (animates a selection when animate is true), nothingLeft }.
function drawStressFrame(g, test, startDomain, headingLayer, { rows, heading, panelGap = PANEL_GAP, maxBand = Infinity, titleDrop = 0 }) {
    const categories = [...new Set(STRESS_GROUPS.map(r => r.category))];
    const rowKey = r => `${r.category}|${r.label}`;

    // ---------- Layout ----------
    const LEFT = 16;                                    // left edge of the category names
    const RIGHT = STRESS_WIDTH - SIDE_WIDTH - 50;       // right edge of the dumbbells

    // Row names, right-aligned against the panels. The panels start where the group names end in both
    // sections, so the two line up: measure the longest group name first.
    const labels = g.append("g");
    const probe = labels.selectAll("text").data(STRESS_GROUPS).join("text").attr("class", "stress-group").text(d => d.label);
    const labelRight = LEFT + 10 + d3.max(probe.nodes(), n => n.getBBox().width);
    probe.remove();
    const rowLabels = labels.selectAll("text")
        .data(rows)
        .join("text")
            .attr("class", "stress-group")
            .attr("text-anchor", "end")
            .attr("dominant-baseline", "central")
            .text(d => d.label);
    const left = labelRight + 24;                       // left edge of the dumbbells
    const middle = (left + RIGHT) / 2;

    // Rows: equal bands; each panel is its rows plus half a band above and below
    const room = PANELS_BOTTOM - PANELS_TOP - categories.length * TICK_ROW - (categories.length - 1) * panelGap;
    const band = Math.min(maxBand, room / rows.length);
    const radius = Math.max(3, Math.min(7, band * 0.28));
    const rowY = new Map();
    const panels = [];
    let y0 = PANELS_TOP + (room - rows.length * band) / 2;
    for (const category of categories) {
        const panelRows = rows.filter(r => r.category === category);
        panelRows.forEach((r, i) => rowY.set(rowKey(r), y0 + (i + 0.5) * band));
        panels.push({ category, rows: panelRows, top: y0, bottom: y0 + panelRows.length * band });
        y0 += panelRows.length * band + TICK_ROW + panelGap;
    }
    const bottom = y0 - panelGap;                       // the bottom of the last panel's tick labels
    const y = r => rowY.get(rowKey(r));
    rowLabels.attr("x", labelRight).attr("y", y);

    // ---------- Heading, then the title and the Bay Area change (their words change with the sliders) ----------
    // All three centred over the panels. The change has no box; its number is in the colour of the
    // slider numbers, so it stands out a little. The heading gets smaller (down to 14px) if it is
    // wider than the chart.
    const headingText = headingLayer.append("text")
        .attr("class", "stress-heading")
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .attr("x", middle)
        .attr("y", HEADING_Y)
        .text(heading);
    const fitWidth = (text, width) => {
        text.style("font-size", null);
        const wide = text.node().getBBox().width;
        if (wide > width) {
            const size = parseFloat(getComputedStyle(text.node()).fontSize);
            text.style("font-size", `${Math.max(14, size * width / wide)}px`);
        }
    };
    fitWidth(headingText, RIGHT - left + 40);
    const title = g.append("text")
        .attr("class", "stress-title")
        .attr("text-anchor", "middle");
    const bayText = g.append("text")
        .attr("class", "stress-bay-change")
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .attr("x", middle)
        .attr("y", BAY_Y + titleDrop);
    const bayNumber = bayText.append("tspan").attr("class", "stress-bay-number");
    bayText.append("tspan").text(" Change in Bay Area Average");

    // ---------- Panels: a white card each, the category name over it, and its layers ----------
    for (const p of panels) {
        p.g = g.append("g").attr("class", "stress-panel");
        p.g.append("rect")
            .attr("class", "stress-card")
            .attr("x", left - 10)
            .attr("width", RIGHT - left + 20)
            .attr("y", p.top)
            .attr("height", p.bottom - p.top);
        // Category name as a header over the panel, in the gap above it, right-aligned with the group
        // names; one wider than the names' column (Education (Adults 25+)) starts at the left edge instead
        const header = p.g.append("text").attr("class", "stress-category").attr("y", p.top - 9).text(p.category);
        const fits = header.node().getBBox().width <= labelRight - LEFT;
        header.attr("text-anchor", fits ? "end" : "start").attr("x", fits ? labelRight : LEFT);
        // A faint line along each row, like the grid lines, to follow a row from its name
        p.g.append("g").selectAll("line").data(p.rows).join("line")
            .attr("class", "stress-row-line")
            .attr("x1", left - 10).attr("x2", RIGHT + 10)
            .attr("y1", y).attr("y2", y);
        p.axis = p.g.append("g");
        p.back = p.g.append("g");
        p.zero = p.g.append("g");
    }
    labels.raise();
    g.append("text")
        .attr("class", "stress-axis-title")
        .attr("text-anchor", "middle")
        .attr("x", middle)
        .attr("y", bottom + 30)
        .text("PM2.5 exposure, % above (+) or below (−) the Bay Area average");

    // ---------- update(animate): the title, the Bay Area change and the axes ----------
    const update = animate => {
        const groups = stressRows(test);
        const nothingLeft = groups.every(r => Number.isNaN(r.after));
        const move = selection => animate ? selection.transition().duration(450).ease(d3.easeCubicOut) : selection;

        // Title (which block groups) and the Bay Area change
        title.selectAll("tspan")
            .data(stressTitle(test, groups))
            .join("tspan")
                .attr("x", middle)
                .attr("y", (d, i) => TITLE_Y + titleDrop + i * 22)
                .attr("dominant-baseline", "central")
                .text(d => d);
        // Smaller (down to 14px) when a long choice would take it past the chart
        fitWidth(title, RIGHT - left + 40);
        bayNumber.text(nothingLeft ? "−100%" : stressGap(groups.bayChange));   // "0%", not "+0.0%"

        // x scale (the same in both sections), then each panel's axis
        const own = niceDomain(groups.flatMap(r => [r.before, r.after, r.full]));
        const x = d3.scaleLinear()
            .domain([Math.min(startDomain[0], own[0]), Math.max(startDomain[1], own[1])])
            .range([left, RIGHT]);
        const ticks = stressTicks(x);
        for (const p of panels) drawStressAxis(p.axis, x, ticks, p.top, p.bottom, move, p.zero);
        return { groups, x, move, nothingLeft };
    };
    return { panels, y, radius, left, right: RIGHT, update };
}

// Ticks every 1, 2, 5, 10... %: the smallest step that keeps them at least spacing apart
function stressTicks(x, spacing = TICK_SPACING) {
    const [low, high] = x.domain();
    const [start, end] = x.range();
    const step = [1, 2, 5, 10, 20, 25, 50, 100].find(s => (high - low) / s <= (end - start) / spacing) || 100;
    return d3.range(Math.ceil(low / step) * step, high + step / 2, step);
}

// The grid lines and the 0 line from top to bottom, and the tick labels under bottom, on scale x.
// The 0 line goes in zeroLayer (in axis if not given). New ticks fade in and old ones fade out;
// move() animates the rest when the sliders move.
function drawStressAxis(axis, x, ticks, top, bottom, move, zeroLayer = axis) {
    const percent = d => d === 0 ? "0%" : `${d3.format("+")(d)}%`;
    axis.selectAll("line.stress-grid")
        .data(ticks.filter(d => d !== 0), d => d)
        .join(
            enter => enter.append("line").attr("class", "stress-grid").attr("opacity", 0)
                .attr("x1", x).attr("x2", x).attr("y1", top).attr("y2", bottom),
            update => update,
            exit => move(exit).attr("opacity", 0).remove(),
        )
        .call(sel => move(sel).attr("x1", x).attr("x2", x).attr("opacity", 1));
    zeroLayer.selectAll("line.stress-zero")
        .data([0])
        .join("line")
            .attr("class", "stress-zero")
            .attr("y1", top)
            .attr("y2", bottom)
            .call(sel => move(sel).attr("x1", x(0)).attr("x2", x(0)));
    axis.selectAll("text.stress-tick")
        .data(ticks, d => d)
        .join(
            enter => enter.append("text").attr("class", "stress-tick").attr("text-anchor", "middle")
                .attr("opacity", 0).attr("x", x).attr("y", bottom + 18).text(percent),
            update => update,
            exit => move(exit).attr("opacity", 0).remove(),
        )
        .call(sel => move(sel).attr("x", x).attr("opacity", 1));
}

// The choices on the right, straight on the water blue (no card), top to bottom in the order they are used:
// the legend (the dots, then the grey track); then three steps, each under a faint line and a grey title:
// Step 1 = receptor or home block groups based removal (radio buttons, first, since the choice changes what
// the sliders under it mean: the Top Emitters measure, the EV lock); Step 2 = top emitters (0 to 100% in
// 5% steps), the income range (two handles on INCOME_STOPS, at least one stop apart) and the EV adoption
// range (two handles, 5% steps; greyed out unless the home block groups are picked); Step 3 = the cut
// (5% steps).
// The column on the right: the legend (keys = its keys, see STRESS_LEGEND_KEYS) and the three steps, each with an
// "i" whose tooltip explains it. redraw() is called whenever a choice changes.
function drawStressSide(g, test, keys, redraw) {
    const PADDING = 22;                                 // above and below
    const width = SIDE_WIDTH - 24;                      // width of the sliders
    const LEGEND_ROW = 26;                              // from one legend key to the next (4 keys, 14 high)
    const LINE_GAP = 16;                                // from the legend or a slider's end labels to a section's line
    const SECTION = 40;                                 // from a section's line to the first choice under its title
    const SLIDER_ROW = 86;                              // from one slider's top to the next one's
    const SLIDER_HEIGHT = 66;                           // a slider, from its top to its end labels
    const RADIO_LINE = 19;                              // from one line of a radio button's label to the next
    const EXTRA_LINES = d3.max(STRESS_MODES, m => [m.label].flat().length) - 1;   // lines after the first
    const RADIO_ROW = 32 + EXTRA_LINES * RADIO_LINE;    // from one radio button to the next
    const RADIOS_HEIGHT = (STRESS_MODES.length - 1) * RADIO_ROW + EXTRA_LINES * RADIO_LINE;   // first to last line
    const TITLE_LINE = 19;                              // from one line of a step title to the next
    // The step titles, each split into lines no wider than the sliders
    const titles = {};
    for (const key of ["mode", "target", "reduction"]) {
        titles[key] = wrapWords(g, "card-section-title stress-section-title", STRESS_SLIDERS[key], width);
    }
    const below = key => SECTION + (titles[key].length - 1) * TITLE_LINE;   // from a step's line to its first choice
    // Where everything goes, from the top
    const legendTop = PADDING + 7;                      // the middle of the first key
    const modeLine = legendTop + (keys.length - 1) * LEGEND_ROW + 7 + LINE_GAP;   // the line over the radio buttons
    const firstRadio = modeLine + below("mode") + 12;  // the middle of the first radio button
    const targetLine = firstRadio + RADIOS_HEIGHT + 14 + LINE_GAP;
    const firstSlider = targetLine + below("target");
    const reductionLine = firstSlider + 2 * SLIDER_ROW + SLIDER_HEIGHT + LINE_GAP;
    const cutSlider = reductionLine + below("reduction");
    const height = cutSlider + SLIDER_HEIGHT + PADDING;
    const left = STRESS_WIDTH - SIDE_WIDTH - 10;
    // Its bottom SIDE_DROP below the bottom of the last panel's tick labels
    const top = Math.max(20, PANELS_BOTTOM + SIDE_DROP - height);

    g.classed("no-card", true);                        // see .no-card in style.css

    const legend = g.append("g")
        .attr("class", "stress-legend")
        .attr("transform", `translate(${left}, ${top + legendTop})`);
    const textX = d3.max(keys, key => key.right) + 7;  // the words all start 7 past the longest key
    keys.forEach((key, i) => {
        const item = legend.append("g").attr("transform", `translate(0, ${i * LEGEND_ROW})`);
        key.draw(item);
        item.append("text")
            .attr("x", textX)
            .attr("dominant-baseline", "central")
            .text(key.label);
    });

    // A step: a faint line across at y, and its grey title under it (one or two lines)
    const x = left;
    const section = (y, key) => {
        g.append("line").attr("class", "card-divider").attr("x1", x).attr("x2", x + width).attr("y1", y).attr("y2", y);
        const tspans = g.append("text").attr("class", "card-section-title stress-section-title")
            .selectAll("tspan")
            .data(titles[key])
            .join("tspan")
                .attr("x", x)
                .attr("y", (line, i) => y + 28 + i * TITLE_LINE)
                .text(line => line);
        // its "i" just after the title's last line, if STRESS_INFO has one for it
        if (STRESS_INFO[key]) {
            const last = tspans.nodes().at(-1);
            infoIcon(g, () => STRESS_INFO[key].lines, STRESS_INFO[key].bold)
                .place(x + last.getComputedTextLength() + 16, textMiddle(last));
        }
    };

    // Step 2. Select Target Block Groups: the how-to, then top emitters, income range, EV adoption range
    section(top + targetLine, "target");
    const mode = () => STRESS_MODES.find(m => m.key === test.mode);
    const topSlider = drawStressSlider(g, {
        x, y: top + firstSlider, width, label: mode().top, values: [test.top],
        onChange: ([value]) => { test.top = value; redraw(); },
    });
    const topLabel = topSlider.select(".stress-slider-label");
    // An "i" just after the Top Emitters label: what Top Emitters means with the chosen removal type
    const topInfo = infoIcon(topSlider, () => [mode().topInfo], []);
    const placeTopInfo = () => topInfo.place(topLabel.node().getComputedTextLength() + 16, textMiddle(topLabel.node()));
    placeTopInfo();
    drawStressSlider(g, {
        x, y: top + firstSlider + SLIDER_ROW, width, label: STRESS_SLIDERS.income, values: test.income,
        stops: INCOME_STOPS, ends: STRESS_SLIDERS.rangeEnds,
        onChange: values => { test.income = values; redraw(); },
    });
    const evY = top + firstSlider + 2 * SLIDER_ROW;
    const evSlider = drawStressSlider(g, {
        x, y: evY, width, label: STRESS_SLIDERS.ev, values: test.ev,
        ends: STRESS_SLIDERS.rangeEnds,
        onChange: values => { test.ev = values; redraw(); },
    });
    const evNote = g.append("text")                     // in place of its value while greyed out
        .attr("class", "stress-slider-note")
        .attr("text-anchor", "end")
        .attr("x", x + width)
        .attr("y", evY + 15)
        .text(STRESS_EV_ONLY);
    // Receptor block groups: EV adoption greyed out and back to 0-100%, so it picks every block group
    const showEv = () => {
        const on = mode().ev;
        if (!on) evSlider.setValues(test.ev = [0, 100]);
        evSlider.setDisabled(!on);
        evNote.attr("display", on ? "none" : null);
    };
    showEv();

    // Step 3. Choose Reduction Amount for the Selected Block Groups: how much
    section(top + reductionLine, "reduction");
    let showRadios;                                     // marks the chosen radio button (below)
    const pickMode = (event, d) => {
        if (d.key === test.mode) return;
        setStressMode(test, d.key);
        showRadios();
        showEv();
        topLabel.text(d.top);
        placeTopInfo();
        redraw();
    };
    // Step 1. Select the Emission Reduction Type: whose emissions, first, under the legend
    section(top + modeLine, "mode");
    const radios = g.selectAll("g.stress-radio")
        .data(STRESS_MODES)
        .join("g")
            .attr("class", "stress-radio")
            .attr("transform", (d, i) => `translate(${x}, ${top + firstRadio + i * RADIO_ROW})`)
            .on("click", pickMode);
    radios.append("rect")                               // the whole row, every line, takes the click
        .attr("class", "stress-radio-hit")
        .attr("y", -14)
        .attr("width", width)
        .attr("height", 28 + EXTRA_LINES * RADIO_LINE);
    radios.append("circle").attr("class", "stress-radio-circle").attr("cx", 9).attr("r", 9);
    radios.append("circle").attr("class", "stress-radio-dot").attr("cx", 9).attr("r", 4.5);
    radios.append("text")                               // the circle sits level with the first line
        .attr("class", "stress-slider-label")
        .selectAll("tspan")
        .data(d => [d.label].flat())
        .join("tspan")
            .attr("x", 28)
            .attr("y", (line, i) => i * RADIO_LINE)
            .attr("dominant-baseline", "central")
            .text(line => line);
    showRadios = () => {
        radios.classed("picked", d => d.key === test.mode);
        radios.select(".stress-radio-dot").attr("opacity", d => d.key === test.mode ? 1 : 0);
    };
    showRadios();
    drawStressSlider(g, {
        x, y: top + cutSlider, width, label: STRESS_SLIDERS.cut, values: [test.cut],
        onChange: ([value]) => { test.cut = value; redraw(); },
    });
}

// The middle of a line of text, from its font's top to its bottom (the box of its first letter), in the
// text's own units: the "i" goes there so that it lines up with the line's middle
function textMiddle(node) {
    const box = node.getExtentOfChar(0);
    return box.y + box.height / 2;
}

// A small "i" in parent; the mouse over it, or the keyboard's focus on it, shows lines() in the tooltip (one paragraph
// per string; bold = the indexes of the bold ones). Returns its g, with g.place(x, y) to put its middle at (x, y).
function infoIcon(parent, lines, bold) {
    const icon = parent.append("g")
        .attr("class", "stress-info")
        .attr("tabindex", 0)
        .attr("role", "img");
    icon.append("circle").attr("r", 9);
    icon.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central").text("i");
    const show = event => chartTooltip.show(event, lines(), { bold });
    icon.on("mouseenter mousemove", show)
        .on("mouseleave blur", () => chartTooltip.hide())
        .on("focus", () => {                            // for the keyboard: just under the "i"
            const box = icon.node().getBoundingClientRect();
            show({ clientX: box.left + box.width / 2, clientY: box.bottom });
        });
    icon.place = (x, y) => icon.attr("transform", `translate(${x}, ${y})`).attr("aria-label", lines().join(" "));
    return icon;
}

// Splits text into lines no wider than width, as drawn with the given class inside parent (measured
// with a hidden text that is removed again). Returns the lines; a single word wider than width keeps a line
// to itself. Text that needs two lines is split where the two lines come out closest in length.
function wrapWords(parent, className, text, width) {
    const probe = parent.append("text").attr("class", className).attr("visibility", "hidden");
    const measure = words => probe.text(words.join(" ")).node().getComputedTextLength();
    const words = text.split(" ");
    let lines = [];
    let line = [];
    for (const word of words) {
        if (line.length && measure([...line, word]) > width) {
            lines.push(line);
            line = [word];
        } else {
            line.push(word);
        }
    }
    lines.push(line);
    if (lines.length === 2) {
        const longer = i => Math.max(measure(words.slice(0, i)), measure(words.slice(i)));
        const best = d3.least(d3.range(1, words.length), longer);
        if (longer(best) <= width) lines = [words.slice(0, best), words.slice(best)];
    }
    probe.remove();
    return lines.map(l => l.join(" "));
}

// One slider drawn in SVG, from 0 to 100%: the label and value on top, the track, and the end labels
// under it (0% and 100% unless `ends` gives others). The handles stop only at `stops` (every 5%
// unless given). One value = one handle, filled from 0; two values = two handles with the fill
// between them, kept at least one stop apart.
// Drag a handle or click the track (the nearest handle jumps there); onChange gets the new values.
// Returns the slider's g, with g.setValues(values) to move the handles from outside (no onChange) and
// g.setDisabled(true/false) to grey it out (class "disabled") and stop the dragging.
function drawStressSlider(parent, { x, y, width, label, values, stops = d3.range(0, 101, 5), ends = ["0%", "100%"], onChange }) {
    const MAX = 100;
    const g = parent.append("g")
        .attr("class", "stress-slider")
        .attr("transform", `translate(${x}, ${y})`);
    const TRACK_Y = 34;                                 // the track, below the label and value
    const position = d3.scaleLinear().domain([0, MAX]).range([0, width]);
    values = [...values];

    g.append("text").attr("class", "stress-slider-label").attr("y", 15).text(label);
    const valueText = g.append("text")
        .attr("class", "stress-slider-value")
        .attr("text-anchor", "end")
        .attr("x", width)
        .attr("y", 15);
    g.append("line").attr("class", "stress-slider-track").attr("x2", width).attr("y1", TRACK_Y).attr("y2", TRACK_Y);
    const fill = g.append("line").attr("class", "stress-slider-fill").attr("y1", TRACK_Y).attr("y2", TRACK_Y);
    const handles = g.selectAll("circle")
        .data(values)
        .join("circle")
            .attr("class", "stress-slider-handle")
            .attr("cy", TRACK_Y)
            .attr("r", 10);
    g.append("text").attr("class", "stress-slider-end").attr("y", TRACK_Y + 32).text(ends[0]);
    g.append("text").attr("class", "stress-slider-end").attr("text-anchor", "end")
        .attr("x", width).attr("y", TRACK_Y + 32).text(ends[1]);

    const show = () => {
        valueText.text(values.length === 1 ? `${values[0]}%` : `${values[0]}-${values[1]}%`);
        fill.attr("x1", values.length === 1 ? 0 : position(values[0])).attr("x2", position(values.at(-1)));
        handles.data(values).attr("cx", position);
    };
    show();

    // An invisible strip over the track that takes the clicks and drags. A drag keeps moving the
    // handle it started on; with two handles, that is the one nearest the click.
    let moving = 0;
    let disabled = false;
    const valueAt = event => {                          // the stop nearest the pointer
        const v = position.invert(Math.max(0, Math.min(width, event.x)));
        return stops.reduce((best, s) => Math.abs(s - v) < Math.abs(best - v) ? s : best);
    };
    const start = event => {
        if (disabled) return;
        const v = valueAt(event);
        if (values.length === 2) {
            const [d0, d1] = values.map(h => Math.abs(v - h));
            moving = d0 < d1 ? 0 : d1 < d0 ? 1 : v < values[0] ? 0 : 1;   // halfway between: the upper one
        }
        drag(event);
    };
    const drag = event => {
        if (disabled) return;
        let v = valueAt(event);
        if (values.length === 2) {                      // keep the two handles a stop apart
            const [i0, i1] = values.map(h => stops.indexOf(h));
            v = moving === 0 ? Math.min(v, stops[i1 - 1]) : Math.max(v, stops[i0 + 1]);
        }
        if (v !== values[moving]) {
            values[moving] = v;
            show();
            onChange([...values]);
        }
    };
    g.append("rect")
        .attr("class", "stress-slider-hit")
        .attr("x", -12)
        .attr("y", TRACK_Y - 16)
        .attr("width", width + 24)
        .attr("height", 32)
        .call(d3.drag().on("start", start).on("drag", drag));
    g.setValues = newValues => { values = [...newValues]; show(); return g; };
    g.setDisabled = off => { disabled = off; g.classed("disabled", off); return g; };
    return g;
}

// The white heading band with the heading in the middle (the same look as the other visuals' headings).
// lines = the heading, one string per line (the stress test draws its own heading in its chart; the other
// fixed-size visuals use this band)
function drawStressHeading(svg, lines) {
    lines = [lines].flat();
    svg.selectAll("*").remove();
    const { height } = svg.node().getBoundingClientRect();
    svg.append("rect")
        .attr("class", "heading-band")
        .attr("width", "100%")
        .attr("height", height);
    svg.append("text")
        .attr("class", "heading")
        .attr("y", height / 2)
        .selectAll("tspan")
        .data(lines)
        .join("tspan")
            .attr("x", "50%")                           // the middle, at any window width
            .attr("dominant-baseline", "central")
            .attr("dy", (d, i) => i === 0 ? `${-0.6 * (lines.length - 1)}em` : "1.2em")
            .text(d => d);
}
