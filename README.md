<div align="center">

<img src="https://img.shields.io/badge/version-0.1.0-brightgreen?style=for-the-badge" />
<img src="https://img.shields.io/badge/license-MIT-blue?style=for-the-badge" />
<img src="https://img.shields.io/badge/platform-Chrome%20Extension-orange?style=for-the-badge&logo=googlechrome" />
<img src="https://img.shields.io/badge/python-3.10%2B-yellow?style=for-the-badge&logo=python" />
<img src="https://img.shields.io/badge/status-MVP-red?style=for-the-badge" />

<br/><br/>

# 🤟 SignBridge

### Real-time Indian Sign Language → Subtitle & Voice

**SignBridge** is an open-source Chrome extension that converts Indian Sign Language (ISL) hand gestures into live subtitles and spoken voice — directly inside Google Meet, Zoom, and Microsoft Teams.

No server. No API key. Everything runs in your browser.

<br/>

[🚀 Quick Start](#-quick-start) · [📁 File Structure](#-file-structure) · [🧠 Architecture](#-architecture) · [🛠 Training](#-training-your-own-models) · [🤝 Contributing](#-contributing)

<br/>

---

</div>

## ✨ What it does

| Feature | Details |
|---|---|
| 🖐 Hand detection | MediaPipe Holistic — 21 keypoints per hand, 30 fps |
| 🔤 Static signs | Alphabets A–Z and digits 0–9 via ResNet-style MLP |
| 💬 Dynamic signs | ISL words and phrases via Bidirectional LSTM + Attention |
| 📝 Live subtitles | Injected natively into Google Meet, Zoom, Teams UI |
| 🔊 Text-to-speech | Web Speech API with Indian English (`en-IN`) voice |
| ⚡ On-device | ONNX Runtime WebAssembly — zero data leaves your device |
| 🎛 Settings panel | Confidence threshold, TTS toggle, session stats |

<br/>

---

## 🚀 Quick Start

### Prerequisites

| Tool | Version | Link |
|---|---|---|
| Python | 3.10 or 3.11 | [python.org](https://python.org/downloads) |
| Google Chrome | 120+ | Pre-installed |
| Webcam | Any USB or built-in | — |
| Git | Any | [git-scm.com](https://git-scm.com) |

<br/>

### Step 1 — Clone the repository

```bash
git clone https://github.com/your-username/signbridge.git
cd signbridge
```

---

### Step 2 — Set up Python environment

```bash
# Create virtual environment
python -m venv venv

# Activate — macOS / Linux
source venv/bin/activate

# Activate — Windows
venv\Scripts\activate
```

---

### Step 3 — Install dependencies

```bash
pip install -r requirements.txt
```

> ⏱ Takes 5–10 minutes. Installs TensorFlow, MediaPipe, OpenCV, ONNX Runtime.

---

### Step 4 — Generate extension icons

```bash
python generate_icons.py
```

Creates placeholder icons in `extension/icons/`. Only needs to be run once.

---

### Step 5 — Load extension in Chrome

1. Open Chrome → navigate to `chrome://extensions`
2. Toggle **Developer mode** ON (top-right corner)
3. Click **Load unpacked**
4. Select the `extension/` folder from the project
5. **SignBridge** appears with a green `ISL` badge on meeting tabs

> ✅ The extension immediately works in **DEMO MODE** — it shows random ISL labels with the full subtitle overlay and TTS so you can verify everything is rendering correctly. Real ISL recognition requires trained models (Steps 6–10 below).

---

### Step 6 — Collect ISL landmark data

Open a terminal with `(venv)` active and run the collector:

**Static signs** (alphabets and digits — press `SPACE` to capture each sample):

```bash
python dataset/collector.py --mode static --label A --samples 200
python dataset/collector.py --mode static --label B --samples 200
# Repeat for C ... Z, 0 ... 9
```

**Dynamic signs** (words — 3-second countdown then auto-records 60 frames):

```bash
python dataset/collector.py --mode dynamic --label hello   --samples 100
python dataset/collector.py --mode dynamic --label "thank you" --samples 100
# Repeat for each word you want to recognise
```

**See all available labels:**

```bash
python dataset/collector.py --list-labels
```

| Key | Action |
|---|---|
| `SPACE` | Capture one static sample |
| `Q` | Quit the collector window |

> 💡 Minimum recommended: **200 samples per static label**, **100 per dynamic label**. More = better accuracy.

---

### Step 7 — Train the static model (alphabets + digits)

```bash
python model/train/static_classifier.py
```

- Reads from: `dataset/landmarks/static/`
- Outputs: `models/isl_static.onnx` and `models/isl_static_labels.json`
- Time: ~10–20 min on CPU · ~2 min on GPU

---

### Step 8 — Train the dynamic model (words + phrases)

```bash
python model/train/dynamic_classifier.py
```

- Reads from: `dataset/landmarks/dynamic/`
- Outputs: `models/isl_dynamic.onnx` and `models/isl_dynamic_labels.json`
- Time: ~20–40 min on CPU · ~5 min on GPU

---

### Step 9 — Copy models into the extension

```bash
# macOS / Linux
cp models/isl_static.onnx  extension/models/
cp models/isl_dynamic.onnx extension/models/

# Windows
copy models\isl_static.onnx  extension\models\
copy models\isl_dynamic.onnx extension\models\
```

---

### Step 10 — Reload and use

1. Go to `chrome://extensions` → click the **refresh icon** on SignBridge
2. Open **Google Meet**: https://meet.google.com
3. Start or join a meeting
4. Click the **🤟 button** (bottom-right of the screen)
5. Allow camera access when Chrome asks
6. Perform ISL signs — subtitles appear at the bottom and TTS reads them aloud!

<br/>

---

## 📁 File Structure

```
signbridge/
│
├── extension/                    ← Load this folder in Chrome
│   ├── manifest.json             Chrome Extension MV3 config
│   ├── content/
│   │   ├── pipeline.js           ⭐ Core ML pipeline (MediaPipe + ONNX + TTS)
│   │   ├── meet.js               Google Meet subtitle injection
│   │   ├── zoom.js               Zoom Web integration
│   │   └── teams.js              Microsoft Teams integration
│   ├── background/
│   │   └── service-worker.js     Install, badge, message relay
│   ├── popup/
│   │   ├── popup.html            Settings panel UI
│   │   └── popup.js              Settings logic + session stats
│   ├── models/                   ← Copy .onnx files here after training
│   │   └── PLACE_ONNX_MODELS_HERE.txt
│   └── icons/
│       ├── icon16.png
│       ├── icon48.png
│       └── icon128.png
│
├── model/
│   └── train/
│       ├── static_classifier.py  MLP for alphabets/digits → isl_static.onnx
│       └── dynamic_classifier.py Bi-LSTM for words/phrases → isl_dynamic.onnx
│
├── dataset/
│   ├── collector.py              Webcam landmark capture tool
│   └── landmarks/
│       ├── static/               Generated: A/ B/ ... Z/ 0/ ... 9/
│       └── dynamic/              Generated: hello/ thank_you/ ...
│
├── models/                       Trained models saved here
│   ├── isl_static.onnx
│   ├── isl_static_labels.json
│   ├── isl_dynamic.onnx
│   └── isl_dynamic_labels.json
│
├── generate_icons.py             Run once to create extension icons
├── requirements.txt              Python dependencies
└── README.md
```

<br/>

---

## 🧠 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    YOUR WEBCAM (30 fps)                     │
└───────────────────────────┬─────────────────────────────────┘
                            │  WebRTC / getUserMedia
                            ▼
┌─────────────────────────────────────────────────────────────┐
│              MediaPipe Holistic (in-browser)                 │
│  21 keypoints × 2 hands + 12 upper-body pose points         │
│  Output: 162-dimensional float32 landmark vector per frame  │
└──────────────┬──────────────────────────┬───────────────────┘
               │  per-frame               │  60-frame sequence
               ▼                          ▼
┌──────────────────────┐    ┌──────────────────────────────────┐
│   Static Classifier  │    │       Dynamic Classifier          │
│   ResNet-style MLP   │    │   Bidirectional LSTM + Attention  │
│   Alphabets, digits  │    │   ISL words and phrases           │
│   ONNX · <5 MB       │    │   ONNX · <15 MB                   │
└──────────┬───────────┘    └────────────────┬─────────────────┘
           │                                  │
           └─────────────────┬────────────────┘
                             ▼
                  Confidence threshold filter
                  NLP: debounce (800ms) + sentence assembly
                             │
               ┌─────────────┴────────────┐
               ▼                          ▼
    ┌──────────────────┐       ┌──────────────────────┐
    │  Subtitle overlay │       │   Text-to-Speech      │
    │  Injected into    │       │   Web Speech API      │
    │  Meet/Zoom DOM    │       │   Voice: en-IN        │
    └──────────────────┘       └──────────────────────┘
```

### Model details

| Model | Architecture | Input | Output | Size |
|---|---|---|---|---|
| Static | MLP + Residual blocks | 162-dim vector (1 frame) | Softmax over 36 classes | ~3 MB |
| Dynamic | Bi-LSTM + Multi-Head Attention | 162 × 60 sequence | Softmax over 50 classes | ~12 MB |

<br/>

---

## 🛠 Training Your Own Models

### Recommended datasets

| Dataset | Signs | Institution | Link |
|---|---|---|---|
| **INCLUDE** | 4,287 ISL videos | IIT Madras | [CVIT IIIT-H](https://cvit.iiit.ac.in) |
| **ISL-CSLRT** | 3,000+ signs | CVIT Hyderabad | [CVIT](https://cvit.iiit.ac.in) |
| **ISign** | Large benchmark | Meta AI + IIT | ACL 2024 |
| **Kaggle ISL** | Alphabets + digits | Community | [Kaggle](https://kaggle.com) |

### Accuracy roadmap

| Version | Accuracy | Scope |
|---|---|---|
| v0.1 MVP | ~75% | 36 static signs (A–Z, 0–9) |
| v0.2 | ~88% | + 50 common ISL words |
| v1.0 | ~95%+ | Full ISL vocabulary + crowdsourced data |

<br/>

---

## 🌐 Platform Support

| Platform | Support |
|---|---|
| Google Meet (web) | ✅ Full support |
| Zoom Web | ✅ Full support |
| Microsoft Teams | ✅ Full support |
| Chrome 120+ | ✅ Required |
| Microsoft Edge | ✅ Compatible (Chromium) |
| Firefox | 🔜 Planned |
| Safari | ❌ No extension API |

<br/>

---

## 🔧 Troubleshooting

| Problem | Solution |
|---|---|
| `pip install` fails | Ensure `(venv)` is active. Run `pip install --upgrade pip` first |
| Webcam window doesn't open | Another app may be using the camera. Close it and retry |
| 🤟 button not appearing in Meet | Go to `chrome://extensions` → refresh SignBridge → hard-refresh Meet (`Ctrl+Shift+R`) |
| "No hands detected" message | Improve lighting, keep hands fully visible, stay 40–70 cm from camera |
| Low recognition accuracy | Collect more samples (300+ per label). Ensure consistent lighting when collecting |
| TTS not speaking | Click the extension icon → confirm TTS is toggled ON |
| DEMO MODE badge showing | Models are not in `extension/models/`. Redo Steps 9–10 |
| Training crashes (OOM) | Reduce batch size in the training script (`batch_size = 32`) |

<br/>

---

## 🤝 Contributing

We especially need help with:

- 📹 **Data collection** — Record ISL signs with `collector.py` and open a PR with your `.npy` files
- 🧠 **Model improvements** — Better architectures, quantisation, faster in-browser inference
- 🌐 **Platform support** — Firefox extension, native Zoom desktop app
- ♿ **Accessibility testing** — Feedback from ISL users and the Deaf community
- 📖 **Documentation** — Translations, video tutorials

### How to contribute

```bash
# Fork the repo on GitHub, then:
git clone https://github.com/your-username/signbridge.git
git checkout -b feature/my-improvement
# make your changes
git commit -m "feat: describe your improvement"
git push origin feature/my-improvement
# Open a Pull Request on GitHub
```

<br/>

---

## 📄 License

MIT License — free to use, modify, and distribute for any purpose.

<br/>

---

## 🙏 Acknowledgements

- [MediaPipe](https://mediapipe.dev) by Google — hand landmark detection
- [ONNX Runtime Web](https://onnxruntime.ai) — in-browser ML inference
- [CVIT IIIT Hyderabad](https://cvit.iiit.ac.in) — INCLUDE ISL dataset
- The ISL community members who contributed sign recordings

<br/>

---

<div align="center">

Built with ❤️ to bridge the communication gap for the ISL community in India.

**⭐ Star this repo if you find it useful — it helps others discover the project!**

</div>
