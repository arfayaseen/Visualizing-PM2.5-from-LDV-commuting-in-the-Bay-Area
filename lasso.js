// The lasso and the clickable counties on the story's maps (svg.story-lasso in index.html, over the left side).
// While a chapter's map and its chart are both showing (the chapter's answer, story.js):
// - drawing a loop on the map with the mouse selects the block groups whose middles are inside it;
// - the county under the mouse pops out a little, and a click on it selects the county's block groups.
// The chart moves to the selection's values: each group's PM2.5 exposure in the selected area, compared with the
// selected area's average (LASSO_AGAINST_AREA; false = with the Bay Area's). The map outside the selection is
// faded (not its legend). "Reset" in the chart, a click on the selected county again or off the counties, or a
// loop with no block group inside goes back to the whole Bay Area, and so does leaving the chapter.
// The loop and the popped-out county are drawn in an svg of their own, with the maps' size and units (their
// viewBox), so drawing them doesn't make the browser draw the maps' dots again. The popped-out county shows the
// map's own layers (<use>), cut to the county's shape and grown around its middle.
// Uses storyProjection (income.js), DIFF_CAPTION_BAY (income.js) and each chapter's barsFor and update (story.js).

const LASSO_AGAINST_AREA = true;   // compare the groups with the selected area's average (false: the Bay Area's)
const LASSO_HINT = "Click a county or draw a loop on the map.";             // the grey line under each chart's title
const lassoSelectedHint = n => `${d3.format(",")(n)} block groups selected.`;    // ... with a loop ("Reset" after it)
const countySelectedHint = name => `${name} County selected.`;              // ... with a county
const LASSO_CAPTION_AREA = "% Difference from selected area avg.";          // the axis caption with a selection
const COUNTY_POP_SCALE = 1.03;     // how much the county under the mouse grows (subtle, Arfa 12-07)
const COUNTY_POP_MS = 150;         // ... and how fast
const CLICK_PX = 5;                // a press that moves less than this (screen pixels) is a click, not a loop
let storyLayerCount = 0;           // for the ids of the map layers the popped-out county shows

// The block groups the bars are compared with, for a selection keep (null = the whole Bay Area)
const lassoAgainst = keep => LASSO_AGAINST_AREA ? keep : null;

// Sets up the lasso svg (again each time the story is drawn) and returns { follow(chapter, delay) }: follow puts
// the lasso on that chapter's map (null = on no map) and puts the chapter it leaves back to the whole Bay Area
// after delay ms (once that chapter's chart has faded out).
function storyLasso(section, bayBlockGroups, bay) {
    const svg = d3.select(section).select(".story-lasso");
    const viewBox = section.querySelector(".left-map").getAttribute("viewBox");   // the same for all four maps
    const [vx, vy, vw, vh] = viewBox.split(/[ ,]+/).map(Number);
    svg.attr("viewBox", viewBox).classed("on", false).on(".lasso", null);
    svg.selectAll("*").remove();

    // The middle of each block group, in the maps' units (worked out once)
    const projection = storyProjection(bay);
    const path = d3.geoPath(projection);
    if (!section.lassoMiddles) {
        section.lassoMiddles = bayBlockGroups.map(f => ({ geoid: f.properties.GEOID, p: path.centroid(f) }))
            .filter(d => Number.isFinite(d.p[0]) && Number.isFinite(d.p[1]));
    }
    const middles = section.lassoMiddles;
    // Each county: its shape (as a path, in the maps' units), its middle and its block groups' GEOIDs
    const counties = bay.map(f => ({
        feature: f,
        name: f.properties.NAME,
        d: path(f),
        middle: path.centroid(f),
        geoids: new Set(middles.filter(m => m.geoid.slice(2, 5) === f.properties.COUNTYFP).map(m => m.geoid)),
    }));

    // Back to front: the fade (white over the map outside the selection), the selected county's outline, what
    // takes the mouse (the counties on top of a box the size of the map), the popped-out county, the loop
    const fade = svg.append("path").attr("class", "lasso-fade");
    const outline = svg.append("path").attr("class", "county-selected");
    svg.append("rect").attr("class", "lasso-hit")
        .attr("x", vx).attr("y", vy).attr("width", vw).attr("height", vh);
    const hits = svg.append("g").attr("class", "county-hits")
        .selectAll("path").data(counties).join("path").attr("d", d => d.d);
    const defs = svg.append("defs");
    const clip = defs.append("clipPath").attr("id", "county-pop-clip").append("path");
    defs.append("filter").attr("id", "county-pop-shadow")
        .attr("x", "-20%").attr("y", "-20%").attr("width", "140%").attr("height", "140%")
        .append("feDropShadow").attr("dx", 0).attr("dy", 3).attr("stdDeviation", 4).attr("flood-opacity", 0.3);
    const pop = svg.append("g").attr("class", "county-pop").style("display", "none");
    const popShadow = pop.append("path").attr("class", "county-pop-shadow").attr("filter", "url(#county-pop-shadow)");
    const popLayers = pop.append("g").attr("clip-path", "url(#county-pop-clip)");
    const popOutline = pop.append("path").attr("class", "county-pop-outline");
    const loop = svg.append("path").attr("class", "lasso-path");

    let chapter = null;     // the chapter whose map the lasso is on
    let selection = null;   // what that chapter's chart shows: null (the Bay Area), "loop" or a county
    let points = null;      // the loop while the mouse button is down
    let pressedAt = null;   // where the button went down (screen pixels)
    let moved = false;      // whether the mouse has moved far enough since then to be drawing a loop
    let hovered = null;     // the county popped out
    let quiet = null;       // the county the mouse was on when a loop ended: it doesn't pop out until the mouse leaves it

    const clear = () => {
        fade.attr("d", null);
        outline.attr("d", null);
        loop.attr("d", null).classed("done", false);
    };
    const bayBars = c => c.bayBars || (c.bayBars = c.barsFor(null));
    const showBay = (c, animate) => c.update(bayBars(c), { caption: DIFF_CAPTION_BAY, hint: LASSO_HINT, animate });
    // "Reset" in the chart: only for the chapter it was put in, while the lasso is still on its map
    const resetFor = c => () => { if (c === chapter) reset(); };
    const reset = () => {
        clear();
        if (selection) { selection = null; showBay(chapter, true); }
    };
    const select = (keep, hint) => chapter.update(chapter.barsFor(keep), {
        caption: LASSO_AGAINST_AREA ? LASSO_CAPTION_AREA : DIFF_CAPTION_BAY,
        hint,
        reset: resetFor(chapter),
    });
    // The map's legend card, in the maps' units, as a path (the fade leaves it out)
    const legendBox = map => {
        const legend = map.querySelector(".legend");
        if (!legend) return "";
        const b = legend.getBBox();
        const m = map.getScreenCTM().inverse().multiply(legend.getScreenCTM());
        const corners = [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]]
            .map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
        return `M${corners.join("L")}Z`;
    };
    const fadeOutside = shape => fade.attr("d", `M${vx},${vy}h${vw}v${vh}h${-vw}Z ${shape} ${legendBox(chapter.map)}`);

    const selectCounty = county => {
        clear();
        selection = county;
        outline.attr("d", county.d);
        fadeOutside(county.d);
        select(county.geoids, countySelectedHint(county.name));
    };
    const countyAt = p => {
        const lonLat = projection.invert(p);
        return counties.find(c => d3.geoContains(c.feature, lonLat));
    };
    const clickAt = p => {
        const county = countyAt(p);
        if (!county || county === selection) reset();      // off the counties, or the selected county again
        else selectCounty(county);
    };

    // The map's layers that the popped-out county shows: all but the grey neighbours, the county outlines and the
    // legend (each gets an id for <use>)
    const mapLayers = map => [...map.children]
        .filter(el => el.tagName === "g" && !el.matches(".legend")
            && !el.querySelector(".legend, .neighbor, .county-border, .county-halo"))
        .map(el => {
            if (!el.id) el.id = `story-layer-${++storyLayerCount}`;
            return el;
        });
    const popOut = county => {
        if (county === hovered) return;
        hovered = county;
        pop.interrupt();
        if (!county || !chapter) {
            pop.style("display", "none");
            return;
        }
        clip.attr("d", county.d);
        popShadow.attr("d", county.d);
        popOutline.attr("d", county.d);
        popLayers.selectAll("use").data(mapLayers(chapter.map)).join("use").attr("href", el => `#${el.id}`);
        const [cx, cy] = county.middle;
        const grown = s => `translate(${cx},${cy}) scale(${s}) translate(${-cx},${-cy})`;
        pop.style("display", null).attr("transform", grown(1))
            .transition().duration(COUNTY_POP_MS).ease(d3.easeCubicOut).attr("transform", grown(COUNTY_POP_SCALE));
    };
    hits.on("pointerenter.lasso", (event, county) => { if (!moved && county !== quiet) popOut(county); })
        .on("pointerleave.lasso", (event, county) => {
            if (hovered === county) popOut(null);
            if (quiet === county) quiet = null;
        });

    // Press, move, let go: a click (on a county or off the counties) or a loop
    svg.on("pointerdown.lasso", event => {
        if (!chapter || event.button !== 0) return;
        event.preventDefault();                       // no text selection while dragging
        svg.node().setPointerCapture(event.pointerId);
        points = [d3.pointer(event, svg.node())];
        pressedAt = [event.clientX, event.clientY];
        moved = false;
    }).on("pointermove.lasso", event => {
        if (!points) return;
        points.push(d3.pointer(event, svg.node()));
        if (!moved && Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) >= CLICK_PX) {
            moved = true;                             // drawing a loop: no popped-out county, no old selection
            popOut(null);
            clear();
        }
        if (moved) loop.attr("d", `M${points.join("L")}Z`);
    }).on("pointerup.lasso pointercancel.lasso", event => {
        if (!points) return;
        const drawn = points, wasLoop = moved;
        points = null;
        moved = false;
        if (!wasLoop) {
            if (event.type === "pointerup") clickAt(drawn[0]);
            return;
        }
        const inside = drawn.length > 2 ? middles.filter(d => d3.polygonContains(drawn, d.p)) : [];
        if (!inside.length) {                         // nothing inside: the whole Bay Area again
            reset();
            return;
        }
        selection = "loop";
        quiet = countyAt(d3.pointer(event, svg.node())) || null;   // so the county there doesn't hide the loop
        loop.attr("d", `M${drawn.join("L")}Z`).classed("done", true);
        fadeOutside(`M${drawn.join("L")}Z`);
        select(new Set(inside.map(d => d.geoid)), lassoSelectedHint(inside.length));
    });

    return {
        follow(next, delay = 0) {
            if (next === chapter) return;
            const leaving = chapter, hadSelection = !!selection;
            chapter = next;
            selection = null;
            points = null;
            moved = false;
            quiet = null;
            popOut(null);
            clear();
            svg.classed("on", !!next);
            // the chapter left behind: back to the whole Bay Area, once its chart has faded out
            if (leaving && hadSelection) {
                setTimeout(() => { if (!(chapter === leaving && selection)) showBay(leaving, false); }, delay + 50);
            }
        },
    };
}
