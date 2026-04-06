# Label Layout Optimizer

A lightweight web app for printing businesses to optimize label placement on a printable sheet.

## What it does

- Accepts printable page area (width and height in mm).
- Accepts multiple label types (size + quantity).
- Supports optional label rotation.
- Runs a packing optimizer to place as many requested labels as possible with high page utilization.
- Shows utilization %, waste area, and a visual layout preview.

## Run locally

Because this is a static app, you can open `index.html` directly or serve it:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.
