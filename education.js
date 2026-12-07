// Educational attainment of adults aged 25+, by their highest level of schooling, in three shades of green:
// the data (educationByGeoid, shared with the stress test and the heatmap), the story's education map
// (story.js calls drawEducationStoryMap) and its chart's bars (educationBars, drawn with drawDiffChart).
// Uses BAY_COUNTIES from pm25map.js, drawDots from race.js, and storyMapBase, drawDotLegend and
// INCOME_LEGEND_TOP from income.js.

// Educational attainment of adults aged 25+: ACS 2022 5-year, table B15003, block groups
const EDUCATION_FILE = "Dataset/Demographics/ACSDT5Y2022.B15003_2026-11-16T160725/ACSDT5Y2022.B15003-Data.csv";

// Dots: one dot = EDUCATION_PEOPLE_PER_DOT adults of one group
const EDUCATION_PEOPLE_PER_DOT = 150;
const EDUCATION_DOT_RADIUS = 1.4;

// B15003 column for a line of the table, e.g. 2 -> "B15003_002E"
const b15003 = line => `B15003_${String(line).padStart(3, "0")}E`;

// The three groups, least schooling first. label = in the legend, bar = in the chart.
// Shades of one green, from light (least schooling) to dark, each a clear step darker than the one
// before. To make the most schooling the lightest instead, reverse the order of the three colours.
const EDUCATION_GROUPS = [
    { label: "Less than high school",       bar: "Less than HS",    color: "#d1f6ba", columns: d3.range(2, 17).map(b15003) },  // no schooling to 12th grade, no diploma
    { label: "High school or some college", bar: "HS/some college", color: "#08a900", columns: d3.range(17, 22).map(b15003) }, // diploma, GED, some college, associate's
    { label: "Bachelor's degree or higher", bar: "Bachelor's+",     color: "#033900", columns: d3.range(22, 26).map(b15003) }, // bachelor's, master's, professional, doctorate
];

// The education file is read once and shared by the dot map, the chart and the other visuals:
// GEOID -> number of adults in each group, in the order of EDUCATION_GROUPS.
// The file's second row is the long column descriptions, so it has no "US" in GEO_ID and is skipped.
const educationByGeoid = d3.csv(EDUCATION_FILE).then(rows => new Map(
    rows.filter(r => r.GEO_ID.includes("US"))
        .map(r => [r.GEO_ID.slice(-12), EDUCATION_GROUPS.map(g => d3.sum(g.columns, c => +r[c]))])
));


// ---------- Chart: PM2.5 exposure by educational attainment (story.js) ----------
// The bars: [{ label, diff, color }], one per group, diff = the group's PM2.5 exposure as % above (+) or below (-)
// the Bay Area average. adultsByGeoid = educationByGeoid's map, rowByGeoid = raceRowByGeoid's (race.js).
// keep (a Set of GEOIDs, for the lasso, lasso.js) = only these block groups; against = the block groups whose
// average the bars are compared with (null = the whole Bay Area).
function educationBars(pmByGeoid, adultsByGeoid, rowByGeoid, keep = null, against = keep) {
    // Bay Area block groups with people and a PM2.5 value. pop = everyone (ACS B03002 total),
    // for the Bay Area average; adults = adults aged 25+ in each group.
    const blockGroups = [];
    for (const [geoid, pm] of pmByGeoid) {
        const row = rowByGeoid.get(geoid);
        const pop = row ? +row.B03002_001E : 0;
        if (geoid.startsWith("06") && BAY_COUNTIES.includes(geoid.slice(2, 5)) && pop > 0) {
            blockGroups.push({ geoid, pm, pop, adults: adultsByGeoid.get(geoid) || EDUCATION_GROUPS.map(() => 0) });
        }
    }

    // Weighted average = sum(people x PM2.5) / sum(people).
    // The average the bars are compared with (the Bay Area's, the same number as in the other visuals, or a
    // selected area's) weights every block group by its whole population. Each bar = a group's average as
    // % above (+) or below (-) it, weighted by the group's adults in each block group.
    const only = set => set ? blockGroups.filter(d => set.has(d.geoid)) : blockGroups;
    const weightedAverage = (list, weight) => d3.sum(list, d => weight(d) * d.pm) / d3.sum(list, weight);
    const average = weightedAverage(only(against), d => d.pop);
    const kept = only(keep);
    return EDUCATION_GROUPS.map((g, i) => ({
        label: g.bar,
        diff: (weightedAverage(kept, d => d.adults[i]) / average - 1) * 100,
        color: g.color,
    }));
}


// ---------- The story's education map (story.js) ----------
// Like the poverty story map (income.js): plain land and the dots (in mixed batches, which the story brings in a
// few at a time), the grey neighbours, the county outlines and the legend.
function drawEducationStoryMap(svg, bayBlockGroups, bay, neighbors) {
    const { projection, path, CARD_LEFT } = storyMapBase(svg, bay);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "dot-land").attr("d", path);
    const dotLayer = svg.append("g");
    svg.append("g").selectAll("path").data(neighbors).join("path").attr("class", "neighbor").attr("d", path);
    svg.append("g").selectAll("path").data(bay).join("path").attr("class", "county-border").attr("d", path);
    drawDotLegend(svg.append("g"), "Educational Attainment", EDUCATION_GROUPS,
        `1 dot = ${EDUCATION_PEOPLE_PER_DOT} adults aged 25+`, CARD_LEFT, INCOME_LEGEND_TOP);
    return educationByGeoid.then(adultsByGeoid => drawDots(dotLayer, bayBlockGroups, projection, EDUCATION_GROUPS,
        geoid => adultsByGeoid.get(geoid),
        { className: "education-dots", peoplePerDot: EDUCATION_PEOPLE_PER_DOT, radius: EDUCATION_DOT_RADIUS }));
}
