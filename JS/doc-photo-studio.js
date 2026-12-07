/*
 * GovJobUpdates photo studio: background changer and name + date on photo.
 * Everything runs in the browser. Background removal uses MediaPipe Selfie
 * Segmentation (Apache-2.0), self-hosted under Assets/vendor/mediapipe-selfie/.
 */
(function () {
    'use strict';

    const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || window.location.href;
    const VENDOR_BASE = new URL('../Assets/vendor/mediapipe-selfie/', SCRIPT_SRC).href;
    const MAX_FILE_BYTES = 12 * 1024 * 1024;
    const MAX_SOURCE_SIDE = 1800;
    const HANDOFF_KEY = 'gju-studio-handoff';

    const SIZES = {
        passport300: { label: '3.5 × 4.5 cm, 300 DPI (413 × 531 px)', w: 413, h: 531, dpi: 300 },
        passport200: { label: '3.5 × 4.5 cm, 200 DPI (276 × 354 px)', w: 276, h: 354, dpi: 200 },
        ibps: { label: 'IBPS / SBI photo (200 × 230 px)', w: 200, h: 230, dpi: 200 },
        upsc: { label: 'UPSC style (350 × 450 px)', w: 350, h: 450, dpi: 200 },
        square: { label: 'Square (600 × 600 px)', w: 600, h: 600, dpi: 200 },
        original: { label: 'Keep my crop (max 1200 px)', w: 0, h: 0, dpi: 200 }
    };

    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

    function formatSize(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    }

    function canvasToBlob(canvas, type, quality) {
        return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    }

    async function setJpegDpi(blob, dpi) {
        if (!blob || blob.type !== 'image/jpeg' || !dpi) return blob;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const jfif = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF && bytes[3] === 0xE0
            && bytes[6] === 0x4A && bytes[7] === 0x46 && bytes[8] === 0x49 && bytes[9] === 0x46;
        if (!jfif) return blob;
        const d = Math.max(1, Math.min(65535, Math.round(dpi)));
        bytes[13] = 1;
        bytes[14] = d >> 8; bytes[15] = d & 255;
        bytes[16] = d >> 8; bytes[17] = d & 255;
        return new Blob([bytes], { type: 'image/jpeg' });
    }

    // Highest JPEG quality that stays at or under maxBytes.
    async function encodeJpeg(canvas, maxBytes, dpi, minBytes) {
        let best = await canvasToBlob(canvas, 'image/jpeg', 0.95);
        let fits = !maxBytes || best.size <= maxBytes;
        if (fits && minBytes && best.size < minBytes) {
            const top = await canvasToBlob(canvas, 'image/jpeg', 1);
            if (!maxBytes || top.size <= maxBytes) best = top;
        }
        if (!fits) {
            let lo = 0.08;
            let hi = 0.95;
            const floor = await canvasToBlob(canvas, 'image/jpeg', lo);
            best = floor;
            fits = floor.size <= maxBytes;
            if (fits) {
                for (let i = 0; i < 9; i += 1) {
                    const mid = (lo + hi) / 2;
                    const blob = await canvasToBlob(canvas, 'image/jpeg', mid);
                    if (blob.size <= maxBytes) { best = blob; lo = mid; } else { hi = mid; }
                }
            }
        }
        return { blob: await setJpegDpi(best, dpi), fits };
    }

    function loadImageFromBlob(blob) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This image could not be opened. Try a JPG or PNG file.')); };
            img.src = url;
        });
    }

    // Draw the decoded image onto a canvas no larger than MAX_SOURCE_SIDE.
    function toSourceCanvas(img) {
        const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas;
    }

    function loadScriptOnce(src) {
        if (!loadScriptOnce.cache) loadScriptOnce.cache = {};
        if (!loadScriptOnce.cache[src]) {
            loadScriptOnce.cache[src] = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = src;
                s.async = true;
                s.onload = resolve;
                s.onerror = () => reject(new Error('The background tool could not load. Check your connection and reload the page.'));
                document.head.appendChild(s);
            });
        }
        return loadScriptOnce.cache[src];
    }

    // ---------- segmentation ----------
    let segmenterPromise = null;
    function getSegmenter() {
        if (!segmenterPromise) {
            segmenterPromise = loadScriptOnce(`${VENDOR_BASE}selfie_segmentation.js`).then(async () => {
                const seg = new window.SelfieSegmentation({ locateFile: (file) => `${VENDOR_BASE}${file}` });
                seg.setOptions({ modelSelection: 0, selfieMode: false });
                await seg.initialize();
                return seg;
            });
            segmenterPromise.catch(() => { segmenterPromise = null; });
        }
        return segmenterPromise;
    }

    // Returns a Float32Array of person confidence (0..1) at source resolution.
    async function segmentPerson(source) {
        const seg = await getSegmenter();
        const input = document.createElement('canvas');
        const scale = Math.min(1, 512 / Math.max(source.width, source.height));
        input.width = Math.round(source.width * scale);
        input.height = Math.round(source.height * scale);
        input.getContext('2d').drawImage(source, 0, 0, input.width, input.height);

        const mask = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Background detection took too long. Try a smaller photo.')), 30000);
            seg.onResults((results) => {
                clearTimeout(timer);
                const c = document.createElement('canvas');
                c.width = source.width;
                c.height = source.height;
                const ctx = c.getContext('2d');
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(results.segmentationMask, 0, 0, c.width, c.height);
                resolve(ctx.getImageData(0, 0, c.width, c.height).data);
            });
            seg.send({ image: input }).catch((err) => { clearTimeout(timer); reject(err); });
        });

        // The mask carries confidence in alpha on some GPUs and in red on others.
        let alphaVaries = false;
        for (let i = 3; i < mask.length; i += 4 * 97) {
            if (mask[i] !== 255) { alphaVaries = true; break; }
        }
        const channel = alphaVaries ? 3 : 0;
        const conf = new Float32Array(source.width * source.height);
        for (let p = 0, i = channel; p < conf.length; p += 1, i += 4) conf[p] = mask[i] / 255;
        return conf;
    }

    // Build an RGBA cut-out of the person with edge shaping applied.
    function buildCutout(source, conf, edge) {
        const w = source.width;
        const h = source.height;
        // edge 0 = soft, 100 = crisp. Map to a smoothstep window around 0.5.
        const spread = 0.42 - (edge / 100) * 0.36;
        const lo = Math.max(0, 0.5 - spread);
        const hi = Math.min(1, 0.5 + spread);
        const alphaCanvas = document.createElement('canvas');
        alphaCanvas.width = w;
        alphaCanvas.height = h;
        const actx = alphaCanvas.getContext('2d');
        const alphaData = actx.createImageData(w, h);
        const ad = alphaData.data;
        for (let p = 0, i = 0; p < conf.length; p += 1, i += 4) {
            let t = (conf[p] - lo) / (hi - lo);
            t = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
            ad[i + 3] = Math.round(t * 255);
        }
        actx.putImageData(alphaData, 0, 0);

        // A one-pixel blur hides the stair-steps of the upscaled mask.
        const soft = document.createElement('canvas');
        soft.width = w;
        soft.height = h;
        const sctx = soft.getContext('2d');
        const blurPx = Math.max(0.6, Math.min(w, h) / 600);
        sctx.filter = `blur(${blurPx.toFixed(2)}px)`;
        sctx.drawImage(alphaCanvas, 0, 0);
        sctx.filter = 'none';
        sctx.globalCompositeOperation = 'source-in';
        sctx.drawImage(source, 0, 0);
        sctx.globalCompositeOperation = 'source-over';
        return soft;
    }

    // ---------- shared studio ----------
    function initStudio(root) {
        const mode = root.dataset.studio; // "background" | "namedate"
        const els = {
            drop: $('[data-el="drop"]', root),
            input: $('[data-el="file"]', root),
            work: $('[data-el="work"]', root),
            canvas: $('[data-el="preview"]', root),
            status: $('[data-el="status"]', root),
            size: $('[data-el="size"]', root),
            zoom: $('[data-el="zoom"]', root),
            maxKb: $('[data-el="maxkb"]', root),
            minKb: $('[data-el="minkb"]', root),
            build: $('[data-el="build"]', root),
            download: $('[data-el="download"]', root),
            reset: $('[data-el="reset"]', root),
            result: $('[data-el="result"]', root),
            edge: $('[data-el="edge"]', root),
            custom: $('[data-el="custom-color"]', root),
            name: $('[data-el="name"]', root),
            date: $('[data-el="date"]', root),
            dateFormat: $('[data-el="date-format"]', root),
            dateLabel: $('[data-el="date-label"]', root),
            upper: $('[data-el="upper"]', root),
            handoff: $('[data-el="handoff"]', root),
            busy: $('[data-el="busy"]', root)
        };

        const state = {
            fileName: 'photo',
            source: null, // canvas
            conf: null,
            cutout: null,
            bg: '#ffffff',
            zoom: 1,
            offX: 0,
            offY: 0,
            output: null,
            outputName: ''
        };

        if (els.size) {
            const allowed = (root.dataset.sizes || Object.keys(SIZES).join(',')).split(',');
            els.size.innerHTML = allowed.filter((k) => SIZES[k]).map((k) => `<option value="${k}">${SIZES[k].label}</option>`).join('');
            if (root.dataset.defaultSize && SIZES[root.dataset.defaultSize]) els.size.value = root.dataset.defaultSize;
        }
        if (els.date && !els.date.value) {
            const now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            els.date.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        }

        function setStatus(type, text) {
            if (!els.status) return;
            els.status.className = `st-status${type ? ` is-${type}` : ''}`;
            els.status.textContent = text || '';
            els.status.hidden = !text;
        }

        function setBusy(text) {
            if (!els.busy) return;
            els.busy.hidden = !text;
            els.busy.querySelector('span').textContent = text || '';
        }

        function currentSize() {
            const key = els.size ? els.size.value : 'passport200';
            const size = SIZES[key] || SIZES.passport200;
            if (size.w) return size;
            const src = state.source;
            const scale = Math.min(1, 1200 / Math.max(src.width, src.height));
            return { w: Math.round(src.width * scale), h: Math.round(src.height * scale), dpi: size.dpi };
        }

        function stripHeight(h) {
            return mode === 'namedate' ? Math.round(h * 0.2) : 0;
        }

        function formatDate(value) {
            if (!value) return '';
            const [y, m, d] = value.split('-');
            const fmt = els.dateFormat ? els.dateFormat.value : 'dd-mm-yyyy';
            if (fmt === 'dd/mm/yyyy') return `${d}/${m}/${y}`;
            if (fmt === 'dd.mm.yyyy') return `${d}.${m}.${y}`;
            if (fmt === 'dd-mon-yyyy') {
                const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][Number(m) - 1] || m;
                return `${d}-${mon}-${y}`;
            }
            return `${d}-${m}-${y}`;
        }

        function fitFont(ctx, text, maxWidth, maxSize, weight) {
            let size = maxSize;
            ctx.font = `${weight} ${size}px "Mukta", Arial, sans-serif`;
            while (size > 6 && ctx.measureText(text).width > maxWidth) {
                size -= 1;
                ctx.font = `${weight} ${size}px "Mukta", Arial, sans-serif`;
            }
            return size;
        }

        // Paint the final output at full output resolution.
        function paint(target) {
            const { w, h } = currentSize();
            target.width = w;
            target.height = h;
            const ctx = target.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            const strip = stripHeight(h);
            const photoH = h - strip;
            const transparent = mode === 'background' && state.bg === 'transparent';

            ctx.clearRect(0, 0, w, h);
            if (!transparent) {
                ctx.fillStyle = mode === 'background' ? state.bg : '#ffffff';
                ctx.fillRect(0, 0, w, h);
            }

            const src = state.source;
            const layer = mode === 'background' && state.cutout ? state.cutout : src;
            // Cover-crop with zoom and pan.
            const baseScale = Math.max(w / src.width, photoH / src.height);
            const scale = baseScale * state.zoom;
            const drawW = src.width * scale;
            const drawH = src.height * scale;
            const maxX = Math.max(0, (drawW - w) / 2);
            const maxY = Math.max(0, (drawH - photoH) / 2);
            state.offX = Math.max(-maxX, Math.min(maxX, state.offX));
            state.offY = Math.max(-maxY, Math.min(maxY, state.offY));
            const x = (w - drawW) / 2 + state.offX;
            const y = (photoH - drawH) / 2 + state.offY;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w, photoH);
            ctx.clip();
            ctx.drawImage(layer, x, y, drawW, drawH);
            ctx.restore();

            if (strip) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, photoH, w, strip);
                ctx.fillStyle = '#d5dbe3';
                ctx.fillRect(0, photoH, w, Math.max(1, Math.round(h / 400)));
                let name = (els.name && els.name.value.trim()) || '';
                if (els.upper && els.upper.checked) name = name.toLocaleUpperCase('en-IN');
                const label = els.dateLabel ? els.dateLabel.value : '';
                const dateText = formatDate(els.date && els.date.value);
                const line2 = dateText ? `${label ? `${label} ` : ''}${dateText}` : '';
                const pad = Math.round(w * 0.05);
                ctx.fillStyle = '#000000';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const lines = [name, line2].filter(Boolean);
                if (lines.length) {
                    const lineBox = strip / lines.length;
                    lines.forEach((text, i) => {
                        fitFont(ctx, text, w - pad * 2, Math.round(lineBox * 0.72), 800);
                        ctx.fillText(text, w / 2, photoH + lineBox * (i + 0.5) + strip * 0.02);
                    });
                }
            }
            return target;
        }

        function renderPreview() {
            if (!state.source || !els.canvas) return;
            paint(els.canvas);
            invalidateResult();
        }

        function invalidateResult() {
            state.output = null;
            if (els.result) els.result.hidden = true;
            if (els.download) els.download.disabled = true;
        }

        async function runSegmentation() {
            if (mode !== 'background' || !state.source) return;
            setBusy('Finding the person in your photo…');
            try {
                state.conf = await segmentPerson(state.source);
                state.cutout = buildCutout(state.source, state.conf, Number(els.edge ? els.edge.value : 55));
                setStatus('', '');
            } catch (err) {
                state.conf = null;
                state.cutout = null;
                setStatus('error', err && err.message ? err.message : 'Background detection failed. Reload the page and try again.');
            } finally {
                setBusy('');
                renderPreview();
            }
        }

        async function acceptImage(blob, name) {
            if (!blob) return;
            if (blob.type && !/^image\//.test(blob.type)) {
                setStatus('error', 'Choose an image file (JPG, PNG or WEBP).');
                return;
            }
            if (blob.size > MAX_FILE_BYTES) {
                setStatus('error', `This photo is ${formatSize(blob.size)}. Choose one under 12 MB.`);
                return;
            }
            try {
                const img = await loadImageFromBlob(blob);
                state.source = toSourceCanvas(img);
                state.fileName = (name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_').slice(0, 40) || 'photo';
                state.conf = null;
                state.cutout = null;
                state.zoom = 1;
                state.offX = 0;
                state.offY = 0;
                if (els.zoom) els.zoom.value = '1';
                root.classList.add('has-image');
                if (els.work) els.work.hidden = false;
                setStatus('', '');
                renderPreview();
                if (mode === 'background') runSegmentation();
                if (els.work && window.matchMedia('(max-width: 860px)').matches) {
                    els.work.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            } catch (err) {
                setStatus('error', err.message);
            }
        }

        // Upload: click, keyboard, drag and drop.
        if (els.input) {
            els.input.addEventListener('change', () => {
                const file = els.input.files && els.input.files[0];
                if (file) acceptImage(file, file.name);
                els.input.value = '';
            });
        }
        if (els.drop) {
            ['dragenter', 'dragover'].forEach((t) => els.drop.addEventListener(t, (e) => { e.preventDefault(); els.drop.classList.add('dragover'); }));
            ['dragleave', 'drop'].forEach((t) => els.drop.addEventListener(t, (e) => { e.preventDefault(); els.drop.classList.remove('dragover'); }));
            els.drop.addEventListener('drop', (e) => {
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) acceptImage(file, file.name);
            });
            els.drop.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.input.click(); }
            });
        }

        // Background swatches.
        $$('[data-bg]', root).forEach((btn) => {
            btn.addEventListener('click', () => {
                $$('[data-bg]', root).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
                state.bg = btn.dataset.bg === 'custom' ? (els.custom ? els.custom.value : '#ffffff') : btn.dataset.bg;
                if (btn.dataset.bg === 'custom' && els.custom) els.custom.click();
                if (els.maxKb) els.maxKb.closest('.st-field').classList.toggle('is-muted', state.bg === 'transparent');
                renderPreview();
            });
        });
        if (els.custom) {
            els.custom.addEventListener('input', () => {
                const btn = $('[data-bg="custom"]', root);
                if (btn) {
                    $$('[data-bg]', root).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
                    btn.style.setProperty('--sw', els.custom.value);
                }
                state.bg = els.custom.value;
                renderPreview();
            });
        }

        if (els.edge) {
            els.edge.addEventListener('input', () => {
                if (!state.conf) return;
                state.cutout = buildCutout(state.source, state.conf, Number(els.edge.value));
                renderPreview();
            });
        }

        [els.size, els.name, els.date, els.dateFormat, els.dateLabel, els.upper].forEach((el) => {
            if (!el) return;
            el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'date' ? 'change' : 'input', renderPreview);
        });
        [els.maxKb, els.minKb].forEach((el) => el && el.addEventListener('input', invalidateResult));

        if (els.zoom) {
            els.zoom.addEventListener('input', () => {
                state.zoom = Number(els.zoom.value) || 1;
                renderPreview();
            });
        }

        // Drag on the preview to reposition the photo inside the frame.
        if (els.canvas) {
            let drag = null;
            els.canvas.addEventListener('pointerdown', (e) => {
                if (!state.source) return;
                drag = { x: e.clientX, y: e.clientY, ox: state.offX, oy: state.offY };
                els.canvas.setPointerCapture(e.pointerId);
            });
            els.canvas.addEventListener('pointermove', (e) => {
                if (!drag) return;
                const ratio = els.canvas.width / els.canvas.getBoundingClientRect().width;
                state.offX = drag.ox + (e.clientX - drag.x) * ratio;
                state.offY = drag.oy + (e.clientY - drag.y) * ratio;
                renderPreview();
            });
            const end = () => { drag = null; };
            els.canvas.addEventListener('pointerup', end);
            els.canvas.addEventListener('pointercancel', end);
            els.canvas.addEventListener('keydown', (e) => {
                const step = 6;
                const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                if (!moves[e.key] || !state.source) return;
                e.preventDefault();
                state.offX += moves[e.key][0];
                state.offY += moves[e.key][1];
                renderPreview();
            });
        }

        async function buildOutput() {
            if (!state.source) {
                setStatus('error', 'Upload a photo first.');
                return;
            }
            if (mode === 'namedate' && els.name && !els.name.value.trim()) {
                setStatus('error', 'Type your name as it appears in the application form.');
                els.name.focus();
                return;
            }
            if (mode === 'background' && !state.cutout) {
                setStatus('error', 'The background is still being detected. Wait a moment and try again.');
                return;
            }
            els.build.disabled = true;
            setBusy('Preparing your file…');
            try {
                if (document.fonts && document.fonts.load) {
                    await Promise.all([document.fonts.load('800 20px "Mukta"')]).catch(() => {});
                }
                const canvas = paint(document.createElement('canvas'));
                const { dpi } = currentSize();
                const maxBytes = els.maxKb && Number(els.maxKb.value) > 0 ? Number(els.maxKb.value) * 1024 : 0;
                const minBytes = els.minKb && Number(els.minKb.value) > 0 ? Number(els.minKb.value) * 1024 : 0;
                let blob;
                let note = '';
                let tone = 'ok';
                if (mode === 'background' && state.bg === 'transparent') {
                    blob = await canvasToBlob(canvas, 'image/png');
                    note = 'Transparent PNG. Most exam portals want JPG with a plain background, so pick white or light blue for uploads.';
                    tone = 'warn';
                } else {
                    const res = await encodeJpeg(canvas, maxBytes, dpi, minBytes);
                    blob = res.blob;
                    if (!res.fits) {
                        note = `Could not get under ${formatSize(maxBytes)} at this size. Choose a smaller photo size.`;
                        tone = 'warn';
                    } else if (minBytes && blob.size < minBytes) {
                        note = `This is below the ${formatSize(minBytes)} minimum. Pick a larger photo size (for example 3.5 × 4.5 cm at 300 DPI).`;
                        tone = 'warn';
                    } else if (maxBytes) {
                        note = minBytes
                            ? `Within the ${formatSize(minBytes)} to ${formatSize(maxBytes)} range.`
                            : `Under the ${formatSize(maxBytes)} limit.`;
                    }
                }
                const ext = blob.type === 'image/png' ? 'png' : 'jpg';
                state.output = blob;
                state.outputName = `${state.fileName}_${mode === 'background' ? 'background' : 'name_date'}.${ext}`;
                const url = URL.createObjectURL(blob);
                const img = $('[data-el="result-img"]', root);
                if (img) {
                    if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
                    img.src = url;
                    img.dataset.url = url;
                }
                const set = (key, val) => { const el = $(`[data-out="${key}"]`, root); if (el) el.textContent = val; };
                set('size', formatSize(blob.size));
                set('dims', `${canvas.width} × ${canvas.height} px`);
                set('format', `${ext.toUpperCase()}${ext === 'jpg' ? `, ${dpi} DPI` : ''}`);
                const noteEl = $('[data-out="note"]', root);
                if (noteEl) {
                    noteEl.textContent = note;
                    noteEl.hidden = !note;
                    noteEl.className = `st-note is-${tone}`;
                }
                if (els.result) els.result.hidden = false;
                if (els.download) els.download.disabled = false;
                setStatus('', '');
                if (els.result) els.result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                setStatus('error', 'Could not create the file. Try again with a smaller photo.');
            } finally {
                setBusy('');
                els.build.disabled = false;
            }
        }

        if (els.build) els.build.addEventListener('click', buildOutput);
        if (els.download) {
            els.download.addEventListener('click', () => {
                if (!state.output) return;
                const a = document.createElement('a');
                const url = URL.createObjectURL(state.output);
                a.href = url;
                a.download = state.outputName;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);
            });
        }
        if (els.handoff) {
            els.handoff.addEventListener('click', async (e) => {
                if (!state.source) return;
                e.preventDefault();
                try {
                    // Pass the finished photo (without a strip) to the name and date tool.
                    const c = document.createElement('canvas');
                    const src = state.source;
                    c.width = src.width;
                    c.height = src.height;
                    const ctx = c.getContext('2d');
                    if (state.bg !== 'transparent') { ctx.fillStyle = state.bg; ctx.fillRect(0, 0, c.width, c.height); } else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
                    ctx.drawImage(state.cutout || src, 0, 0);
                    const scale = Math.min(1, 1000 / Math.max(c.width, c.height));
                    const small = document.createElement('canvas');
                    small.width = Math.round(c.width * scale);
                    small.height = Math.round(c.height * scale);
                    small.getContext('2d').drawImage(c, 0, 0, small.width, small.height);
                    sessionStorage.setItem(HANDOFF_KEY, small.toDataURL('image/jpeg', 0.92));
                } catch (err) { /* storage full or blocked: open the tool empty */ }
                window.location.href = els.handoff.getAttribute('href');
            });
        }
        if (els.reset) {
            els.reset.addEventListener('click', () => {
                state.source = null;
                state.conf = null;
                state.cutout = null;
                state.output = null;
                root.classList.remove('has-image');
                if (els.work) els.work.hidden = true;
                if (els.result) els.result.hidden = true;
                setStatus('', '');
                if (els.drop) els.drop.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
        }

        // Photo handed over from the background tool.
        if (mode === 'namedate') {
            try {
                const data = sessionStorage.getItem(HANDOFF_KEY);
                if (data) {
                    sessionStorage.removeItem(HANDOFF_KEY);
                    fetch(data).then((r) => r.blob()).then((b) => acceptImage(b, 'photo')).catch(() => {});
                }
            } catch (err) { /* ignore */ }
        }

        // Warm the background model while the person picks a file.
        if (mode === 'background' && els.input) {
            const warm = () => { getSegmenter().catch(() => {}); };
            els.drop.addEventListener('pointerenter', warm, { once: true });
            els.input.addEventListener('focus', warm, { once: true });
        }
    }

    function init() {
        $$('[data-studio]').forEach(initStudio);
    }

    // Shared with the passport photo print tool.
    window.GJUPhotoKit = {
        VENDOR_BASE, canvasToBlob, setJpegDpi, encodeJpeg, loadImageFromBlob, toSourceCanvas,
        loadScriptOnce, getSegmenter, segmentPerson, buildCutout, formatSize
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
