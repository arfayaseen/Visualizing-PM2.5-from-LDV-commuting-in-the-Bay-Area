// Scatterplot: one dot per Bay Area block group with an income estimate, at its median household
// income (x) and its PM2.5 from commuting (y). Dot size = residents (continuous: area grows with
// residents, up to 4,000), colour = the block group's dominant race/ethnicity, i.e. its largest group
// (the colours of the race dot map). The dashed line is the Bay Area average (population-weighted).
// The legend sits straight on the water blue. Its race/ethnicity rows are checkboxes in the group's
// colour: unticking one fades its block groups ("All groups" ticks or unticks them all). Hover a dot
// for its county, block group and how far its PM2.5 is above or below the Bay Area average, or the
// dashed line for the Bay Area average.
// The spread of PM2.5 exposure across the groups of each category, which used to be in an "i" card here, is now the
// stress test's Range Across Groups view (stressTests.js, Arfa 12-10).
// It uses stressReady (stressTests.js), incomeData (income.js), RACE_GROUPS (race.js) and chartHelpers.js.
// To remove it, delete <div id="scatter-view"> in index.html and this file's <script> line.

const SCATTER_HEADING = ["Median Household Income and PM2.5 Exposure, by Block Group"];
const SCATTER_TOP_CODE = 250000;     // the ACS lists incomes over $250,000 as "250,000+" (read as 250000)
const SCATTER_LEGEND_TITLE = "Dominant Race/Ethnicity in the Block Group";

Promise.all([stressReady, incomeData])
    .then(([{ blockGroups }, income]) => drawScatterView(document.querySelector("#scatter-view"), blockGroups, income));

function drawScatterView(section, blockGroups, income) {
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
    const legend = svg.append("g");
    const left = CARD_LEFT + PADDING;
    let top = (STRESS_HEIGHT - legendHeight) / 2 + 16;              // centred on the height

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
}
