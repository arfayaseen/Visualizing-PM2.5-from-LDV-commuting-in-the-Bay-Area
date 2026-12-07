// The intro: 3 screens in 5 scroll steps, before the visuals. One svg (div.intro-stage) stays pinned to the
// window (position: sticky) while 5 empty div.intro-step scroll past it; the step the reader is on picks
// what the svg shows, and the change is animated. After the last step the svg scrolls away with the page.
//   1 Why it matters, in 3 steps (the question alone; the question moves up and the paragraph comes in;
//     the numbers count up). The paragraph comes in after a quarter of a screen of scrolling (the first step
//     div is 75vh: div.intro-step.first), and each later change after half a screen (the steps of the
//     paragraph, the numbers and screen 2 are 50vh: div.intro-step.short).
//   2 The two research questions
//   3 The three models in a chain (only the PM2.5 box is coloured: PM2.5 is the focus)
// The method details (the emissions steps and how InMAP works) go in the report.
// The svg has a fixed design size (INTRO_W x INTRO_H), scaled to the window like the stress test.

const INTRO_W = 1440;
const INTRO_H = 775;
const INTRO_WHY_STEPS = 3;                       // scroll steps on screen 1 (so 5 div.intro-step in index.html)
const INTRO_MS = 700;                            // length of the animations between screens
const INTRO_COUNT_MS = 2200;                     // length of the count-up of the two numbers on screen 1
const INTRO_COUNT_START = 100;                   // the count-up starts here and grows by the same factor each moment
// Screen 1 uses two font sizes (style.css): INTRO_HEADING_SIZE for the question and the two numbers, and
// INTRO_TEXT_SIZE for the paragraph, the labels and the last line
const INTRO_HEADING_SIZE = 40;
const INTRO_TEXT_SIZE = 24;

// Screen 1: the question, the paragraph, the two numbers and the last line
const INTRO_QUESTION = ["When you drive from your home to your workplace,", "where do the emissions from your car go?"];
const INTRO_WHY = "Vehicle exhaust and tire wear release fine particulate matter (PM2.5) and gaseous pollutants that can react in the atmosphere to form secondary PM2.5. These particles are less than 2.5 micrometers in diameter (average human hair is 70 micrometers in diameter!). Their exceptionally small size allows them to penetrate deeper regions of the lungs and enter the bloodstream, which makes PM2.5 exposure increase the risk of cardiovascular and respiratory disease, and cancers.";
const INTRO_COUNTS = [
    { x: 450, low: 85000, high: 200000, lines: ["excess deaths per year in the US", "caused by PM2.5"] },
    { x: 990, low: 12000, high: 31000, lines: ["premature deaths in 2011 in the US", "caused by on-road vehicle emissions"] },
];
const INTRO_LAST_LINE = "And some communities are more exposed to it than others.";

// Screen 2: the line above, the two questions (the second, the next step, in grey) and the
// line below
const INTRO_ASK = "So, we ask two questions";
const INTRO_QUESTIONS = [
    "How is the PM2.5 from light-duty vehicle (LDV) commuting in the San Francisco Bay Area distributed across different population groups?",
    "How would different EV adoption scenarios and policies change these PM2.5 concentrations and their distribution across population groups?",
];
const INTRO_ANSWER = "The upcoming visualizations answer the first question and help us decide the direction for the second.";

// Screen 3: the line above and the three models. The fleet turnover and emissions boxes look
// the same (light grey, with a grey outline and dark grey text), because the focus is PM2.5;
// result = the PM2.5 box, in the PM2.5 map's lightest orange
const INTRO_MODELS_TEXT = "Answering the two questions requires three models. Our modelled PM2.5 is based on the Bay Area's 2022 fleet mix. In future, we will assess different fleet mix scenarios with the fleet turnover model.";
const INTRO_CHAIN = [
    { title: "Fleet Turnover Model", sub: "Registered cars in an area and their future predictions" },
    { title: "Commuting Emissions", sub: "Estimated from 2022 home-to-work trips and registered vehicles" },
    { title: "PM2.5 Concentrations", sub: "InMAP tracks where the wind carries the emissions and how they form PM2.5", result: true },
];
const INTRO_BOX = { w: 340, h: 210, gap: 90, y: 350 };              // the three boxes
// The block arrows between the boxes: the shaft's height and the head's height as shares of the arrow's
// length, and the share of the length that is shaft (the colour is .intro-chain-arrow in style.css)
const INTRO_ARROW = { shaft: 0.47, head: 0.9, shaftLength: 0.55 };

// The intro needs no data, so it is drawn right away (this file loads at the end of the page, after d3)
drawIntro();

function drawIntro() {
    const section = document.getElementById("intro");
    if (!section) return;
    const svg = d3.select(section).select(".intro-chart")
        .attr("viewBox", [0, 0, INTRO_W, INTRO_H])
        .attr("preserveAspectRatio", "xMidYMid meet");

    // One <g> per screen; show(screen) fades them in and out
    const why = drawWhy(svg.append("g").attr("class", "intro-why"));
    const questions = drawQuestions(svg.append("g").attr("class", "intro-questions"));
    const chain = drawChain(svg.append("g").attr("class", "intro-chain"));

    // screen = 1-3; phase = the step within screen 1 (1-3)
    function show(screen, phase, animate = true) {
        const t = d3.transition().duration(animate ? INTRO_MS : 0);
        const wait = animate ? INTRO_MS / 2 : 0;          // what comes in waits for what goes out
        introFade(why, screen === 1, t, wait);
        why.update(screen === 1 ? phase : INTRO_WHY_STEPS, t, animate);
        introFade(questions, screen === 2, t, wait);
        introFade(chain, screen === 3, t, wait);
    }

    // The step the reader is on: the last step div whose top has passed the middle of the window (the
    // step divs can have different heights)
    const stepDivs = [...section.querySelectorAll(".intro-step")];
    let current = -1;
    const onScroll = () => {
        const middle = window.innerHeight / 2;
        const step = Math.max(0, d3.max(stepDivs, (div, i) => div.getBoundingClientRect().top <= middle ? i : 0));
        if (step !== current) {
            const screen = step < INTRO_WHY_STEPS ? 1 : step - INTRO_WHY_STEPS + 2;
            show(screen, Math.min(step + 1, INTRO_WHY_STEPS), current !== -1);
            current = step;
        }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
}

// Screen 1, in 3 steps: (1) the question alone, big, in the middle; (2) the question moves up and gets
// smaller, and the paragraph comes in; (3) the paragraph moves up (same font size), and the two numbers
// count up, with the last line
function drawWhy(g) {
    // the question, in two lines
    const question = g.append("g").attr("class", "intro-question-big");
    question.selectAll("text").data(INTRO_QUESTION).join("text")
        .attr("class", "intro-heading")
        .attr("y", (d, i) => i * 1.25 * INTRO_HEADING_SIZE)
        .text(d => d);

    const paragraph = g.append("g").attr("class", "intro-why-text");
    introWrap(paragraph, INTRO_WHY, { x: 0, y: 0, width: 1100, size: INTRO_TEXT_SIZE, lineHeight: 1.45 });

    const counts = g.append("g").attr("class", "intro-counts");
    const count = counts.selectAll("g.intro-count").data(INTRO_COUNTS).join("g")
        .attr("class", "intro-count")
        .attr("transform", d => `translate(${d.x}, 500)`);   // the numbers' baseline
    const numbers = count.append("text").attr("class", "intro-big-number");
    count.append("text")
        .attr("class", "intro-count-label")
        .attr("y", 40)
        .selectAll("tspan").data(d => d.lines).join("tspan")
            .attr("x", 0)
            .attr("dy", (d, i) => i === 0 ? 0 : "1.35em")
            .text(d => d);
    counts.append("text")
        .attr("class", "intro-strong")
        .attr("x", INTRO_W / 2).attr("y", 670)
        .text(INTRO_LAST_LINE);

    // "Scroll down" and an arrow beside it, as tall as the capital letters, the two centred together
    const cue = g.append("g").attr("class", "intro-scroll-cue");
    const cueWords = cue.append("text").attr("y", 712).text("Scroll down");
    const capHeight = 0.72 * parseFloat(getComputedStyle(cueWords.node()).fontSize);
    const ARROW_GAP = 8, ARROW_HEAD = 4;
    const wordsWidth = cueWords.node().getComputedTextLength();
    const arrowX = INTRO_W / 2 + (wordsWidth + ARROW_GAP) / 2;
    cueWords.attr("x", arrowX - ARROW_GAP - wordsWidth / 2);
    cue.append("path")
        .attr("d", `M${arrowX},${712 - capHeight}V712M${arrowX - ARROW_HEAD},${712 - ARROW_HEAD}L${arrowX},712L${arrowX + ARROW_HEAD},${712 - ARROW_HEAD}`);

    // The count-up grows geometrically from INTRO_COUNT_START (t = 0) to the real value (t = 1), so it
    // passes through the hundreds and the thousands before reaching the tens of thousands
    const format = d3.format(",");
    const grow = (value, t) => Math.round(INTRO_COUNT_START * Math.pow(value / INTRO_COUNT_START, t));
    const range = (d, t) => `${format(grow(d.low, t))}-${format(grow(d.high, t))}`;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let counted = false;

    // Where everything sits in each step: question (x, y, scale), paragraph (x, y, scale)
    const LAYOUT = {
        1: { question: [INTRO_W / 2, 365, 1.3], paragraph: [170, 350, 1], text: 0, counts: 0 },
        2: { question: [INTRO_W / 2, 125, 1], paragraph: [170, 280, 1], text: 1, counts: 0 },
        3: { question: [INTRO_W / 2, 125, 1], paragraph: [170, 255, 1], text: 1, counts: 1 },
    };
    g.update = (phase, t, animate) => {
        const L = LAYOUT[phase];
        question.transition(t).attr("transform", `translate(${L.question[0]}, ${L.question[1]}) scale(${L.question[2]})`);
        paragraph.transition(t)
            .attr("transform", `translate(${L.paragraph[0]}, ${L.paragraph[1]}) scale(${L.paragraph[2]})`)
            .attr("opacity", L.text);
        counts.transition(t).attr("opacity", L.counts);
        cue.transition(t).attr("opacity", phase === 1 ? 1 : 0);
        // the numbers count up from 100 each time step 3 is reached
        if (L.counts && !counted) {
            counted = true;
            if (!animate || reduceMotion) numbers.interrupt().text(d => range(d, 1));
            else numbers.text(d => range(d, 0))
                .transition().delay(300).duration(INTRO_COUNT_MS).ease(d3.easeSinInOut)
                .tween("text", function (d) { return k => { this.textContent = range(d, k); }; });
        }
        if (!L.counts) counted = false;
    };
    g.update(1, d3.transition().duration(0), false);
    return g;
}

// Screen 2: the two research questions, numbered; the second (EV scenarios) is the next step, so it is grey
function drawQuestions(g) {
    introWrap(g, INTRO_ASK, { x: INTRO_W / 2, y: 130, width: 1100, size: 24, anchor: "middle" });
    const q = g.selectAll("g.intro-question").data(INTRO_QUESTIONS).join("g")
        .attr("class", (d, i) => i === 1 ? "intro-question next" : "intro-question")
        .attr("transform", (d, i) => `translate(260, ${i === 0 ? 260 : 440})`);
    // the number in a circle, centred on the height of the question's lines
    q.each(function (d, i) {
        const item = d3.select(this);
        introWrap(item, d, { x: 20, y: 0, width: 960, size: 30, lineHeight: 1.3 });
        const box = item.select("text").node().getBBox();
        const middle = box.y + box.height / 2;
        item.append("circle").attr("cx", -50).attr("cy", middle).attr("r", 30);
        item.append("text").attr("class", "intro-question-number").attr("x", -50).attr("y", middle).text(i + 1);
    });
    introWrap(g, INTRO_ANSWER, { x: INTRO_W / 2, y: 640, width: 1100, size: 24, anchor: "middle" });
    introFade(g, false, d3.transition().duration(0));
    return g;
}

// Screen 3: the line above and the three boxes in a row, joined by block arrows
function drawChain(g) {
    introWrap(g, INTRO_MODELS_TEXT, { x: INTRO_W / 2, y: 215, width: 1060, size: 24, anchor: "middle" });   // just above the boxes

    const left = (INTRO_W - (3 * INTRO_BOX.w + 2 * INTRO_BOX.gap)) / 2;
    const boxX = i => left + i * (INTRO_BOX.w + INTRO_BOX.gap);
    const midY = INTRO_BOX.y + INTRO_BOX.h / 2;
    const arrow = i => {
        const x0 = boxX(i) + INTRO_BOX.w + 14, x1 = boxX(i + 1) - 14, length = x1 - x0;
        const shaft = INTRO_ARROW.shaft * length / 2, head = INTRO_ARROW.head * length / 2;
        const neck = x0 + INTRO_ARROW.shaftLength * length;
        return `M${x0},${midY - shaft}H${neck}V${midY - head}L${x1},${midY}L${neck},${midY + head}V${midY + shaft}H${x0}Z`;
    };
    g.selectAll("path.intro-chain-arrow").data([0, 1]).join("path")
        .attr("class", "intro-chain-arrow")
        .attr("d", arrow);

    const box = g.selectAll("g.intro-box").data(INTRO_CHAIN).join("g")
        .attr("class", d => "intro-box" + (d.result ? " result" : ""));
    box.append("rect")
        .attr("rx", 18)
        .attr("x", (d, i) => boxX(i)).attr("y", INTRO_BOX.y)
        .attr("width", INTRO_BOX.w).attr("height", INTRO_BOX.h);
    const words = box.append("g").attr("class", "intro-box-words");
    words.each(function (d, i) {
        const w = d3.select(this);
        const x = boxX(i) + INTRO_BOX.w / 2;
        const titleHeight = introWrap(w, d.title, { x, y: 0, width: 290, size: 23, weight: "bold", lineHeight: 1.25, anchor: "middle" });
        introWrap(w, d.sub, { x, y: titleHeight + 16, width: 280, size: 20, anchor: "middle" });
        // centre the title + subtitle in the box
        const b = this.getBBox();
        w.attr("transform", `translate(0, ${INTRO_BOX.y + (INTRO_BOX.h - b.height) / 2 - b.y})`);
    });
    introFade(g, false, d3.transition().duration(0));
    return g;
}

// How much the intro's svg is scaled to fit the window (its viewBox is INTRO_W x INTRO_H, "meet"). The story
// (story.js) scales its questions and headings the same way, so they match the intro's sizes.
function introScale() {
    return Math.min(document.documentElement.clientWidth / INTRO_W, window.innerHeight / INTRO_H);
}

// Fades `sel` in or out with the transition t. Coming in, it waits `wait` ms first (for the old screen to go).
function introFade(sel, on, t, wait = 0) {
    sel.attr("pointer-events", on ? null : "none")
        .transition(t).delay(on ? wait : 0).attr("opacity", on ? 1 : 0);
}

// Writes `text` into `g` as an svg <text>, broken into lines no wider than `width`.
// Returns the height it takes (lines x line height).
function introWrap(g, text, { x, y, width, size = 21, weight = "normal", fill = "#222", anchor = "start", lineHeight = 1.4 }) {
    const t = g.append("text")
        .attr("class", "intro-paragraph")
        .attr("x", x).attr("y", y)
        .attr("font-size", size)
        .attr("font-weight", weight)
        .attr("fill", fill)
        .attr("text-anchor", anchor);
    let line = [];
    let tspan = t.append("tspan").attr("x", x).attr("dy", 0);
    let lines = 1;
    for (const word of text.split(/\s+/)) {
        line.push(word);
        tspan.text(line.join(" "));
        if (line.length > 1 && tspan.node().getComputedTextLength() > width) {
            line.pop();
            tspan.text(line.join(" "));
            line = [word];
            tspan = t.append("tspan").attr("x", x).attr("dy", `${lineHeight}em`).text(word);
            lines++;
        }
    }
    return lines * size * lineHeight;
}
