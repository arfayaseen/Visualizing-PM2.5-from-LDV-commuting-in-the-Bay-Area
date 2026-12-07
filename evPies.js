// EV adoption pie charts (right before the stress test on index.html), with the income map beside them. On the
// left, six pies in two rows: the whole Bay Area (the reference) first, then one pie per income quintile of
// block groups, from the lowest income. Each pie = the light-duty vehicles registered in those block groups,
// split into electric (dark orange slice) and all others (white); the EV share is written over the pie in dark
// orange, like the other key numbers. The pies' legend and the notes go under them. On the right, the median
// household income map (the story's, income.js), so the quintiles can be found on the map; it reaches the
// window's right edge and fills the height, like the story's maps.
//
// Both sides are block-group measures: the quintile is the block group's median household income
// (population quintiles, as on the income map, so each holds about a fifth of Bay Area residents) and
// the vehicles are those registered in the block group. So a pie says how common EVs are in the
// highest-income places, not which residents own them (the fleet data has no owner income or race).
//
// The vehicles: EMFAC fleet database, 2022 (bg_ev_counts.csv), read in stressTests.js (test.evVehicles: the same
// counts as the EV Adoption slider, so block groups with more than 3 vehicles per resident count only their
// households). Block groups with no income estimate are left out of the quintile pies but counted in
// the Bay Area pie.
// It uses stressReady (stressTests.js), mapData (pm25map.js), incomeData, QUINTILE_NAMES, dollars and
// drawIncomeStoryMap (income.js). To remove it, delete <div id="ev-view"> in index.html and this file's <script>
// line.

const EV_HEADING = "EV Adoption by Neighborhood Income";
const EV_NOTE = "Each income quintile holds 20% of Bay Area residents.";
const EV_CAPTION = "Electric = battery-electric and plug-in hybrid.";
const EV_COLORS = { ev: "#d94801", other: "#ffffff" };
const EV_LEGEND = { ev: "Electric Vehicles", other: "Other Light-Duty Vehicles" };
const EV_BAY = { name: "Bay Area", range: "All Block Groups" };   // the sixth pie's name and second line

// Where the income map starts, in the section's units; it reaches the window's right edge and fills the height
const EV_MAP_X = 830;

Promise.all([stressReady, incomeData, mapData]).then(([{ test, blockGroups }, income, data]) => {
    drawEvView(document.querySelector("#ev-view"), test, blockGroups, income, data);
});

// Vehicles and EVs in each income quintile's block groups (Q1 first), and in the whole Bay Area:
// { quintiles: [{ name, range, vehicles, evs, share }], bay: { vehicles, evs, share } }
function evByIncome(test, blockGroups, income) {
    const add = list => {
        const counts = list.map(d => test.evVehicles.get(d.geoid)).filter(Boolean);
        const vehicles = d3.sum(counts, c => c[0]), evs = d3.sum(counts, c => c[1]);
        return { vehicles, evs, share: evs / vehicles };
    };
    // The income range of each quintile, from the cut points of the income map
    const cuts = income.quintile.domain();
    const ranges = QUINTILE_NAMES.map((name, i) =>
        i === 0 ? `Under ${dollars(cuts[0])}` : i === 4 ? `${dollars(cuts[3])} and Over` : `${dollars(cuts[i - 1])}-${dollars(cuts[i])}`);
    return {
        quintiles: QUINTILE_NAMES.map((name, i) => ({ name, range: ranges[i], ...add(blockGroups.filter(d => d.quintile === i)) })),
        bay: add(blockGroups),
    };
}

function drawEvView(section, test, blockGroups, income, data) {
    drawStressHeading(d3.select(section).select(".headings"), EV_HEADING);
    const svg = d3.select(section).select(".stress-chart")
        .attr("viewBox", [0, 0, STRESS_WIDTH, STRESS_HEIGHT])
        .attr("preserveAspectRatio", "xMidYMid meet");
    svg.selectAll("*").remove();
    const { quintiles, bay } = evByIncome(test, blockGroups, income);
    const pies = [{ ...EV_BAY, ...bay, bay: true }, ...quintiles];

    // ---------- Layout: the pies in 3 columns and 2 rows on the left, the income map on the right ----------
    const RADIUS = 85;
    const COLUMN = 270;                                  // from one pie's centre to the next
    const FIRST_X = 160;                                 // the first column's centre
    const ROW = 290;                                     // from one row to the next
    const SHARE_Y = 34;                                  // the EV share over each pie (first row)
    const PIE_Y = SHARE_Y + 105;                         // the pies' centres
    const NAME_Y = PIE_Y + RADIUS + 32;                  // the quintile's name, then its income range
    const RANGE_GAP = 22;                                // from the name to the income range
    const LEGEND_Y = ROW + NAME_Y + RANGE_GAP + 34;      // the pies' legend, under the second row
    // the two grey lines under it, well clear of the bottom, so there is water before the stress test's heading
    const NOTE_Y = LEGEND_Y + 34, CAPTION_Y = NOTE_Y + 24;
    const MIDDLE = FIRST_X + COLUMN;                     // the middle column: the legend and notes centre on it
    const arc = d3.arc().innerRadius(0).outerRadius(RADIUS);
    const pie = d3.pie().sort(null).value(d => d.value);   // the EV slice first, from 12 o'clock, clockwise

    // One cell per pie: EV share, pie, name and income range
    const cells = svg.selectAll("g.ev-column").data(pies).join("g")
        .attr("class", d => d.bay ? "ev-column bay" : "ev-column")
        .attr("transform", (d, i) => `translate(${FIRST_X + (i % 3) * COLUMN}, ${Math.floor(i / 3) * ROW})`);
    const share = cells.append("text").attr("text-anchor", "middle").attr("y", SHARE_Y);
    share.append("tspan").attr("class", "ev-share").text(d => d3.format(".1%")(d.share));
    share.append("tspan").attr("class", "ev-share-words").text(" EVs");
    cells.append("g")
        .attr("transform", `translate(0, ${PIE_Y})`)
        .selectAll("path")
        .data(d => pie([{ key: "ev", value: d.evs }, { key: "other", value: d.vehicles - d.evs }]))
        .join("path")
            .attr("class", d => `ev-slice ev-slice-${d.data.key}`)
            .attr("d", arc)
            .attr("fill", d => EV_COLORS[d.data.key]);
    cells.append("text").attr("class", "ev-quintile").attr("text-anchor", "middle").attr("y", NAME_Y).text(d => d.name);
    cells.append("text").attr("class", "ev-range").attr("text-anchor", "middle").attr("y", NAME_Y + RANGE_GAP).text(d => d.range);

    // The pies' legend under them, the two kinds of vehicle side by side: a swatch and the words for each
    const legend = svg.append("g").attr("class", "ev-legend");
    const keys = legend.selectAll("g").data(["ev", "other"]).join("g");
    // plain legend rectangles: wider than tall, square corners, no outline
    keys.append("rect").attr("class", "ev-swatch").attr("y", -7).attr("width", 24).attr("height", 14)
        .attr("fill", d => EV_COLORS[d]);
    keys.append("text").attr("x", 34).attr("dominant-baseline", "central").text(d => EV_LEGEND[d]);
    let keyX = 0;
    keys.attr("transform", function () {
        const x = keyX;
        keyX += this.getBBox().width + 40;               // 40 between the two keys
        return `translate(${x}, 0)`;
    });
    legend.attr("transform", `translate(${MIDDLE - (keyX - 40) / 2}, ${LEGEND_Y})`);

    // The note and the caption at the bottom
    svg.append("text").attr("class", "ev-note").attr("text-anchor", "middle")
        .attr("x", MIDDLE).attr("y", NOTE_Y).text(EV_NOTE);
    svg.append("text").attr("class", "ev-note").attr("text-anchor", "middle")
        .attr("x", MIDDLE).attr("y", CAPTION_Y).text(EV_CAPTION);

    // The income map (the story's) in an svg of its own, against the right edge
    const map = svg.append("svg").attr("class", "ev-map").attr("preserveAspectRatio", "xMaxYMid meet");
    drawIncomeStoryMap(map, data.bayBlockGroups, data.bay, data.neighbors, data);
    // The section is scaled to the window keeping its shape, so a window wider (or taller) than the section
    // leaves a margin on both sides (or above and below). The map's svg reaches into those margins, to the
    // window's right edge and its full height, and is placed again when the window is resized.
    const placeMap = () => {
        const box = svg.node().getBoundingClientRect();
        if (!box.width || !box.height) return;
        const scale = Math.min(box.width / STRESS_WIDTH, box.height / STRESS_HEIGHT);   // pixels per unit
        const right = (STRESS_WIDTH + box.width / scale) / 2;                         // the window's right edge
        const top = (STRESS_HEIGHT - box.height / scale) / 2;                         // the svg's top edge
        map.attr("x", EV_MAP_X).attr("width", right - EV_MAP_X).attr("y", top).attr("height", STRESS_HEIGHT - 2 * top);
    };
    placeMap();
    window.addEventListener("resize", placeMap);
}
