// Press "s" to save the visual you are looking at (the one that fills most of the window) as
// one SVG file: all its SVGs (for the story: its headings, maps, cards and words) are copied into one
// big SVG, at the same place and size as on the screen, together with the styles from style.css,
// since a saved SVG can't see style.css.
// Press "p" for the same picture as a PNG with PNG_SCALE times as many pixels as the screen in
// each direction (for print). Both leave out what is hidden on the page.
// The file is named after the visual: bay_area_pm25_story.svg, bay_area_pm25_stress.png, ...

const PNG_SCALE = 4;   // 4 = a 1,920 px wide window gives a 7,680 px wide PNG

// The visual as one SVG: { text, width, height, name }
function viewAsSvg(view) {
    const viewBox = view.getBoundingClientRect();
    const NS = "http://www.w3.org/2000/svg";

    const out = document.createElementNS(NS, "svg");
    out.setAttribute("xmlns", NS);
    out.setAttribute("width", viewBox.width);
    out.setAttribute("height", viewBox.height);
    out.setAttribute("viewBox", `0 0 ${viewBox.width} ${viewBox.height}`);

    // The styles from style.css, minus the page-layout rules (body, .maps, #ids),
    // which only make sense on the web page
    const css = [...document.styleSheets]
        .flatMap(sheet => [...sheet.cssRules])
        .map(rule => rule.cssText)
        .filter(text => !/^(body|\.maps|#)/.test(text))
        .join("\n");
    const style = document.createElementNS(NS, "style");
    style.textContent = css;
    out.appendChild(style);

    // The water: on the page it is the body's background colour (or the visual's own background,
    // if it has one, like the white stress test sections)
    const ownBackground = getComputedStyle(view).backgroundColor;
    const water = document.createElementNS(NS, "rect");
    water.setAttribute("width", viewBox.width);
    water.setAttribute("height", viewBox.height);
    water.setAttribute("fill", ownBackground === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : ownBackground);
    out.appendChild(water);

    // Each SVG of this visual, copied in at the spot where it sits on the screen (in page order, so the
    // overlay goes last, on top)
    for (const svg of view.querySelectorAll("svg")) {
        // Leave out what is hidden on the page
        if (getComputedStyle(svg).visibility === "hidden") continue;
        const box = svg.getBoundingClientRect();
        const copy = svg.cloneNode(true);
        [...svg.children]
            .map((child, i) => getComputedStyle(child).visibility === "hidden" ? copy.children[i] : null)
            .filter(Boolean)
            .forEach(node => node.remove());
        copy.setAttribute("x", box.left - viewBox.left);
        copy.setAttribute("y", box.top - viewBox.top);
        copy.setAttribute("width", box.width);
        copy.setAttribute("height", box.height);
        out.appendChild(copy);
    }

    return {
        text: new XMLSerializer().serializeToString(out),
        width: viewBox.width,
        height: viewBox.height,
        name: `bay_area_pm25_${view.id.replace("-view", "")}`,   // stress-view -> bay_area_pm25_stress
    };
}

// Download a Blob as a file
function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveViewAsSvg(view) {
    const { text, name } = viewAsSvg(view);
    downloadBlob(new Blob([text], { type: "image/svg+xml" }), `${name}.svg`);
}

// The SVG drawn onto a canvas PNG_SCALE times bigger; the browser draws the shapes and text at
// that size, so they stay sharp
function saveViewAsPng(view) {
    const { text, width, height, name } = viewAsSvg(view);
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const image = new Image();
    image.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width * PNG_SCALE);
        canvas.height = Math.round(height * PNG_SCALE);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(blob => downloadBlob(blob, `${name}.png`), "image/png");
    };
    image.src = url;
}

// The visual that takes up the most of the window right now
function viewOnScreen() {
    const visibleHeight = view => {
        const box = view.getBoundingClientRect();
        return Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0));
    };
    return d3.greatest(document.querySelectorAll(".maps"), visibleHeight);
}

window.addEventListener("keydown", event => {
    if (event.key === "s") saveViewAsSvg(viewOnScreen());
    if (event.key === "p") saveViewAsPng(viewOnScreen());
});
