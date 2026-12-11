// Small pieces shared by the fixed-size visuals drawn like the stress test (scatter.js uses them):
// county names and the tooltip that follows the mouse.
// Load it after stressTests.js and before scatter.js.

// The 9 Bay Area counties by FIPS code (digits 3-5 of a GEOID)
const COUNTY_NAMES = {
    "001": "Alameda", "013": "Contra Costa", "041": "Marin", "055": "Napa", "075": "San Francisco",
    "081": "San Mateo", "085": "Santa Clara", "095": "Solano", "097": "Sonoma",
};

// The tooltip: one <div class="chart-tooltip"> for the whole page, next to the mouse.
// lines = the text, one string per line; bold = the indexes of the bold lines (the first one unless given).
const chartTooltip = (() => {
    let tip;
    return {
        show(event, lines, { bold = [0] } = {}) {
            if (!tip) tip = d3.select("body").append("div").attr("class", "chart-tooltip");
            tip.selectAll("div").data(lines).join("div").text(d => d).classed("chart-tooltip-title", (d, i) => bold.includes(i));
            tip.style("left", "0px").style("display", "block");   // measured at the left edge, at its full width
            const { innerWidth } = window;
            const width = tip.node().offsetWidth;
            const left = event.clientX + 16 + width > innerWidth ? event.clientX - 16 - width : event.clientX + 16;
            tip.style("left", `${left}px`).style("top", `${event.clientY + 12}px`).style("display", "block");
        },
        hide() {
            if (tip) tip.style("display", "none");
        },
    };
})();
