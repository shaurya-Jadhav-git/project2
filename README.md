# SILENT VOICE

> **"Breaking Communication Barriers, Connecting Every Voice."**
> *"Communication is for Everyone."*

Silent Voice is an AI-powered, mobile-friendly two-way communication web application and installable Progressive Web App (PWA) built to bridge communication between deaf, hard-of-hearing, speech-impaired, and hearing individuals.

## Core Features

1. **Interactive 3D Virtual Human Sign Language Avatar** (`/`, `/translator`, `/learning`)
   - Built with **Three.js** WebGL (with automatic shaded Canvas 2D fallback).
   - Sculpted articulated 3D human model with multi-jointed 5-finger hands, natural arm kinematics, expressive face/eyebrows/blinking/mouth, breathing body sway, and a glowing holographic stage.
   - Supports **360° drag rotation**, camera viewing angle presets (`Front`, `Left`, `Right`, `Side`, `Hands Focus`), zoom, `Auto-Orbit`, **Slow-Motion (`0.4x`)**, `Play`, `Pause`, and `Replay`.

2. **Sign Language -> Text -> Speech Converter** (`/translator`)
   - Live webcam feed with **MediaPipe Hands** (21 3D hand landmarks) and **TensorFlow.js** biomechanical gesture classification.
   - Supports common words (`Hello`, `Thank You`, `Yes`, `No`, `Please`, `Help`, `I Love You`, `Water`, `Food`, `Stop`), ASL alphabets, and numbers (`0–9`), plus extensible custom-sign capture right in the browser.
   - Explicitly displays `"No hand detected"` or `"Sign not recognized"` rather than fabricating results.
   - Includes `Start Camera`, `Stop Camera`, `Clear Text`, `Speak Sentence`, `Copy`, and `Save` controls.

3. **Speech / Text -> 3D Sign Language Converter** (`/translator#speechToSignSection` & Home 3D Studio)
   - Captures spoken communication via **Web Speech API** (`SpeechRecognition`) in English, Hindi, and Marathi, with an accessible text input fallback.
   - Animates the rotatable 3D virtual human with `Play`, `Pause`, `Replay`, `Slow-Mo`, and variable speed (`0.25x`–`1.5x`).
   - Clearly flags unsupported tokens as `"Translation unavailable"`.

4. **Multilingual Support (English, Marathi, Hindi)**
   - Instant navbar language switcher (`English`, `मराठी`, `हिन्दी`) translating headings, navigation, buttons, learning lessons, pictograms, and voice/speech locales across the entire platform.

3. **AI Learning Mode** (`/learning`)
   - Structured **Beginner Lessons**, **Alphabets (A–Z)**, **Numbers (0–9)**, and **Daily Words & Greetings**.
   - Dynamic handshape SVG guides, voice pronunciation, favorite toggles, and real-time webcam practice with `Correct!` / `Try Again` feedback.

4. **AI Voice Assistant** (`/features#voiceAssistantDemo` & integrated in Translator/Pictograms)
   - Powered by `window.speechSynthesis` with selectable system voices, rate control, audio visualizer, and `Repeat` button.

5. **Quick Communication / Pictograms (Offline-Ready)** (`/pictograms`)
   - Large one-tap cards across `Yes / No`, `Help`, `Thank You`, `Emergency`, `Food and Water`, `Hospital`, `Education`, and `Daily Needs`.
   - Cached via Service Worker (`sw.js`) and `localStorage` for offline resilience.

6. **User Dashboard & Authentication** (`/dashboard`, `/auth`)
   - SQLite-backed user accounts, communication profile, translation history, recently learned signs, category mastery progress, favourite signs, and accessibility settings (including high-contrast mode).

## Project Structure

```text
project2/
├── app.py                     # Flask application routes, REST APIs, and PWA endpoints
├── database.py                # SQLite schema & CRUD helpers
├── sign_data.py               # Structured vocabulary, lessons, and pictograms
├── generate_icons.py          # Utility that generates PWA icons
├── requirements.txt           # Python dependencies
├── static/
│   ├── manifest.json          # PWA manifest
│   ├── sw.js                  # Service worker for offline caching
│   ├── css/styles.css         # Dark navy / light blue / purple responsive theme
│   ├── icons/                 # 192x192 & 512x512 PWA PNG icons
│   └── js/
│       ├── app.js             # PWA registration, toasts, storage sync
│       ├── voice-assistant.js # Web Speech API TTS controller
│       ├── sign-svg.js        # Dynamic SVG handshape diagrams
│       ├── sign-classifier.js # MediaPipe Hands + TensorFlow.js classifier
│       ├── sign-avatar.js     # Animated 3D-styled signing avatar
│       ├── translator.js      # Live two-way translator logic
│       ├── learning.js        # Learning Mode & webcam practice modal
│       └── pictograms.js      # Quick communication card controller
├── templates/                 # Jinja2 templates extending base.html
└── tests/
    └── test_app.py            # Automated backend & page integration tests
```

## How to Run

1. **Install dependencies** (Python 3.10+):
   ```bash
   pip install -r requirements.txt
   ```
2. **Start the Flask server**:
   ```bash
   python app.py
   ```
3. **Open in your browser**:
   Navigate to `http://127.0.0.1:5000` (localhost allows camera & microphone permissions in Chrome/Edge/Safari).

4. **Run automated tests**:
   ```bash
   python -m unittest discover -s tests -v
   ```
