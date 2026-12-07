
const BG_SHP = "Dataset/Boundaries/cb_2022_06_bg_500k/cb_2022_06_bg_500k";
const COUNTY_SHP = "Dataset/Boundaries/cb_2022_us_county_500k/cb_2022_us_county_500k";
const ROADS_SHP = "Dataset/Boundaries/tl_2026_06_prisecroads/tl_2026_06_prisecroads";
const PM25_FILE = "Dataset/Output PM2.5 Concentration/bg_pm25.csv";
// Race/ethnicity by block group (ACS B03002). Its total column (B03002_001E) is each block group's residents.
const RACE_FILE = "Dataset/Demographics/ACSDT5Y2022.B03002_2026-10-28T212523/ACSDT5Y2022.B03002-Data.csv";

// The two CSV files that several visuals use are read here, once, and shared:
//   pm25Rows = bg_pm25.csv, one { GEOID, PM25 } per block group (GEOID stays text to keep its leading 0)
//              (the PM2.5 map here, and the stress test)
//   raceRows = the race file's rows (residents for the PM2.5 colour breaks here, the race map and chart in
//              race.js, the income quintiles in income.js)
const pm25Rows = d3.csv(PM25_FILE, d => ({ GEOID: d.GEOID, PM25: +d.PM25 }));
const raceRows = d3.csv(RACE_FILE);

const BAY_COUNTIES = ["001", "013", "041", "055", "075", "081", "085", "095", "097"]; //county FIPS codes (digits 3-5 of a GEOID) of the 9 Bay Area counties

const WIDTH = 900;
const HEIGHT = 900;
const LEGEND_SPACE = 180;
const NO_DATA = "#bdbdbd";   // block groups with no value (no PM2.5 or no income estimate)

// The page is ready once every script in index.html has run, so drawDotMap, drawStory etc. exist
const pageReady = new Promise(resolve => window.addEventListener("DOMContentLoaded", resolve));

// Load the files once. mapData gives everything the maps are drawn from (the story's maps here, and the
// income map of the EV adoption visual, evPies.js)
const mapData = Promise.all([
    shapefile.read(BG_SHP + ".shp", BG_SHP + ".dbf", { encoding: "utf-8" }),
    shapefile.read(COUNTY_SHP + ".shp", COUNTY_SHP + ".dbf", { encoding: "utf-8" }),
    shapefile.read(ROADS_SHP + ".shp", ROADS_SHP + ".dbf", { encoding: "utf-8" }),
    pm25Rows,
    raceRows,
    pageReady,
    ]).then(([blockGroups, counties, roads, pm25, popRows]) => {

    // look up a block group's PM2.5 by its GEOID.
    const pmByGeoid = new Map(pm25.map(d => [d.GEOID, d.PM25]));

    // The PM2.5 colour breaks: population quintiles of the Bay Area block groups' PM2.5 (see populationBreaks)
    const popByGeoid = new Map(popRows.filter(r => r.GEO_ID.includes("US")).map(r => [r.GEO_ID.slice(-12), +r.B03002_001E]));
    const pm25Breaks = populationBreaks(pm25
        .filter(d => d.GEOID.startsWith("06") && BAY_COUNTIES.includes(d.GEOID.slice(2, 5)))
        .map(d => ({ value: d.PM25, pop: popByGeoid.get(d.GEOID) || 0 })));

    // keep the 9 Bay Area counties' block groups and outlines; the other counties in the file (the ones near
    // enough to show) become grey background
    const isBay = f => f.properties.STATEFP === "06"
                    && BAY_COUNTIES.includes(f.properties.COUNTYFP);
    const bayBlockGroups = blockGroups.features.filter(isBay);
    const bay = counties.features.filter(isBay);
    const neighbors = counties.features.filter(f => !isBay(f));

    // Keep only roads whose bounding box touches the Bay Area (the Dataset copy holds only those already)
    const [[west, south], [east, north]] = d3.geoBounds({ type: "FeatureCollection", features: bay });
    const nearBay = f => {
        const [[w, s], [e, n]] = d3.geoBounds(f);
        return e > west && w < east && n > south && s < north;
    };
    const bayRoads = roads.features.filter(nearBay);
    const primary = bayRoads.filter(d => d.properties.MTFCC === "S1100");
    const secondary = bayRoads.filter(d => d.properties.MTFCC === "S1200");

    // Everything the maps are drawn from; each map function gets it (the income map takes its roads from it)
    return { pm25, pmByGeoid, pm25Breaks, bayBlockGroups, bay, neighbors, primary, secondary };
});

// Then draw the story
mapData.then(data => {
    // The story (story.js): the county chart, then the race, income, poverty and education maps scroll up on
    // the left, each with a question, an answer and a chart, while the PM2.5 map stays on the right.
    // id = its <div class="maps"> in index.html; drawLeftMap draws the map on the left (the race map),
    // drawMoreMaps the other maps, drawCharts the cards and words over the maps; headings = the heading over
    // the left map and the one over the PM2.5 map (one string per line): one line each, maroon, in the
    // questions' size (story.js sets their final size), the PM2.5 map's centred on its whole svg, each on its
    // own white band (story.js copies the left one for the other maps).
    const story = {
        id: "story", drawLeftMap: drawDotMap, drawMoreMaps: drawStoryMaps, drawCharts: drawStory,
        headings: [["Where people live, by race/ethnicity"], ["Modelled PM2.5 from light-duty commuting (annual average)"]],
        headingClass: "story-map-heading", headingCentre: ["land", "map"], headingBands: "each map",
        headingSize: () => STORY_QUESTION_SIZE * introScale(),                            // story.js, intro.js
    };
    if (document.getElementById(story.id)) drawView(story, data);
});

// One pinned visual: the headings, the left map, the PM2.5 map on the right, and the charts over both
function drawView(view, data) {
    const section = document.getElementById(view.id);
    const leftMap = d3.select(section).select(".left-map");
    const pm25Map = d3.select(section).select(".pm25-map");
    const overlay = d3.select(section).select(".overlay");

    // 1. The map on the left, drawn first so the charts can measure it, and the other maps
    view.drawLeftMap(leftMap, data.bayBlockGroups, data.bay, data.neighbors, data);
    if (view.drawMoreMaps) view.drawMoreMaps(section, data);

    // 2. The PM2.5 map on the right
    drawPm25Map(pm25Map, data);

    // 3. The headings and the charts
    // They are placed by measuring the screen, so draw them again when the window changes size
    const drawCharts = () => {
        drawHeadings(section, view.headings, undefined,
            { cls: view.headingClass, centre: view.headingCentre, bands: view.headingBands, size: view.headingSize && view.headingSize() });
        overlay.selectAll("*").remove();                   // the last drawing's charts and words
        view.drawCharts(pm25Map, data.pmByGeoid, data.bay, section, data);
    };
    drawCharts();
    let resizeTimer;
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(drawCharts, 200);        // wait until the resizing stops
    });
}

// The white band at the top of a visual (svg.headings), with a heading centred over the land
// of each map. headings = [lines over the left map, lines over the PM2.5 map].
// The band's height and the font are set in style.css (--heading-height, .heading).
// Options: cls = an extra class for the headings; centre = per map, "land" (the middle of its 9 counties,
// the default) or "map" (the middle of its whole svg); bands = "each map" for one white band per map (over
// its svg) instead of one across; size = the font size in px (instead of the one in style.css).
// With bands "each map", map i's band and heading also get the class heading-part-i.
function drawHeadings(section, headings, maps = [".left-map", ".pm25-map"], { cls, centre = [], bands, size } = {}) {
    const svg = d3.select(section).select(".headings");
    svg.selectAll("*").remove();                       // the last drawing's headings
    const sectionLeft = section.getBoundingClientRect().left;
    const bandHeight = svg.node().getBoundingClientRect().height;

    if (bands === "each map") {
        maps.forEach((map, i) => {
            const box = section.querySelector(map).getBoundingClientRect();
            svg.append("rect")
                .attr("class", `heading-band heading-part-${i}`)
                .attr("x", box.left - sectionLeft)
                .attr("width", box.width)
                .attr("height", bandHeight);
        });
    } else {
        svg.append("rect")
            .attr("class", "heading-band")
            .attr("width", "100%")
            .attr("height", bandHeight);
    }

    // x of the middle of a map's 9 counties (its county outlines), or of its whole svg, in this SVG's pixels
    const middle = (map, how) => {
        const boxes = how === "map" ? [section.querySelector(map).getBoundingClientRect()]
            : [...section.querySelectorAll(`${map} .county-border`)].map(n => n.getBoundingClientRect());
        return (d3.min(boxes, b => b.left) + d3.max(boxes, b => b.right)) / 2 - sectionLeft;
    };

    maps.forEach((map, i) => {
        const lines = headings[i];
        const x = middle(map, centre[i]);
        svg.append("text")
            .attr("class", (cls ? `heading ${cls}` : "heading") + (bands === "each map" ? ` heading-part-${i}` : ""))
            .style("font-size", size ? `${size}px` : null)
            .attr("y", bandHeight / 2)
            .selectAll("tspan")
            .data(lines)
            .join("tspan")
                .attr("x", x)
                .attr("dominant-baseline", "central")
                // first line moved up so the lines are centred in the band, then 1.2 lines apart
                .attr("dy", (d, i) => i === 0 ? `${-0.6 * (lines.length - 1)}em` : "1.2em")
                .text(d => d);
    });
}

// Population quintile breaks, the same rule as populationQuintiles in income.js: `list` (one {value, pop}
// per block group) is sorted from lowest to highest value and cut where the running number of residents
// passes 20%, 40%, 60% and 80%, so each fifth holds about a fifth of the residents (not a fifth of the
// block groups). A block group goes in the fifth where its middle resident falls. Returns the 4 breaks
// (the lowest value in fifths 2 to 5), rounded to 2 significant figures for the legends.
// Used for the PM2.5 map and the exposure heatmap.
function populationBreaks(list) {
    const ranked = list.filter(d => d.pop > 0 && Number.isFinite(d.value)).sort((a, b) => a.value - b.value);
    const total = d3.sum(ranked, d => d.pop);
    const firsts = [];
    let running = 0;
    for (const d of ranked) {
        const fifth = Math.min(4, Math.floor((running + d.pop / 2) / total * 5));
        if (fifth > 0 && firsts[fifth - 1] === undefined) firsts[fifth - 1] = d.value;
        running += d.pop;
    }
    return firsts.map(v => +v.toPrecision(2));
}

// The PM2.5 map, with its PM2.5 and road legends, in `svg`
function drawPm25Map(svg, data) {
    const { pm25, pmByGeoid, bayBlockGroups, bay, neighbors, primary, secondary } = data;

    // projection turns longitude/latitude into x/y on screen, zoomed so the 9 counties fill the SVG
    const projection = d3.geoConicConformal()
        .parallels([37, 39])
        .rotate([122, 0])
        .fitExtent([[20, 20], [WIDTH - LEGEND_SPACE, HEIGHT - 20]],
                    { type: "FeatureCollection", features: bay })
                .clipExtent([[-2000, -10], [WIDTH + 10, HEIGHT + 10]]);   // drop shapes far off screen;
    const path = d3.geoPath(projection);
    // y of the highest point of the 9 counties (path.bounds gives [[left, top], [right, bottom]])
    const mapTop = path.bounds({ type: "FeatureCollection", features: bay })[0][1];

    // colour: 5 orange bins with about a fifth of the Bay Area's residents in each (population quintiles,
    // like the income quintiles), so the skewed PM2.5 values spread across all shades.
    // The palest orange is dropped so low values don't look like water.
    // The breaks are worked out from the loaded file (rounded to 2 significant figures), so any results file works.
    const BREAKS = data.pm25Breaks;
    const color = d3.scaleThreshold()
        .domain(BREAKS)
        .range(d3.schemeOranges[6].slice(1));

    const fill = d => {
        const value = pmByGeoid.get(d.properties.GEOID);
        return value === undefined ? NO_DATA : color(value);
    };

    // The map hugs the right edge; extra width shows more water on the left. The layers are drawn in order,
    // so later ones sit on top.
    svg.attr("viewBox", [0, 0, WIDTH, HEIGHT])
        .attr("preserveAspectRatio", "xMaxYMid meet");

    // 1. block groups coloured by PM2.5
    svg.append("g")
    .selectAll("path")
    .data(bayBlockGroups)
    .join("path")
        .attr("class", "block-group")
        .attr("d", path)
        .attr("fill", fill)
        .attr("stroke", fill);

    // 2. roads. Each road is drawn twice: the wider outline first, then the coloured line on top.
    //    Secondary roads go first so primary roads sit on top where they cross.
    const roadLayer = svg.append("g").attr("class", "road-layer");   // faded by .road-layer in style.css
    roadLayer.selectAll("path.secondary-outline").data(secondary).join("path").attr("class", "road secondary-outline").attr("d", path);
    roadLayer.selectAll("path.secondary").data(secondary).join("path").attr("class", "road secondary").attr("d", path);
    roadLayer.selectAll("path.primary-outline").data(primary).join("path").attr("class", "road primary-outline").attr("d", path);
    roadLayer.selectAll("path.primary").data(primary).join("path").attr("class", "road primary").attr("d", path);

    // Grey neighbouring counties on top of the roads, so roads stop at the Bay Area edge
    svg.append("g").selectAll("path").data(neighbors).join("path").attr("class", "neighbor").attr("d", path);

    // 3. county outlines on top. Hovering a county shows its name (chartTooltip, chartHelpers.js; the outlines
    //    take the mouse inside the county too: .pm25-map .county-border in style.css)
    svg.append("g")
    .selectAll("path")
    .data(bay)
    .join("path")
        .attr("class", "county-border")
        .attr("d", path)
        .on("mousemove", (event, d) => chartTooltip.show(event, [`${d.properties.NAME} County`]))
        .on("mouseleave", () => chartTooltip.hide());
    // the tooltip goes when the page scrolls (the map can scroll away from under a still mouse)
    window.addEventListener("scroll", () => chartTooltip.hide(), { passive: true });

    // 4. Legend on the grey counties at the top right: one box per colour bin,
    //    highest at the top. The labels are the bin edges: the lowest value,
    //    the 4 quantile cut points, and the highest value.
    const BOX_WIDTH = 24;
    const BOX_HEIGHT = 100;
    const edges = [d3.min(pm25, d => d.PM25), ...color.domain(), d3.max(pm25, d => d.PM25)];
    const bins = color.range().map((c, i) => ({ color: c, low: edges[i], high: edges[i + 1] })).reverse();

    const LEGEND_LENGTH = bins.length * BOX_HEIGHT;
    const legendY = d3.scaleLinear()          // edge number (0-5) -> y, top = highest
      .domain([edges[0], edges[edges.length - 1]])
      .range([LEGEND_LENGTH, 0]);

    const legend = svg.append("g")
        .attr("class", "legend")
        .attr("transform", `translate(${WIDTH - 160}, 70)`);   // top right of the map

    // A white card behind the legend, so it reads clearly over the grey.
    const card = legend.append("rect")
      .attr("class", "legend-card")
      .attr("rx", 6);

    const title = legend.append("text")
        .attr("class", "legend-title")
        .attr("y", -32)
        .text("PM2.5 (µg/m³)");

    const bar = legend.append("g");
    bar.selectAll("rect.bin")
    .data(bins)
    .join("rect")
        .attr("class", "bin")
        .attr("y", d => legendY(d.high))
        .attr("width", BOX_WIDTH)
        .attr("height", d => legendY(d.low) - legendY(d.high))
        .attr("fill", d => d.color);

    // A tick and a label at each edge between boxes.
    const format = d3.format(".3~f");
    const ticks = bar.selectAll("g.tick")
    .data(edges)
    .join("g")
        .attr("class", "tick")
        .attr("transform", d => `translate(${BOX_WIDTH}, ${legendY(d)})`);
    ticks.append("line").attr("x2", 6);
    ticks.append("text")
        .attr("x", 10)
        .attr("dy", "0.35em")
        .text(d => format(d));

    // 5. Road legend: a second white card below the PM2.5 card.
    //    Each sample line is drawn twice (outline, then colour), like the roads on the map.
    const ROAD_TYPES = [
        { label: "Primary", type: "primary" },
        { label: "Secondary", type: "secondary" },
    ];
    const SAMPLE_LENGTH = 30;   // length of each sample line
    const ROW_GAP = 30;         // distance between the rows

    const roadLegend = svg.append("g").attr("class", "legend");
    const roadCard = roadLegend.append("rect")
        .attr("class", "legend-card")
        .attr("rx", 6);
    const roadContent = roadLegend.append("g");   // title + rows, centred in the card by fitCard
    roadContent.append("text")
        .attr("class", "legend-title")
        .text("Roads");
    const rows = roadContent.selectAll("g.road-key")
    .data(ROAD_TYPES)
    .join("g")
        .attr("class", "road-key")
        .attr("transform", (d, i) => `translate(0, ${ROW_GAP * (i + 1)})`);
    const samples = rows.append("g").attr("class", "road-sample");   // faded like the roads on the map
    samples.append("line")
        .attr("class", d => `road ${d.type}-outline`)
        .attr("x2", SAMPLE_LENGTH);
    samples.append("line")
        .attr("class", d => `road ${d.type}`)
        .attr("x2", SAMPLE_LENGTH);
    rows.append("text")
        .attr("x", SAMPLE_LENGTH + 8)
        .attr("dy", "0.35em")
        .text(d => d.label);
    const fitCard = () => {
        const titleWidth = title.node().getBBox().width;
        const barWidth = bar.node().getBBox().width;
        bar.attr("transform", `translate(${(titleWidth - barWidth) / 2}, 0)`);
        card.attr("display", "none");
        const box = legend.node().getBBox();
        card.attr("display", null)
            .attr("x", box.x - 12)
            .attr("y", box.y - 12)
            .attr("width", box.width + 24)
            .attr("height", box.height + 24);
        // Move the legend down so the top of its card lines up with the top of the map
        const legendTop = mapTop - (box.y - 12);
        legend.attr("transform", `translate(${WIDTH - 160}, ${legendTop})`);
        // Road card: same x and width as the PM2.5 card, 16 units below it
        const cardX = box.x - 12;
        const cardWidth = box.width + 24;
        const cardBottom = box.y + box.height + 12;
        roadLegend.attr("transform", `translate(${WIDTH - 160}, ${legendTop + cardBottom + 16})`);

        // Centre the title + rows in the card
        roadContent.attr("transform", null);
        const content = roadContent.node().getBBox();
        const shiftX = cardX + (cardWidth - content.width) / 2 - content.x;
        const shiftY = 12 - content.y;   // 12 units of padding at the top
        roadContent.attr("transform", `translate(${shiftX}, ${shiftY})`);
        roadCard
            .attr("x", cardX)
            .attr("y", 0)
            .attr("width", cardWidth)
            .attr("height", content.height + 24);
    };
    fitCard();
    document.fonts.ready.then(fitCard);
}

// A vertical colour bar legend in the style of the PM2.5 legend, used by the income map (income.js).
// Unlike the PM2.5 bar, every box is the same height.
// parent = where to draw it; title = the title, one string per line; colors = one per bin, lowest first;
// labels = the text at each edge between boxes, lowest first (one more than colors); boxHeight = height of
// each box; noData = colour of an extra "No data" box under the bar (leave out for none).
// Returns the legend <g>, laid out so that the top-left corner of its white card is at (0, 0):
// move it with .attr("transform", `translate(x, y)`).
// legend.setWidth(w) makes the card at least w wide (to match another card), with the content centred.
function drawBarLegend(parent, { title, colors, labels, boxHeight, noData }) {
    const BOX_WIDTH = 24;
    const legend = parent.append("g").attr("class", "legend");
    const card = legend.append("rect").attr("class", "legend-card").attr("rx", 6);
    const content = legend.append("g");
    const titleText = content.append("text").attr("class", "legend-title");
    titleText.selectAll("tspan")
        .data(title)
        .join("tspan")
            .attr("x", 0)
            .attr("dy", (d, i) => i === 0 ? 0 : "1.2em")
            .text(d => d);

    // the boxes, highest bin at the top, and a tick and a label at each edge
    const bar = content.append("g");
    const binCount = colors.length;
    bar.selectAll("rect.bin")
        .data(colors)
        .join("rect")
            .attr("class", "bin")
            .attr("y", (d, i) => (binCount - 1 - i) * boxHeight)
            .attr("width", BOX_WIDTH)
            .attr("height", boxHeight)
            .attr("fill", d => d);
    const ticks = bar.selectAll("g.tick")
        .data(labels)
        .join("g")
            .attr("class", "tick")
            .attr("transform", (d, i) => `translate(${BOX_WIDTH}, ${(binCount - i) * boxHeight})`);
    ticks.append("line").attr("x2", 6);
    ticks.append("text")
        .attr("x", 10)
        .attr("dy", "0.35em")
        .text(d => d);
    if (noData) {
        const row = bar.append("g").attr("transform", `translate(0, ${binCount * boxHeight + 24})`);
        row.append("rect").attr("width", BOX_WIDTH).attr("height", 18).attr("fill", noData);
        row.append("text").attr("x", BOX_WIDTH + 10).attr("y", 9).attr("dy", "0.35em").text("No data");
    }

    // The bar centred under the title, then the card around both, with its top-left corner at (0, 0)
    let minWidth = 0, naturalWidth = 0;
    const fit = () => {
        bar.attr("transform", null);
        content.attr("transform", null);
        const titleBox = titleText.node().getBBox();
        const barBox = bar.node().getBBox();
        bar.attr("transform", `translate(${titleBox.x + (titleBox.width - barBox.width) / 2 - barBox.x}, ${titleBox.y + titleBox.height + 12 - barBox.y})`);
        const box = content.node().getBBox();
        const width = Math.max(box.width + 24, minWidth);
        content.attr("transform", `translate(${(width - box.width) / 2 - box.x}, ${12 - box.y})`);
        card.attr("width", width).attr("height", box.height + 24);
        naturalWidth = box.width + 24;
    };
    fit();
    document.fonts.ready.then(fit);
    legend.setWidth = w => { minWidth = w; fit(); };
    legend.naturalWidth = () => naturalWidth;          // the narrowest card that fits
    return legend;
}
