const labelsBody = document.getElementById("labelsBody");
const rowTemplate = document.getElementById("rowTemplate");
const addRowBtn = document.getElementById("addRowBtn");
const optimizeBtn = document.getElementById("optimizeBtn");
const resetBtn = document.getElementById("resetBtn");
const pageWidthInput = document.getElementById("pageWidth");
const pageHeightInput = document.getElementById("pageHeight");
const preview = document.getElementById("preview");
const summary = document.getElementById("summary");
const legend = document.getElementById("legend");

function addRow(defaults = {}) {
  const clone = rowTemplate.content.cloneNode(true);
  const tr = clone.querySelector("tr");
  tr.querySelector(".name").value = defaults.name ?? "";
  tr.querySelector(".w").value = defaults.width ?? 50;
  tr.querySelector(".h").value = defaults.height ?? 30;
  tr.querySelector(".q").value = defaults.qty ?? 10;
  tr.querySelector(".r").value = defaults.rotate ?? "yes";
  tr.querySelector(".remove").addEventListener("click", () => tr.remove());
  labelsBody.appendChild(clone);
}

function randomColorFromSeed(seed) {
  const hue = Math.abs((seed * 137.508) % 360);
  return `hsl(${hue}, 75%, 78%)`;
}

function readInputs() {
  const pageWidth = Number(pageWidthInput.value);
  const pageHeight = Number(pageHeightInput.value);
  if (!pageWidth || !pageHeight || pageWidth <= 0 || pageHeight <= 0) {
    throw new Error("Printable area must be valid positive numbers.");
  }

  const rows = [...labelsBody.querySelectorAll("tr")];
  if (!rows.length) {
    throw new Error("Add at least one label type.");
  }

  const labels = rows.map((tr, i) => {
    const name = tr.querySelector(".name").value.trim() || `Label ${i + 1}`;
    const width = Number(tr.querySelector(".w").value);
    const height = Number(tr.querySelector(".h").value);
    const qty = Number(tr.querySelector(".q").value);
    const rotate = tr.querySelector(".r").value === "yes";

    if (!width || !height || !qty || width <= 0 || height <= 0 || qty <= 0) {
      throw new Error(`Invalid inputs for ${name}. Width, height, quantity must be positive.`);
    }

    return { id: i, name, width, height, qty, rotate, color: randomColorFromSeed(i + 1) };
  });

  return { pageWidth, pageHeight, labels };
}

function splitFreeRect(freeRect, usedRect) {
  const result = [];
  const frRight = freeRect.x + freeRect.w;
  const frBottom = freeRect.y + freeRect.h;
  const urRight = usedRect.x + usedRect.w;
  const urBottom = usedRect.y + usedRect.h;

  if (
    usedRect.x >= frRight ||
    urRight <= freeRect.x ||
    usedRect.y >= frBottom ||
    urBottom <= freeRect.y
  ) {
    return [freeRect];
  }

  if (usedRect.y > freeRect.y) {
    result.push({ x: freeRect.x, y: freeRect.y, w: freeRect.w, h: usedRect.y - freeRect.y });
  }
  if (urBottom < frBottom) {
    result.push({ x: freeRect.x, y: urBottom, w: freeRect.w, h: frBottom - urBottom });
  }
  if (usedRect.x > freeRect.x) {
    result.push({
      x: freeRect.x,
      y: Math.max(freeRect.y, usedRect.y),
      w: usedRect.x - freeRect.x,
      h: Math.min(frBottom, urBottom) - Math.max(freeRect.y, usedRect.y)
    });
  }
  if (urRight < frRight) {
    result.push({
      x: urRight,
      y: Math.max(freeRect.y, usedRect.y),
      w: frRight - urRight,
      h: Math.min(frBottom, urBottom) - Math.max(freeRect.y, usedRect.y)
    });
  }

  return result.filter((r) => r.w > 0.001 && r.h > 0.001);
}

function pruneFreeRects(rects) {
  const pruned = [];
  for (let i = 0; i < rects.length; i += 1) {
    let contained = false;
    for (let j = 0; j < rects.length; j += 1) {
      if (i === j) continue;
      if (
        rects[i].x >= rects[j].x &&
        rects[i].y >= rects[j].y &&
        rects[i].x + rects[i].w <= rects[j].x + rects[j].w &&
        rects[i].y + rects[i].h <= rects[j].y + rects[j].h
      ) {
        contained = true;
        break;
      }
    }
    if (!contained) pruned.push(rects[i]);
  }
  return pruned;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function generateLabelInstances(labels) {
  const instances = [];
  labels.forEach((label) => {
    for (let n = 0; n < label.qty; n += 1) {
      instances.push({
        id: label.id,
        name: label.name,
        color: label.color,
        width: label.width,
        height: label.height,
        rotate: label.rotate,
        instanceNumber: n + 1,
        area: label.width * label.height
      });
    }
  });
  return instances;
}

function findBestPlacement(freeRects, label) {
  let best = null;
  for (const fr of freeRects) {
    const orientations = [{ w: label.width, h: label.height, rotated: false }];
    if (label.rotate && label.width !== label.height) {
      orientations.push({ w: label.height, h: label.width, rotated: true });
    }

    for (const o of orientations) {
      if (o.w <= fr.w + 1e-6 && o.h <= fr.h + 1e-6) {
        const waste = fr.w * fr.h - o.w * o.h;
        const edgeFit = Math.abs(fr.w - o.w) + Math.abs(fr.h - o.h);
        const score = waste * 1.0 + edgeFit * 0.2;

        if (!best || score < best.score) {
          best = {
            score,
            rect: { x: fr.x, y: fr.y, w: o.w, h: o.h, rotated: o.rotated },
            sourceRect: fr
          };
        }
      }
    }
  }
  return best;
}

function tryLayout(pageWidth, pageHeight, labels, variation = 0) {
  const instances = generateLabelInstances(labels);

  instances.sort((a, b) => b.area - a.area || b.width - a.width || b.height - a.height);
  if (variation % 2 === 1) shuffle(instances);

  const placed = [];
  let freeRects = [{ x: 0, y: 0, w: pageWidth, h: pageHeight }];

  for (const item of instances) {
    const placement = findBestPlacement(freeRects, item);
    if (!placement) continue;

    placed.push({
      ...item,
      x: placement.rect.x,
      y: placement.rect.y,
      placedWidth: placement.rect.w,
      placedHeight: placement.rect.h,
      rotated: placement.rect.rotated
    });

    const nextFree = [];
    for (const fr of freeRects) {
      nextFree.push(
        ...splitFreeRect(fr, {
          x: placement.rect.x,
          y: placement.rect.y,
          w: placement.rect.w,
          h: placement.rect.h
        })
      );
    }
    freeRects = pruneFreeRects(nextFree);
  }

  const usedArea = placed.reduce((sum, p) => sum + p.placedWidth * p.placedHeight, 0);
  const totalArea = pageWidth * pageHeight;

  return {
    placed,
    usedArea,
    totalArea,
    efficiency: usedArea / totalArea,
    placedCount: placed.length,
    requestedCount: instances.length
  };
}

function optimizeLayout(pageWidth, pageHeight, labels, attempts = 220) {
  let best = null;
  for (let i = 0; i < attempts; i += 1) {
    const result = tryLayout(pageWidth, pageHeight, labels, i);
    if (
      !best ||
      result.placedCount > best.placedCount ||
      (result.placedCount === best.placedCount && result.usedArea > best.usedArea)
    ) {
      best = result;
    }
  }
  return best;
}

function renderResult(pageWidth, pageHeight, result) {
  preview.innerHTML = "";
  legend.innerHTML = "";

  const maxPreviewW = 460;
  const maxPreviewH = 640;
  const scale = Math.min(maxPreviewW / pageWidth, maxPreviewH / pageHeight);
  preview.style.width = `${pageWidth * scale}px`;
  preview.style.height = `${pageHeight * scale}px`;

  const grouped = new Map();

  for (const p of result.placed) {
    const div = document.createElement("div");
    div.className = "label-box";
    div.style.left = `${p.x * scale}px`;
    div.style.top = `${p.y * scale}px`;
    div.style.width = `${p.placedWidth * scale}px`;
    div.style.height = `${p.placedHeight * scale}px`;
    div.style.background = p.color;

    const showText = p.placedWidth * scale > 45 && p.placedHeight * scale > 16;
    if (showText) {
      div.textContent = `${p.name} #${p.instanceNumber}`;
    }
    preview.appendChild(div);

    if (!grouped.has(p.id)) grouped.set(p.id, { name: p.name, color: p.color, count: 0 });
    grouped.get(p.id).count += 1;
  }

  grouped.forEach((g) => {
    const item = document.createElement("div");
    item.className = "legend-item";
    item.innerHTML = `<span class="swatch" style="background:${g.color}"></span>${g.name}: ${g.count}`;
    legend.appendChild(item);
  });

  const waste = result.totalArea - result.usedArea;
  summary.innerHTML = `
    <strong>Result:</strong><br>
    Requested labels: <strong>${result.requestedCount}</strong><br>
    Placed labels: <strong>${result.placedCount}</strong><br>
    Utilization: <strong>${(result.efficiency * 100).toFixed(2)}%</strong><br>
    Waste area: <strong>${waste.toFixed(2)} mm²</strong>
  `;
}

function runOptimization() {
  try {
    const { pageWidth, pageHeight, labels } = readInputs();
    const result = optimizeLayout(pageWidth, pageHeight, labels);
    renderResult(pageWidth, pageHeight, result);
  } catch (error) {
    summary.textContent = error.message;
    preview.innerHTML = "";
    legend.innerHTML = "";
  }
}

addRowBtn.addEventListener("click", () => addRow());
optimizeBtn.addEventListener("click", runOptimization);
resetBtn.addEventListener("click", () => {
  labelsBody.innerHTML = "";
  addRow({ name: "Label A", width: 50, height: 30, qty: 10, rotate: "yes" });
  addRow({ name: "Label B", width: 35, height: 20, qty: 15, rotate: "yes" });
  summary.textContent = "Inputs reset to defaults.";
  preview.innerHTML = "";
  legend.innerHTML = "";
});

addRow({ name: "Label A", width: 50, height: 30, qty: 10, rotate: "yes" });
addRow({ name: "Label B", width: 35, height: 20, qty: 15, rotate: "yes" });
runOptimization();
