/*
 * GovJobUpdates passport photo maker and print sheet.
 * Camera or upload -> automatic face framing -> background -> filters -> sheet on A4 or photo paper -> print.
 * Runs entirely in the browser. Face detection and person segmentation use MediaPipe (Apache-2.0),
 * self-hosted under Assets/vendor/.
 */
(function () {
    'use strict';

    const KIT = window.GJUPhotoKit;
    const root = document.querySelector('[data-pp]');
    if (!root || !KIT) return;

    const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || window.location.href;
    const FACE_BASE = new URL('../Assets/vendor/mediapipe-face/', SCRIPT_SRC).href;
    const DPI = 300;
    const mmToPx = (mm) => Math.round((mm / 25.4) * DPI);
    const $ = (sel, el) => (el || root).querySelector(sel);
    const $$ = (sel, el) => Array.from((el || root).querySelectorAll(sel));

    // ---------- catalogues ----------
    const SIZES = {
        passport: { label: 'Passport / visa (India) 35 × 45 mm', w: 35, h: 45, head: 0.68 },
        stamp: { label: 'Stamp size 20 × 25 mm', w: 20, h: 25, head: 0.66 },
        pan: { label: 'Small ID 25 × 35 mm', w: 25, h: 35, head: 0.66 },
        oci: { label: 'Square 51 × 51 mm (2 × 2 inch, US visa / OCI)', w: 51, h: 51, head: 0.6 },
        canada: { label: 'Canada passport 50 × 70 mm', w: 50, h: 70, head: 0.5 },
        custom: { label: 'Custom size', w: 35, h: 45, head: 0.68 }
    };
    const PAPERS = {
        a4: { label: 'A4 (210 × 297 mm)', w: 210, h: 297, css: 'A4' },
        p4x6: { label: '4 × 6 inch photo paper', w: 101.6, h: 152.4, css: '4in 6in' },
        p5x7: { label: '5 × 7 inch photo paper', w: 127, h: 177.8, css: '5in 7in' },
        letter: { label: 'Letter (8.5 × 11 inch)', w: 215.9, h: 279.4, css: 'letter' },
        a5: { label: 'A5 (148 × 210 mm)', w: 148, h: 210, css: 'A5' }
    };
    const BACKGROUNDS = [
        { id: 'white', label: 'White', fill: '#ffffff' },
        { id: 'offwhite', label: 'Off-white', fill: '#f6f4ee' },
        { id: 'lightblue', label: 'Light blue', fill: '#dceafc' },
        { id: 'skyblue', label: 'Sky blue', fill: '#b9d7f5' },
        { id: 'passportblue', label: 'Studio blue', fill: '#8fb8e8' },
        { id: 'royal', label: 'Royal blue', fill: '#2f5fb3' },
        { id: 'lightgrey', label: 'Light grey', fill: '#e6e8eb' },
        { id: 'grey', label: 'Grey', fill: '#b9bec6' },
        { id: 'cream', label: 'Cream', fill: '#f5ecd7' },
        { id: 'pink', label: 'Light pink', fill: '#f8e1e7' },
        { id: 'mint', label: 'Mint', fill: '#ddf3e6' },
        { id: 'red', label: 'Red', fill: '#c62828' },
        { id: 'gblue', label: 'Blue glow', gradient: ['#eaf3ff', '#7fa7dc'] },
        { id: 'ggrey', label: 'Grey glow', gradient: ['#fbfbfb', '#a9b0b9'] },
        { id: 'gwarm', label: 'Warm glow', gradient: ['#fffaf0', '#d9c7a6'] },
        { id: 'blur', label: 'Blur original', special: 'blur' },
        { id: 'original', label: 'Keep original', special: 'original' },
        { id: 'custom', label: 'Other colour', fill: '#ffe08a', custom: true }
    ];
    const BG = Object.fromEntries(BACKGROUNDS.map((b) => [b.id, b]));
    const SLIDERS = [
        ['brightness', 'Brightness'], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows'],
        ['saturation', 'Saturation'], ['vibrance', 'Vibrance'], ['warmth', 'Warmth'], ['tint', 'Tint'],
        ['facelight', 'Face light'], ['sharpness', 'Sharpness'], ['clarity', 'Clarity'], ['smooth', 'Skin smoothing']
    ];
    const ZERO = Object.fromEntries(SLIDERS.map(([k]) => [k, 0]));
    const PRESETS = {
        original: { label: 'Original', v: {} },
        auto: { label: 'Auto', auto: true },
        natural: { label: 'Natural', v: { contrast: 8, shadows: 12, vibrance: 10, sharpness: 25, smooth: 10 } },
        studio: { label: 'Studio', v: { brightness: 6, contrast: 14, shadows: 18, highlights: -10, vibrance: 12, facelight: 18, sharpness: 35, clarity: 15, smooth: 20 } },
        bright: { label: 'Bright', v: { brightness: 16, shadows: 25, highlights: -6, facelight: 22, sharpness: 20 } },
        vivid: { label: 'Vivid', v: { contrast: 18, saturation: 20, vibrance: 22, sharpness: 30, clarity: 18 } },
        soft: { label: 'Soft skin', v: { brightness: 6, contrast: -6, smooth: 55, facelight: 12, sharpness: 5 } },
        crisp: { label: 'Crisp', v: { contrast: 15, sharpness: 60, clarity: 35 } },
        warm: { label: 'Warm', v: { warmth: 22, vibrance: 10, sharpness: 20 } },
        cool: { label: 'Cool', v: { warmth: -20, tint: 4, sharpness: 20 } },
        matte: { label: 'Matte', v: { contrast: -14, highlights: -18, shadows: 22, saturation: -12 } },
        bw: { label: 'Black & white', v: { saturation: -100, contrast: 18, sharpness: 30 } }
    };

    // ---------- state ----------
    const els = {
        drop: $('[data-pp="drop"]'), file: $('[data-pp="file"]'), camBtn: $('[data-pp="camera"]'),
        cam: $('[data-pp="cam"]'), video: $('[data-pp="video"]'), shoot: $('[data-pp="shoot"]'), flip: $('[data-pp="flip"]'), camClose: $('[data-pp="cam-close"]'),
        studio: $('[data-pp="studio"]'), stage: $('[data-pp="stage"]'), guide: $('[data-pp="guide"]'), busy: $('[data-pp="busy"]'), status: $('[data-pp="status"]'),
        zoom: $('[data-pp="zoom"]'), autoFrame: $('[data-pp="autoframe"]'), edge: $('[data-pp="edge"]'), customColor: $('[data-pp="custom-color"]'),
        size: $('[data-pp="size"]'), cw: $('[data-pp="cw"]'), ch: $('[data-pp="ch"]'), customRow: $('[data-pp="custom-row"]'),
        strip: $('[data-pp="strip"]'), name: $('[data-pp="name"]'), date: $('[data-pp="date"]'), stripFields: $('[data-pp="strip-fields"]'),
        paper: $('[data-pp="paper"]'), copies: $('[data-pp="copies"]'), capacity: $('[data-pp="capacity"]'), gap: $('[data-pp="gap"]'), margin: $('[data-pp="margin"]'),
        cut: $('[data-pp="cut"]'), sheet: $('[data-pp="sheet"]'), people: $('[data-pp="people"]'), addPerson: $('[data-pp="add"]'),
        print: $('[data-pp="print"]'), pdf: $('[data-pp="pdf"]'), jpg: $('[data-pp="jpg"]'), single: $('[data-pp="single"]'), fill: $('[data-pp="fill"]'),
        presetRow: $('[data-pp="presets"]'), sliderBox: $('[data-pp="sliders"]'), bgRow: $('[data-pp="bgs"]'), sheetInfo: $('[data-pp="sheet-info"]')
    };

    let items = [];
    let active = null;
    let renderQueued = false;
    let sheetQueued = false;

    function newItem() {
        return {
            id: Math.random().toString(36).slice(2),
            src: null, orig: null, conf: null, cutout: null, face: null, enhance: 0, dull: null,
            frame: null, zoom: 1, edge: 55,
            bg: 'white', custom: '#ffe08a', preset: 'auto', adj: { ...ZERO },
            copies: 0, photo: null, thumb: ''
        };
    }

    function setStatus(text, tone) {
        if (!els.status) return;
        els.status.hidden = !text;
        els.status.textContent = text || '';
        els.status.className = `st-status${tone ? ` is-${tone}` : ''}`;
    }
    function setBusy(text) {
        els.busy.hidden = !text;
        els.busy.querySelector('span').textContent = text || '';
    }

    // ---------- models ----------
    let facePromise = null;
    function getFaceDetector() {
        if (!facePromise) {
            facePromise = KIT.loadScriptOnce(`${FACE_BASE}face_detection.js`).then(async () => {
                const fd = new window.FaceDetection({ locateFile: (f) => `${FACE_BASE}${f}` });
                fd.setOptions({ model: 'short', minDetectionConfidence: 0.5 });
                await fd.initialize();
                return fd;
            });
            facePromise.catch(() => { facePromise = null; });
        }
        return facePromise;
    }

    async function detectFace(src) {
        const fd = await getFaceDetector();
        const input = document.createElement('canvas');
        const scale = Math.min(1, 640 / Math.max(src.width, src.height));
        input.width = Math.round(src.width * scale);
        input.height = Math.round(src.height * scale);
        input.getContext('2d').drawImage(src, 0, 0, input.width, input.height);
        const res = await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('timeout')), 30000);
            fd.onResults((r) => { clearTimeout(t); resolve(r); });
            fd.send({ image: input }).catch((e) => { clearTimeout(t); reject(e); });
        });
        const list = (res.detections || []).slice().sort((a, b) => (b.boundingBox.width * b.boundingBox.height) - (a.boundingBox.width * a.boundingBox.height));
        if (!list.length) return null;
        const d = list[0];
        const W = src.width;
        const H = src.height;
        const box = d.boundingBox;
        const lm = d.landmarks || [];
        const eyes = lm.length >= 2 ? { x: (lm[0].x + lm[1].x) / 2 * W, y: (lm[0].y + lm[1].y) / 2 * H } : { x: box.xCenter * W, y: (box.yCenter - box.height * 0.12) * H };
        const mouthY = lm.length >= 4 ? lm[3].y * H : (box.yCenter + box.height * 0.25) * H;
        const boxBottom = (box.yCenter + box.height / 2) * H;
        const chin = Math.max(boxBottom, mouthY + (mouthY - eyes.y) * 0.75);
        return { cx: eyes.x, eyesY: eyes.y, chin, width: box.width * W };
    }

    // Top of the head: first row of the person mask above the face, else from face proportions.
    function findCrown(item) {
        const f = item.face;
        const d = f.chin - f.eyesY;
        let crown = f.eyesY - d * 1.05;
        if (item.conf) {
            const W = item.src.width;
            const x0 = Math.max(0, Math.round(f.cx - f.width * 0.22));
            const x1 = Math.min(W - 1, Math.round(f.cx + f.width * 0.22));
            const yStart = Math.max(0, Math.round(f.eyesY - d * 2.2));
            const yEnd = Math.round(f.eyesY);
            for (let y = yStart; y < yEnd; y++) {
                let hits = 0;
                for (let x = x0; x <= x1; x += 2) if (item.conf[y * W + x] > 0.5) hits++;
                if (hits > (x1 - x0) / 2 * 0.25) {
                    if (y > f.eyesY - d * 1.7 && y < f.eyesY - d * 0.6) crown = y;
                    break;
                }
            }
        }
        return Math.max(0, crown);
    }

    // Centre on the whole head (hair and ears), not just the eyes, so turned faces stay centred.
    function headCenterX(item) {
        const f = item.face;
        if (!item.conf) return f.cx;
        const W = item.src.width;
        const y = Math.round(f.eyesY);
        const at = (x) => item.conf[y * W + Math.max(0, Math.min(W - 1, x))] > 0.5;
        let x = Math.round(f.cx);
        if (!at(x)) return f.cx;
        let left = x, right = x;
        while (left > 0 && at(left - 1)) left--;
        while (right < W - 1 && at(right + 1)) right++;
        const width = right - left;
        if (width < f.width * 0.6 || width > f.width * 2.2) return f.cx;
        return (f.cx + (left + right) / 2) / 2 + ((left + right) / 2 - f.cx) * 0.25;
    }

    function photoAspect() {
        const s = currentSize();
        const stripH = stripOn() ? 0.18 : 0;
        return s.w / (s.h * (1 - stripH));
    }

    function autoFrame(item) {
        const src = item.src;
        const aspect = photoAspect();
        if (!item.face) {
            const h = Math.min(src.height, src.width / aspect);
            item.frame = { cx: src.width / 2, top: (src.height - h) / 2, h };
            return;
        }
        const s = currentSize();
        const crown = findCrown(item);
        const head = Math.max(10, item.face.chin - crown);
        const h = head / (stripOn() ? Math.min(0.8, s.head + 0.04) : s.head);
        item.frame = { cx: headCenterX(item), top: crown - h * 0.1, h };
        item.zoom = 1;
        if (els.zoom) els.zoom.value = '1';
    }

    // ---------- filters ----------
    function boxBlur(src, w, h, r) {
        // src: Float32Array of one channel. Separable running mean.
        if (r < 1) return src.slice();
        const tmp = new Float32Array(w * h);
        const out = new Float32Array(w * h);
        const n = r * 2 + 1;
        for (let y = 0; y < h; y++) {
            let sum = 0;
            const row = y * w;
            for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
            for (let x = 0; x < w; x++) {
                tmp[row + x] = sum / n;
                sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
            }
        }
        for (let x = 0; x < w; x++) {
            let sum = 0;
            for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
            for (let y = 0; y < h; y++) {
                out[y * w + x] = sum / n;
                sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
            }
        }
        return out;
    }

    function autoValues(imageData) {
        const d = imageData.data;
        const hist = new Uint32Array(256);
        let count = 0;
        let satSum = 0;
        for (let i = 0; i < d.length; i += 16) {
            if (d[i + 3] < 128) continue;
            const r = d[i], g = d[i + 1], b = d[i + 2];
            const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
            hist[l]++;
            count++;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            satSum += mx ? (mx - mn) / mx : 0;
        }
        if (!count) return { ...PRESETS.natural.v };
        const pct = (p) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= count * p) return i; } return 255; };
        const lo = pct(0.02), mid = pct(0.5), hi = pct(0.98);
        const v = { ...ZERO };
        v.brightness = Math.max(-20, Math.min(25, Math.round((128 - mid) * 0.35)));
        v.contrast = Math.max(-5, Math.min(25, Math.round((200 - (hi - lo)) * 0.15)));
        v.shadows = mid < 110 ? 22 : 10;
        v.highlights = hi > 245 ? -15 : 0;
        const sat = satSum / count;
        v.vibrance = sat < 0.25 ? 18 : 8;
        v.facelight = mid < 115 ? 20 : 10;
        v.sharpness = 30;
        v.smooth = 15;
        return v;
    }

    // Apply adjustments in place. faceEllipse in canvas pixels for face light.
    function applyFilters(ctx, w, h, adj, faceEllipse) {
        const any = Object.values(adj).some((x) => x);
        if (!any) return;
        const img = ctx.getImageData(0, 0, w, h);
        const d = img.data;
        const N = w * h;
        const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
        for (let p = 0, i = 0; p < N; p++, i += 4) { R[p] = d[i]; G[p] = d[i + 1]; B[p] = d[i + 2]; }

        // Detail first, on the clean image.
        if (adj.smooth > 0) {
            const r = Math.max(1, Math.round(w / 160));
            const bR = boxBlur(R, w, h, r), bG = boxBlur(G, w, h, r), bB = boxBlur(B, w, h, r);
            const k = adj.smooth / 100;
            for (let p = 0; p < N; p++) {
                const diff = Math.abs(R[p] - bR[p]) + Math.abs(G[p] - bG[p]) + Math.abs(B[p] - bB[p]);
                const wgt = k * Math.max(0, 1 - diff / 60); // keep edges, smooth flat skin
                R[p] += (bR[p] - R[p]) * wgt; G[p] += (bG[p] - G[p]) * wgt; B[p] += (bB[p] - B[p]) * wgt;
            }
        }
        const unsharp = (radius, amount) => {
            const bR = boxBlur(R, w, h, radius), bG = boxBlur(G, w, h, radius), bB = boxBlur(B, w, h, radius);
            for (let p = 0; p < N; p++) {
                R[p] += (R[p] - bR[p]) * amount; G[p] += (G[p] - bG[p]) * amount; B[p] += (B[p] - bB[p]) * amount;
            }
        };
        if (adj.clarity) unsharp(Math.max(2, Math.round(w / 40)), adj.clarity / 160);
        if (adj.sharpness > 0) unsharp(1, adj.sharpness / 55);

        const br = adj.brightness * 1.1;
        const c = adj.contrast * 1.4;
        const cf = (259 * (c + 255)) / (255 * (259 - c));
        const sat = 1 + adj.saturation / 100;
        const vib = adj.vibrance / 100;
        const warm = adj.warmth * 0.45;
        const tint = adj.tint * 0.4;
        const sh = adj.shadows / 100;
        const hl = adj.highlights / 100;
        const fl = adj.facelight / 100;
        const fe = faceEllipse;
        for (let p = 0, i = 0; p < N; p++, i += 4) {
            if (d[i + 3] === 0) continue;
            let r = R[p] + br + warm, g = G[p] + br - tint, b = B[p] + br - warm;
            r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128;
            let l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (sh || hl || fl) {
                let delta = 0;
                if (sh) delta += sh * 0.35 * Math.pow(Math.max(0, 1 - l / 0.6), 2);
                if (hl) delta += hl * 0.3 * Math.pow(Math.max(0, (l - 0.5) / 0.5), 2);
                if (fl && fe) {
                    const x = p % w, y = (p - x) / w;
                    const dx = (x - fe.cx) / fe.rx, dy = (y - fe.cy) / fe.ry;
                    const q = dx * dx + dy * dy;
                    if (q < 1) delta += fl * 0.16 * (1 - q) * (1 - l);
                }
                const add = delta * 255;
                r += add; g += add; b += add;
                l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            }
            if (sat !== 1 || vib) {
                const gray = l * 255;
                const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
                const cur = mx > 0 ? (mx - mn) / mx : 0;
                const s2 = Math.max(0, sat + vib * (1 - cur));
                r = gray + (r - gray) * s2; g = gray + (g - gray) * s2; b = gray + (b - gray) * s2;
            }
            d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
            d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        }
        ctx.putImageData(img, 0, 0);
    }

    // ---------- enhancer (for dull, dark, hazy or colour-cast photos) ----------
    // How dull a photo is (0 fine, 1 very dull), judged on the face, not the clothes.
    function measureDullness(item) {
        const src = item.orig;
        const w = src.width, h = src.height;
        const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
        let box;
        if (item.face) {
            const f = item.face, dd = f.chin - f.eyesY;
            box = [f.cx - f.width * 0.35, f.eyesY - dd * 0.35, f.cx + f.width * 0.35, f.chin - dd * 0.1];
        } else {
            box = [w * 0.3, h * 0.2, w * 0.7, h * 0.6];
        }
        const [x0, y0, x1, y1] = box.map((v, i) => Math.round(Math.max(0, Math.min(i % 2 ? h - 1 : w - 1, v))));
        const lum = [];
        let sr = 0, sg = 0, sb = 0, sat = 0;
        for (let y = y0; y <= y1; y += 2) {
            for (let x = x0; x <= x1; x += 2) {
                const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
                lum.push(0.299 * r + 0.587 * g + 0.114 * b);
                sr += r; sg += g; sb += b;
                const mx = Math.max(r, g, b);
                sat += mx ? (mx - Math.min(r, g, b)) / mx : 0;
            }
        }
        if (lum.length < 30) return { score: 0 };
        lum.sort((p, q) => p - q);
        const faceMid = lum[lum.length >> 1];
        // Whole-photo tonal range.
        const hist = new Uint32Array(256);
        let n = 0;
        for (let i = 0; i < d.length; i += 4 * 11) { hist[(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0]++; n++; }
        const pct = (q) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * q) return i; } return 255; };
        const range = pct(0.99) - pct(0.01);
        const bg = sb / Math.max(1, sg);
        const faceSat = sat / lum.length;
        let score = 0;
        if (faceMid < 105) score += (105 - faceMid) / 60;
        if (faceMid > 215) score += (faceMid - 215) / 40;
        if (range < 190) score += (190 - range) / 110;
        if (faceSat < 0.15) score += 0.25;
        if (bg < 0.62) score += (0.62 - bg) * 4;
        if (bg > 1.0) score += (bg - 1.0) * 4;
        return { score: Math.min(1, score), faceMid: Math.round(faceMid), range, bg: Number(bg.toFixed(2)), faceSat: Number(faceSat.toFixed(2)) };
    }

    // Contrast-limited adaptive histogram equalisation on brightness, 8 × 8 tiles.
    function clahe(Y, w, h, clip) {
        const TX = 8, TY = 8;
        const tw = Math.ceil(w / TX), th = Math.ceil(h / TY);
        const maps = [];
        for (let ty = 0; ty < TY; ty++) {
            for (let tx = 0; tx < TX; tx++) {
                const hist = new Float32Array(256);
                const x0 = tx * tw, y0 = ty * th, x1 = Math.min(w, x0 + tw), y1 = Math.min(h, y0 + th);
                let cnt = 0;
                for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[Y[y * w + x] | 0]++; cnt++; }
                const limit = Math.max(1, (clip * cnt) / 256);
                let excess = 0;
                for (let i = 0; i < 256; i++) if (hist[i] > limit) { excess += hist[i] - limit; hist[i] = limit; }
                const add = excess / 256;
                const map = new Float32Array(256);
                let acc = 0;
                for (let i = 0; i < 256; i++) { acc += hist[i] + add; map[i] = cnt ? (acc / cnt) * 255 : i; }
                maps.push(map);
            }
        }
        const out = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            const gy = Math.min(TY - 1, Math.max(0, (y - th / 2) / th));
            const y0 = Math.floor(gy), y1 = Math.min(TY - 1, y0 + 1), fy = gy - y0;
            for (let x = 0; x < w; x++) {
                const gx = Math.min(TX - 1, Math.max(0, (x - tw / 2) / tw));
                const x0 = Math.floor(gx), x1 = Math.min(TX - 1, x0 + 1), fx = gx - x0;
                const v = Y[y * w + x] | 0;
                const a = maps[y0 * TX + x0][v], b = maps[y0 * TX + x1][v], c = maps[y1 * TX + x0][v], e = maps[y1 * TX + x1][v];
                out[y * w + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
            }
        }
        return out;
    }

    function enhanceCanvas(src, strength, conf) {
        const w = src.width, h = src.height, N = w * h;
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const octx = out.getContext('2d', { willReadFrequently: true });
        octx.drawImage(src, 0, 0);
        if (strength <= 0) return out;
        const img = octx.getImageData(0, 0, w, h);
        const d = img.data;
        const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
        for (let p = 0, i = 0; p < N; p++, i += 4) { R[p] = d[i]; G[p] = d[i + 1]; B[p] = d[i + 2]; }

        // 1. White balance (grey world on the person, gently clamped) and levels per channel.
        const hr = new Uint32Array(256), hg = new Uint32Array(256), hb = new Uint32Array(256);
        let n = 0, sr = 0, sg = 0, sb = 0;
        for (let p = 0; p < N; p += 3) {
            if (conf && conf[p] < 0.5) continue;
            hr[R[p] | 0]++; hg[G[p] | 0]++; hb[B[p] | 0]++; n++;
            sr += R[p]; sg += G[p]; sb += B[p];
        }
        if (n < 100) { n = 0; sr = sg = sb = 0; hr.fill(0); hg.fill(0); hb.fill(0); for (let p = 0; p < N; p += 3) { hr[R[p] | 0]++; hg[G[p] | 0]++; hb[B[p] | 0]++; n++; sr += R[p]; sg += G[p]; sb += B[p]; } }
        const pct = (hist, q) => { let a = 0; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= n * q) return i; } return 255; };
        const avg = (sr + sg + sb) / 3;
        // Skin is naturally warm, so only correct half of the cast.
        const gain = (s) => Math.max(0.85, Math.min(1.18, 1 + ((avg / Math.max(1, s)) - 1) * 0.5));
        const gR = gain(sr), gG = gain(sg), gB = gain(sb);
        const lv = (hist, gn) => {
            const lo = Math.min(45, pct(hist, 0.006) * gn);
            const hi = Math.max(185, pct(hist, 0.996) * gn);
            const k = Math.min(1.7, 255 / Math.max(40, hi - lo));
            return [lo, k];
        };
        const [loR, kR] = lv(hr, gR), [loG, kG] = lv(hg, gG), [loB, kB] = lv(hb, gB);
        for (let p = 0; p < N; p++) {
            R[p] = (R[p] * gR - loR) * kR; G[p] = (G[p] * gG - loG) * kG; B[p] = (B[p] * gB - loB) * kB;
        }

        // 2. Local contrast on brightness only, so colours do not shift.
        const Y = new Float32Array(N);
        for (let p = 0; p < N; p++) Y[p] = Math.max(0, Math.min(255, 0.299 * R[p] + 0.587 * G[p] + 0.114 * B[p]));
        const Y2 = clahe(Y, w, h, 2.2);
        for (let p = 0; p < N; p++) {
            const y = Y[p];
            const t = y + (Y2[p] - y) * 0.55; // keep it natural
            const k = (t + 1) / (y + 1);
            R[p] *= k; G[p] *= k; B[p] *= k;
        }

        // 3. Clean noise in flat areas, then restore crisp detail.
        const r = Math.max(1, Math.round(Math.min(w, h) / 500));
        const bR = boxBlur(R, w, h, r), bG = boxBlur(G, w, h, r), bB = boxBlur(B, w, h, r);
        for (let p = 0; p < N; p++) {
            const diff = Math.abs(R[p] - bR[p]) + Math.abs(G[p] - bG[p]) + Math.abs(B[p] - bB[p]);
            const wgt = 0.6 * Math.max(0, 1 - diff / 45);
            R[p] += (bR[p] - R[p]) * wgt; G[p] += (bG[p] - G[p]) * wgt; B[p] += (bB[p] - B[p]) * wgt;
        }
        const sR = boxBlur(R, w, h, r + 1), sG = boxBlur(G, w, h, r + 1), sB = boxBlur(B, w, h, r + 1);
        const amt = 0.7;
        for (let p = 0; p < N; p++) {
            R[p] += (R[p] - sR[p]) * amt; G[p] += (G[p] - sG[p]) * amt; B[p] += (B[p] - sB[p]) * amt;
        }

        // 4. A little colour life, more for washed-out pixels; then mix with the original by strength.
        const s = strength / 100;
        for (let p = 0, i = 0; p < N; p++, i += 4) {
            let rr = R[p], gg = G[p], bb = B[p];
            const l = 0.299 * rr + 0.587 * gg + 0.114 * bb;
            const mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb);
            const cur = mx > 0 ? (mx - mn) / mx : 0;
            const v = 1 + 0.25 * (1 - cur);
            rr = l + (rr - l) * v; gg = l + (gg - l) * v; bb = l + (bb - l) * v;
            const o0 = d[i], o1 = d[i + 1], o2 = d[i + 2];
            const f0 = o0 + (rr - o0) * s, f1 = o1 + (gg - o1) * s, f2 = o2 + (bb - o2) * s;
            d[i] = f0 < 0 ? 0 : f0 > 255 ? 255 : f0;
            d[i + 1] = f1 < 0 ? 0 : f1 > 255 ? 255 : f1;
            d[i + 2] = f2 < 0 ? 0 : f2 > 255 ? 255 : f2;
        }
        octx.putImageData(img, 0, 0);
        return out;
    }

    function setEnhance(item, strength) {
        item.enhance = Math.max(0, Math.min(100, strength));
        item.src = item.enhance ? enhanceCanvas(item.orig, item.enhance, item.conf) : item.orig;
        if (item.conf) item.cutout = KIT.buildCutout(item.src, item.conf, item.edge);
        item.photo = null;
        if (item.preset === 'auto') applyPreset(item, 'auto');
        syncEnhance();
    }

    function syncEnhance() {
        if (!active || !els.enhanceBtn) return;
        const on = active.enhance > 0;
        els.enhanceBtn.setAttribute('aria-pressed', String(on));
        els.enhanceBtn.querySelector('span').textContent = on ? 'Enhanced' : 'Enhance photo';
        els.enhanceStrength.value = String(active.enhance || 60);
        els.enhanceStrength.disabled = !on;
        els.enhanceOut.textContent = on ? `${active.enhance}%` : 'Off';
    }

    // ---------- rendering ----------
    function currentSize() {
        const key = els.size.value;
        const s = SIZES[key] || SIZES.passport;
        if (key === 'custom') {
            const w = Math.min(120, Math.max(10, Number(els.cw.value) || 35));
            const h = Math.min(160, Math.max(10, Number(els.ch.value) || 45));
            return { ...s, w, h };
        }
        return s;
    }
    function stripOn() { return !!(els.strip && els.strip.checked); }

    function paintBackground(ctx, w, h, item) {
        const bg = BG[item.bg] || BG.white;
        if (bg.special === 'original' || bg.special === 'blur') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            if (bg.special === 'blur') {
                ctx.save();
                ctx.filter = `blur(${Math.max(4, Math.round(w / 30))}px)`;
                drawFramed(ctx, item.src, item, w, h);
                ctx.restore();
            }
            return;
        }
        if (bg.gradient) {
            const g = ctx.createRadialGradient(w * 0.5, h * 0.38, w * 0.05, w * 0.5, h * 0.45, Math.max(w, h) * 0.75);
            g.addColorStop(0, bg.gradient[0]);
            g.addColorStop(1, bg.gradient[1]);
            ctx.fillStyle = g;
        } else {
            ctx.fillStyle = bg.custom ? item.custom : bg.fill;
        }
        ctx.fillRect(0, 0, w, h);
    }

    function frameRect(item, w, h) {
        const fr = item.frame;
        const fh = fr.h / item.zoom;
        const fw = fh * (w / h);
        const top = fr.top + (fr.h - fh) * 0.35;
        return { x: fr.cx - fw / 2, y: top, w: fw, h: fh };
    }

    function drawFramed(ctx, layer, item, w, h) {
        const r = frameRect(item, w, h);
        const sx = w / r.w;
        ctx.drawImage(layer, -r.x * sx, -r.y * sx, item.src.width * sx, item.src.height * sx);
    }

    // Final photo at print resolution (or a scale of it for preview).
    function renderPhoto(item, scale, opts) {
        const s = currentSize();
        const W = Math.max(20, Math.round(mmToPx(s.w) * (scale || 1)));
        const H = Math.max(20, Math.round(mmToPx(s.h) * (scale || 1)));
        const strip = stripOn() ? Math.round(H * 0.18) : 0;
        const PH = H - strip;
        const out = document.createElement('canvas');
        out.width = W;
        out.height = H;
        const ctx = out.getContext('2d');
        ctx.imageSmoothingQuality = 'high';

        const photo = document.createElement('canvas');
        photo.width = W;
        photo.height = PH;
        const pctx = photo.getContext('2d', { willReadFrequently: true });
        pctx.imageSmoothingQuality = 'high';
        const bg = BG[item.bg] || BG.white;
        const keepBg = bg.special === 'original' || !item.cutout;

        // Adjust the whole framed photo, then cut the person out with the mask.
        // (Filtering after masking would pull dark fringes in from the transparent edge.)
        const person = document.createElement('canvas');
        person.width = W;
        person.height = PH;
        const qctx = person.getContext('2d', { willReadFrequently: true });
        qctx.imageSmoothingQuality = 'high';
        qctx.fillStyle = '#fff';
        qctx.fillRect(0, 0, W, PH);
        drawFramed(qctx, item.src, item, W, PH);

        let ellipse = null;
        if (item.face) {
            const r = frameRect(item, W, PH);
            const k = W / r.w;
            const d = (item.face.chin - item.face.eyesY) * k;
            ellipse = { cx: (item.face.cx - r.x) * k, cy: (item.face.eyesY - r.y) * k + d * 0.25, rx: item.face.width * k * 0.62, ry: d * 1.45 };
        }
        const adj = item.preset === 'auto' && !item.autoAdj ? null : item.adj;
        if (adj) applyFilters(qctx, W, PH, adj, ellipse);
        if (!keepBg || (opts && opts.personOnly && item.cutout)) {
            const mask = document.createElement('canvas');
            mask.width = W;
            mask.height = PH;
            const mctx = mask.getContext('2d');
            mctx.imageSmoothingQuality = 'high';
            drawFramed(mctx, item.cutout, item, W, PH);
            qctx.globalCompositeOperation = 'destination-in';
            qctx.drawImage(mask, 0, 0);
            qctx.globalCompositeOperation = 'source-over';
        }
        if (opts && opts.personOnly) return person;

        if (!keepBg) paintBackground(pctx, W, PH, item);
        pctx.drawImage(person, 0, 0);
        ctx.drawImage(photo, 0, 0);

        if (strip) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, PH, W, strip);
            const name = (els.name.value || '').trim().toLocaleUpperCase('en-IN');
            const dt = els.date.value ? els.date.value.split('-').reverse().join('-') : '';
            const lines = [name, dt].filter(Boolean);
            ctx.fillStyle = '#000';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            lines.forEach((t, i) => {
                const box = strip / lines.length;
                let size = Math.round(box * 0.72);
                do { ctx.font = `800 ${size}px "Mukta", Arial, sans-serif`; size--; } while (size > 5 && ctx.measureText(t).width > W * 0.92);
                ctx.fillText(t, W / 2, PH + box * (i + 0.5) + strip * 0.02);
            });
        }
        return out;
    }

    function drawGuide() {
        const c = els.guide;
        const st = els.stage;
        c.width = st.width;
        c.height = st.height;
        c.style.left = `${st.offsetLeft}px`;
        c.style.top = `${st.offsetTop}px`;
        c.style.width = `${st.clientWidth}px`;
        c.style.height = `${st.clientHeight}px`;
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        if (!els.showGuide || !els.showGuide.checked) return;
        const s = currentSize();
        const PH = c.height * (stripOn() ? 0.82 : 1);
        g.setLineDash([6, 5]);
        g.lineWidth = Math.max(1, c.width / 220);
        g.strokeStyle = 'rgba(29, 78, 216, .85)';
        const top = PH * 0.1;
        const chin = top + PH * s.head;
        g.beginPath(); g.moveTo(0, top); g.lineTo(c.width, top); g.stroke();
        g.beginPath(); g.moveTo(0, chin); g.lineTo(c.width, chin); g.stroke();
        g.beginPath(); g.ellipse(c.width / 2, (top + chin) / 2, (chin - top) * 0.36, (chin - top) / 2, 0, 0, Math.PI * 2); g.stroke();
    }

    function queueRender() {
        if (renderQueued) return;
        renderQueued = true;
        requestAnimationFrame(() => {
            renderQueued = false;
            if (!active || !active.src) return;
            const prev = renderPhoto(active, 0.9);
            els.stage.width = prev.width;
            els.stage.height = prev.height;
            els.stage.getContext('2d').drawImage(prev, 0, 0);
            drawGuide();
            active.photo = null; // full-size copy is rebuilt for the sheet
            queueSheet();
        });
    }

    // ---------- sheet ----------
    function layoutFor(paper, size) {
        const gap = Math.max(0, Math.min(10, Number(els.gap.value) || 0));
        const margin = Math.max(3, Math.min(20, Number(els.margin.value) || 6));
        const fit = (pw, ph) => {
            const cols = Math.max(0, Math.floor((pw - margin * 2 + gap) / (size.w + gap)));
            const rows = Math.max(0, Math.floor((ph - margin * 2 + gap) / (size.h + gap)));
            return { cols, rows, pw, ph };
        };
        const portrait = fit(paper.w, paper.h);
        const landscape = fit(paper.h, paper.w);
        const pick = landscape.cols * landscape.rows > portrait.cols * portrait.rows ? { ...landscape, landscape: true } : { ...portrait, landscape: false };
        pick.capacity = pick.cols * pick.rows;
        pick.gap = gap;
        // Centre the grid on the page.
        pick.x0 = (pick.pw - (pick.cols * size.w + (pick.cols - 1) * gap)) / 2;
        pick.y0 = (pick.ph - (pick.rows * size.h + (pick.rows - 1) * gap)) / 2;
        return pick;
    }

    function readyItems() { return items.filter((it) => it.src && it.frame); }

    function balanceCopies(capacity) {
        const list = readyItems();
        if (!list.length) return;
        const total = list.reduce((a, it) => a + (it.copies || 0), 0);
        if (total > capacity || list.some((it) => !it.copies)) {
            const each = Math.max(1, Math.floor(capacity / list.length));
            list.forEach((it) => { it.copies = each; });
        }
    }

    function getPhotoFull(item) {
        if (!item.photo) item.photo = renderPhoto(item, 1);
        return item.photo;
    }

    function renderSheet(scale) {
        const paper = PAPERS[els.paper.value] || PAPERS.a4;
        const size = currentSize();
        const L = layoutFor(paper, size);
        const k = (DPI / 25.4) * (scale || 1);
        const c = document.createElement('canvas');
        c.width = Math.round(L.pw * k);
        c.height = Math.round(L.ph * k);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingQuality = 'high';
        const list = readyItems();
        let slot = 0;
        const cut = els.cut.value;
        for (const it of list) {
            const img = getPhotoFull(it);
            for (let n = 0; n < it.copies && slot < L.capacity; n++, slot++) {
                const col = slot % L.cols;
                const row = Math.floor(slot / L.cols);
                const x = (L.x0 + col * (size.w + L.gap)) * k;
                const y = (L.y0 + row * (size.h + L.gap)) * k;
                const w = size.w * k;
                const h = size.h * k;
                ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
                if (cut === 'border') {
                    ctx.strokeStyle = '#9aa3ad';
                    ctx.lineWidth = Math.max(1, k * 0.15);
                    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
                } else if (cut === 'marks') {
                    ctx.strokeStyle = '#5f6b78';
                    ctx.lineWidth = Math.max(1, k * 0.12);
                    const m = Math.min(L.gap > 0 ? L.gap * 0.45 : 1.2, 2.5) * k;
                    [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([px, py], ci) => {
                        const sx = ci % 2 ? 1 : -1;
                        const sy = ci > 1 ? 1 : -1;
                        ctx.beginPath(); ctx.moveTo(px + sx * 0.6, py); ctx.lineTo(px + sx * m, py); ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(px, py + sy * 0.6); ctx.lineTo(px, py + sy * m); ctx.stroke();
                    });
                }
            }
        }
        return { canvas: c, layout: L, paper, used: slot };
    }

    function queueSheet() {
        if (sheetQueued) return;
        sheetQueued = true;
        setTimeout(() => {
            sheetQueued = false;
            updateSheet();
        }, 120);
    }

    function updateSheet() {
        const paper = PAPERS[els.paper.value] || PAPERS.a4;
        const size = currentSize();
        const L = layoutFor(paper, size);
        balanceCopies(L.capacity);
        if (active && document.activeElement !== els.copies) els.copies.value = active.copies || '';
        els.copies.max = String(L.capacity);
        els.capacity.textContent = L.capacity
            ? `This paper holds up to ${L.capacity} photos (${L.cols} × ${L.rows}${L.landscape ? ', landscape' : ''}).`
            : 'This photo size does not fit on the chosen paper. Pick a bigger paper or smaller margins.';
        const { canvas, used } = renderSheet(0.4);
        els.sheet.width = canvas.width;
        els.sheet.height = canvas.height;
        els.sheet.getContext('2d').drawImage(canvas, 0, 0);
        els.sheetInfo.textContent = readyItems().length ? `${used} of ${L.capacity} spaces used` : 'Your photos will appear here';
        renderPeople();
        const ok = used > 0;
        [els.print, els.pdf, els.jpg].forEach((b) => { b.disabled = !ok; });
        if (els.single) els.single.disabled = !(active && active.src);
    }

    function renderPeople() {
        const list = readyItems();
        els.people.hidden = list.length < 2 && !list.some((it) => it !== active);
        els.people.innerHTML = list.map((it, i) => `
            <button type="button" class="pp-person${it === active ? ' is-active' : ''}" data-id="${it.id}" aria-pressed="${it === active}">
                <img alt="" src="${it.thumb}"><span>Person ${i + 1}<small>${it.copies} cop${it.copies === 1 ? 'y' : 'ies'}</small></span>
                ${list.length > 1 ? `<span class="pp-remove" data-remove="${it.id}" role="button" aria-label="Remove person ${i + 1}">×</span>` : ''}
            </button>`).join('');
    }

    function refreshThumb(item) {
        const t = renderPhoto(item, 0.22);
        item.thumb = t.toDataURL('image/jpeg', 0.8);
    }

    // ---------- loading a photo ----------
    async function loadIntoActive(blob, name) {
        if (!blob || (blob.type && !/^image\//.test(blob.type))) { setStatus('Choose a photo file (JPG, PNG or WEBP).', 'error'); return; }
        if (blob.size > 15 * 1024 * 1024) { setStatus('This photo is larger than 15 MB. Choose a smaller one.', 'error'); return; }
        if (!active || active.src) {
            if (!active) { active = newItem(); items.push(active); }
        }
        const item = active;
        try {
            const img = await KIT.loadImageFromBlob(blob);
            item.orig = KIT.toSourceCanvas(img);
            item.src = item.orig;
            item.enhance = 0;
        } catch (e) { setStatus(e.message, 'error'); return; }
        item.name = name || 'photo';
        item.conf = null; item.cutout = null; item.face = null; item.photo = null;
        root.classList.add('has-photo');
        els.studio.hidden = false;
        setStatus('');
        autoFrame(item);
        syncControls();
        queueRender();
        if (window.matchMedia('(max-width: 860px)').matches) els.studio.scrollIntoView({ behavior: 'smooth', block: 'start' });

        setBusy('Finding the face…');
        try {
            item.face = await detectFace(item.src);
        } catch (e) { item.face = null; }
        setBusy('Separating the background…');
        try {
            item.conf = await KIT.segmentPerson(item.src);
            item.cutout = KIT.buildCutout(item.src, item.conf, item.edge);
        } catch (e) {
            item.conf = null; item.cutout = null;
            setStatus('Background tools could not load. You can still frame, adjust and print the photo with its own background.', 'error');
        }
        // Dull, dark or colour-cast photo: switch the enhancer on by itself.
        item.dull = measureDullness(item);
        if (item.dull.score >= 0.3) {
            setBusy('Enhancing a dull photo…');
            await new Promise((r) => setTimeout(r, 30));
            setEnhance(item, Math.round(45 + item.dull.score * 40));
        }
        setBusy('');
        autoFrame(item);
        syncEnhance();
        if (!item.face) setStatus('No face was found automatically. Use Zoom and drag the photo to frame it yourself.', 'warn');
        else if (item.enhance) setStatus('This photo looked dull, so Enhance was switched on. Hold Compare to see the original.', 'ok');
        if (item.preset === 'auto') applyPreset(item, 'auto');
        refreshThumb(item);
        queueRender();
    }

    function applyPreset(item, key) {
        item.preset = key;
        const p = PRESETS[key];
        if (p.auto) {
            if (item.src && item.frame) {
                const tmp = renderPhoto({ ...item, adj: { ...ZERO }, preset: 'original' }, 0.4, { personOnly: true });
                const ctx = tmp.getContext('2d');
                item.adj = autoValues(ctx.getImageData(0, 0, tmp.width, tmp.height));
                item.autoAdj = true;
            }
        } else {
            item.adj = { ...ZERO, ...p.v };
            item.autoAdj = true;
        }
        syncControls();
    }

    // ---------- controls ----------
    function buildControls() {
        els.size.innerHTML = Object.entries(SIZES).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('');
        els.paper.innerHTML = Object.entries(PAPERS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('');
        els.presetRow.innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button type="button" class="pp-chip" data-preset="${k}" aria-pressed="false">${p.label}</button>`).join('');
        els.sliderBox.innerHTML = SLIDERS.map(([k, label]) => `
            <label class="pp-slider"><span>${label}<output data-out="${k}">0</output></span>
            <input type="range" min="${k === 'sharpness' || k === 'smooth' || k === 'clarity' || k === 'facelight' ? 0 : -100}" max="100" value="0" data-adj="${k}"></label>`).join('');
        els.bgRow.innerHTML = BACKGROUNDS.map((b) => {
            const sw = b.gradient ? `radial-gradient(circle at 50% 40%, ${b.gradient[0]}, ${b.gradient[1]})` : b.special === 'blur' ? 'linear-gradient(135deg,#9bb 0,#cdb 50%,#9ab 100%)' : b.special === 'original' ? 'repeating-conic-gradient(#cfd8e3 0 25%, #fff 0 50%) 0 0/10px 10px' : b.fill;
            return `<button type="button" class="pp-bg" data-bg="${b.id}" aria-pressed="false" title="${b.label}"><span style="background:${sw}"></span>${b.label}</button>`;
        }).join('');
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        els.date.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }

    function syncControls() {
        if (!active) return;
        $$('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === active.preset)));
        $$('[data-bg]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.bg === active.bg)));
        $$('[data-adj]').forEach((inp) => {
            const v = active.adj[inp.dataset.adj] || 0;
            inp.value = String(v);
            const o = $(`[data-out="${inp.dataset.adj}"]`);
            if (o) o.textContent = v > 0 ? `+${v}` : String(v);
        });
        els.edge.value = String(active.edge);
        els.zoom.value = String(active.zoom);
        syncEnhance();
    }

    function invalidateAll() {
        items.forEach((it) => { it.photo = null; });
    }

    function bind() {
        // Upload.
        els.file.addEventListener('change', () => {
            const f = els.file.files && els.file.files[0];
            if (f) loadIntoActive(f, f.name);
            els.file.value = '';
        });
        ['dragenter', 'dragover'].forEach((t) => els.drop.addEventListener(t, (e) => { e.preventDefault(); els.drop.classList.add('dragover'); }));
        ['dragleave', 'drop'].forEach((t) => els.drop.addEventListener(t, (e) => { e.preventDefault(); els.drop.classList.remove('dragover'); }));
        els.drop.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) loadIntoActive(f, f.name); });

        // Camera.
        let stream = null;
        let facing = 'user';
        const stopCam = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; els.cam.hidden = true; };
        const startCam = async () => {
            stopCam();
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
                els.video.srcObject = stream;
                els.video.classList.toggle('is-mirror', facing === 'user');
                els.cam.hidden = false;
                await els.video.play();
            } catch (e) {
                setStatus('The camera could not start. Allow camera access in the browser, or upload a photo instead.', 'error');
            }
        };
        if (els.camBtn) {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) els.camBtn.hidden = true;
            els.camBtn.addEventListener('click', startCam);
        }
        els.flip.addEventListener('click', () => { facing = facing === 'user' ? 'environment' : 'user'; startCam(); });
        els.camClose.addEventListener('click', stopCam);
        els.shoot.addEventListener('click', () => {
            const v = els.video;
            if (!v.videoWidth) return;
            const c = document.createElement('canvas');
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            c.getContext('2d').drawImage(v, 0, 0);
            stopCam();
            c.toBlob((b) => loadIntoActive(b, 'camera'), 'image/jpeg', 0.95);
        });

        // Frame.
        els.zoom.addEventListener('input', () => { if (!active) return; active.zoom = Number(els.zoom.value) || 1; queueRender(); });
        els.autoFrame.addEventListener('click', () => { if (!active || !active.src) return; autoFrame(active); queueRender(); });
        let drag = null;
        els.guide.addEventListener('pointerdown', (e) => {
            if (!active || !active.frame) return;
            drag = { x: e.clientX, y: e.clientY, cx: active.frame.cx, top: active.frame.top };
            els.guide.setPointerCapture(e.pointerId);
        });
        els.guide.addEventListener('pointermove', (e) => {
            if (!drag) return;
            const rect = els.guide.getBoundingClientRect();
            const r = frameRect(active, els.stage.width, els.stage.height * (stripOn() ? 0.82 : 1));
            const k = r.w / rect.width;
            active.frame.cx = drag.cx - (e.clientX - drag.x) * k;
            active.frame.top = drag.top - (e.clientY - drag.y) * k;
            queueRender();
        });
        const endDrag = () => { if (drag && active) refreshThumb(active); drag = null; };
        els.guide.addEventListener('pointerup', endDrag);
        els.guide.addEventListener('pointercancel', endDrag);
        els.guide.addEventListener('keydown', (e) => {
            const m = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
            if (!m || !active || !active.frame) return;
            e.preventDefault();
            active.frame.cx += m[0]; active.frame.top += m[1];
            queueRender();
        });
        if (els.showGuide) els.showGuide.addEventListener('change', drawGuide);

        // Background.
        els.bgRow.addEventListener('click', (e) => {
            const b = e.target.closest('[data-bg]');
            if (!b || !active) return;
            active.bg = b.dataset.bg;
            if (BG[active.bg].custom) els.customColor.click();
            if (!active.cutout && !BG[active.bg].special) setStatus('The background is still being prepared. It will change in a moment.', '');
            syncControls();
            queueRender();
            setTimeout(() => refreshThumb(active), 50);
        });
        els.customColor.addEventListener('input', () => {
            if (!active) return;
            active.custom = els.customColor.value;
            active.bg = 'custom';
            const sw = $('[data-bg="custom"] span');
            if (sw) sw.style.background = active.custom;
            syncControls();
            queueRender();
        });
        els.edge.addEventListener('input', () => {
            if (!active || !active.conf) return;
            active.edge = Number(els.edge.value);
            active.cutout = KIT.buildCutout(active.src, active.conf, active.edge);
            queueRender();
        });

        // Filters.
        els.presetRow.addEventListener('click', (e) => {
            const b = e.target.closest('[data-preset]');
            if (!b || !active) return;
            applyPreset(active, b.dataset.preset);
            queueRender();
            setTimeout(() => refreshThumb(active), 50);
        });
        els.sliderBox.addEventListener('input', (e) => {
            const inp = e.target.closest('[data-adj]');
            if (!inp || !active) return;
            active.adj[inp.dataset.adj] = Number(inp.value);
            active.autoAdj = true;
            active.preset = '';
            syncControls();
            queueRender();
        });
        els.enhanceBtn = $('[data-pp="enhance"]');
        els.enhanceStrength = $('[data-pp="enhance-strength"]');
        els.enhanceOut = $('[data-pp="enhance-out"]');
        const compare = $('[data-pp="compare"]');
        els.enhanceBtn.addEventListener('click', async () => {
            if (!active || !active.orig) return;
            setBusy(active.enhance ? '' : 'Enhancing…');
            await new Promise((r) => setTimeout(r, 30));
            setEnhance(active, active.enhance ? 0 : Number(els.enhanceStrength.value) || 60);
            setBusy('');
            refreshThumb(active);
            queueRender();
        });
        let strengthTimer = null;
        els.enhanceStrength.addEventListener('input', () => {
            els.enhanceOut.textContent = `${els.enhanceStrength.value}%`;
            clearTimeout(strengthTimer);
            strengthTimer = setTimeout(() => {
                if (!active || !active.orig || !active.enhance) return;
                setEnhance(active, Number(els.enhanceStrength.value));
                refreshThumb(active);
                queueRender();
            }, 180);
        });
        // Hold to see the photo without enhancement and filters.
        const showOriginal = (on) => {
            if (!active || !active.orig) return;
            if (on) {
                const prev = renderPhoto({ ...active, src: active.orig, cutout: active.conf ? KIT.buildCutout(active.orig, active.conf, active.edge) : null, adj: { ...ZERO }, preset: 'original' }, 0.9);
                els.stage.getContext('2d').drawImage(prev, 0, 0, els.stage.width, els.stage.height);
                compare.classList.add('is-on');
            } else {
                compare.classList.remove('is-on');
                queueRender();
            }
        };
        compare.addEventListener('pointerdown', (e) => { e.preventDefault(); showOriginal(true); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => compare.addEventListener(t, () => showOriginal(false)));
        compare.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); showOriginal(true); } });
        compare.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') showOriginal(false); });

        $('[data-pp="reset-filters"]').addEventListener('click', () => { if (!active) return; applyPreset(active, 'original'); queueRender(); });

        // Size, strip, paper, layout.
        const relayout = () => {
            els.customRow.hidden = els.size.value !== 'custom';
            els.stripFields.hidden = !stripOn();
            items.forEach((it) => { if (it.src) autoFrame(it); it.copies = 0; });
            invalidateAll();
            queueRender();
            items.forEach((it) => { if (it.src) refreshThumb(it); });
        };
        [els.size, els.strip].forEach((el) => el.addEventListener('change', relayout));
        [els.cw, els.ch].forEach((el) => el.addEventListener('change', relayout));
        [els.name, els.date].forEach((el) => el.addEventListener('input', () => { invalidateAll(); queueRender(); }));
        [els.paper, els.gap, els.margin].forEach((el) => el.addEventListener('change', () => { items.forEach((it) => { it.copies = 0; }); queueSheet(); }));
        els.cut.addEventListener('change', queueSheet);
        els.copies.addEventListener('input', () => {
            if (!active) return;
            const paper = PAPERS[els.paper.value];
            const L = layoutFor(paper, currentSize());
            const others = readyItems().filter((it) => it !== active).reduce((a, it) => a + it.copies, 0);
            active.copies = Math.max(1, Math.min(L.capacity - others, Math.round(Number(els.copies.value) || 1)));
            queueSheet();
        });
        els.copies.addEventListener('change', () => { if (active) els.copies.value = active.copies; });
        els.fill.addEventListener('click', () => {
            if (!active) return;
            const L = layoutFor(PAPERS[els.paper.value], currentSize());
            const others = readyItems().filter((it) => it !== active).reduce((a, it) => a + it.copies, 0);
            active.copies = Math.max(1, L.capacity - others);
            els.copies.value = active.copies;
            queueSheet();
        });

        // People.
        els.addPerson.addEventListener('click', () => {
            if (!active || !active.src) { els.file.click(); return; }
            const L = layoutFor(PAPERS[els.paper.value], currentSize());
            const list = readyItems();
            if (list.length >= L.capacity) { setStatus('The sheet is full. Choose fewer copies first.', 'warn'); return; }
            const next = newItem();
            next.bg = active.bg;
            next.preset = 'auto';
            items.push(next);
            active = next;
            // The new person gets the free spaces; if the sheet is full, everyone shares it equally.
            const used = list.reduce((a, it) => a + it.copies, 0);
            if (L.capacity - used >= 1) {
                next.copies = L.capacity - used;
            } else {
                const share = Math.max(1, Math.floor(L.capacity / (list.length + 1)));
                list.forEach((it) => { it.copies = share; });
                next.copies = Math.max(1, L.capacity - share * list.length);
            }
            setStatus('Add the next person’s photo: upload one or use the camera.', '');
            els.drop.scrollIntoView({ behavior: 'smooth', block: 'center' });
            els.file.click();
        });
        els.people.addEventListener('click', (e) => {
            const rm = e.target.closest('[data-remove]');
            if (rm) {
                items = items.filter((it) => it.id !== rm.dataset.remove);
                if (!items.includes(active)) active = items[items.length - 1] || null;
                items.forEach((it) => { it.copies = 0; });
                syncControls();
                queueRender();
                return;
            }
            const b = e.target.closest('[data-id]');
            if (!b) return;
            active = items.find((it) => it.id === b.dataset.id) || active;
            syncControls();
            queueRender();
        });

        // Output.
        els.print.addEventListener('click', printSheet);
        els.pdf.addEventListener('click', downloadPdf);
        els.jpg.addEventListener('click', async () => {
            const { canvas } = renderSheet(1);
            const blob = await KIT.setJpegDpi(await KIT.canvasToBlob(canvas, 'image/jpeg', 0.95), DPI);
            save(blob, `passport_photos_${els.paper.value}.jpg`);
        });
        if (els.single) {
            els.single.addEventListener('click', async () => {
                if (!active || !active.src) return;
                const c = renderPhoto(active, 1);
                const blob = await KIT.setJpegDpi(await KIT.canvasToBlob(c, 'image/jpeg', 0.95), DPI);
                save(blob, 'passport_photo.jpg');
            });
        }
    }

    function save(blob, name) {
        const a = document.createElement('a');
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    async function sheetJpegUrl() {
        const sheet = renderSheet(1);
        const blob = await KIT.canvasToBlob(sheet.canvas, 'image/jpeg', 0.95);
        return { url: URL.createObjectURL(blob), sheet, blob };
    }

    async function printSheet() {
        els.print.disabled = true;
        setBusy('Preparing the print…');
        try {
            const { url, sheet } = await sheetJpegUrl();
            const p = sheet.paper;
            const L = sheet.layout;
            const w = L.landscape ? p.h : p.w;
            const h = L.landscape ? p.w : p.h;
            const pageSize = `${w}mm ${h}mm`;
            const frame = document.createElement('iframe');
            frame.setAttribute('aria-hidden', 'true');
            frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
            document.body.appendChild(frame);
            const doc = frame.contentDocument;
            doc.open();
            doc.write(`<!DOCTYPE html><html><head><title>Passport photos</title><style>@page{size:${pageSize};margin:0}html,body{margin:0;padding:0}img{display:block;width:${w}mm;height:${h}mm}</style></head><body><img src="${url}" alt=""></body></html>`);
            doc.close();
            const img = doc.querySelector('img');
            await new Promise((res) => { if (img.complete) res(); else { img.onload = res; img.onerror = res; } });
            setBusy('');
            frame.contentWindow.focus();
            frame.contentWindow.print();
            setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60000);
        } catch (e) {
            setStatus('Printing could not start. Download the PDF and print it instead.', 'error');
        } finally {
            setBusy('');
            els.print.disabled = false;
        }
    }

    async function downloadPdf() {
        if (!window.PDFLib) { setStatus('The PDF tool did not load. Reload the page and try again.', 'error'); return; }
        els.pdf.disabled = true;
        try {
            const { sheet, blob, url } = await sheetJpegUrl();
            URL.revokeObjectURL(url);
            const pt = 72 / 25.4;
            const p = sheet.paper;
            const w = (sheet.layout.landscape ? p.h : p.w) * pt;
            const h = (sheet.layout.landscape ? p.w : p.h) * pt;
            const doc = await window.PDFLib.PDFDocument.create();
            const page = doc.addPage([w, h]);
            const jpg = await doc.embedJpg(await blob.arrayBuffer());
            page.drawImage(jpg, { x: 0, y: 0, width: w, height: h });
            doc.setTitle('Passport photos');
            const bytes = await doc.save();
            save(new Blob([bytes], { type: 'application/pdf' }), `passport_photos_${els.paper.value}.pdf`);
        } finally {
            els.pdf.disabled = false;
        }
    }

    // ---------- start ----------
    els.showGuide = $('[data-pp="show-guide"]');
    buildControls();
    bind();
    updateSheet();
    // Load the models while the shopkeeper sets up the shot.
    const warm = () => { getFaceDetector().then(() => KIT.getSegmenter()).catch(() => {}); };
    els.drop.addEventListener('pointerenter', warm, { once: true });
    if (els.camBtn) els.camBtn.addEventListener('pointerenter', warm, { once: true });
    window.addEventListener('resize', () => { if (active && active.src) drawGuide(); });
    window.GJUPassport = { items: () => items, renderSheet };
})();
