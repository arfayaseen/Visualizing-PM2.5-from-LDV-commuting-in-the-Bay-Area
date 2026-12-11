// Range visual (right after the stress test on index.html): how far apart each category's groups are, before
// and after some of the commute emissions are removed.
//
// One full-screen section (<div class="maps" id="stress-range-view"> in index.html) with the same layout, data
// and choices as the stress test (stressTests.js draws the frame, the legend and the sliders: drawStressView,
// drawStressFrame, drawStressSide), but choices of its own, so it can be set apart from the stress test.
// Each panel has two rows: the category's range across its groups (from the lowest group's gap from the Bay
// Area average to the highest's) before the reduction (hollow bar) and after it (filled bar: teal when the
// range shortens, orange-red when it widens), with the two ends' values beside each bar. The range's width is
// in the bars' tooltips ("a range of 32.2 points").
//
// Uses stressReady and the drawing functions and constants of stressTests.js (so load it after stressTests.js).
// To remove this visual, delete <div id="stress-range-view"> in index.html, this file and its <script> line,
// and the "range section" styles in style.css.

const RANGES_HEADING = "Changes in Range of PM2.5 Exposure when Emissions are Selectively Lowered";
const RANGES_WORDS = {
    before: "Before",                                  // the rows' names
    after: "After",
    legend: "Previously",                              // the legend's words for the hollow bar (as in the stress test)
    shortens: "Range Shortens",                        // ... and for the two colours of the filled bar
    widens: "Range Widens",
    unit: "points",                                    // the range's width in the tooltips: "a range of 32.2 points"
    noChange: "No change",                             // in the After row when the range stays the same
    nothingLeft: "No PM2.5 from commuting left",       // ... and when every block group's emissions are removed
};
// Rows that are not groups of their own (people of colour = every group but White)
const RANGES_LEAVE_OUT = ["People of color"];
// From Before to After (no more than from the category's name to Before), and from one panel's tick labels to
// the next panel; the panels sit together in the middle of the room the stress test's panels take up
const RANGES_BAND = 28;
const RANGES_PANEL_GAP = 60;
// How much lower the title and the Bay Area change sit than in the stress test (TITLE_Y, BAY_Y in stressTests.js),
// closer to the panels, which start lower here
const RANGES_TITLE_DROP = 20;

// The legend: the bars, 1.5 times the length of the stress test's keys (from -3 to 27, 14 high)
const rangesBarKey = (className, color) => item => item.append("rect")
    .attr("class", className)
    .attr("x", -3).attr("y", -7)
    .attr("width", 30).attr("height", 14)
    .attr("rx", 7)
    .attr("fill", color || null);
const RANGES_LEGEND_KEYS = [
    { label: RANGES_WORDS.legend, right: 27, draw: rangesBarKey("stress-range-before") },
    { label: RANGES_WORDS.shortens, right: 27, draw: rangesBarKey("stress-range-after", STRESS_COLORS.decreases) },
    { label: RANGES_WORDS.widens, right: 27, draw: rangesBarKey("stress-range-after", STRESS_COLORS.increases) },
];

// Draw once the stress test's data is ready, starting from the same choices as the stress test (STRESS_START)
stressReady.then(({ test, startDomain }) => {
    const section = document.querySelector("#stress-range-view");
    if (!section) return;
    const own = {
        ...test,
        ...test.modes[STRESS_START.mode],               // sources (see setStressMode)
        mode: STRESS_START.mode,
        top: STRESS_START.top,
        income: [...STRESS_START.income],
        ev: [...STRESS_START.ev],
        cut: STRESS_START.cut,
        listeners: [],                                  // no other visual follows these sliders
    };
    drawStressView(section, own, startDomain, { drawChart: drawRangesChart, legend: RANGES_LEGEND_KEYS });
});

// The chart: for each category, "Before" and "After" rows in the stress test's frame. Draws everything that stays
// put and returns update(animate), which puts the bars, axes and numbers where the slider values say.
function drawRangesChart(g, test, startDomain, headingLayer) {
    const categories = [...new Set(STRESS_GROUPS.map(r => r.category))];
    const rows = categories.flatMap(category => [
        { category, label: RANGES_WORDS.before, key: "before" },
        { category, label: RANGES_WORDS.after, key: "after" },
    ]);
    const frame = drawStressFrame(g, test, startDomain, headingLayer, {
        rows, heading: RANGES_HEADING, panelGap: RANGES_PANEL_GAP, maxBand: RANGES_BAND, titleDrop: RANGES_TITLE_DROP,
    });
    const radius = frame.radius;
    for (const p of frame.panels) {
        // Two rows: a bar from the lowest group's gap to the highest's (hollow before, filled after), with the
        // two ends' values beside it
        p.marks = p.g.selectAll("g.stress-range-row")
            .data(p.rows)
            .join("g")
                .attr("class", "stress-range-row")
                .attr("transform", d => `translate(0, ${frame.y(d)})`);
        p.marks.append("rect")
            .attr("class", d => d.key === "before" ? "stress-range-before" : "stress-range-after")
            .attr("y", -radius).attr("height", 2 * radius).attr("rx", radius);
        p.marks.append("text").attr("class", "stress-range-value low").attr("text-anchor", "end").attr("dominant-baseline", "central");
        p.marks.append("text").attr("class", "stress-range-value high").attr("dominant-baseline", "central");
        p.marks.append("title");                        // shown when the mouse is over the bar
        // In the After row when there is no bar to draw there (RANGES_WORDS.noChange / nothingLeft)
        p.note = p.g.append("text")
            .attr("class", "stress-range-note")
            .attr("text-anchor", "middle")
            .attr("dominant-baseline", "central")
            .attr("y", frame.y(p.rows.find(r => r.key === "after")));
    }

    return animate => {
        const { groups, x, move, nothingLeft } = frame.update(animate);
        for (const p of frame.panels) {
            // The category's lowest and highest group, before and after
            const members = groups.filter(r => r.category === p.category && !RANGES_LEAVE_OUT.includes(r.label));
            const ends = key => {
                const low = d3.least(members, r => r[key]), high = d3.greatest(members, r => r[key]);
                return { low, high, width: high[key] - low[key] };
            };
            const span = { before: ends("before"), after: nothingLeft ? null : ends("after") };
            const after = span.after, before = span.before;
            const moved = after !== null && (Math.abs(after.low.after - before.low.before) >= NO_CHANGE
                || Math.abs(after.high.after - before.high.before) >= NO_CHANGE);
            // the width with one decimal, or two where one would show the same width before and after
            const digits = moved && d3.format(".1f")(before.width) === d3.format(".1f")(after.width) ? 2 : 1;
            const width = w => d3.format(`.${digits}f`)(w);
            p.note.text(nothingLeft ? RANGES_WORDS.nothingLeft : RANGES_WORDS.noChange);
            move(p.note)
                .attr("x", (x(before.low.before) + x(before.high.before)) / 2)
                .attr("opacity", moved ? 0 : 1);
            p.marks.each(function (d) {
                const row = d3.select(this);
                const e = span[d.key];
                if (!e) { move(row).attr("opacity", 0); return; }
                const lowX = x(e.low[d.key]), highX = x(e.high[d.key]);
                if (d.key === "after") {
                    row.select("rect").attr("fill", after.width < before.width ? STRESS_COLORS.decreases : STRESS_COLORS.increases);
                }
                move(row.select("rect")).attr("x", lowX - radius).attr("width", highX - lowX + 2 * radius);
                move(row.select(".low")).attr("x", lowX - radius - 6);
                move(row.select(".high")).attr("x", highX + radius + 6);
                row.select(".low").text(stressGap(e.low[d.key]));
                row.select(".high").text(stressGap(e.high[d.key]));
                row.select("title").text(`${p.category}, ${d.key === "before" ? "before" : "after"} the reduction: `
                    + `${e.low.label} ${stressGap(e.low[d.key])} to ${e.high.label} ${stressGap(e.high[d.key])}, `
                    + `a range of ${width(e.width)} ${RANGES_WORDS.unit}`);
                move(row).attr("opacity", d.key === "before" || moved ? 1 : 0);
            });
        }
    };
}
