// Scatterplot: one dot per Bay Area block group with an income estimate, at its median household
// income (x) and its PM2.5 from commuting (y). Dot size = residents (continuous: area grows with
// residents, up to 4,000), colour = the block group's dominant race/ethnicity, i.e. its largest group
// (the colours of the race dot map). The dashed line is the Bay Area average (population-weighted).
// The legend sits straight on the water blue. Its race/ethnicity rows are checkboxes in the group's
// colour: unticking one fades its block groups ("All groups" ticks or unticks them all). Hover a dot
// for its county, block group and how far its PM2.5 is above or below the Bay Area average, or the
// dashed line for the Bay Area average.
// Top right, level with the plot's card, why this view colours by race/ethnicity, in a small white card with an
// "i" symbol: only its title shows; hovering the card (or clicking it, which keeps it open until the next click, or Enter/Space when
// it has the keyboard focus) opens it over the legend, with the spread of PM2.5 exposure across the groups of each
// story chart (lowest to highest group, % from the Bay Area average), on one axis, and a line on why.
// It uses stressReady (stressTests.js), mapData (pm25map.js), incomeData, incomeQuintileBars and
// povertyStatusBars (income.js), RACE_GROUPS, raceRowByGeoid, raceBlockGroups, raceBarData and
// populationWeighted (race.js), educationByGeoid and educationBars (education.js) and chartHelpers.js.
// To remove it, delete <div id="scatter-view"> in index.html and this file's <script> line.

const SCATTER_HEADING = ["Median Household Income and PM2.5 Exposure, by Block Group"];
const SCATTER_TOP_CODE = 250000;     // the ACS lists incomes over $250,000 as "250,000+" (read as 250000)
const SCATTER_LEGEND_TITLE = "Dominant Race/Ethnicity in the Block Group";
const SCATTER_SPREAD_TITLE = "Race Shows the Highest Disparity";
const SCATTER_SPREAD_CAPTION = "% Difference from Bay Area avg.";
const SCATTER_SPREAD_WHY = "This is why we use color hue to visualize the block group's dominant race/ethnicity.";

Promise.all([stressReady, incomeData, mapData, raceRowByGeoid, educationByGeoid])
    .then(([{ blockGroups }, income, { pmByGeoid }, rowByGeoid, adultsByGeoid]) => {
        const spreads = scatterSpreads(pmByGeoid, income, rowByGeoid, adultsByGeoid);
        drawScatterView(document.querySelector("#scatter-view"), blockGroups, income, spreads);
    });

// Each story chart's spread: its lowest and highest group's PM2.5 exposure, % from the Bay Area average (the same
// numbers as the story's bars)
function scatterSpreads(pmByGeoid, income, rowByGeoid, adultsByGeoid) {
    const raceRows = raceBlockGroups(pmByGeoid, rowByGeoid);
    const range = bars => d3.extent(bars.filter(d => Number.isFinite(d.diff)), d => d.diff);
    return [
        { label: "Race/Ethnicity", range: range(raceBarData(raceRows, populationWeighted(raceRows))) },
        { label: "Income", range: range(incomeQuintileBars(pmByGeoid, income)) },
        { label: "Poverty", range: range(povertyStatusBars(pmByGeoid, income)) },
        { label: "Education", range: range(educationBars(pmByGeoid, adultsByGeoid, rowByGeoid)) },
    ];
}

function drawScatterView(section, blockGroups, income, spreads) {
    drawStressHeading(d3.select(section).select(".headings"), SCATTER_HEADING);
    const svg = d3.select(section).select(".stress-chart")
        .attr("viewBox", [0, 0, STRESS_WIDTH, STRESS_HEIGHT])
        .attr("preserveAspectRatio", "xMidYMid meet");
    svg.selectAll("*").remove();

    // One record per block group with an income estimate
    const bayAverage = d3.sum(blockGroups, d => d.pop * d.pm) / d3.sum(blockGroups, d => d.pop);
    const dots = blockGroups
        .filter(d => income.incomeByGeoid.has(d.geoid))
        .map(d => {
            const counts = RACE_GROUPS.map(g => d3.sum(g.columns, c => +d.row[c]));
            return { ...d, income: income.incomeByGeoid.get(d.geoid), largest: RACE_GROUPS[d3.maxIndex(counts)] };
        })
        .sort((a, b) => b.pop - a.pop);              // big dots first, so small ones stay visible on top

    // ---------- Layout ----------
    const CARD_LEFT = STRESS_WIDTH - SIDE_WIDTH - 10;
    const LEFT = 110, RIGHT = CARD_LEFT - 50, TOP = 40, BOTTOM = STRESS_HEIGHT - 80;
    const x = d3.scaleLinear().domain([0, SCATTER_TOP_CODE + 5000]).range([LEFT, RIGHT]);
    const yMax = d3.max(dots, d => d.pm);
    const y = d3.scaleLinear().domain([0, Math.ceil(yMax * 20) / 20]).range([BOTTOM, TOP]);
    const r = d3.scaleSqrt().domain([0, 4000]).range([0, 7]).clamp(true);   // the few bigger block groups get the biggest dot

    svg.append("rect").attr("class", "stress-card").attr("x", LEFT - 90).attr("y", TOP - 20)
        .attr("width", RIGHT - LEFT + 110).attr("height", BOTTOM - TOP + 95).attr("rx", 6);

    // Axes: grid lines, tick labels and titles
    const axis = svg.append("g");
    const yTicks = y.ticks(6);
    axis.selectAll("line.y").data(yTicks).join("line").attr("class", "stress-grid")
        .attr("x1", LEFT).attr("x2", RIGHT).attr("y1", y).attr("y2", y);
    axis.selectAll("text.y").data(yTicks).join("text").attr("class", "stress-tick")
        .attr("text-anchor", "end").attr("dominant-baseline", "central").attr("x", LEFT - 10).attr("y", y)
        .text(d => d.toFixed(2));
    const xTicks = d3.range(0, 250001, 50000);
    axis.selectAll("line.x").data(xTicks).join("line").attr("class", "stress-grid")
        .attr("x1", x).attr("x2", x).attr("y1", TOP).attr("y2", BOTTOM);
    axis.selectAll("text.x").data(xTicks).join("text").attr("class", "stress-tick")
        .attr("text-anchor", "middle").attr("x", x).attr("y", BOTTOM + 22)
        .text(d => d === 250000 ? "$250k+" : `$${d / 1000}k`);
    axis.append("text").attr("class", "stress-axis-title").attr("text-anchor", "middle")
        .attr("x", (LEFT + RIGHT) / 2).attr("y", BOTTOM + 52).text("Median household income of the block group");
    axis.append("text").attr("class", "stress-axis-title").attr("text-anchor", "middle")
        .attr("transform", `translate(${LEFT - 70}, ${(TOP + BOTTOM) / 2}) rotate(-90)`)
        .text("PM2.5 from commuting (µg/m³)");

    // The dots
    const dotLayer = svg.append("g");
    const circles = dotLayer.selectAll("circle").data(dots).join("circle")
        .attr("class", "scatter-dot")
        .attr("cx", d => x(d.income))
        .attr("cy", d => y(d.pm))
        .attr("r", d => Math.max(1.2, r(d.pop)))
        .attr("fill", d => d.largest.color);

    // The Bay Area average, dashed, labelled at the left under the line (its value is in the hover)
    const bayLine = svg.append("line").attr("class", "targeting-before")
        .attr("x1", LEFT).attr("x2", RIGHT).attr("y1", y(bayAverage)).attr("y2", y(bayAverage));
    svg.append("text").attr("class", "scatter-bay-label scatter-halo").attr("x", LEFT + 8).attr("y", y(bayAverage) + 20)
        .text("Bay Area Average");

    // Hover: the nearest dot (Delaunay), outlined, and its county, block group and difference from the Bay Area
    // average in the tooltip. Within LINE_HOVER of the
    // dashed line (and not right on a dot), the line thickens and the tooltip gives the Bay Area average.
    const LINE_HOVER = 5;
    let shown = dots;
    const ring = svg.append("circle").attr("class", "scatter-ring").style("display", "none");
    let delaunay = d3.Delaunay.from(shown, d => x(d.income), d => y(d.pm));
    svg.append("rect").attr("class", "targeting-hit")
        .attr("x", LEFT).attr("y", TOP).attr("width", RIGHT - LEFT).attr("height", BOTTOM - TOP)
        .on("mousemove", event => {
            const [mx, my] = d3.pointer(event);
            const d = shown[delaunay.find(mx, my)];
            const distance = d ? Math.hypot(x(d.income) - mx, y(d.pm) - my) : Infinity;
            const onLine = Math.abs(my - y(bayAverage)) <= LINE_HOVER && distance > Math.max(1.2, r(d ? d.pop : 0));
            bayLine.classed("hovered", onLine);
            if (onLine) {
                ring.style("display", "none");
                chartTooltip.show(event, [
                    "Bay Area Average",
                    `PM2.5 from commuting: ${bayAverage.toFixed(3)} µg/m³ (all residents, population-weighted)`,
                ]);
                return;
            }
            if (distance > 25) { ring.style("display", "none"); chartTooltip.hide(); return; }
            ring.style("display", null).attr("cx", x(d.income)).attr("cy", y(d.pm)).attr("r", Math.max(1.2, r(d.pop)) + 3);
            // the county and block group, and how far above or below the Bay Area average its PM2.5 is
            const diff = Math.round((d.pm / bayAverage - 1) * 100);
            chartTooltip.show(event, [
                `${COUNTY_NAMES[d.geoid.slice(2, 5)]} County, Block Group ${d.geoid}`,
                diff === 0 ? "At the Bay Area Average" : `${Math.abs(diff)}% ${diff > 0 ? "Above" : "Below"} Bay Area Average`,
            ]);
        })
        .on("mouseleave", () => { ring.style("display", "none"); bayLine.classed("hovered", false); chartTooltip.hide(); });

    // ---------- The legend, straight on the water blue: race/ethnicity checkboxes, dot sizes, the dashed line ----------
    const PADDING = 16, ROW = 30, KEY_ROW = 28, CHECK = 20;
    const width = SIDE_WIDTH - 2 * PADDING;
    const legendHeight = 34 + (RACE_GROUPS.length + 1) * ROW + 34 + 34 + 3 * KEY_ROW + 10;
    const SPREAD_ROW = 26, SPREAD_LABEL = 112;
    const INFO_HEIGHT = 40, INFO_GAP = 28;                         // the closed "i" card, and the space under it
    const legend = svg.append("g");
    const left = CARD_LEFT + PADDING;
    const infoTop = TOP - 20;                                      // the "i" card's top = the plot card's top
    // the legend where it was with the closed card above it, the two centred together on the height
    let top = (STRESS_HEIGHT - INFO_HEIGHT - INFO_GAP - legendHeight) / 2 + INFO_HEIGHT + INFO_GAP + 16;

    legend.append("text").attr("class", "card-section-title").attr("x", left).attr("y", top).text(SCATTER_LEGEND_TITLE);
    top += 34;

    // A checkbox row per group: a box in the group's colour (filled, with a white tick, when ticked) and
    // its name; the whole row is clickable. Then a faint line and "All groups".
    const ticked = new Set(RACE_GROUPS);
    const checks = legend.append("g");
    const showTicked = () => {
        circles.classed("faded", c => !ticked.has(c.largest));
        shown = dots.filter(c => ticked.has(c.largest));
        delaunay = d3.Delaunay.from(shown, c => x(c.income), c => y(c.pm));
        drawChecks();
    };
    const checkbox = (y0, label, color, on, onClick) => {
        const g = checks.append("g").attr("class", "scatter-check").attr("transform", `translate(${left}, ${y0})`)
            .on("click", onClick);
        g.append("rect").attr("class", "scatter-check-hit").attr("y", -ROW / 2).attr("width", width).attr("height", ROW);
        g.append("rect").attr("class", "scatter-check-box").attr("y", -CHECK / 2).attr("width", CHECK).attr("height", CHECK)
            .attr("rx", 3).attr("stroke", color).attr("fill", on ? color : "#fff");
        if (on) g.append("path").attr("class", "scatter-check-tick").attr("transform", `translate(0, ${-CHECK / 2})`)
            .attr("d", "M4.5,10.5 L8.5,14.5 L15.5,6");
        g.append("text").attr("x", CHECK + 12).attr("dominant-baseline", "central").text(label);
    };
    const groupsTop = top;
    const drawChecks = () => {
        checks.selectAll("*").remove();
        RACE_GROUPS.forEach((group, i) => checkbox(groupsTop + i * ROW, group.label, group.color, ticked.has(group), () => {
            if (ticked.has(group)) ticked.delete(group); else ticked.add(group);
            showTicked();
        }));
        const lineY = groupsTop + RACE_GROUPS.length * ROW - ROW / 2 + 4;
        checks.append("line").attr("class", "scatter-check-divider").attr("x1", left).attr("x2", left + width)
            .attr("y1", lineY).attr("y2", lineY);
        const all = ticked.size === RACE_GROUPS.length;
        checkbox(lineY + ROW / 2 + 4, "All groups", "#555", all, () => {
            if (all) ticked.clear(); else RACE_GROUPS.forEach(g => ticked.add(g));
            showTicked();
        });
    };
    drawChecks();
    top += (RACE_GROUPS.length + 1) * ROW + 8 + 34;

    // Dot sizes (a few examples of the continuous scale) and the dashed line
    legend.append("text").attr("class", "card-section-title").attr("x", left).attr("y", top).text("Dot size = residents");
    top += 34;
    [500, 1500, 3000].forEach((n, i) => {
        const g = legend.append("g").attr("transform", `translate(${left}, ${top + i * KEY_ROW})`);
        g.append("circle").attr("class", "scatter-dot").attr("cx", CHECK / 2).attr("r", r(n)).attr("fill", "#777");
        g.append("text").attr("x", CHECK + 12).attr("dominant-baseline", "central").text(d3.format(",")(n));
    });
    top += 3 * KEY_ROW + 10;
    const dashKey = legend.append("g").attr("transform", `translate(${left}, ${top})`);
    dashKey.append("line").attr("class", "targeting-before").attr("x2", 28);
    dashKey.append("text").attr("x", 40).attr("dominant-baseline", "central").text("Bay Area Average");

    // ---------- Above the legend (drawn after it, so it opens on top of it): the "i" card ----------
    const info = svg.append("g").attr("class", "scatter-info")
        .attr("tabindex", 0).attr("role", "button").attr("aria-expanded", "false")
        .attr("aria-label", `${SCATTER_SPREAD_TITLE}: the spread of PM2.5 exposure across the groups of each chart`);
    const infoCard = info.append("rect").attr("class", "stress-card scatter-info-card")
        .attr("x", left - 10).attr("y", infoTop).attr("width", width + 20).attr("height", INFO_HEIGHT).attr("rx", 6);
    const titleY = infoTop + INFO_HEIGHT / 2;
    const icon = info.append("g").attr("class", "scatter-info-icon").attr("transform", `translate(${left + 10}, ${titleY})`);
    icon.append("circle").attr("r", 10);
    icon.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central").text("i");
    info.append("text").attr("class", "scatter-spread-title").attr("x", left + 30).attr("y", titleY)
        .attr("dominant-baseline", "central").text(SCATTER_SPREAD_TITLE);

    // Inside the open card: a bar from each chart's lowest group to its highest, on one axis, with a line at 0;
    // race/ethnicity's in maroon; the caption under them, then the line on why, as wide as the card allows
    // (measured before the card is closed: hidden text has no width)
    const spread = info.append("g");
    const rowsTop = infoTop + INFO_HEIGHT;
    const sx = d3.scaleLinear()
        .domain(d3.extent([0, ...spreads.flatMap(d => d.range)])).nice()
        .range([left + SPREAD_LABEL + 46, left + width - 38]);           // room for the numbers at the bars' ends
    const percent = v => `${d3.format("+.0f")(v)}%`;                    // d3's minus sign
    spread.append("line").attr("class", "scatter-spread-zero")
        .attr("x1", sx(0)).attr("x2", sx(0)).attr("y1", rowsTop).attr("y2", rowsTop + spreads.length * SPREAD_ROW);
    const rows = spread.selectAll("g.scatter-spread-row").data(spreads).join("g")
        .attr("class", (d, i) => `scatter-spread-row${i === 0 ? " highlight" : ""}`)
        .attr("transform", (d, i) => `translate(0, ${rowsTop + (i + 0.5) * SPREAD_ROW})`);
    rows.append("text").attr("x", left).attr("dominant-baseline", "central").text(d => d.label);
    rows.append("rect").attr("class", "scatter-spread-bar")
        .attr("x", d => sx(d.range[0])).attr("y", -5).attr("width", d => sx(d.range[1]) - sx(d.range[0])).attr("height", 10)
        .attr("rx", 5);
    rows.append("text").attr("class", "scatter-spread-value").attr("x", d => sx(d.range[0]) - 6)
        .attr("text-anchor", "end").attr("dominant-baseline", "central").text(d => percent(d.range[0]));
    rows.append("text").attr("class", "scatter-spread-value").attr("x", d => sx(d.range[1]) + 6)
        .attr("dominant-baseline", "central").text(d => percent(d.range[1]));
    spread.append("text").attr("class", "scatter-spread-caption").attr("x", left)
        .attr("y", rowsTop + spreads.length * SPREAD_ROW + 22).text(SCATTER_SPREAD_CAPTION);
    const why = spread.append("text").attr("class", "scatter-spread-why");
    let whyLine = why.append("tspan");
    for (const word of SCATTER_SPREAD_WHY.split(" ")) {
        const before = whyLine.text();
        whyLine.text(before ? `${before} ${word}` : word);
        if (before && whyLine.node().getComputedTextLength() > width) {
            whyLine.text(before);
            whyLine = why.append("tspan").text(word);
        }
    }
    const WHY_LINE = 20, whyTop = rowsTop + spreads.length * SPREAD_ROW + 48;
    const whyLines = why.selectAll("tspan").attr("x", left).attr("y", (d, i) => whyTop + i * WHY_LINE);
    spread.style("display", "none");
    const openHeight = whyTop + (whyLines.size() - 1) * WHY_LINE + 16 - infoTop;

    // Open while the mouse is over it, or after a click until the next click (a click that closes it keeps it
    // closed until the mouse comes back)
    let hovering = false, pinned = false;
    const showInfo = () => {
        const open = hovering || pinned;
        spread.style("display", open ? null : "none");
        infoCard.attr("height", open ? openHeight : INFO_HEIGHT);
        info.classed("open", open).attr("aria-expanded", open);
    };
    const toggle = () => { pinned = !pinned; if (!pinned) hovering = false; showInfo(); };
    info.on("mouseenter", () => { hovering = true; showInfo(); })
        .on("mouseleave", () => { hovering = false; showInfo(); })
        .on("click", toggle)
        .on("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); } });
}
