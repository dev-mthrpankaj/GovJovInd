/*
 * Response sheet auto-fill for the rank predictor (reads right/wrong/unattempted per section).
 * Loaded on demand by rank-predictor.js. Exam-site specific code lives in JS/sheet-providers/*.js
 * (one small file per exam provider); the server side parsers are in rank-api/parse-response.php.
 */
(function () {
    "use strict";

    const SELF_SRC = (document.currentScript && document.currentScript.src) || "";
    let api = null;
    let getById, getSelectedExam, showMessage, postPhpRankApi, getRankApiEndpoint, readValue;

    function providers() {
        return (window.GovJobSheetProviders || []).filter((p) => p && p.hosts && typeof p.collect === "function");
    }

    function mount(options) {
        api = options;
        ({ getById, getSelectedExam, showMessage, postPhpRankApi, getRankApiEndpoint, readValue } = options);
        mountSheetUi();
    }

    window.GovJobSheetAutofill = { mount };

    function mountSheetUi() {
        const input = getById("answerSheetLink");
        if (!input) return;

        const label = input.closest("label") || input;
        const fallbackTitle = document.querySelector(".manual-fallback strong");
        if (fallbackTitle) fallbackTitle.textContent = "Two ways to enter your marks";
        const fallbackNote = document.querySelector(".manual-fallback span");
        if (fallbackNote) fallbackNote.textContent = "Use \"Quick fill\" at the top of this form, or enter attempted, right and wrong answers yourself. Manual entry always works, even after the answer key or response sheet link expires.";

        const wrap = document.createElement("section");
        wrap.className = "form-section-card online-only response-sheet-autofill";
        wrap.setAttribute("aria-label", "Fill from response sheet");
        wrap.style.padding = "16px";
        wrap.style.marginBottom = "16px";
        wrap.innerHTML = `
            <style>
                .response-sheet-autofill .rs-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 10px 0; }
                .rank-predictor-page .response-sheet-autofill .btn { width: auto; min-height: 44px; padding: 10px 18px; font-size: 15px; text-decoration: none; cursor: pointer; }
                .response-sheet-autofill .rs-option { margin-top: 16px; font-weight: 800; display: block; }
                .response-sheet-autofill ol { margin: 8px 0 0 20px; padding: 0; line-height: 1.7; }
                .response-sheet-autofill .rs-note { display: block; margin-top: 8px; padding: 10px 12px; border-radius: 8px; background: #eef5ff; color: #0b3d91; font-weight: 700; font-size: 0.9em; }
                @media (max-width: 767px) { .rank-predictor-page .response-sheet-autofill .btn { width: 100%; } }
            </style>
            <strong style="display:block;font-size:1.05em">Quick fill from your response sheet</strong>
            <span class="field-helper" style="display:block;margin:4px 0 10px">Fills your name, roll number, exam date, shift and right / wrong answers. Check the numbers before submitting. You can still enter everything by hand.</span>
            <div class="rs-link">
                <label for="sheetLinkInput"><strong>Paste your response sheet link</strong></label>
                <div class="rs-link-row">
                    <input id="sheetLinkInput" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the link from your response sheet page">
                    <button class="btn btn-primary" id="fillFromSheetBtn" type="button">Fill</button>
                </div>
                <span class="field-helper">Open your response sheet, copy the full link from the address bar and paste it here. Works best for SSC. If a Railway (RRB) link does not open, upload the saved page below.</span>
            </div>
            <p class="rs-or"><span>or</span></p>
            <label class="rs-drop" for="responseSheetFiles" id="responseSheetDrop">
                <input id="responseSheetFiles" type="file" accept=".html,.htm,.mhtml,.mht,.txt,text/html,text/plain,multipart/related,message/rfc822" multiple>
                <span class="rs-drop-icon" aria-hidden="true"><i class="fas fa-file-lines"></i></span>
                <strong>Upload your saved response sheet</strong>
                <span class="rs-drop-hint">Tap to choose the file, or drop it here</span>
            </label>
            <ul class="rs-how">
                <li><strong>Phone (Chrome):</strong> open your response sheet, tap &#8942; menu, then the download &#11015; icon. Choose the .mhtml file from Downloads.</li>
                <li><strong>Laptop:</strong> press Ctrl+S on the sheet and choose the saved .html file. For SSC, save each PART (A, B, C, D) and choose all of them.</li>
            </ul>
            <details class="sheet-bookmarklet">
                <summary>Use a one-click bookmark instead (laptop)</summary>
                <ol>
                    <li>Drag this button to your bookmarks bar (only once):
                        <div class="rs-actions"><a id="sheetBookmarklet" class="btn btn-outline" href="#" draggable="true">Read sheet</a></div>
                    </li>
                    <li>Open your response sheet (SSC, RRB or any TCS iON exam) in the browser as usual.</li>
                    <li>Click that bookmark. This page opens and everything is filled in automatically.</li>
                </ol>
                <span class="rs-option">On a phone (advanced)</span>
                <div class="rs-actions"><button class="btn btn-outline" id="copyShortSheetCode" type="button">Copy short code</button></div>
                <span class="field-helper">Bookmark any page in Android Chrome, edit it, set the name to <strong>sheet</strong> and paste <strong>javascript:</strong> followed by the copied code as the URL. On your response sheet, type <strong>sheet</strong> in the address bar and tap the bookmark.</span>
            </details>
            <div class="form-message hidden" id="responseSheetMessage" role="status" aria-live="polite"></div>`;
        // The link box stays in the page (hidden): the bookmark fills it so the answer key link is saved with the submission.
        label.style.setProperty("display", "none", "important");
        // Quick fill sits at the top of step 1 (marks), before the first marks section.
        const anchor = document.getElementById("attemptDetailsSection") || document.getElementById("subjectScorecardDetails") || document.getElementById("candidateDetailsSection");
        if (anchor) anchor.insertAdjacentElement("beforebegin", wrap);
        else label.insertAdjacentElement("afterend", wrap);
        getById("responseSheetFiles")?.addEventListener("change", handleResponseSheetFiles);
        bindDropZone(getById("responseSheetDrop"));
        bindLinkPaste();
        bindSheetBookmarklet();
        listenForBookmarkletSheet();
    }


    // ---- One-click import: a bookmark run on the exam site reads the sheet in the candidate's own browser and sends it here ----
    function sheetBookmarkletCode() {
        const exam = getSelectedExam();
        const examId = exam?.examId || "";
        const target = `${window.location.origin}${window.location.pathname}${examId ? `?exam=${encodeURIComponent(examId)}` : ""}#sheet-import`;
        const table = providers().map((p) => `[new RegExp(${JSON.stringify(p.hosts)},"i"),${p.collect.toString()}]`).join(",");
        const code = `(function(){var T=${JSON.stringify(target)};var P=[${table}];var C=null;` +
            `for(var i=0;i<P.length;i++){if(P[i][0].test(location.hostname)){C=P[i][1];break;}}` +
            `if(!C){alert("Open your exam response sheet page first, then tap this bookmark again.");return;}` +
            `var w=window.open(T,"_blank");if(!w){alert("Please allow pop-ups for this page and try again.");return;}` +
            `var ready=false,data=null;` +
            `var t=setTimeout(function(){if(!ready)alert("Could not reach GovJobUpdates. Please keep that tab open and try again.");},20000);` +
            `function send(){if(ready&&data){clearTimeout(t);w.postMessage({type:"gju-sheet",parts:data,url:location.href},"*");}}` +
            `window.addEventListener("message",function(e){if(e.source===w&&e.data&&e.data.type==="gju-sheet-ready"){ready=true;send();}});` +
            `C().then(function(d){data=d;send();}).catch(function(){clearTimeout(t);alert("Could not read this page. Please save the pages and upload them instead.");});})();`;
        return code.replace(/\s*\n\s*/g, " ");
    }

    // Short bookmark for phones: opens this page, then loads JS/sheet-reader.js from here. No spaces, about 300 characters.
    function shortBookmarkletCode() {
        const exam = getSelectedExam();
        const examId = exam?.examId || "";
        const target = `${window.location.origin}${window.location.pathname}${examId ? `?exam=${encodeURIComponent(examId)}` : ""}#sheet-import`;
        const own = SELF_SRC.replace(/[?#].*$/, "");
        const base = own ? own.replace(/[^/]+$/, "") : `${window.location.origin}/JS/`;
        const version = (SELF_SRC.match(/[?&]v=[^&#]*/) || [""])[0].replace(/^&/, "?");
        const reader = `${base}sheet-reader.js${version}`;
        return `(function(){w=open(${JSON.stringify(target)});s=document.createElement("script");s.src=${JSON.stringify(reader)};s.onload=function(){gjuRun(w)};document.body.appendChild(s)})()`;
    }

    // Keep the response sheet link (sent by the bookmark) in the hidden link field so it is saved with the submission.
    function rememberSheetLink(link) {
        const input = getById("answerSheetLink");
        if (!input || typeof link !== "string" || link.length > 500) return;
        let url;
        try { url = new URL(link); } catch (error) { return; }
        if (url.protocol !== "https:" || !isAllowedSheetOrigin(url.origin)) return;
        // SSC part pages (ViewCandResponse2.aspx ...) all belong to the same sheet: store the main one.
        url.pathname = url.pathname.replace(/ViewCandResponse\d+\.aspx/i, "ViewCandResponse.aspx");
        url.hash = "";
        input.value = url.toString();
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function isAllowedSheetOrigin(origin) {
        let host = "";
        try {
            const url = new URL(origin);
            if (url.protocol !== "https:") return false;
            host = url.hostname;
        } catch (error) {
            return false;
        }
        return providers().some((p) => new RegExp(p.hosts, "i").test(host));
    }

    function bindSheetBookmarklet() {
        const link = getById("sheetBookmarklet");
        const refresh = () => {
            if (!link) return;
            const examName = String(getSelectedExam()?.examName || "").trim();
            link.textContent = examName ? `Read sheet: ${examName}` : "Read response sheet";
            link.setAttribute("title", link.textContent);
            link.setAttribute("href", "javascript:" + sheetBookmarkletCode());
        };
        if (link) {
            ["pointerenter", "pointerdown", "dragstart", "focus", "touchstart"].forEach((name) => link.addEventListener(name, refresh, { passive: true }));
            link.addEventListener("click", (event) => {
                event.preventDefault();
                showMessage("responseSheetMessage", "Drag this button to your bookmarks bar, then click it while your response sheet is open.", "info");
            });
            refresh();
        }
        getById("copyShortSheetCode")?.addEventListener("click", async () => {
            const code = shortBookmarkletCode();
            try {
                await navigator.clipboard.writeText(code);
                showMessage("responseSheetMessage", "Short code copied. Now follow the phone steps below it.", "success");
            } catch (error) {
                window.prompt("Copy this code:", code);
            }
        });
        getById("copySheetBookmarklet")?.addEventListener("click", async () => {
            const code = sheetBookmarkletCode();
            try {
                await navigator.clipboard.writeText(code);
                showMessage("responseSheetMessage", "Code copied. Open your response sheet, type javascript: in the address bar, paste the code after it and press Go.", "success");
            } catch (error) {
                window.prompt("Copy this code:", code);
            }
        });
    }

    function listenForBookmarkletSheet() {
        if (window.location.hash !== "#sheet-import" || !window.opener) return;
        window.addEventListener("message", (event) => {
            if (event.source !== window.opener || !isAllowedSheetOrigin(event.origin)) return;
            const data = event.data;
            if (!data || data.type !== "gju-sheet" || !Array.isArray(data.parts)) return;
            const parts = data.parts.filter((part) => typeof part === "string" && part.length > 0 && part.length < 3 * 1024 * 1024).slice(0, 8);
            if (!parts.length) return showMessage("responseSheetMessage", "No response sheet pages were received. Please try again or upload the saved pages.", "error");
            rememberSheetLink(data.url);
            runResponseSheetParse({ responseSheetHtmlParts: parts }, `Reading ${parts.length} page${parts.length > 1 ? "s" : ""} from your response sheet.`);
        });
        showMessage("responseSheetMessage", "Waiting for your response sheet...", "info");
        try { window.opener.postMessage({ type: "gju-sheet-ready" }, "*"); } catch (error) { /* opener closed */ }
    }

    async function handleResponseSheetFiles(event) {
        const input = event.target;
        const files = Array.from(input.files || []).slice(0, 8);
        if (!files.length) return;
        if (!getSelectedExam()) {
            input.value = "";
            return showMessage("responseSheetMessage", "Please select an exam first.", "error");
        }
        // An .mhtml page saved on a phone carries every image too, so allow a bigger file and keep only its HTML.
        if (files.some((file) => file.size > (isMhtmlFile(file) ? 40 : 3) * 1024 * 1024)) {
            input.value = "";
            return showMessage("responseSheetMessage", "This file is too large. Save only the response sheet page and try again.", "error");
        }
        try {
            const parts = await Promise.all(files.map(readSavedSheetFile));
            if (parts.some((html) => !html || html.length > 3 * 1024 * 1024)) {
                throw new Error("too large");
            }
            await runResponseSheetParse({ responseSheetHtmlParts: parts }, `Reading ${files.length} saved page${files.length > 1 ? "s" : ""}.`);
        } catch (error) {
            showMessage("responseSheetMessage", "Could not read the selected files. Please save the pages again or enter marks manually.", "error");
        } finally {
            input.value = "";
        }
    }

    // Paste the response sheet link: the server opens it (SSC; RRB through cdn / proxies when available).
    function bindLinkPaste() {
        const input = getById("sheetLinkInput");
        const button = getById("fillFromSheetBtn");
        if (!input || !button) return;
        let lastRun = { link: "", at: 0 };
        const run = () => {
            const link = String(input.value || "").trim();
            // One request at a time: paste starts it, a quick tap on Fill must not send it again.
            if (button.disabled || (link === lastRun.link && Date.now() - lastRun.at < 3000)) return;
            let url = null;
            try { url = new URL(link); } catch (error) { url = null; }
            if (!url || !/^https?:$/.test(url.protocol)) {
                input.focus();
                return showMessage("responseSheetMessage", "Paste the full link from your response sheet page (it starts with https://).", "error");
            }
            lastRun = { link, at: Date.now() };
            rememberSheetLink(url.toString());
            runResponseSheetParse({ answerSheetLink: url.toString() }, "Opening your response sheet. This can take up to a minute when the exam website is busy.");
        };
        button.addEventListener("click", run);
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
                event.preventDefault();
                run();
            }
        });
        // A pasted full link starts at once, so phone users do not have to find the button.
        input.addEventListener("paste", () => window.setTimeout(() => {
            if (/^https?:\/\/\S+$/i.test(String(input.value || "").trim())) run();
        }, 60));
    }

    // Desktop: the saved sheet can be dropped straight onto the upload box.
    function bindDropZone(zone) {
        if (!zone) return;
        ["dragenter", "dragover"].forEach((name) => zone.addEventListener(name, (event) => {
            event.preventDefault();
            zone.classList.add("is-over");
        }));
        ["dragleave", "drop"].forEach((name) => zone.addEventListener(name, () => zone.classList.remove("is-over")));
        zone.addEventListener("drop", (event) => {
            event.preventDefault();
            const files = event.dataTransfer && event.dataTransfer.files;
            if (files && files.length) handleResponseSheetFiles({ target: { files, set value(v) {} } });
        });
    }

    function isMhtmlFile(file) {
        return /\.(mhtml|mht)$/i.test(file.name || "") || /multipart\/related|message\/rfc822/i.test(file.type || "");
    }

    async function readSavedSheetFile(file) {
        const text = await file.text();
        return looksLikeMhtml(text) ? extractHtmlFromMhtml(text) : text;
    }

    function looksLikeMhtml(text) {
        const head = text.slice(0, 4000);
        return /^\s*(From:|MIME-Version:|Snapshot-Content-Location:|Subject:)/im.test(head) && /multipart\/related/i.test(head);
    }

    // Chrome "Download page" (.mhtml): a MIME archive. Return the text/html part that holds the sheet.
    function extractHtmlFromMhtml(text) {
        const boundaryMatch = text.slice(0, 8000).match(/boundary="?([^";\r\n]+)"?/i);
        if (!boundaryMatch) return "";
        const chunks = text.split("--" + boundaryMatch[1]);
        const pages = [];
        chunks.forEach((chunk) => {
            const split = chunk.search(/\r?\n\r?\n/);
            if (split < 0) return;
            const headers = chunk.slice(0, split);
            if (!/Content-Type:\s*text\/html/i.test(headers)) return;
            let body = chunk.slice(split).replace(/^\r?\n\r?\n/, "");
            const charset = (headers.match(/charset="?([\w-]+)/i) || [])[1] || "utf-8";
            if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(headers)) body = decodeQuotedPrintable(body, charset);
            else if (/Content-Transfer-Encoding:\s*base64/i.test(headers)) body = decodeBase64Text(body, charset);
            pages.push(body.trim());
        });
        const sheet = pages.find((html) => /question-pnl|rightAns|Q\.No:|ViewCandResponse/i.test(html));
        return sheet || pages[0] || "";
    }

    function decodeQuotedPrintable(body, charset) {
        const clean = body.replace(/=\r?\n/g, "");
        const bytes = [];
        for (let i = 0; i < clean.length; i++) {
            const ch = clean.charCodeAt(i);
            if (ch === 61 && /^[0-9A-Fa-f]{2}$/.test(clean.substr(i + 1, 2))) {
                bytes.push(parseInt(clean.substr(i + 1, 2), 16));
                i += 2;
            } else if (ch < 128) {
                bytes.push(ch);
            } else {
                new TextEncoder().encode(clean[i]).forEach((b) => bytes.push(b));
            }
        }
        return decodeBytes(new Uint8Array(bytes), charset);
    }

    function decodeBase64Text(body, charset) {
        const binary = atob(body.replace(/[^A-Za-z0-9+/=]/g, ""));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return decodeBytes(bytes, charset);
    }

    function decodeBytes(bytes, charset) {
        try { return new TextDecoder(charset).decode(bytes); } catch (error) { return new TextDecoder("utf-8").decode(bytes); }
    }

    async function runResponseSheetParse(payload, progressText) {
        const button = getById("fillFromSheetBtn");
        const exam = getSelectedExam();
        const endpoint = getRankApiEndpoint("parseResponse");
        if (!exam) return showMessage("responseSheetMessage", "Please select an exam first.", "error");
        if (!endpoint) return showMessage("responseSheetMessage", api.invalidUrlMessage, "error");

        if (button) button.disabled = true;
        showMessage("responseSheetMessage", progressText, "info");
        try {
            const result = await postPhpRankApi(endpoint, Object.assign({
                examId: exam.examId || exam.id || "",
                examName: exam.examName || exam.name || ""
            }, payload));
            if (!result || result.success !== true || !result.data) {
                throw new Error(result?.message || "Could not read this response sheet. Please enter marks manually.");
            }
            const { filled, notes } = applyParsedResponseSheet(exam, result.data);
            if (!filled.length) {
                throw new Error(notes[0] || "Could not match this sheet to the exam sections. Please enter marks manually.");
            }
            const warnings = [...notes, ...(Array.isArray(result.data.warnings) ? result.data.warnings : [])];
            const text = `Filled: ${filled.join("; ")}.${warnings.length ? " Note: " + warnings.join(" ") : ""} Please verify before submitting.`;
            showMessage("responseSheetMessage", text, warnings.length ? "warning" : "success");
        } catch (error) {
            let message = error?.message || "Could not read this response sheet. Please enter marks manually.";
            if (message === api.invalidResponseMessage || /Unexpected token|JSON|Failed to fetch|NetworkError|Load failed/i.test(message)) {
                message = "The exam website took too long or did not answer. Please try once more, or upload your saved response sheet below.";
            } else if (/Upstream status: (401|403|429)/.test(message)) {
                message = "The exam website did not allow us to open this link automatically. Please upload your saved response sheet pages below, or enter marks manually.";
            }
            showMessage("responseSheetMessage", message, "error");
        } finally {
            if (button) button.disabled = false;
        }
    }

    function sheetSubjectText(name) {
        return String(name || "").toLowerCase()
            .replace(/^\s*(part|section)[\s\-_:]*([a-d]|[0-9]+|i{1,3}|iv)\b/, "")
            .replace(/^\s*section\s*:/, "")
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
    }

    // Loose key used only when the exact name does not match: groups common subject words together.
    function sheetSubjectKey(name) {
        const text = sheetSubjectText(name);
        const tokens = text.split(/\s+/).filter(Boolean);
        const groups = [
            ["reasoning", "intelligence", "logical", "mental"],
            ["awareness", "gk", "knowledge", "current", "affairs"],
            ["quantitative", "quant", "math", "aptitude", "numerical", "arithmetic"],
            ["english", "comprehension"],
            ["science", "physics", "chemistry", "biology"],
            ["computer", "ict"],
            ["hindi"],
            ["technical", "trade"]
        ];
        const group = groups.findIndex((words) => words.some((word) => tokens.some((token) => token.startsWith(word))));
        return group >= 0 ? `g:${group}` : `t:${text}`;
    }

    function mapSheetSections(sections, examSubjects) {
        const used = new Set();
        const mapping = sections.map(() => -1);
        const pass = (keyOf) => {
            sections.forEach((section, index) => {
                if (mapping[index] >= 0) return;
                const key = keyOf(section.name);
                if (!key) return;
                const match = examSubjects.findIndex((subject, subjectIndex) => !used.has(subjectIndex) && keyOf(subject.name) === key);
                if (match >= 0) {
                    mapping[index] = match;
                    used.add(match);
                }
            });
        };
        pass(sheetSubjectText); // 1. the exam subject is named exactly like the section in the sheet
        pass(sheetSubjectKey);  // 2. otherwise match by common subject words (reasoning, awareness, ...)
        // 3. Still unmatched: pair by question count when that count belongs to exactly one free subject.
        sections.forEach((section, index) => {
            if (mapping[index] >= 0) return;
            const count = Number(section.totalQuestions) || 0;
            const free = examSubjects.map((subject, subjectIndex) => subjectIndex).filter((subjectIndex) => !used.has(subjectIndex) && Number(examSubjects[subjectIndex].questions) === count);
            const sameCountSections = sections.filter((other, otherIndex) => mapping[otherIndex] < 0 && (Number(other.totalQuestions) || 0) === count);
            if (count > 0 && free.length === 1 && sameCountSections.length === 1) {
                mapping[index] = free[0];
                used.add(free[0]);
            }
        });
        // 4. Nothing matched at all: fall back to sheet order only when the counts line up exactly.
        if (mapping.every((value) => value < 0) && sections.length === examSubjects.length) {
            sections.forEach((_, index) => { mapping[index] = index; });
        }
        // 5. One section and one subject left over: they belong together.
        const leftSections = mapping.map((value, index) => (value < 0 ? index : -1)).filter((index) => index >= 0);
        const leftSubjects = examSubjects.map((_, subjectIndex) => subjectIndex).filter((subjectIndex) => !used.has(subjectIndex) && !mapping.includes(subjectIndex));
        if (leftSections.length === 1 && leftSubjects.length === 1) mapping[leftSections[0]] = leftSubjects[0];
        return mapping;
    }

    function setSheetInputValue(input, value) {
        if (!input) return;
        input.value = String(value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function applyParsedResponseSheet(exam, parsed) {
        const filled = [];
        const notes = [];
        const sections = Array.isArray(parsed.subjects) ? parsed.subjects : [];
        const examSubjects = Array.isArray(exam.subjects) ? exam.subjects : [];

        // Dropped (bonus) questions: SSC and most boards give full marks to everyone.
        const awardBonus = exam.bonusPolicy !== "ignore";
        window.GovJobSheetToken = typeof parsed.sheetToken === "string" ? parsed.sheetToken : "";

        if (examSubjects.length && api.getSubjectControls().length) {
            const mapping = mapSheetSections(sections, examSubjects);
            const covered = new Set();
            sections.forEach((section, index) => {
                const subjectIndex = mapping[index];
                const control = api.getSubjectControls()[subjectIndex];
                if (subjectIndex < 0 || !control) {
                    notes.push(`${section.name} could not be matched to a subject, enter it manually.`);
                    return;
                }
                const subject = examSubjects[subjectIndex];
                const expected = Number(subject.questions) || 0;
                if (expected && Number(section.totalQuestions) !== expected) {
                    notes.push(`${section.name} has ${section.totalQuestions} questions but ${subject.name} expects ${expected}.`);
                }
                const correct = (Number(section.correct) || 0) + (awardBonus ? Number(section.bonus) || 0 : 0);
                setSheetInputValue(control.correct, correct);
                setSheetInputValue(control.wrong, Number(section.wrong) || 0);
                covered.add(subjectIndex);
                filled.push(`${subject.name} ${correct} right, ${section.wrong} wrong`);
            });
            const missing = examSubjects.filter((_, index) => !covered.has(index)).map((subject) => subject.name);
            if (filled.length && missing.length) notes.push(`Not filled: ${missing.join(", ")}.`);
        } else if (parsed.totals && Number(parsed.totals.totalQuestions) > 0) {
            const right = (Number(parsed.totals.correct) || 0) + (awardBonus ? Number(parsed.totals.bonus) || 0 : 0);
            const wrong = Number(parsed.totals.wrong) || 0;
            setSheetInputValue(getById("totalAttempted"), right + wrong);
            setSheetInputValue(getById("rightAnswers"), right);
            setSheetInputValue(getById("wrongAnswers"), wrong);
            filled.push(`${right} right, ${wrong} wrong`);
        }

        if (Number(parsed.totals?.bonus) > 0) {
            notes.push(awardBonus
                ? `${parsed.totals.bonus} dropped question(s) were added to right answers (full marks to all).`
                : `${parsed.totals.bonus} dropped question(s) were not counted, as per this exam's rule.`);
        }

        // Candidate details: only fill empty fields, never overwrite what the user typed.
        const candidate = parsed.candidate || {};
        [["candidateName", candidate.name], ["rollNumber", candidate.rollNumber], ["shift", candidate.shift], ["examDate", sheetDateToIso(candidate.examDate)]].forEach(([id, value]) => {
            const field = getById(id);
            if (field && value && !String(field.value || "").trim()) setSheetInputValue(field, value);
        });
        if (candidate.shiftGuessed && candidate.shift) notes.push("Shift was guessed from the exam time, please check it.");
        if (candidate.subject && exam.examName && !sheetMatchesExam(candidate.subject, exam.examName)) {
            notes.push(`This sheet is for "${candidate.subject}", but this page is for ${exam.examName}. Please make sure you are on the right exam page.`);
        }
        return { filled, notes };
    }

    // True when the exam named on the sheet ("Combined Graduate Level Examination, 2026") plausibly is the page's exam ("SSC CGL 2026").
    function sheetMatchesExam(sheetExam, pageExam) {
        const page = String(pageExam).toUpperCase().replace(/[^A-Z0-9]+/g, "");
        const stop = new Set(["EXAMINATION", "EXAM", "TEST", "OF", "AND", "THE", "FOR", "IN", "SSC", "RRB"]);
        const words = String(sheetExam).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !/^\d+$/.test(w) && !stop.has(w));
        if (words.length < 2) return true;
        const acronym = words.map((w) => w[0]).join("");
        if (page.includes(acronym)) return true;
        return words.some((w) => w.length >= 4 && page.includes(w));
    }

    function sheetDateToIso(text) {
        const value = String(text || "").trim();
        if (!value) return "";
        const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
        let day, month, year, m;
        if ((m = value.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})/))) { year = +m[1]; month = +m[2]; day = +m[3]; }
        else if ((m = value.match(/^(\d{1,2})[\/.\s-]+(\d{1,2})[\/.\s-]+(\d{4})/))) { day = +m[1]; month = +m[2]; year = +m[3]; }
        else if ((m = value.match(/^(\d{1,2})[\/.\s-]*([A-Za-z]{3})[a-z]*[\/.,\s-]*(\d{4})/))) { day = +m[1]; month = months[m[2].toLowerCase()]; year = +m[3]; }
        if (!day || !month || !year || month > 12 || day > 31) return "";
        return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
}());