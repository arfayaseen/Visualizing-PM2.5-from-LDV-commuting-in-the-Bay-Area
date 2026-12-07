// Race/ethnicity: the dot map on the left of the story (pm25map.js calls drawDotMap), the county chart and the
// race/ethnicity chart (story.js calls drawCountyCard and drawRaceCard), and the data helpers behind them.
// drawDots, BELOW_COLOR and ABOVE_COLOR are also used by the poverty and education dot maps (income.js,
// education.js) and the poverty chart.
// Uses WIDTH, HEIGHT, LEGEND_SPACE, BAY_COUNTIES and raceRows from pm25map.js.
// Race/ethnicity counts: ACS 2022 5-year, table B03002, block groups (RACE_FILE in pm25map.js)

// Dots: one dot = PEOPLE_PER_DOT people of one group, at a random spot inside its block group
const PEOPLE_PER_DOT = 100;
const DOT_RADIUS = 1;
const BATCHES = 20;   // dots are drawn in 20 mixed batches so no colour always ends up on top

// Columns are B03002 estimates. "Some other race alone" (008E, 0.6% of the Bay Area) is added to two or more races.
const RACE_GROUPS = [
    { key: "white",    label: "White",              color: "#5ab4f0", columns: ["B03002_003E"] },
    { key: "latino",   label: "Latino",             color: "#f79539", columns: ["B03002_012E"] },
    { key: "asian",    label: "Asian",              color: "#0eb958", columns: ["B03002_006E"] },
    { key: "black",    label: "Black",              color: "#e41a1c", columns: ["B03002_004E"] },
    { key: "multi",    label: "Two or more / other", color: "#a88372", columns: ["B03002_009E", "B03002_008E"] },
    { key: "pacific",  label: "Pacific Islander",   color: "#a32ce7", columns: ["B03002_007E"] },
    { key: "native",   label: "Native American",    color: "#f76dc2", columns: ["B03002_005E"] },
];

// Bar colours
const BELOW_COLOR = "#43c2ad";   // below the Bay Area average
const ABOVE_COLOR = "#d66d4d";   // above it
// Chart card sizes, before story.js scales them (its height for the county card is COUNTY_STORY_HEIGHT)
const COUNTY_CARD_WIDTH = 500;
const RACE_CARD_WIDTH = 430;
const RACE_CARD_HEIGHT = 340;

// The race file (read once in pm25map.js) as GEOID -> row, shared by the dot map, the charts and the other visuals.
// ACS GEO_ID looks like "1500000US060014001001"; the last 12 characters are the GEOID.
// The file's second row is the long column descriptions, so it has no "US" in GEO_ID and is skipped.
const raceRowByGeoid = raceRows.then(rows => new Map(
    rows.filter(r => r.GEO_ID.includes("US"))
        .map(r => [r.GEO_ID.slice(-12), r])
));


// ---------- Dots (used by the race map here and the poverty and education maps) ----------
// groups = [{ color }, ...]. countsFor(geoid) gives the number of people in each group, in the
// same order as groups, or undefined if the block group has no data.
// mixed: true = the groups are drawn in BATCHES mixed batches, so no colour always ends up on top;
//        false = drawn in order, so the last group is on top.
// className = the class of the dot <path>s.
function drawDots(layer, blockGroups, projection, groups, countsFor, { mixed = true, className = "dots", peoplePerDot = PEOPLE_PER_DOT, radius = DOT_RADIUS } = {}) {
    // Same random numbers on every reload, so the dots don't jump around.
    const random = d3.randomUniform.source(d3.randomLcg(42))();

    // Points for each group, in screen (x, y) coordinates.
    const points = groups.map(() => []);

    for (const bg of blockGroups) {
        const counts = countsFor(bg.properties.GEOID);
        if (!counts) continue;

        // Every ring of the block group, projected to screen coordinates.
        // A point is inside if it falls in an odd number of rings (this handles islands and holes).
        const polygons = bg.geometry.type === "Polygon" ? [bg.geometry.coordinates] : bg.geometry.coordinates;
        const rings = polygons.flat().map(ring => ring.map(projection));
        const inside = p => rings.filter(ring => d3.polygonContains(ring, p)).length % 2 === 1;
        const xs = rings.flat().map(p => p[0]);
        const ys = rings.flat().map(p => p[1]);
        const [x0, x1, y0, y1] = [d3.min(xs), d3.max(xs), d3.min(ys), d3.max(ys)];

        groups.forEach((g, gi) => {
            // e.g. 120 people -> 1 dot, plus a 20% chance of a second, so small groups don't vanish.
            const exact = counts[gi] / peoplePerDot;
            const dots = Math.floor(exact) + (random() < exact % 1 ? 1 : 0);
            for (let i = 0; i < dots; i++) {
                // Try random spots in the block group's box until one lands inside the block group.
                for (let tries = 0; tries < 100; tries++) {
                    const p = [x0 + random() * (x1 - x0), y0 + random() * (y1 - y0)];
                    if (inside(p)) { points[gi].push(p); break; }
                }
            }
        });
    }

    // Each <path> is made of many tiny circles, which is much faster than ~75,000 <circle> elements.
    const r = radius;
    const circle = ([x, y]) => `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
    const pieces = [];
    if (mixed) {
        // Each group's dots are split into BATCHES pieces, and the pieces are drawn interleaved
        // (batch 1 of every group in a random order, then batch 2, ...).
        for (let batch = 0; batch < BATCHES; batch++) {
            for (const gi of d3.shuffle(groups.map((g, i) => i), random)) {
                const mine = points[gi].filter((p, i) => i % BATCHES === batch);
                pieces.push({ color: groups[gi].color, d: mine.map(circle).join("") });
            }
        }
    } else {
        groups.forEach((g, gi) => pieces.push({ color: g.color, d: points[gi].map(circle).join("") }));
    }
    layer.selectAll("path")
    .data(pieces)
    .join("path")
        .attr("class", className)
        .attr("fill", d => d.color)
        .attr("d", d => d.d);
}


// ---------- The story's left map: race/ethnicity dots (called by pm25map.js) ----------
// Same size and projection as the PM2.5 map, mirrored: the map sits on the right
// and the legend on the left.
function drawDotMap(svg, bayBlockGroups, bay, neighbors) {
    // Same projection as the PM2.5 map, with the legend space on the left instead of the right (income.js)
    const projection = storyProjection(bay);
    const path = d3.geoPath(projection);

    const CARD_LEFT = 175;
    const VIEW_LEFT = CARD_LEFT - 8;
    svg.attr("viewBox", [VIEW_LEFT, 0, WIDTH - VIEW_LEFT, HEIGHT]);

    // 1. grey neighbouring counties
    svg.append("g").selectAll("path").data(neighbors).join("path").attr("class", "neighbor").attr("d", path);

    // 2. Bay Area land in one plain colour, so the dots are the only thing that changes
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "dot-land").attr("d", path);

    // 3. the dots
    const dotLayer = svg.append("g");
    const dotsDrawn = raceRowByGeoid.then(rowByGeoid => drawDots(
        dotLayer, bayBlockGroups, projection, RACE_GROUPS,
        geoid => {
            const row = rowByGeoid.get(geoid);
            return row && RACE_GROUPS.map(g => d3.sum(g.columns, c => +row[c]));
        },
        { className: "race-dots" }
    ));

    // 4. county outlines on top
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "county-border").attr("d", path);

    // 5. Legend on the left: one row per group, a dot and its label
    const ROW_GAP = 30;
    const legend = svg.append("g").attr("class", "legend");
    const card = legend.append("rect").attr("class", "legend-card").attr("rx", 6);
    const content = legend.append("g");
    content.append("text")
        .attr("class", "legend-title")
        .text("Race/Ethnicity");
    const rows = content.selectAll("g.race-key")
    .data(RACE_GROUPS)
    .join("g")
        .attr("class", "race-key")
        .attr("transform", (d, i) => `translate(0, ${ROW_GAP * (i + 1)})`);
    rows.append("circle")
        .attr("cx", 7)
        .attr("r", 7)
        .attr("fill", d => d.color);
    rows.append("text")
        .attr("x", 22)
        .attr("dy", "0.35em")
        .text(d => d.label);
    content.append("text")
        .attr("class", "legend-note")
        .attr("y", ROW_GAP * (RACE_GROUPS.length + 1))
        .attr("dy", "0.35em")
        .text(`1 dot = ${PEOPLE_PER_DOT} people`);

    // Card around the content, its top at the middle of the map, its left edge at CARD_LEFT
    const fitCard = () => {
        const box = content.node().getBBox();
        card.attr("x", box.x - 12)
            .attr("y", box.y - 12)
            .attr("width", box.width + 24)
            .attr("height", box.height + 24);
        legend.attr("transform", `translate(${CARD_LEFT - (box.x - 12)}, ${HEIGHT/2 - (box.y - 12)})`);
    };
    fitCard();
    document.fonts.ready.then(fitCard);

    return dotsDrawn;
}


// One record per Bay Area block group that has both a population and a PM2.5 value
// (row = the block group's whole ACS row, used by the race chart)
function raceBlockGroups(pmByGeoid, rowByGeoid) {
    const blockGroups = [];
    for (const [geoid, pm] of pmByGeoid) {
        const county = geoid.slice(2, 5);
        const row = rowByGeoid.get(geoid);
        const pop = row ? +row.B03002_001E : 0;
        if (geoid.startsWith("06") && BAY_COUNTIES.includes(county) && pop > 0) {
            blockGroups.push({ geoid, county, pop, pm, row });
        }
    }
    return blockGroups;
}

// Population-weighted average PM2.5 = sum(population x PM2.5) / sum(population)
function populationWeighted(blockGroups) {
    return d3.sum(blockGroups, d => d.pop * d.pm) / d3.sum(blockGroups, d => d.pop);
}

// Each county's population-weighted average PM2.5, highest first
function countyBarData(blockGroups, bay) {
    const nameByFips = new Map(bay.map(f => [f.properties.COUNTYFP, f.properties.NAME]));
    return d3.rollups(blockGroups, populationWeighted, d => d.county)
        .map(([fips, avg]) => ({ name: nameByFips.get(fips), avg }))
        .sort((a, b) => b.avg - a.avg);   // highest at the top
}

// The county chart on its white card, inside CARD (left, top, right, bottom, height). Returns the bars and the
// x scale (the story grows the bars from 0).
function drawCountyCard(chart, data, bayAverage, CARD, { gap = 0 } = {}) {
    // Inside the card: title and key at the top, county names on the left, bars to their right.
    // gap = extra space under the title and under the key
    const PAD = 16;
    const plot = {
        left: CARD.left + PAD + 130,         // room for the county names
        right: CARD.right - PAD - 20,
        top: CARD.top + 115 + 2 * gap,       // room for the title, the key and the average's label
        bottom: CARD.bottom - 40,            // room for the PM2.5 numbers (the card title gives the units)
    };

    const y = d3.scaleBand()
        .domain(data.map(d => d.name))
        .range([plot.top, plot.bottom])
        .padding(0.25);
    const x = d3.scaleLinear()
        .domain([0, d3.max(data, d => d.avg) * 1.05])
        .nice()
        .range([plot.left, plot.right]);

    chart.append("rect")
        .attr("class", "legend-card")
        .attr("rx", 6)
        .attr("x", CARD.left)
        .attr("y", CARD.top)
        .attr("width", CARD.right - CARD.left)
        .attr("height", CARD.height);

    chart.append("text")
        .attr("class", "legend-title")
        .attr("x", CARD.left + PAD)
        .attr("y", CARD.top + PAD)
        .attr("dy", "0.8em")
        .text("Population-weighted Average PM2.5 (µg/m³)");

    // Key: one coloured square per bar colour
    const key = chart.append("g")
        .attr("transform", `translate(${CARD.left + PAD}, ${CARD.top + PAD + 42 + gap})`);
    const keyItems = key.selectAll("g")
    .data([
        { label: "Below Bay Area avg.", color: BELOW_COLOR },
        { label: "Above Bay Area avg.", color: ABOVE_COLOR },
    ])
    .join("g");
    keyItems.append("rect")
        .attr("y", -7)
        .attr("width", 14)
        .attr("height", 14)
        .attr("fill", d => d.color);
    keyItems.append("text")
        .attr("x", 20)
        .attr("dy", "0.35em")
        .text(d => d.label);
    // Place the second item right after the first
    const firstWidth = keyItems.nodes()[0].getBBox().width;
    keyItems.attr("transform", (d, i) => `translate(${i * (firstWidth + 24)}, 0)`);

    // Bars
    const bars = chart.selectAll("rect.bar")
    .data(data)
    .join("rect")
        .attr("class", "bar")
        .attr("x", x(0))
        .attr("y", d => y(d.name))
        .attr("width", d => x(d.avg) - x(0))
        .attr("height", y.bandwidth())
        .attr("fill", d => d.avg > bayAverage ? ABOVE_COLOR : BELOW_COLOR);

    // Axes: county names on the left, PM2.5 along the bottom
    chart.append("g")
        .attr("transform", `translate(${plot.left}, 0)`)
        .call(d3.axisLeft(y).tickSize(4));
    chart.append("g")
        .attr("transform", `translate(0, ${plot.bottom})`)
        .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format(".2f")));

    // Bay Area average: a dashed line down the plot, labelled above it, ending at the line
    chart.append("line")
        .attr("class", "bay-average")
        .attr("x1", x(bayAverage))
        .attr("x2", x(bayAverage))
        .attr("y1", plot.top - 6)
        .attr("y2", plot.bottom);
    chart.append("text")
        .attr("x", x(bayAverage) + 4)
        .attr("y", plot.top - 12)
        .attr("text-anchor", "end")
        .text(`Bay Area avg. ${d3.format(".3f")(bayAverage)}`);
    return { bars, x };
}


// ---------- Race/ethnicity chart ----------
// Each group's population-weighted average PM2.5, as % above (+) or below (-) the Bay Area's: the groups
// from the dot map, plus everyone who isn't non-Latino White, highest first
function raceBarData(blockGroups, bayAverage) {
    const groups = [
        ...RACE_GROUPS.map(g => ({ label: g.label, people: row => d3.sum(g.columns, c => +row[c]) })),
        { label: "People of color", people: row => +row.B03002_001E - +row.B03002_003E },
    ];
    return groups.map(g => {
        const avg = d3.sum(blockGroups, d => g.people(d.row) * d.pm) / d3.sum(blockGroups, d => g.people(d.row));
        return { label: g.label, diff: (avg / bayAverage - 1) * 100 };
    }).sort((a, b) => b.diff - a.diff);   // highest at the top
}

// How much higher or lower each group's population-weighted PM2.5 is than the Bay Area average, in %, on its
// white card, inside CARD (left, top, right, bottom; RACE_CARD_WIDTH x RACE_CARD_HEIGHT), with the lasso's grey
// line under the title (lasso.js). Returns the bars, the x scale (the story grows the bars from 0) and
// update(bars, { caption, hint, reset }) for the lasso's selection (diffChartMover, income.js).
function drawRaceCard(chart, data, CARD) {
    const PAD = 16;
    const plot = {
        left: CARD.left + PAD + 170,    // room for the group names
        right: CARD.right - PAD - 10,
        top: CARD.top + DIFF_PLOT_TOP,  // room for the title and the lasso's line
        bottom: CARD.bottom - 70,       // room for the % numbers and the caption
    };

    const y = d3.scaleBand()
        .domain(data.map(d => d.label))
        .range([plot.top, plot.bottom])
        .padding(0.25);
    const x = d3.scaleLinear().range([plot.left, plot.right]);
    const setDomain = list => {
        const biggest = d3.max(list, d => Math.abs(d.diff)) || 1;
        x.domain([-biggest, biggest]).nice();     // 0 in the middle
        return null;
    };
    setDomain(data);
    // few ticks, so -20% and -10% don't touch; d3's minus sign
    const axis = () => d3.axisBottom(x).ticks(2).tickFormat(d => `${d3.format("~g")(d)}%`);
    const fill = d => diffValue(d) > 0 ? ABOVE_COLOR : BELOW_COLOR;

    chart.append("rect")
        .attr("class", "legend-card")
        .attr("rx", 6)
        .attr("x", CARD.left)
        .attr("y", CARD.top)
        .attr("width", RACE_CARD_WIDTH)
        .attr("height", RACE_CARD_HEIGHT);

    chart.append("text")
        .attr("class", "legend-title")
        .attr("x", CARD.left + PAD)
        .attr("y", CARD.top + PAD)
        .attr("dy", "0.8em")
        .text("PM2.5 exposure by Race/Ethnicity");
    const hint = chart.append("text")
        .attr("class", "lasso-hint")
        .attr("x", CARD.left + PAD)
        .attr("y", CARD.top + DIFF_HINT_Y)
        .text(LASSO_HINT);

    // Bars start at 0 and go right (above the average) or left (below it)
    const bars = chart.selectAll("rect.bar")
    .data(data)
    .join("rect")
        .attr("class", "bar")
        .attr("x", d => x(Math.min(0, diffValue(d))))
        .attr("y", d => y(d.label))
        .attr("width", d => Math.abs(x(diffValue(d)) - x(0)))
        .attr("height", y.bandwidth())
        .attr("fill", fill);

    // Group names on the left, % along the bottom, and a line at 0
    chart.append("g")
        .attr("transform", `translate(${plot.left}, 0)`)
        .call(d3.axisLeft(y).tickSize(4));
    const xAxis = chart.append("g")
        .attr("transform", `translate(0, ${plot.bottom})`)
        .call(axis());
    const zero = chart.append("line")
        .attr("class", "zero-line")
        .attr("x1", x(0))
        .attr("x2", x(0))
        .attr("y1", plot.top)
        .attr("y2", plot.bottom);
    const caption = chart.append("text")
        .attr("x", CARD.left + RACE_CARD_WIDTH / 2)
        .attr("y", plot.bottom + 50)
        .attr("text-anchor", "middle")
        .text(DIFF_CAPTION_BAY);
    return { bars, x, update: diffChartMover({ bars, x, setDomain, axis, xAxis, zero, caption, hint, fill }) };
}
