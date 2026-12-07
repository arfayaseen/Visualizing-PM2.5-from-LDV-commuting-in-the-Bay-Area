// Income and poverty: the data (incomeData, shared with the other visuals), the story's income and poverty maps
// (story.js calls drawIncomeStoryMap and drawPovertyStoryMap) and their charts (incomeQuintileBars,
// povertyStatusBars, drawn with drawDiffChart, which the education chart uses too).
// Uses WIDTH, HEIGHT, LEGEND_SPACE, BAY_COUNTIES, NO_DATA, drawBarLegend and raceRows (the residents of each
// block group) from pm25map.js, and drawDots, BELOW_COLOR and ABOVE_COLOR from race.js.

const INCOME_FILE = "Dataset/Demographics/ACSDT5Y2022.B19013_2026-10-28T211753/ACSDT5Y2022.B19013-Data.csv";
// Poverty: ACS table B17021 from IPUMS NHGIS, cut down to the 9 Bay Area counties
// (the full file covers the whole US and is too big for the browser and for GitHub)
const POVERTY_FILE = "Dataset/Demographics/nhgis0001_csv/nhgis0001_ds262_20225_blck_grp_bay.csv";

// Map colours, lowest to highest income (the palest shade of the scheme is dropped)
const INCOME_COLORS = d3.schemeRdPu[6].slice(1);

// Poverty dots: one dot = POVERTY_PEOPLE_PER_DOT people of one group
const POVERTY_PEOPLE_PER_DOT = 200;
const POVERTY_DOT_RADIUS = 2.0;
// The two poverty groups, for the dot map, its legend and the poverty chart, in the teal and
// muted red of the race chart's bars. p = a block group's poverty counts (see incomeData).
// The dot map draws them in this order, so the people below the poverty line are on top.
const POVERTY_GROUPS = [
    { label: "At or above poverty line", bar: "Not in poverty", color: BELOW_COLOR, people: p => p.total - p.below },
    { label: "Below poverty line",       bar: "In poverty",     color: ABOVE_COLOR, people: p => p.below },
];

// y of the top of the legend card on the story maps (900 = bottom of the map), and the height of each
// box of the income legend's colour bar
const INCOME_LEGEND_TOP = 560;
const INCOME_BOX_HEIGHT = 40;

// ACS B19013 values are text: "123456", "250,000+" (top-coded) or "-" (no estimate)
const parseIncome = text => {
    const value = +String(text).replace(/[,+]/g, "");
    return text === "-" || isNaN(value) ? undefined : value;
};

// Population quintiles, as in the notebook: `list` (one {value, pop} per block group) is sorted
// from lowest to highest value and cut where the running population passes 20%, 40%, 60% and 80%,
// so each quintile holds about a fifth of the residents (not a fifth of the block groups).
// Returns a scale: quintile(value) gives 0 (Q1) to 4 (Q5).
function populationQuintiles(list) {
    const ranked = list.filter(d => d.pop > 0).sort((a, b) => a.value - b.value);
    // Each block group's quintile, from the share of residents up to its middle
    const totalPop = d3.sum(ranked, d => d.pop);
    let running = 0;
    for (const d of ranked) {
        d.q = Math.min(4, Math.floor((running + d.pop / 2) / totalPop * 5));
        running += d.pop;
    }
    // Cut points = the lowest value in quintiles 2 to 5
    const cuts = [1, 2, 3, 4].map(q => d3.min(ranked.filter(d => d.q === q), d => d.value));
    return d3.scaleThreshold()
        .domain(cuts)
        .range([0, 1, 2, 3, 4]);
}

// The income and poverty files are read once and shared by the maps and the charts (and the other visuals);
// the residents come from the race file (raceRows, read in pm25map.js).
const incomeData = Promise.all([d3.csv(INCOME_FILE), raceRows, d3.csv(POVERTY_FILE)]).then(([incomeRows, popRows, povertyRows]) => {
    const isBayGeoid = geoid => geoid.startsWith("06") && BAY_COUNTIES.includes(geoid.slice(2, 5));
    const incomeByGeoid = new Map();
    for (const r of incomeRows) {
        const geoid = r.GEO_ID.slice(-12);
        const income = parseIncome(r.B19013_001E);
        if (r.GEO_ID.includes("US") && isBayGeoid(geoid) && income !== undefined) incomeByGeoid.set(geoid, income);
    }
    const popByGeoid = new Map(
        popRows.filter(r => r.GEO_ID.includes("US")).map(r => [r.GEO_ID.slice(-12), +r.B03002_001E])
    );
    const quintile = populationQuintiles(
        [...incomeByGeoid].map(([geoid, income]) => ({ value: income, pop: popByGeoid.get(geoid) || 0 }))
    );

    // Poverty, per block group, counted per person: total = residents whose poverty status is determined
    // (AQP3E001; people in institutions, college dorms and military barracks are not counted), below = those
    // below the poverty line (AQP3E002).
    const povertyByGeoid = new Map(
        povertyRows.map(r => [r.GEO_ID.slice(-12), { total: +r.AQP3E001, below: +r.AQP3E002 }])
    );
    return { incomeByGeoid, popByGeoid, quintile, povertyByGeoid };
});

// Labels like "Q1 (lowest)", one per quintile
const QUINTILE_NAMES = ["Q1 (lowest)", "Q2", "Q3", "Q4", "Q5 (highest)"];
const dollars = v => v >= 250000 ? "$250k+" : `$${Math.round(v / 1000)}k`;


// Legend card for a dot map: a title, one row per group (a dot and its label) and a note; its top-left corner
// at (left, top) in the map's units. rows = [{ label, color }]. Used by the poverty and education maps.
function drawDotLegend(layer, titleText, items, note, left, top) {
    const ROW_GAP = 30;
    const legend = layer.append("g").attr("class", "legend");
    const card = legend.append("rect").attr("class", "legend-card").attr("rx", 6);
    const content = legend.append("g");
    content.append("text")
        .attr("class", "legend-title")
        .text(titleText);
    const rows = content.selectAll("g.key")
    .data(items)
    .join("g")
        .attr("class", "key dot-key")
        .attr("transform", (d, i) => `translate(0, ${ROW_GAP * (i + 1)})`);
    rows.append("circle")
        .attr("cx", 9)
        .attr("r", 7)
        .attr("fill", d => d.color);
    rows.append("text")
        .attr("x", 26)
        .attr("dy", "0.35em")
        .text(d => d.label);
    content.append("text")
        .attr("y", ROW_GAP * (items.length + 1))
        .attr("dy", "0.35em")
        .text(note);

    // Card around the content
    const fitCard = () => {
        const box = content.node().getBBox();
        card.attr("x", box.x - 12)
            .attr("y", box.y - 12)
            .attr("width", box.width + 24)
            .attr("height", box.height + 24);
        legend.attr("transform", `translate(${left - (box.x - 12)}, ${top - (box.y - 12)})`);
    };
    fitCard();
    document.fonts.ready.then(fitCard);
}


// ---------- The story's income and poverty maps (story.js) ----------
// The projection of the story's four maps on the left (the race map in race.js too): the PM2.5 map's, with the
// legend space on the left. The lasso (lasso.js) uses it to find the block groups inside a loop.
function storyProjection(bay) {
    return d3.geoConicConformal()
        .parallels([37, 39])
        .rotate([122, 0])
        .fitExtent([[LEGEND_SPACE, 20], [WIDTH - 20, HEIGHT - 20]], { type: "FeatureCollection", features: bay })
        .clipExtent([[-2000, -10], [WIDTH + 10, HEIGHT + 10]]);   // drop shapes far off screen
}

// Sets up a story map: the projection and trimming of the race dot map (race.js). Returns its path and the left
// edge of its legend card.
function storyMapBase(svg, bay) {
    const projection = storyProjection(bay);
    const CARD_LEFT = 175;
    svg.attr("viewBox", [CARD_LEFT - 8, 0, WIDTH - (CARD_LEFT - 8), HEIGHT]);
    return { projection, path: d3.geoPath(projection), CARD_LEFT };
}

// Median income: the block groups coloured by income quintile and the roads, the grey neighbours, the county
// outlines (with a white halo) and the income legend
function drawIncomeStoryMap(svg, bayBlockGroups, bay, neighbors, data) {
    const { path, CARD_LEFT } = storyMapBase(svg, bay);
    const fillLayer = svg.append("g");
    const blockGroupPaths = fillLayer.append("g")
        .selectAll("path")
        .data(bayBlockGroups)
        .join("path")
            .attr("class", "block-group")
            .attr("d", path)
            .attr("fill", NO_DATA)
            .attr("stroke", NO_DATA);
    // roads, as on the PM2.5 map
    const roadLayer = fillLayer.append("g").attr("class", "road-layer");
    const { primary, secondary } = data;
    roadLayer.selectAll("path.secondary-outline").data(secondary).join("path").attr("class", "road secondary-outline").attr("d", path);
    roadLayer.selectAll("path.secondary").data(secondary).join("path").attr("class", "road secondary").attr("d", path);
    roadLayer.selectAll("path.primary-outline").data(primary).join("path").attr("class", "road primary-outline").attr("d", path);
    roadLayer.selectAll("path.primary").data(primary).join("path").attr("class", "road primary").attr("d", path);

    svg.append("g").selectAll("path").data(neighbors).join("path").attr("class", "neighbor").attr("d", path);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "county-halo").attr("d", path);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "county-border").attr("d", path);

    return incomeData.then(({ incomeByGeoid, quintile }) => {
        const fill = d => {
            const income = incomeByGeoid.get(d.properties.GEOID);
            return income === undefined ? NO_DATA : INCOME_COLORS[quintile(income)];
        };
        blockGroupPaths.attr("fill", fill).attr("stroke", fill);
        const [low, high] = d3.extent(incomeByGeoid.values());
        drawBarLegend(svg.append("g"), {
            title: ["Median Household Income"], colors: INCOME_COLORS,
            labels: [low, ...quintile.domain(), high].map(dollars), boxHeight: INCOME_BOX_HEIGHT, noData: NO_DATA,
        }).attr("transform", `translate(${CARD_LEFT}, ${INCOME_LEGEND_TOP})`);
    });
}

// Poverty status: plain land and the dots (in mixed batches, which the story brings in a few at a time), the grey
// neighbours, the county outlines and the poverty legend
function drawPovertyStoryMap(svg, bayBlockGroups, bay, neighbors) {
    const { projection, path, CARD_LEFT } = storyMapBase(svg, bay);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "dot-land").attr("d", path);
    const dotLayer = svg.append("g");
    svg.append("g").selectAll("path").data(neighbors).join("path").attr("class", "neighbor").attr("d", path);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "county-border").attr("d", path);
    drawDotLegend(svg.append("g"), "Poverty Status", [...POVERTY_GROUPS].reverse(),    // below the poverty line first
        `1 dot = ${POVERTY_PEOPLE_PER_DOT} people`, CARD_LEFT, INCOME_LEGEND_TOP);
    return incomeData.then(({ povertyByGeoid }) => drawDots(dotLayer, bayBlockGroups, projection, POVERTY_GROUPS,
        geoid => {
            const p = povertyByGeoid.get(geoid);
            return p && POVERTY_GROUPS.map(g => g.people(p));
        },
        { className: "poverty-dots", peoplePerDot: POVERTY_PEOPLE_PER_DOT, radius: POVERTY_DOT_RADIUS }));
}


// ---------- Charts: PM2.5 exposure by income quintile and by poverty status (story.js) ----------
// The bars. files = incomeData.
// Population-weighted average = sum(population x PM2.5) / sum(population). The Bay Area average uses every Bay Area
// block group with people and a PM2.5 value, the same number as in the race chart. Each bar = a group's average as
// % above (+) or below (-) the Bay Area average.
// keep (a Set of GEOIDs, for the lasso, lasso.js) = only these block groups; against = the block groups whose
// average the bars are compared with (null = the whole Bay Area).
function exposureDiff(pmByGeoid, { incomeByGeoid, popByGeoid, povertyByGeoid }, keep = null, against = keep) {
    const all = [];
    for (const [geoid, pm] of pmByGeoid) {
        const pop = popByGeoid.get(geoid);
        if (geoid.startsWith("06") && BAY_COUNTIES.includes(geoid.slice(2, 5)) && pop > 0) {
            all.push({ geoid, pop, pm, income: incomeByGeoid.get(geoid), poverty: povertyByGeoid.get(geoid) });
        }
    }
    const only = set => set ? all.filter(d => set.has(d.geoid)) : all;
    const weightedAverage = list => d3.sum(list, d => d.pop * d.pm) / d3.sum(list, d => d.pop);
    const average = weightedAverage(only(against));
    return { blockGroups: only(keep), diff: list => (weightedAverage(list) / average - 1) * 100 };
}

// Income quintiles, Q5 at the top and Q1 at the bottom (like the legend), in the colours of the income map
// (block groups with no income estimate are left out)
function incomeQuintileBars(pmByGeoid, files, keep, against) {
    const { blockGroups, diff } = exposureDiff(pmByGeoid, files, keep, against);
    const withIncome = blockGroups.filter(d => d.income !== undefined);
    return QUINTILE_NAMES.map((label, i) => ({
        label,
        diff: diff(withIncome.filter(d => files.quintile(d.income) === i)),
        color: INCOME_COLORS[i],
    })).reverse();
}

// Poverty status, "In poverty" at the top, in the colours of the dot map: each group's average is weighted by
// its number of people in each block group
function povertyStatusBars(pmByGeoid, files, keep, against) {
    const { blockGroups, diff } = exposureDiff(pmByGeoid, files, keep, against);
    return [...POVERTY_GROUPS].reverse().map(g => ({
        label: g.bar,
        diff: diff(blockGroups.map(d => ({ pm: d.pm, pop: d.poverty ? g.people(d.poverty) : 0 }))),
        color: g.color,
    }));
}

// One card with a bar per group, going right (above the Bay Area average) or left (below it).
// card = { left, bottom, width, height }; bars = [{ label, diff, color }], top to bottom;
// barClass = the class of the bars ("income-bar" adds a thin outline, see style.css);
// labelRoom = room for the group names on the left;
// tickStep = a tick every tickStep %, with the axis just covering the bars (e.g. -2.5% to 7.5%).
//            Without it, the axis is the same on both sides of 0, with about 3 ticks.
// Under the title, a grey line for the lasso (lasso.js): what to do, or how many block groups are selected.
// Returns the bars, the x scale (the story grows the bars from 0, story.js) and update(bars, { caption, hint }),
// which moves the chart to new values (the lasso's selection).
function drawDiffChart(parent, card, title, bars, { barClass, labelRoom, tickStep }) {
    const top = card.bottom - card.height;
    const PAD = 14;
    const plot = {
        left: card.left + PAD + labelRoom,
        right: card.left + card.width - PAD - (tickStep ? 22 : 10),   // more room for a last label like "7.5%"
        top: top + DIFF_PLOT_TOP,         // room for the title and the lasso line
        bottom: card.bottom - 70,         // room for the % numbers and the caption
    };

    const y = d3.scaleBand()
        .domain(bars.map(d => d.label))
        .range([plot.top, plot.bottom])
        .padding(0.25);
    const x = d3.scaleLinear().range([plot.left, plot.right]);
    // From the lowest bar (or 0) to the highest, out to the next multiple of tickStep, or the same on both sides
    // of 0 (with about 3 ticks). Returns the tick values (null = d3 picks them).
    const setDomain = list => {
        if (tickStep) {
            const low = Math.floor(Math.min(0, d3.min(list, d => d.diff)) / tickStep) * tickStep;
            const high = Math.ceil(Math.max(0, d3.max(list, d => d.diff)) / tickStep) * tickStep;
            x.domain([low, high]);
            const ticks = d3.range(low, high + tickStep / 2, tickStep);
            if (ticks.length <= 6) return ticks;
            x.nice(4);                    // a selected area can go far past the Bay Area's range: fewer ticks
            return x.ticks(4);
        }
        const biggest = d3.max(list, d => Math.abs(d.diff)) || 1;
        x.domain([-biggest, biggest]).nice();     // 0 in the middle
        return null;
    };
    const ticks = setDomain(bars);
    const axis = tickValues => d3.axisBottom(x).ticks(3).tickValues(tickValues).tickFormat(d => `${d3.format("~g")(d)}%`);   // d3's minus sign

    const chart = parent.append("g").attr("class", "legend county-chart");

    chart.append("rect")
        .attr("class", "legend-card")
        .attr("rx", 6)
        .attr("x", card.left)
        .attr("y", top)
        .attr("width", card.width)
        .attr("height", card.height);

    chart.append("text")
        .attr("class", "legend-title")
        .attr("x", card.left + PAD)
        .attr("y", top + PAD)
        .attr("dy", "0.8em")
        .text(title);
    const hint = chart.append("text")
        .attr("class", "lasso-hint")
        .attr("x", card.left + PAD)
        .attr("y", top + DIFF_HINT_Y)
        .text(LASSO_HINT);

    // Bars start at 0 and go right (above the average) or left (below it)
    const barRects = chart.selectAll("rect.bar")
    .data(bars)
    .join("rect")
        .attr("x", d => x(Math.min(0, diffValue(d))))
        .attr("y", d => y(d.label))
        .attr("width", d => Math.abs(x(diffValue(d)) - x(0)))
        .attr("height", y.bandwidth())
        .attr("class", barClass)
        .attr("fill", d => d.color);

    // Group names on the left, % along the bottom, and a line at 0
    chart.append("g")
        .attr("transform", `translate(${plot.left}, 0)`)
        .call(d3.axisLeft(y).tickSize(4));
    const xAxis = chart.append("g")
        .attr("transform", `translate(0, ${plot.bottom})`)
        .call(axis(ticks));
    const zero = chart.append("line")
        .attr("class", "zero-line")
        .attr("x1", x(0))
        .attr("x2", x(0))
        .attr("y1", plot.top)
        .attr("y2", plot.bottom);
    const caption = chart.append("text")
        .attr("x", card.left + card.width / 2)
        .attr("y", plot.bottom + 50)
        .attr("text-anchor", "middle")
        .text(DIFF_CAPTION_BAY);
    return { bars: barRects, x, update: diffChartMover({ bars: barRects, x, setDomain, axis, xAxis, zero, caption, hint }) };
}

// The % difference charts (drawDiffChart here, drawRaceCard in race.js): where the plot starts under the card's
// top (room for the title and, under it, the lasso's grey line at DIFF_HINT_Y), the caption under the axis (the
// lasso's selection changes it), and how long the chart takes to move to a selection's values
const DIFF_PLOT_TOP = 72;
const DIFF_HINT_Y = 56;
const DIFF_CAPTION_BAY = "% Difference from Bay Area avg.";
const DIFF_MOVE_MS = 600;

// A bar's value as drawn: a group with nobody in a selected area has no value (NaN) and no bar
const diffValue = d => Number.isFinite(d.diff) ? d.diff : 0;

// Makes a chart's update(newBars, { caption, hint, reset, animate }): the bars keep their rows (matched by label)
// and move to the new values, with the x axis (setDomain(list) sets x's domain and returns the tick values for
// axis(ticks)), the line at 0, and the caption and the lasso's line changed. reset, if given, is what a click on
// "Reset" after the lasso's line does. fill(d), if given, colours each bar by its new value (the race chart: above
// or below the average).
function diffChartMover({ bars, x, setDomain, axis, xAxis, zero, caption, hint, fill }) {
    return (newBars, { caption: words, hint: hintWords, reset, animate = true } = {}) => {
        const byLabel = new Map(newBars.map(d => [d.label, d.diff]));
        bars.data(bars.data().map(d => ({ ...d, diff: byLabel.get(d.label) })));
        const ticks = setDomain(bars.data().filter(d => Number.isFinite(d.diff)));
        const move = sel => animate ? sel.interrupt().transition().duration(DIFF_MOVE_MS).ease(d3.easeCubicInOut) : sel.interrupt();
        const moved = move(bars)
            .attr("x", d => x(Math.min(0, diffValue(d))))
            .attr("width", d => Math.abs(x(diffValue(d)) - x(0)));
        if (fill) moved.attr("fill", fill);
        move(xAxis).call(axis(ticks));
        move(zero).attr("x1", x(0)).attr("x2", x(0));
        if (words) caption.text(words);
        if (hintWords) {
            hint.text(hintWords);
            if (reset) hint.append("tspan").attr("class", "lasso-reset").attr("dx", "0.4em").text("Reset").on("click", reset);
        }
    };
}
