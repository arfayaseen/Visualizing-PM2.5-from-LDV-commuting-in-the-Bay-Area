// The story (div#story-scroll in index.html). One visual stays pinned, with the PM2.5 map on the right, while
// the empty div under it scrolls past. The left side scrolls like stacked visuals: first the county chart (with
// a white strip above it and a note under it, COUNTY_NOTE), then each chapter's map (with its heading) comes up from the bottom and pushes the
// one before it off the top. Each chapter:
//   slide     its map, still blank, scrolls up over the left side (the chapter before's answer goes)
//   question  once the map fills the left side, its dots (race, poverty, education) come in a few at a time, then the
//             question is typed letter by letter in the water of the PM2.5 map (the income map has its
//             colours all along)
//   answer    half a screen later the question is erased letter by letter, the answer is typed in its place,
//             and the chapter's chart comes in on its white card under it (the bars grow from 0), with a
//             short note under the card where the chapter has one. While the answer shows, a loop drawn on the map
//             (the lasso, lasso.js) or a click on a county moves the chart to the selected area's values
// Chapter 1 = race/ethnicity (race.js), 2 = median household income, 3 = poverty status (income.js), 4 = educational
// attainment (education.js).
// Scroll lengths: a map takes the section's height to scroll in, then half a screen for the question and half
// a screen for the answer (div.story-spacer in style.css is long enough for every chapter).
// The charts and words are in the .overlay SVG (screen pixels), with a thin line down the left edge of the
// PM2.5 map. What moves with the scrolling (the maps, the county panel in svg.county-layer, and each chapter's
// heading in its own svg.story-heading) is moved with CSS transforms, each on its own layer (style.css), so the
// browser only slides them and doesn't draw them again for every frame.
// The questions and answers are maroon (.story-question in style.css), all in one size: STORY_QUESTION_SIZE in
// the intro's 1440 x 775 units, scaled like the intro (introScale in intro.js), made
// smaller where needed so that every chapter's words and chart fit in the water. The headings on the white
// strips get the same size. Notes are STORY_NOTE_SIZE (the intro's paragraph size), scaled the same way, each
// line as wide as the water beside it allows (up to twice the chart's width); on small windows, where they don't
// fit, they get smaller first (to STORY_NOTE_MIN), then the questions and answers (to STORY_QUESTION_MIN).
const STORY_QUESTION_SIZE = 26;     // font size of the questions, the answers and the headings, in the intro's units
const STORY_NOTE_SIZE = 24;         // font size of the notes under the charts, in the intro's units
const STORY_NOTE_MIN = 14;          // where there isn't room, the notes get smaller, down to this many px
const STORY_QUESTION_MIN = 16;      // and then the questions and answers, down to this many px
const STORY_QUESTION_LINES = 4;     // a question takes at most this many lines
const STORY_QUESTION_MIDDLE = 0.4;  // where a question's middle should be, as a share of the PM2.5 map's height
const STORY_TYPE_MS = 35;           // typing speed: ms per letter
const STORY_ERASE_MS = 15;          // erasing speed: ms per letter
const COUNTY_STORY_HEIGHT = 500;    // the county card's height (it is COUNTY_CARD_WIDTH wide, race.js)
const COUNTY_STORY_GAP = 15;        // extra space under the county card's title and under its key
const COUNTY_STORY_TOP = 0.035;     // the county card's top, under the white strip, as a share of the section's height
// The note under the county card, in the notes' font, as wide as the card: STORY_NOTE_SIZE scaled like the intro,
// made smaller only if it doesn't fit under the card (it doesn't shrink with the chapters' notes)
const COUNTY_NOTE = "PM2.5 concentrations are higher in counties with more road infrastructure.";
const STORY_DOTS_MS = 3000;         // a map's dots coming in, batch after batch, over this many ms (then the question)
const STORY_DOT_WAVES = 5;          // the dots come in in this many waves, each fading in while the next one starts
const INCOME_STORY_CARD = { width: 380, height: 290 };   // the income chart's card, in the same units as the race card
const POVERTY_STORY_CARD = { width: 420, height: 240 };  // the poverty chart's card
const EDUCATION_STORY_CARD = { width: 420, height: 260 }; // the education chart's card
const STORY_CARD_SCALE = 1.25;      // the chapters' chart cards are drawn up to this much bigger than the maps' scale
                                    // (less where the words would otherwise have to get smaller)

// The story's other maps (called by pm25map.js, after the race map): the income and poverty maps (income.js) and
// the education map (education.js)
function drawStoryMaps(section, data) {
    drawIncomeStoryMap(d3.select(section).select(".income-story-map"), data.bayBlockGroups, data.bay, data.neighbors, data);
    drawPovertyStoryMap(d3.select(section).select(".poverty-story-map"), data.bayBlockGroups, data.bay, data.neighbors);
    drawEducationStoryMap(d3.select(section).select(".education-story-map"), data.bayBlockGroups, data.bay, data.neighbors);
}

// Brings a map's dots in (the mixed batches drawDots made, so every colour comes in at once) over ms, in
// STORY_DOT_WAVES waves, or shows (on, ms = 0) or hides them at once. For a chapter's reveal.
function revealDots(dots, on, ms) {
    const waves = dotWaves(dots);
    const fadeMs = 0.4 * ms;                       // each wave's fade; the last one ends at ms
    waves.interrupt("reveal");
    if (on && ms) waves.style("opacity", 0).transition("reveal")
        .delay((d, i) => i * (ms - fadeMs) / Math.max(1, waves.size() - 1)).duration(fadeMs).style("opacity", 1);
    else waves.style("opacity", on ? 1 : 0);
}

// The waves: the first time, a map's dot paths (in the order they are drawn) are put into STORY_DOT_WAVES groups,
// g.dot-wave, one after another, so they are drawn in the same order. Each group is a layer of its own
// (style.css), so fading it in doesn't make the browser draw all its dots again for every frame.
function dotWaves(dots) {
    const paths = dots.nodes();
    if (!paths.length) return d3.selectAll([]);
    const parent = paths[0].parentNode;
    if (parent.classList.contains("dot-wave")) return d3.select(parent.parentNode).selectAll(":scope > .dot-wave");
    const waves = d3.range(STORY_DOT_WAVES).map(() => parent.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "g")));
    paths.forEach((path, i) => waves[Math.floor(i * STORY_DOT_WAVES / paths.length)].appendChild(path));
    return d3.selectAll(waves).attr("class", "dot-wave");
}

// The chapters, in order. map = the chapter's svg; heading = the text on its white strip (chapter 1 uses the
// left map's heading from pm25map.js); answer = its lines; card = the chart's card size and drawCard draws the
// chart in it, returning { bars, x, update }; barsFor(keep) = the chart's bars for the block groups in keep (a Set
// of GEOIDs, the lasso's selection, lasso.js; null = the whole Bay Area); reveal(on, ms), where a map has one,
// brings its dots in over revealMs (ms = 0: at once) or hides them.
// barsFor = { race, income, poverty, education }, each (keep) -> bars (drawStory).
function storyChapters(section, barsFor) {
    const raceBars = barsFor.race(null), incomeBars = barsFor.income(null);
    const povertyBars = barsFor.poverty(null), educationBars = barsFor.education(null);
    const inPoverty = povertyBars.find(d => d.label === "In poverty").diff;
    const noDiploma = educationBars[0].diff;          // less than high school
    const degree = educationBars[2].diff;             // bachelor's degree or higher
    return [
        {
            map: section.querySelector(".left-map"),
            question: "Who do you think is disproportionately affected by this pollution?",
            answer: ["Was your guess close?"],
            card: { width: RACE_CARD_WIDTH, height: RACE_CARD_HEIGHT },
            drawCard: (parent, CARD) => drawRaceCard(parent.append("g").attr("class", "legend county-chart"), raceBars, CARD),
            barsFor: barsFor.race,
            revealMs: STORY_DOTS_MS,
            reveal: (on, ms) => revealDots(d3.select(section).selectAll(".left-map .race-dots"), on, ms),
        },
        {
            map: section.querySelector(".income-story-map"),
            heading: "Median household income",
            question: "What do you think about income-based exposure?",
            answer: ["It's complicated...", "both ends are above average."],
            note: "Median household income describes the whole block group, not each household. Aggregation by "
                + "median hides the income inequality within each block group.",
            card: INCOME_STORY_CARD,
            drawCard: (parent, CARD) => drawDiffChart(parent, cardBox(CARD), "PM2.5 exposure by Income", incomeBars,
                                                      { barClass: "bar income-bar", labelRoom: 120 }),
            barsFor: barsFor.income,
        },
        {
            map: section.querySelector(".poverty-story-map"),
            heading: "Where people live, by poverty status",
            question: "So, we tried it with poverty data.",
            answer: ["And you guessed it."],
            note: "Poverty status is counted person by person. People below the poverty line are exposed to "
                + `${d3.format(".1f")(inPoverty)}% more PM2.5 from commuting than the Bay Area average.`,
            card: POVERTY_STORY_CARD,
            drawCard: (parent, CARD) => drawDiffChart(parent, cardBox(CARD), "PM2.5 exposure by Poverty", povertyBars,
                                                      { barClass: "bar", labelRoom: 132, tickStep: 2.5 }),
            barsFor: barsFor.poverty,
            revealMs: STORY_DOTS_MS,
            reveal: (on, ms) => revealDots(d3.select(section).selectAll(".poverty-story-map .poverty-dots"), on, ms),
        },
        {
            map: section.querySelector(".education-story-map"),
            heading: "Where adults live, by education",
            question: "What about education?",
            answer: ["Here too,", "both ends are above average."],
            note: `Adults without a high school diploma are exposed to ${d3.format(".1f")(noDiploma)}% more PM2.5 from `
                + `commuting than the Bay Area average, but adults with a bachelor's degree or higher are also `
                + `${d3.format(".1f")(degree)}% above it.`,
            card: EDUCATION_STORY_CARD,
            drawCard: (parent, CARD) => drawDiffChart(parent, cardBox(CARD), "PM2.5 exposure by Education", educationBars,
                                                      { barClass: "bar education-bar", labelRoom: 165, tickStep: 5 }),
            barsFor: barsFor.education,
            revealMs: STORY_DOTS_MS,
            reveal: (on, ms) => revealDots(d3.select(section).selectAll(".education-story-map .education-dots"), on, ms),
        },
    ];
}

// A card as drawDiffChart (income.js) takes it
const cardBox = CARD => ({ left: CARD.left, bottom: CARD.bottom, width: CARD.right - CARD.left, height: CARD.bottom - CARD.top });

// Draws the story's charts and words (called by pm25map.js, and again when the window changes size).
// data = the loaded data (pm25map.js): its block group shapes are what the lasso selects.
function drawStory(svg, pmByGeoid, bay, section, data) {
    return Promise.all([raceRowByGeoid, incomeData, educationByGeoid]).then(([rowByGeoid, incomeFiles, adultsByGeoid]) => {
        // measure the maps where they sit when they fill the left side (they are moved down while they scroll in)
        section.querySelectorAll(".left-map, .story-map").forEach(map => { map.style.transform = ""; });
        const sectionBox = section.getBoundingClientRect();
        const mapBox = svg.node().getBoundingClientRect();         // the PM2.5 map's svg
        const leftBox = section.querySelector(".left-map").getBoundingClientRect();
        const overlay = d3.select(section).select(".overlay");
        // Each chart's bars for the block groups in keep (null = all of them), compared with the average of
        // lassoAgainst(keep) (lasso.js: the selected area's or the Bay Area's)
        const blockGroups = raceBlockGroups(pmByGeoid, rowByGeoid);
        const only = keep => keep ? blockGroups.filter(d => keep.has(d.geoid)) : blockGroups;
        const bayAverage = populationWeighted(blockGroups);
        const chapters = storyChapters(section, {
            race: keep => raceBarData(only(keep), populationWeighted(only(lassoAgainst(keep)))),
            income: keep => incomeQuintileBars(pmByGeoid, incomeFiles, keep, lassoAgainst(keep)),
            poverty: keep => povertyStatusBars(pmByGeoid, incomeFiles, keep, lassoAgainst(keep)),
            education: keep => educationBars(pmByGeoid, adultsByGeoid, rowByGeoid, keep, lassoAgainst(keep)),
        });

        // Headings: chapter 1 has the left map's (pm25map.js); each later chapter gets a copy of it, with its
        // own text, on its own white strip. Each chapter's strip and heading go in an svg of their own
        // (svg.story-heading, on top of svg.headings), which moves with the chapter's map.
        const headingSvg = d3.select(section).select(".headings");
        d3.select(section).selectAll(".story-heading").remove();            // the last drawing's
        const leftParts = headingSvg.selectAll(".heading-part-0").nodes();
        chapters.forEach((chapter, i) => {
            const layer = section.insertBefore(document.createElementNS("http://www.w3.org/2000/svg", "svg"),
                                               section.querySelector(".overlay"));
            layer.setAttribute("class", `story-layer story-heading heading-chapter-${i + 1}`);
            leftParts.forEach(n => layer.appendChild(i ? n.cloneNode(true) : n));
            chapter.headingLayer = layer;
            if (i) d3.select(layer).selectAll("tspan").text(chapter.heading);
        });

        // The size of the questions, answers and headings: STORY_QUESTION_SIZE, kept small enough for each
        // heading to fit on its strip (24 px clear of its ends) ...
        let size = STORY_QUESTION_SIZE * introScale();
        const headings = d3.select(section).selectAll(".headings .heading, .story-heading .heading");
        headings.each(function () {
            const box = this.getBoundingClientRect();
            const strip = this.classList.contains("heading-part-1") ? mapBox : leftBox;
            const middle = box.left + box.width / 2;
            const room = 2 * Math.min(middle - strip.left, strip.right - middle) - 48;
            size = Math.min(size, parseFloat(getComputedStyle(this).fontSize) * room / box.width);
        });

        // The county panel: a white strip over the left side (like the headings' strip) and the county chart,
        // as big as fits in the space the race map takes on the left (its 9 counties), near the top
        const stripHeight = headingSvg.node().getBoundingClientRect().height;
        const countyLayer = d3.select(section).select(".county-layer");
        countyLayer.selectAll("*").remove();                                // the last drawing's
        const countyPanel = countyLayer.append("g").attr("class", "county-panel");
        countyPanel.append("rect")
            .attr("class", "heading-band")
            .attr("x", leftBox.left - sectionBox.left)
            .attr("width", leftBox.width)
            .attr("height", stripHeight);
        const counties = [...section.querySelectorAll(".left-map .county-border")].map(n => n.getBoundingClientRect());
        const raceMap = {
            left: d3.min(counties, b => b.left), right: d3.max(counties, b => b.right),
            top: d3.min(counties, b => b.top), bottom: d3.max(counties, b => b.bottom),
        };
        const kCounty = 0.92 * Math.min((raceMap.right - raceMap.left) / COUNTY_CARD_WIDTH,
                                        (raceMap.bottom - raceMap.top) / COUNTY_STORY_HEIGHT);
        const countyCenter = {
            x: (raceMap.left + raceMap.right) / 2 - sectionBox.left,
            y: stripHeight + COUNTY_STORY_TOP * sectionBox.height + kCounty * COUNTY_STORY_HEIGHT / 2,
        };
        const COUNTY = { left: countyCenter.x - COUNTY_CARD_WIDTH / 2, top: countyCenter.y - COUNTY_STORY_HEIGHT / 2,
                         height: COUNTY_STORY_HEIGHT };
        COUNTY.right = COUNTY.left + COUNTY_CARD_WIDTH;
        COUNTY.bottom = COUNTY.top + COUNTY_STORY_HEIGHT;
        const countyChart = countyPanel.append("g").attr("class", "legend county-chart")
            .attr("transform", `translate(${countyCenter.x}, ${countyCenter.y}) scale(${kCounty}) translate(${-countyCenter.x}, ${-countyCenter.y})`);
        const county = drawCountyCard(countyChart, countyBarData(blockGroups, bay), bayAverage, COUNTY, { gap: COUNTY_STORY_GAP });

        // ... and small enough for every chapter (storyFitter), the same for all of them (the notes too:
        // STORY_NOTE_SIZE, smaller where needed, the same for all chapters). The chart cards are STORY_CARD_SCALE
        // times the maps' scale, or less (down to 1) where the words would otherwise have to get smaller.
        const measurer = overlay.append("text").attr("class", "story-question");
        const fit = storyFitter(section, mapBox, measurer);
        const fitAll = scale => {
            const k = scale * Math.min(mapBox.width, mapBox.height) / HEIGHT;   // screen pixels per card unit
            let s = size, n = STORY_NOTE_SIZE * introScale();
            for (let pass = 0; pass < 2; pass++) {
                const fits = chapters.map(chapter => fit(chapter, s, n, k));
                s = d3.min(fits, f => f.size);
                n = d3.min(fits, f => f.noteSize);
            }
            return { k, size: s, noteSize: n };
        };
        const plain = fitAll(1);
        let chosen = plain;
        for (let scale = STORY_CARD_SCALE; scale > 1.001; scale -= 0.05) {
            const option = fitAll(scale);
            if (option.size >= plain.size - 0.5 && option.noteSize >= plain.noteSize - 0.5) { chosen = option; break; }
        }
        const { k, noteSize } = chosen;
        size = chosen.size;
        // the answers, cards and notes of all chapters share one left edge (the leftmost of them), so they stay
        // in the same place from one chapter to the next
        const own = chapters.map(chapter => fit(chapter, size, noteSize, k, false));
        const blockLeft = d3.min(own, at => Math.min(at.answerLeft, at.cardLeft));
        const layouts = chapters.map(chapter => fit(chapter, size, noteSize, k, false, blockLeft));
        measurer.remove();
        headings.style("font-size", `${size}px`);

        // The note under the county card, left-aligned with the card and broken into lines no wider than it (the
        // card is kCounty screen pixels per unit, centred on countyCenter), 1 px smaller at a time until it fits
        // above the section's bottom
        const noteLeft = countyCenter.x - kCounty * COUNTY_CARD_WIDTH / 2;
        const noteTop = countyCenter.y + kCounty * COUNTY_STORY_HEIGHT / 2 + 0.4 * size;
        const countyNote = countyPanel.append("text").attr("class", "story-note county-note");
        for (let n = STORY_NOTE_SIZE * introScale(); ; n--) {
            countyNote.attr("font-size", n).selectAll("tspan").remove();
            let noteLine = countyNote.append("tspan");
            for (const word of COUNTY_NOTE.split(" ")) {
                const before = noteLine.text();
                noteLine.text(before ? `${before} ${word}` : word);
                if (before && noteLine.node().getComputedTextLength() > kCounty * COUNTY_CARD_WIDTH) {
                    noteLine.text(before);
                    noteLine = countyNote.append("tspan").text(word);
                }
            }
            const lines = countyNote.selectAll("tspan")
                .attr("x", noteLeft)
                .attr("y", (d, i) => noteTop + (i + 0.8) * 1.35 * n);
            if (noteTop + lines.size() * 1.35 * n <= sectionBox.height - 8 || n <= STORY_NOTE_MIN) break;
        }

        // A thin line down the left edge of the PM2.5 map: the left side scrolls, the PM2.5 map stays
        overlay.append("line")
            .attr("class", "story-divider")
            .attr("x1", mapBox.left - sectionBox.left).attr("x2", mapBox.left - sectionBox.left)
            .attr("y1", 0).attr("y2", sectionBox.height);

        // Each chapter's question, answer, chart and note. Text: one <tspan> per line (data = the whole line, for
        // the typing)
        const writeLines = (lines, top, x, s, cls, lineHeight) => {
            const text = overlay.append("text").attr("class", cls).attr("font-size", s);
            text.selectAll("tspan").data(lines).join("tspan")
                .attr("x", x - sectionBox.left)
                .attr("y", (d, i) => top - sectionBox.top + (i + 0.8) * lineHeight)
                .text(d => d);
            return text;
        };
        chapters.forEach((chapter, i) => {
            const at = layouts[i];
            chapter.questionText = writeLines(at.questionLines, at.questionTop, at.left, size, "story-question", 1.25 * size);
            chapter.answerText = writeLines(chapter.answer, at.answerTop, at.answerLeft, size, "story-question", 1.25 * size);
            chapter.noteText = writeLines(at.noteLines, at.noteTop, at.cardLeft, at.noteSize, "story-note", 1.35 * at.noteSize);
            // the chart, drawn in the card's own units and scaled around its top-left corner
            const CARD = { left: at.cardLeft - sectionBox.left, top: at.cardTop - sectionBox.top };
            CARD.right = CARD.left + chapter.card.width;
            CARD.bottom = CARD.top + chapter.card.height;
            chapter.chart = overlay.append("g")
                .attr("transform", `translate(${CARD.left}, ${CARD.top}) scale(${k}) translate(${-CARD.left}, ${-CARD.top})`);
            const drawn = chapter.drawCard(chapter.chart, CARD);
            chapter.bars = drawn.bars;
            chapter.x = drawn.x;
            chapter.update = drawn.update;
        });

        storySteps(section, {
            countyLayer: countyLayer.node(), countyBars: county.bars, countyWidth: d => county.x(d.avg) - county.x(0),
            chapters, lasso: storyLasso(section, data.bayBlockGroups, bay),
        });
    });
}

// Returns fit(chapter, size, noteSize, k, shrink = true): where the chapter's words and chart go in the water of the
// PM2.5 map, at these font sizes, with the chart's card k screen pixels per card unit (the words made smaller, with
// shrink, until they fit). Returns { size, questionLines, questionTop, left, answerTop, answerLeft, cardTop,
// cardLeft, noteLines, noteTop, noteSize } (screen pixels).
function storyFitter(section, mapBox, measurer) {
    const pad = STORY_QUESTION_SIZE * introScale() / 2;           // space kept from the land
    const leftmost = mapBox.left + Math.max(20, pad);              // just right of the left side

    // Where the land starts on the PM2.5 map, from the left, in 4 px bands of height (screen pixels). The
    // leftmost land in a band is on a county outline, so points every 3 px along the outlines of the 9 counties
    // and of the grey neighbouring ones (Santa Cruz County, south of San Mateo, reaches the water too) find it
    // (small islands too).
    const BAND = 4;
    const landStart = new Map();                                   // band -> x
    section.querySelectorAll(".pm25-map .county-border, .pm25-map .neighbor").forEach(path => {
        if (!path.getAttribute("d")) return;                       // a neighbour wholly off the map has no outline
        const m = path.getScreenCTM();
        const step = 3 / Math.hypot(m.a, m.b);                     // 3 screen px, in the path's units
        for (let l = 0, length = path.getTotalLength(); l <= length; l += step) {
            const p = path.getPointAtLength(l);
            const x = m.a * p.x + m.c * p.y + m.e;
            const band = Math.floor((m.b * p.x + m.d * p.y + m.f) / BAND);
            if (x < (landStart.get(band) ?? Infinity)) landStart.set(band, x);
        }
    });
    // how wide the water is, from leftmost to the land, beside a block from top to top + height
    const room = (top, height) => d3.min(d3.range(Math.floor((top - pad) / BAND), Math.floor((top + height + pad) / BAND) + 1),
        band => landStart.get(band) ?? mapBox.right) - pad - leftmost;

    // a text's width at font size s, in the questions' bold letters (cls = "story-note": the notes' plain ones)
    const measure = (words, s, cls = "story-question") => {
        measurer.attr("class", cls).attr("font-size", s).text(words);
        return measurer.node().getComputedTextLength();
    };
    // lines no wider than `width`, filled word by word
    const wrap = (text, width, s) => text.split(" ").reduce((lines, word) => {
        const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : null;
        if (longer && measure(longer, s) <= width) lines[lines.length - 1] = longer;
        else lines.push(word);
        return lines;
    }, []);

    // The question: at the height closest to STORY_QUESTION_MIDDLE where the water beside it is wide enough for
    // it in at most STORY_QUESTION_LINES lines (where it never is: the widest spot, and smaller letters) ...
    const placeQuestion = (text, s, shrink) => {
        const target = mapBox.top + STORY_QUESTION_MIDDLE * mapBox.height;
        const place = () => {
            const lineHeight = 1.25 * s;
            const blockHeight = STORY_QUESTION_LINES * lineHeight;
            const longestWord = d3.max(text.split(" "), w => measure(w, s));
            const tries = d3.range(0, mapBox.height, 8).flatMap(d => [target + d, target - d])
                .filter(m => m - blockHeight / 2 > mapBox.top + 10 && m + blockHeight / 2 < mapBox.bottom - 10);
            let widest = { m: target, width: 0 };
            for (const m of tries) {
                const width = room(m - blockHeight / 2, blockHeight);
                if (width > widest.width) widest = { m, width };
                if (width < longestWord) continue;
                const lines = wrap(text, width, s);
                if (lines.length <= STORY_QUESTION_LINES) return { lines, top: m - lines.length * lineHeight / 2 };
            }
            return widest;
        };
        let spot = place();
        while (shrink && !spot.lines && s > STORY_QUESTION_MIN) {
            s = Math.max(STORY_QUESTION_MIN, s * Math.max(0.8, Math.min(0.97, spot.width / d3.max(text.split(" "), w => measure(w, s)))));
            spot = place();
        }
        if (!spot.lines) spot = { lines: wrap(text, Math.max(spot.width, 100), s), top: spot.m - 2 * 1.25 * s };
        // ... moved right, to the middle of the water beside it
        const widest = d3.max(spot.lines, line => measure(line, s));
        const spare = room(spot.top, spot.lines.length * 1.25 * s) - widest;
        return { s, lines: spot.lines, top: spot.top, left: leftmost + Math.max(0, spare / 2) };
    };

    // The answer with the chart's card under it, and the note under the card: at the height closest to the
    // question's top where the water beside them is wide enough (where it never is: smaller letters, at the
    // spot that fits best). The answer is checked from its letters' top to their bottom, about 0.25 to 1.2 of
    // the size under the top of each line.
    let k = 1;                                                     // set by fit()
    const cardSize = chapter => ({ width: chapter.card.width * k, height: chapter.card.height * k });

    // The note: font size n, starting at the card's left edge, each line as wide as the water beside it (at most
    // twice the card's width), so the lines get longer where the coast moves away. The words' widths are measured
    // once per size, and the lines are filled by adding them up.
    const wordWidths = new Map();
    const noteAt = (chapter, n, top, left) => {
        if (!chapter.note) return { lines: [], height: 0, fits: true };
        const key = `${n}|${chapter.note}`;
        if (!wordWidths.has(key)) {
            const words = chapter.note.split(" ");
            const plain = w => measure(w, n, "story-note");
            wordWidths.set(key, { words, widths: words.map(plain), space: plain("a a") - plain("aa") });
        }
        const { words, widths, space } = wordWidths.get(key);
        const lineHeight = 1.35 * n, most = 2 * cardSize(chapter).width;
        const widthAt = row => Math.min(most, room(top + row * lineHeight, lineHeight) - (left - leftmost));
        const lines = [];
        let line = [], width = 0, fits = true;
        words.forEach((word, i) => {
            if (line.length && width + space + widths[i] > widthAt(lines.length)) {
                lines.push(line.join(" "));
                line = [];
                width = 0;
            }
            width += (line.length ? space : 0) + widths[i];
            line.push(word);
            if (width > widthAt(lines.length)) fits = false;    // one word wider than the water
        });
        lines.push(line.join(" "));
        return { lines, height: lines.length * lineHeight, fits };
    };

    // Returns { top, score, chartFits }: score >= 1 when the answer fits; chartFits when the card and the note fit
    const placeAnswer = (chapter, s, n, questionTop, left) => {
        const card = cardSize(chapter);
        const lineHeight = 1.25 * s, gap = 0.4 * s;
        const answerHeight = (chapter.answer.length - 1) * lineHeight + 0.95 * s;
        const width = d3.max(chapter.answer, line => measure(line, s));
        const head = chapter.answer.length * lineHeight + gap;      // the answer and the space under it
        let best = null;
        for (const t of d3.range(0, mapBox.height, 4).flatMap(d => [questionTop + d, questionTop - d])) {
            if (t < mapBox.top + 12) continue;
            const noteTop = t + head + card.height + gap;
            const note = noteAt(chapter, n, noteTop, left);
            if ((note.lines.length ? noteTop + note.height : t + head + card.height) > mapBox.bottom - 8) continue;
            const chartFits = room(t + head, card.height) >= card.width && note.fits;
            const score = room(t + 0.25 * s, answerHeight) / width;
            if (chartFits && score >= 1) return { top: t, score, chartFits };
            // where the chart doesn't fit, smaller letters might make room
            const option = { top: t, score: chartFits ? score : Math.min(score, 0.98), chartFits };
            if (!best || option.chartFits > best.chartFits || (option.chartFits === best.chartFits && option.score > best.score)) best = option;
        }
        return best || { top: mapBox.top + 12, score: 0.9, chartFits: false };   // too tall for the map
    };

    // fit(chapter, size, noteSize, cardScale, shrink, blockLeft): with shrink, where the card and the note don't
    // fit, the note gets smaller first (down to STORY_NOTE_MIN px), then the answer; where the answer is too wide,
    // the answer gets smaller. The question then gets the answer's size. blockLeft (screen pixels), if given,
    // moves the answer, card and note left to it (more room for them, never less).
    return (chapter, size, noteSize, cardScale, shrink = true, blockLeft = null) => {
        k = cardScale;
        let s = size, n = noteSize;
        let question = placeQuestion(chapter.question, s, shrink);
        s = question.s;
        let answer = placeAnswer(chapter, s, n, question.top, question.left);
        if (shrink && answer.score < 1) {
            while (answer.score < 1 && s > STORY_QUESTION_MIN) {
                if (!answer.chartFits && chapter.note && n > STORY_NOTE_MIN) n = Math.max(STORY_NOTE_MIN, 0.95 * n);
                else s = Math.max(STORY_QUESTION_MIN, s * Math.max(0.8, Math.min(0.97, answer.score)));
                answer = placeAnswer(chapter, s, n, question.top, question.left);
            }
            // the question in the same size as the answer
            question = placeQuestion(chapter.question, s, false);
            answer = placeAnswer(chapter, s, n, question.top, question.left);
        }
        const card = cardSize(chapter);
        const lineHeight = 1.25 * s;
        const answerWidth = d3.max(chapter.answer, line => measure(line, s));
        let answerLeft = Math.max(leftmost, Math.min(question.left,
            leftmost + room(answer.top + 0.25 * s, (chapter.answer.length - 1) * lineHeight + 0.95 * s) - answerWidth));
        const cardTop = answer.top + chapter.answer.length * lineHeight + 0.4 * s;
        let cardLeft = Math.max(leftmost, Math.min(answerLeft, leftmost + room(cardTop, card.height) - card.width));
        if (blockLeft !== null) answerLeft = cardLeft = Math.max(leftmost, Math.min(blockLeft, answerLeft, cardLeft));
        const noteTop = cardTop + card.height + 0.4 * s;
        return {
            size: s, noteSize: n, questionLines: question.lines, questionTop: question.top, left: question.left,
            answerTop: answer.top, answerLeft, cardTop, cardLeft,
            noteLines: noteAt(chapter, n, noteTop, cardLeft).lines, noteTop,
        };
    };
}

// The story's scrolling. p = how far the pinned section has scrolled since it reached the top of the
// screen (div.story-scroll's top, upwards). Chapter i (from 0) starts at i x (section height + screen height):
// its map scrolls in over the section's height, pixel by pixel with the scrolling, then come half a screen of
// question and half a screen of answer. The step is { chapter, phase }: phase "before" while the section is
// still low on the screen, then "slide", "question" and "answer". The section is drawn again when the window
// changes size, so the scroll listener is added once and works on the latest drawing (story.parts). The
// moving is done once per frame (requestAnimationFrame), however many scroll events come in.
function storySteps(section, parts) {
    const scroller = section.closest(".story-scroll");
    const story = section.story || (section.story = { step: null, revealed: [] });
    const update = animate => {
        const { chapters, countyLayer } = story.parts;
        // read everything first (moving things after a read would make the browser lay the page out again)
        const p = scroller ? -scroller.getBoundingClientRect().top : section.clientHeight;
        const S = section.clientHeight, H = window.innerHeight;
        const start = i => i * (S + H);
        // the stack on the left: everything goes up by how far the maps have scrolled in
        const up = d3.sum(chapters, (chapter, i) => Math.max(0, Math.min(S, p - start(i))));
        countyLayer.style.transform = `translateY(${-up}px)`;
        chapters.forEach((chapter, i) => {
            const y = `translateY(${(i + 1) * S - up}px)`;
            chapter.map.style.transform = y;
            chapter.headingLayer.style.transform = y;
            // a map's dots go once the map is off the screen again, to come in again next time
            if (chapter.reveal && p <= start(i) && story.revealed[i]) {
                chapter.reveal(false, 0);
                story.revealed[i] = false;
            }
        });
        // the step
        let step = { chapter: 0, phase: "before" };
        if (p >= -H / 2) {
            const i = Math.max(0, d3.range(chapters.length).findLast(i => p >= start(i)) ?? 0);
            const into = p - start(i);
            step = { chapter: i, phase: into >= S + H / 2 ? "answer" : into >= S - 1 ? "question" : "slide" };
        }
        const changed = !story.step || step.chapter !== story.step.chapter || step.phase !== story.step.phase;
        if (!animate || changed) {
            showStoryStep(story, animate ? story.step : step, step, animate);
            story.step = step;
        }
    };
    if (!story.listening) {
        story.listening = true;
        let waiting = false;
        window.addEventListener("scroll", () => {
            if (waiting) return;
            waiting = true;
            requestAnimationFrame(() => { waiting = false; update(true); });
        }, { passive: true });
    }
    story.parts = parts;
    update(false);                                        // the new drawing shows the step at once
}

// Goes from step `from` to step `to`; animate = false shows `to` at once
function showStoryStep(story, from, to, animate) {
    const { countyBars, countyWidth, chapters } = story.parts;
    const FADE_MS = animate ? 300 : 0;       // what goes out
    const GROW_MS = animate ? 700 : 0;       // bars growing
    const fade = (sel, on, delay = 0) => sel.transition("fade").delay(delay).duration(FADE_MS).style("opacity", on ? 1 : 0);
    const show = (sel, on) => sel.interrupt("fade").style("opacity", on ? 1 : 0);
    const whole = text => { text.interrupt("type"); text.selectAll("tspan").text(d => d); };
    const barsAt = (chapter, grow, delay = 0) => {
        const { bars, x } = chapter;
        const to = sel => sel.attr("x", d => x(Math.min(0, d.diff))).attr("width", d => Math.abs(x(d.diff) - x(0)));
        bars.interrupt();
        if (grow) to(bars.attr("x", x(0)).attr("width", 0).transition().delay(delay).duration(GROW_MS));
        else to(bars);
    };

    // County bars: at 0 before the section comes up, growing as it does
    if (to.phase === "before") countyBars.interrupt().attr("width", 0);
    else if (animate && from.phase === "before") countyBars.interrupt().attr("width", 0).transition().duration(GROW_MS).attr("width", countyWidth);
    else if (!animate) countyBars.interrupt().attr("width", countyWidth);

    chapters.forEach((chapter, i) => {
        const { questionText, answerText, chart, noteText } = chapter;
        const mapFull = to.chapter > i || (to.chapter === i && (to.phase === "question" || to.phase === "answer"));
        const questionOn = to.chapter === i && to.phase === "question";
        const answerOn = to.chapter === i && to.phase === "answer";

        if (!animate) {
            if (chapter.reveal) chapter.reveal(mapFull, 0);
            story.revealed[i] = mapFull;
            whole(questionText);
            whole(answerText);
            show(questionText, questionOn);
            [answerText, chart, noteText].forEach(sel => show(sel, answerOn));
            barsAt(chapter, false);
            return;
        }
        const was = phase => from.chapter === i && from.phase === phase;

        // The map's dots come in once the map fills the left side; the question waits for them
        let revealMs = 0;
        if (chapter.reveal && mapFull && !story.revealed[i]) {
            revealMs = chapter.revealMs;
            chapter.reveal(true, revealMs);
            story.revealed[i] = true;
        }

        if (questionOn && !was("question")) {
            if (was("answer")) {                         // coming back: the question comes back whole
                answerText.interrupt("type");
                [answerText, chart, noteText].forEach(sel => fade(sel, false));
                whole(questionText);
                fade(questionText, true, FADE_MS);
            } else {                                     // typed letter by letter, after the map's dots
                show(questionText, true);
                typeLines(questionText, revealMs);
            }
        } else if (answerOn && !was("answer")) {
            if (from.chapter > i) {                       // coming back from the next chapter: all of it at once
                whole(answerText);
                [answerText, chart, noteText].forEach(sel => fade(sel, true, FADE_MS));
                barsAt(chapter, false);
            } else {                                     // the question erased, the answer typed, the chart in
                const erase = was("question") ? eraseLines(questionText) : (show(questionText, false), 0);
                const typing = d3.sum(chapter.answer, line => line.length) * STORY_TYPE_MS;
                show(answerText, true);
                typeLines(answerText, erase);
                fade(chart, true, erase);
                barsAt(chapter, true, erase + FADE_MS);
                fade(noteText, true, erase + typing);
            }
        } else if (!questionOn && !answerOn) {            // leaving this chapter's question or answer
            if (was("question")) { questionText.interrupt("type"); fade(questionText, false); }
            if (was("answer")) { answerText.interrupt("type"); [answerText, chart, noteText].forEach(sel => fade(sel, false)); }
        }
    });

    // The lasso works on the map whose chart is showing (lasso.js)
    story.parts.lasso.follow(to.phase === "answer" ? chapters[to.chapter] : null, FADE_MS);
}

// Types the lines of `text` (its <tspan>s, data = each whole line) letter by letter, after `delay` ms
function typeLines(text, delay) {
    const tspans = text.selectAll("tspan");
    const total = d3.sum(tspans.data(), d => d.length);
    text.interrupt("type");
    tspans.text("");
    text.transition("type").delay(delay).duration(total * STORY_TYPE_MS).ease(d3.easeLinear)
        .tween("type", () => k => {
            let left = Math.round(k * total);
            tspans.each(function (d) {
                this.textContent = d.slice(0, Math.max(0, Math.min(d.length, left)));
                left -= d.length;
            });
        });
}

// Erases the letters of `text` (as much of it as is typed now) from the end. Returns how long it takes (ms).
function eraseLines(text) {
    const tspans = text.selectAll("tspan");
    const now = tspans.nodes().map(n => n.textContent);
    const total = d3.sum(now, s => s.length);
    text.interrupt("type");
    text.transition("type").duration(total * STORY_ERASE_MS).ease(d3.easeLinear)
        .tween("type", () => k => {
            let left = Math.round((1 - k) * total);
            tspans.each(function (d, i) {
                this.textContent = now[i].slice(0, Math.max(0, Math.min(now[i].length, left)));
                left -= now[i].length;
            });
        });
    return total * STORY_ERASE_MS;
}
