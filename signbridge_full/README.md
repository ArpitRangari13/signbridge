# 🤟 SignBridge — Indian Sign Language to Subtitle & Voice

Real-time ISL gesture recognition for Google Meet, Zoom, and Microsoft Teams.
Runs **100% in your browser** — no server, no internet required after setup.

---

## ⚡ Quick start (step-by-step)

### Prerequisites

| Tool | Version | Download |
|---|---|---|
| Python | 3.10 or 3.11 | https://python.org/downloads |
| Google Chrome | 120+ | Already installed |
| Webcam | Any USB or built-in | — |
| Git | Any | https://git-scm.com |

---

### STEP 1 — Clone the project

```bash
git clone https://github.com/you/signbridge.git
cd signbridge
```

Or download the ZIP from GitHub → Extract it → open terminal inside the folder.

---

### STEP 2 — Create Python virtual environment

```bash
# Create
python -m venv venv

# Activate — Mac / Linux
source venv/bin/activate

# Activate — Windows
venv\Scripts\activate
```

You should see `(venv)` in your terminal prompt.

---

### STEP 3 — Install Python dependencies

```bash
pip install -r requirements.txt
```

This installs TensorFlow, MediaPipe, OpenCV, ONNX. Takes 5–10 minutes.

---

### STEP 4 — Generate extension icons

```bash
python generate_icons.py
```

Creates placeholder icons in `extension/icons/`. Only needed once.

---

### STEP 5 — Load extension in Chrome (DEMO MODE — works immediately!)

1. Open Chrome → go to `chrome://extensions`
2. Turn on **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `extension/` folder inside your project
5. You'll see **SignBridge** appear with a green badge

> At this point the extension works in **DEMO MODE** — it shows random ISL labels
> with subtitle overlay and TTS so you can test everything is working.
> Real ISL recognition needs the trained models (Steps 6–9 below).

---

### STEP 6 — Collect your own ISL landmark data

Open a terminal with `(venv)` active:

**For alphabets (static signs):**
```bash
# Collect letter A — repeat for B, C ... Z, 0, 1 ... 9
python dataset/collector.py --mode static --label A --samples 200
```

A webcam window opens. Position your hand clearly → press **SPACE** to capture each sample.
Press **Q** to quit.

**For words (dynamic signs):**
```bash
# Collect the word "hello"
python dataset/collector.py --mode dynamic --label hello --samples 100
```

3-second countdown → perform the ISL sign → auto-records 60 frames. Repeat.

**List all available labels:**
```bash
python dataset/collector.py --list-labels
```

> Minimum recommended: 100 samples per static label, 50 per dynamic label.
> More = better accuracy.

---

### STEP 7 — Train the static model (alphabets + digits)

```bash
python model/train/static_classifier.py
```

- Trains on `dataset/landmarks/static/`
- Saves: `models/isl_static.onnx` and `models/isl_static_labels.json`
- Time: ~10–20 minutes on CPU, ~2 min on GPU

---

### STEP 8 — Train the dynamic model (words / phrases)

```bash
python model/train/dynamic_classifier.py
```

- Trains on `dataset/landmarks/dynamic/`
- Saves: `models/isl_dynamic.onnx` and `models/isl_dynamic_labels.json`
- Time: ~20–40 minutes on CPU, ~5 min on GPU

---

### STEP 9 — Copy models to extension folder

```bash
# Mac / Linux
cp models/isl_static.onnx  extension/models/
cp models/isl_dynamic.onnx extension/models/

# Windows
copy models\isl_static.onnx  extension\models\
copy models\isl_dynamic.onnx extension\models\
```

---

### STEP 10 — Reload extension and use it

1. Go to `chrome://extensions`
2. Click the **refresh icon** on the SignBridge card
3. Open **Google Meet**: https://meet.google.com
4. Start or join a meeting
5. Click the **🤟 button** (bottom-right of the meeting screen)
6. Allow camera access when Chrome asks
7. Perform ISL signs — subtitles appear at the bottom, TTS reads them aloud!

---

## Project structure

```
signbridge/
├── extension/                Chrome Extension (load this folder)
│   ├── manifest.json
│   ├── content/
│   │   ├── pipeline.js       Core ML — MediaPipe + ONNX + TTS
│   │   ├── meet.js           Google Meet integration
│   │   ├── zoom.js           Zoom Web integration
│   │   └── teams.js          MS Teams integration
│   ├── background/
│   │   └── service-worker.js
│   ├── popup/
│   │   ├── popup.html        Settings panel
│   │   └── popup.js
│   ├── models/               ← copy .onnx files here after training
│   └── icons/
│
├── model/train/
│   ├── static_classifier.py  Train alphabet/digit model
│   └── dynamic_classifier.py Train word/phrase model
│
├── dataset/
│   ├── collector.py          Webcam data collection tool
│   └── landmarks/            Generated data goes here
│       ├── static/A/ … Z/
│       └── dynamic/hello/ …
│
├── models/                   Trained models saved here
├── generate_icons.py         Run once to create extension icons
├── requirements.txt
└── README.md
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `pip install` fails | Make sure `(venv)` is active. Try `pip install --upgrade pip` first |
| Camera window doesn't open | Check if another app is using the camera. Try `--cam 1` flag |
| Extension not appearing in Meet | Reload extension at chrome://extensions, then hard-refresh Meet (Ctrl+Shift+R) |
| "No hands detected" message | Ensure good lighting, keep hands fully visible, 40–70cm from camera |
| Low accuracy | Collect more samples (300+ per static label). Ensure consistent lighting |
| TTS not speaking | Check Chrome's audio settings. Click the 🤟 popup → confirm TTS is ON |
| DEMO MODE badge showing | Models not in `extension/models/`. Re-check Steps 9–10 |

---

## Datasets to improve accuracy

| Dataset | Signs | Link |
|---|---|---|
| INCLUDE | 4,287 ISL videos | CVIT IIIT Hyderabad |
| ISL-CSLRT | 3,000+ signs | CVIT Hyderabad |
| Kaggle ISL | Alphabets | kaggle.com |

---

## License: MIT
