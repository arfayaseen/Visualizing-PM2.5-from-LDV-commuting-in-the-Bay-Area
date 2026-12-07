// Two heatmaps side by side: who breathes the PM2.5 from commuting, compared with how much their own
// cars emit. Every Bay Area block group with residents goes in one of 25 cells, the same in both grids.
// Its row = its fifth (Q1-Q5) by PM2.5 from commuting (the ISRM results, bg_pm25.csv; the row edges are
// the PM2.5 map's colour breaks); its column = its fifth by the commute emissions of the people who live
// there, per resident (where their cars are registered, so where a fleet-mix scenario changes cars).
// Emissions = the sum of ORIGIN_COLUMNS (stressTests.js) in kg/yr. Fifths are population quintiles
// rounded to 2 significant figures (populationBreaks in pm25map.js): each row and each column holds
// about a fifth of the residents.
// Left grid (stays the same): how many people live in each cell, in grey.
// Right grid: a pie in each cell, how the cell's people split into the groups of the chosen category
// (race/ethnicity, poverty, income or education, in the colours of that category's map), every pie
// starting at 12 o'clock in the same order, with a Bay Area pie under the grid to compare with. A
// heatmap layout combined with pie glyphs (a "combinatorial" custom view). The category is chosen with
// the tabs on the right, straight on the water blue, over a legend with each group's Bay Area share.
// Hover a slice for its group and its share of the cell's people.
// It uses stressReady (stressTests.js: the block groups and the origin emissions rows), RACE_GROUPS
// (race.js), POVERTY_GROUPS, INCOME_COLORS and QUINTILE_NAMES (income.js), educationByGeoid and
// EDUCATION_GROUPS (education.js), drawStressHeading, SIDE_WIDTH and STRESS_WIDTH/HEIGHT (stressTests.js)
// and chartTooltip (chartHelpers.js).
// To remove it, delete <div id="exposure-heatmap-view"> in index.html and this file's <script> line.

// The heading, and the axis titles (every word capitalized)
const EXPOSURE_HEADING = ["Who Breathes the Pollutants vs. Who Releases Them"];
const EXPOSURE_ROWS_TITLE = "PM2.5 Concentration at the Receptor Block Groups →";
const EXPOSURE_COLUMNS_TITLE = "Annual Emissions Attributed to Their Home Block Group, Per Resident (kg) →";
const EXPOSURE_FIFTHS = ["Q1", "Q2", "Q3", "Q4", "Q5"];   // the names of the rows and columns, lowest first

// The categories to pick from. For each: its tab name, the right grid's title, what to call its people
// (noun), its groups (legend label, colour, and the number of people of the group in a block group), and
// who the shares are of (universe: the people of the block group the groups are counted among).
const EXPOSURE_CATEGORIES = [
    {
        key: "race", tab: "Race", title: "Race/Ethnicity", noun: "residents",
        groups: RACE_GROUPS.map(g => ({ label: g.label, color: g.color, people: d => d3.sum(g.columns, c => +d.row[c]) })),
        universe: d => +d.row.B03002_001E,
    },
    {
        key: "poverty", tab: "Poverty", title: "Poverty Status", noun: "residents",
        groups: [...POVERTY_GROUPS].reverse().map(g => ({ label: g.bar, color: g.color,
            people: d => d.poverty ? g.people(d.poverty) : 0 })),
        universe: d => d.poverty ? d.poverty.total : 0,
    },
    {
        key: "income", tab: "Income", title: "Median Household Income of the Block Group", noun: "residents",
        groups: QUINTILE_NAMES.map((label, i) => ({ label, color: INCOME_COLORS[i], people: d => d.quintile === i ? d.pop : 0 })),
        universe: d => d.quintile === undefined ? 0 : d.pop,
    },
    {
        key: "education", tab: "Education", title: "Education (Adults 25+)", noun: "adults 25+",
        groups: EDUCATION_GROUPS.map((g, i) => ({ label: g.label, color: g.color, people: d => d.adults[i] })),
        universe: d => d3.sum(d.adults),
    },
];
const EXPOSURE_START = "race";   // the category shown when the page opens

Promise.all([stressReady, educationByGeoid])
    .then(([{ blockGroups, origin }, adultsByGeoid]) => {
        drawExposureHeatmap(document.querySelector("#exposure-heatmap-view"),
            exposureHeatmapCells(blockGroups, origin, adultsByGeoid));
    });

// The 25 cells, and the column and row edges. Each cell: { col, row, count (block groups), people,
// pm (population-weighted), and for each category: counts[category key] = the people of each of its
// groups, universe[category key] = the people they are counted among }. bay = the same for the Bay Area.
function exposureHeatmapCells(blockGroups, origin, adultsByGeoid) {
    const emissions = new Map(origin.map(row => [row[ORIGIN_ID], d3.sum(ORIGIN_COLUMNS, column => +row[column])]));
    const places = blockGroups
        .filter(d => d.pop > 0)
        .map(d => ({ ...d, x: (emissions.get(d.geoid) || 0) / d.pop,       // kg/yr per resident
                     adults: adultsByGeoid.get(d.geoid) || EDUCATION_GROUPS.map(() => 0) }));
    // Columns: population quintiles of the emissions per resident
    const colEdges = populationBreaks(places.map(d => ({ value: d.x, pop: d.pop })));
    // Rows: the PM2.5 map's breaks (population quintiles of the block groups' PM2.5, 2 significant figures)
    const rowEdges = populationBreaks(blockGroups.map(d => ({ value: d.pm, pop: d.pop })));
    const colOf = d3.scaleThreshold().domain(colEdges).range(d3.range(5));
    const rowOf = d3.scaleThreshold().domain(rowEdges).range(d3.range(5));
    const summarize = list => {
        const people = d3.sum(list, d => d.pop);
        const counts = {}, universe = {};
        for (const c of EXPOSURE_CATEGORIES) {
            counts[c.key] = c.groups.map(g => d3.sum(list, g.people));
            universe[c.key] = d3.sum(list, c.universe);
        }
        return { count: list.length, people, pm: people > 0 ? d3.sum(list, d => d.pop * d.pm) / people : NaN, counts, universe };
    };
    const byCell = d3.group(places, d => colOf(d.x), d => rowOf(d.pm));
    const cells = d3.cross(d3.range(5), d3.range(5)).map(([col, row]) =>
        ({ col, row, ...summarize(byCell.get(col)?.get(row) || []) }));
    return { cells, colEdges, rowEdges, bay: summarize(places) };
}

function drawExposureHeatmap(section, { cells, bay }) {
    drawStressHeading(d3.select(section).select(".headings"), EXPOSURE_HEADING);
    const svg = d3.select(section).select(".stress-chart")
        .attr("viewBox", [0, 0, STRESS_WIDTH, STRESS_HEIGHT])
        .attr("preserveAspectRatio", "xMidYMid meet");
    svg.selectAll("*").remove();

    // ---------- Layout: both grids on one white card, the choices on the right ----------
    const CARD_LEFT = STRESS_WIDTH - SIDE_WIDTH - 10;
    const CELL_W = 84, CELL_H = 74;
    const GRID_TOP = 96, GRID_GAP = 50;
    const TITLE_Y = GRID_TOP - 40;                                  // the grids' titles
    const GRID_LEFTS = [130, 130 + 5 * CELL_W + GRID_GAP];          // left grid (residents), right grid (pies)
    const GRID_WIDTH = 5 * CELL_W - 3;
    const GRID_BOTTOM = GRID_TOP + 5 * CELL_H;
    const rowY = row => GRID_TOP + (4 - row) * CELL_H;              // the most exposed (Q5) at the top
    svg.append("rect").attr("class", "stress-card").attr("x", 20).attr("y", 20)
        .attr("width", CARD_LEFT - 30).attr("height", STRESS_HEIGHT - 40).attr("rx", 6);

    // Row names (left of the left grid only, the rows are the same in both) and column names (under both)
    svg.append("g").selectAll("text").data(d3.range(5)).join("text")
        .attr("class", "stress-tick heatmap-axis-name").attr("text-anchor", "end").attr("dominant-baseline", "central")
        .attr("x", GRID_LEFTS[0] - 20).attr("y", i => rowY(i) + (CELL_H - 3) / 2)
        .text(i => EXPOSURE_FIFTHS[i]);
    // A strip in the PM2.5 map's orange for each row, so the rows match the map's colours
    svg.append("g").selectAll("rect").data(d3.schemeOranges[6].slice(1)).join("rect")
        .attr("x", GRID_LEFTS[0] - 12).attr("width", 8)
        .attr("y", (c, i) => rowY(i)).attr("height", CELL_H - 3)
        .attr("fill", c => c);
    svg.append("text").attr("class", "stress-axis-title").attr("text-anchor", "middle")
        .attr("transform", `translate(${GRID_LEFTS[0] - 58}, ${GRID_TOP + 2.5 * CELL_H}) rotate(-90)`)
        .text(EXPOSURE_ROWS_TITLE);
    for (const left of GRID_LEFTS) {
        svg.append("g").selectAll("text").data(d3.range(5)).join("text")
            .attr("class", "stress-tick heatmap-axis-name").attr("text-anchor", "middle")
            .attr("x", i => left + i * CELL_W + (CELL_W - 3) / 2).attr("y", GRID_BOTTOM + 22)
            .text(i => EXPOSURE_FIFTHS[i]);
    }
    svg.append("text").attr("class", "stress-axis-title").attr("text-anchor", "middle")
        .attr("x", (GRID_LEFTS[0] + GRID_LEFTS[1] + GRID_WIDTH) / 2).attr("y", GRID_BOTTOM + 56)
        .text(EXPOSURE_COLUMNS_TITLE);

    // Grid titles: a bold line and a plain one; the right grid's change with the category
    const gridTitle = left => {
        const text = svg.append("text").attr("x", left + GRID_WIDTH / 2).attr("y", TITLE_Y).attr("text-anchor", "middle");
        return { bold: text.append("tspan").attr("class", "stress-box-title"),
                 plain: text.append("tspan").attr("x", left + GRID_WIDTH / 2).attr("dy", "1.4em") };
    };
    const leftTitle = gridTitle(GRID_LEFTS[0]);
    leftTitle.bold.text("All Residents");
    leftTitle.plain.text("people living in each cell");
    const rightTitle = gridTitle(GRID_LEFTS[1]);

    // ---------- The cells: the same 25 in each grid ----------
    // Left: a grey square with the number of people. Right: a faint cell and a pie in its middle (see update).
    const grids = GRID_LEFTS.map((left, g) => svg.append("g").selectAll("g").data(cells).join("g")
        .attr("class", "heatmap-cell")
        .attr("transform", d => `translate(${left + d.col * CELL_W}, ${rowY(d.row)})`)
        .each(function () {
            const cell = d3.select(this);
            if (g === 1) {
                cell.append("rect").attr("class", "heatmap-pie-cell").attr("width", CELL_W - 3).attr("height", CELL_H - 3);
                cell.append("g").attr("class", "heatmap-pie")
                    .attr("transform", `translate(${(CELL_W - 3) / 2}, ${(CELL_H - 3) / 2})`);
                return;
            }
            cell.append("rect").attr("width", CELL_W - 3).attr("height", CELL_H - 3);
            cell.append("text").attr("class", "heatmap-value")
                .attr("x", (CELL_W - 3) / 2).attr("y", (CELL_H - 3) / 2)
                .attr("text-anchor", "middle").attr("dominant-baseline", "central");
        }));
    // Pies: as big as the cells allow; the slices of a cell's people in the category's groups,
    // in the groups' order from 12 o'clock, clockwise; a thin outline so light slices show on white.
    // Hovering a slice outlines it and shows its group and its share of the pie in the tooltip.
    const PIE_RADIUS = Math.min(CELL_W, CELL_H) / 2 - 4;
    const pieArc = d3.arc().innerRadius(0).outerRadius(PIE_RADIUS);
    const pieLayout = d3.pie().sort(null);
    const drawPie = (g, d) => {
        const values = d.counts[category.key];
        const total = d3.sum(values);
        g.selectAll("path.heatmap-slice").data(total > 0 ? pieLayout(values) : []).join("path")
            .attr("class", "heatmap-slice")
            .attr("d", pieArc)
            .attr("fill", (s, i) => category.groups[i].color)
            .on("mousemove", (event, s) => {
                const share = s.value / total * 100;
                chartTooltip.show(event, [
                    category.groups[s.index].label,
                    `${d3.format(share < 1 ? ".1f" : ".0f")(share)}% of the ${d === bay ? "Bay Area's" : "cell's"} ${category.noun}`,
                ]);
            })
            .on("mouseleave", () => chartTooltip.hide());
        g.selectAll("circle.heatmap-pie-outline").data([0]).join("circle")
            .attr("class", "heatmap-pie-outline").attr("r", PIE_RADIUS);
    };

    // Left grid: residents, grey, light to dark (it never changes); white numbers on the dark cells
    const maxPeople = d3.max(cells, d => d.people);
    const peopleColor = d3.scaleSequential(t => d3.interpolateGreys(0.05 + 0.65 * t)).domain([0, maxPeople]);
    grids[0].each(function (d) {
        const fill = d.people === 0 ? "#e0e0e0" : peopleColor(d.people);
        const cell = d3.select(this);
        cell.select("rect").attr("fill", fill);
        cell.select("text").classed("dark", d3.lab(fill).l < 55).text(d.people === 0 ? "none" : d3.format(".3~s")(d.people));
    });

    // Under the left grid: a gradient key with its ticks and, above it, how many people live in the Bay Area
    const KEY_TOP = GRID_BOTTOM + 112;
    const leftKey = svg.append("g");
    const gradient = svg.append("defs").append("linearGradient").attr("id", "exposure-heatmap-people");
    leftKey.append("rect").attr("x", GRID_LEFTS[0]).attr("y", KEY_TOP).attr("width", GRID_WIDTH).attr("height", 16)
        .attr("fill", "url(#exposure-heatmap-people)").attr("stroke", "#999");
    const keyX = d3.scaleLinear().domain([0, maxPeople]).range([GRID_LEFTS[0], GRID_LEFTS[0] + GRID_WIDTH]);
    gradient.selectAll("stop").data(d3.range(0, 1.001, 0.1)).join("stop")
        .attr("offset", t => `${t * 100}%`).attr("stop-color", t => peopleColor(t * maxPeople));
    leftKey.append("g").selectAll("text").data(peopleColor.ticks(4).filter(t => t <= maxPeople)).join("text")
        .attr("class", "stress-tick").attr("text-anchor", "middle").attr("x", keyX).attr("y", KEY_TOP + 36)
        .text(d3.format("~s"));
    leftKey.append("text").attr("class", "heatmap-bay-label").attr("text-anchor", "middle")
        .attr("x", GRID_LEFTS[0] + GRID_WIDTH / 2).attr("y", KEY_TOP - 12)
        .text(`${d3.format(".3~s")(bay.people).replace("M", " Million")} People in Bay Area`);
    // Under the right grid: the Bay Area pie, as big as the cells' pies, with its name beside it
    const bayX = GRID_LEFTS[1] + 2 * CELL_W + (CELL_W - 3) / 2;     // under the middle (Q3) column
    const bayPie = svg.append("g").attr("class", "heatmap-pie")
        .attr("transform", `translate(${bayX}, ${KEY_TOP + 8})`);
    svg.append("text").attr("class", "heatmap-bay-label")
        .attr("x", bayX + PIE_RADIUS + 12).attr("y", KEY_TOP + 8)
        .attr("dominant-baseline", "central").text("Bay Area");

    // ---------- The choices, straight on the water blue (no card): category tabs on one line, then the
    // legend ----------
    const PADDING = 24;
    const left = CARD_LEFT + PADDING, legendWidth = SIDE_WIDTH - 2 * PADDING;
    const cardTop = 20;                                             // level with the top of the heatmap card
    const LEGEND_TOP = 136;                                         // from cardTop to the first legend row
    const LEGEND_ROW = 40, SWATCH_MIDDLE = 10;                      // from one row to the next; the middle of a row
    const card = svg.append("g");
    card.append("text").attr("class", "card-section-title").attr("x", left).attr("y", cardTop + PADDING + 4)
        .text("Pick Demographic Grouping");
    const tabs = card.append("g");
    card.append("text").attr("class", "card-section-title").attr("x", left).attr("y", cardTop + LEGEND_TOP - 16)
        .text("Share of Bay Area");
    const legend = card.append("g");

    // A tab at (x, y), as wide as its label plus PAD either side, dark when chosen. Returns its width.
    const TAB_HEIGHT = 32, TAB_GAP = 6, TAB_PAD = 10;               // squarer corners, all on one line
    const tab = (x, y, label, on, onClick) => {
        const g = tabs.append("g").attr("class", "chart-button").classed("chosen", on)
            .attr("transform", `translate(${x}, ${y})`).on("click", onClick);
        const rect = g.append("rect").attr("height", TAB_HEIGHT).attr("rx", 5);
        const text = g.append("text").attr("x", TAB_PAD).attr("y", TAB_HEIGHT / 2).attr("dominant-baseline", "central").text(label);
        const width = text.node().getBBox().width + 2 * TAB_PAD;
        rect.attr("width", width);
        return width;
    };

    // ---------- The chosen category: drawCard() = the tabs and the legend, update() = the right grid ----------
    let category = EXPOSURE_CATEGORIES.find(c => c.key === EXPOSURE_START) || EXPOSURE_CATEGORIES[0];
    const drawCard = () => {
        tabs.selectAll("*").remove();
        legend.selectAll("*").remove();
        let x = left;
        for (const c of EXPOSURE_CATEGORIES) {
            x += TAB_GAP + tab(x, cardTop + PADDING + 18, c.tab, c === category, () => {
                if (c !== category) { category = c; drawCard(); update(); }
            });
        }
        // The legend: swatch, name and Bay Area share
        category.groups.forEach((g, i) => {
            const row = legend.append("g").attr("class", "heatmap-legend-row")
                .attr("transform", `translate(${left}, ${cardTop + LEGEND_TOP + i * LEGEND_ROW})`);
            // a plain legend rectangle (wider than tall, square corners, no outline), so it doesn't look like a checkbox
            row.append("rect").attr("class", "heatmap-swatch").attr("y", SWATCH_MIDDLE - 7).attr("width", 24).attr("height", 14)
                .attr("fill", g.color);
            row.append("text").attr("class", "heatmap-legend-label").attr("x", 24 + 12).attr("y", SWATCH_MIDDLE)
                .attr("dominant-baseline", "central").text(g.label);
            const share = bay.counts[category.key][i] / bay.universe[category.key] * 100;
            row.append("text").attr("class", "heatmap-legend-share").attr("text-anchor", "end")
                .attr("x", legendWidth).attr("y", SWATCH_MIDDLE).attr("dominant-baseline", "central")
                .text(`${d3.format(share < 1 ? ".1f" : ".0f")(share)}%`);
        });
    };
    const update = () => {
        rightTitle.bold.text(category.title);
        rightTitle.plain.text(`share of each cell's ${category.noun}`);
        grids[1].each(function (d) { drawPie(d3.select(this).select(".heatmap-pie"), d); });
        drawPie(bayPie, bay);
    };
    drawCard();
    update();
}
