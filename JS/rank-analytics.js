/*
 * Rank predictor marks analysis (HTML/rank-analytics.html?exam=<examId>).
 * Shows how many candidates are at or above each mark, category-wise, overall and per state / RRB zone.
 * Data: rank-api/analytics.php (aggregate counts only) and rank-api/exams.php (exam list).
 */
(function () {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const config = typeof RANK_PREDICTOR_CONFIG !== "undefined" ? RANK_PREDICTOR_CONFIG : {};
    const apiBase = String(config.apiBaseUrl || "https://test.govjobupdates.com/live-test/rank-api").replace(/\/+$/, "");
    const examId = new URLSearchParams(window.location.search).get("exam") || "";
    const pageOverrides = { "rssb-ldc-jra-bb6-2026": "rssb-ldc", "rrb-je-cbt-2-2026": "rrb-je" };
    const nf = new Intl.NumberFormat("en-IN");

    let data = null;

    const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const examPage = (id) => `/rank-predictor/${pageOverrides[id] || String(id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/`;
    const marksText = (value) => (Number(value) % 1 === 0 ? String(Number(value)) : Number(value).toFixed(2).replace(/0$/, ""));

    async function getJson(url) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(url, { cache: "no-store", signal: controller.signal });
            const payload = await response.json().catch(() => null);
            if (!payload || payload.success !== true) throw new Error((payload && payload.message) || "Could not load data.");
            return payload;
        } finally {
            window.clearTimeout(timer);
        }
    }

    function show(id, on) {
        const el = $(id);
        if (el) el.hidden = !on;
    }

    /* ---------- exam list (no ?exam) ---------- */
    async function renderExamList() {
        show("raExams", true);
        $("raTitle").textContent = "Rank predictor marks analysis";
        const list = $("raExamList");
        list.innerHTML = '<p class="ra-loading">Loading exams...</p>';
        try {
            const payload = await getJson(`${apiBase}/exams.php`);
            const exams = (payload.exams || []).filter((exam) => !exam.disabled)
                .sort((a, b) => (Number(b.submittedCandidates) || 0) - (Number(a.submittedCandidates) || 0));
            list.innerHTML = exams.map((exam) => {
                const count = Number(exam.submittedCandidates) || 0;
                return `<a class="ra-exam" href="?exam=${encodeURIComponent(exam.examId)}">
                    <span class="ra-exam-board">${esc(exam.board)}</span>
                    <strong>${esc(exam.examName)}</strong>
                    <span class="ra-exam-count">${count >= 100 ? `${nf.format(count)} submitted` : "Collecting data"}</span>
                </a>`;
            }).join("") || "<p>No exams are open right now.</p>";
        } catch (error) {
            list.innerHTML = `<p class="ra-error">${esc(error.message)} Please refresh in a minute.</p>`;
        }
    }

    /* ---------- one exam ---------- */
    async function renderExam() {
        $("raLede").textContent = "Loading the latest counts...";
        let payload;
        try {
            payload = await getJson(`${apiBase}/analytics.php?examId=${encodeURIComponent(examId)}`);
        } catch (error) {
            $("raTitle").textContent = "Marks analysis";
            $("raLede").textContent = `${error.message} Please refresh in a minute.`;
            return;
        }
        data = payload.data;
        const exam = data.exam || {};
        const name = exam.examName || examId;
        document.title = `${name} Marks Analysis: Candidates Above Each Mark | GovJobUpdates`;
        $("raTitle").textContent = `${name}: marks analysis`;
        $("raCrumbExam").textContent = name;
        const updated = data.generatedAt ? new Date(data.generatedAt) : null;
        $("raLede").textContent = `How many candidates scored at or above each mark, category-wise${data.groups && data.groups.length ? ` and by ${exam.groupLabel.toLowerCase()}` : ""}.`
            + (updated && !Number.isNaN(updated.getTime()) ? ` Updated ${updated.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` : "");

        $("raStatTotal").textContent = nf.format(data.totalSubmissions || 0);
        $("raStatQualified").textContent = nf.format(data.qualified || 0);
        $("raStatSheet").textContent = nf.format(data.sheetVerified || 0);
        $("raStatBasis").textContent = data.basis === "normalized" ? "Normalised" : "Raw";
        show("raStats", true);

        const cta = examPage(exam.examId || examId);
        $("raCta").href = cta;
        $("raEmptyCta").href = cta;
        show("raFoot", true);

        if (!data.ready) {
            $("raEmptyTitle").textContent = "Table opens after more submissions";
            $("raEmptyText").textContent = `${nf.format(data.totalSubmissions || 0)} candidates have submitted so far. The table appears once ${nf.format(data.minSample || 100)} have, so a handful of entries cannot mislead anyone. Add your marks to bring it closer.`;
            show("raEmpty", true);
            $("raCta").hidden = true;
            return;
        }

        // category select (where do I stand)
        const categories = exam.categories || [];
        $("raCategory").innerHTML = '<option value="">All categories</option>' + categories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

        // region select
        $("raGroupLabel").textContent = exam.groupLabel || "Region";
        $("raGroup").innerHTML = '<option value="">All candidates</option>'
            + (data.groups || []).map((g, i) => `<option value="${i}">${esc(g.name)} (${nf.format(g.total)})</option>`).join("");
        $("raGroup").closest(".ra-group").hidden = !(data.groups || []).length;
        $("raSheetOnly").closest(".ra-switch").hidden = !(data.sheetOnly && data.sheetOnly.total >= 30);

        show("raStand", true);
        show("raBoard", true);
        renderTable();
    }

    function currentTable() {
        if ($("raSheetOnly").checked && data.sheetOnly && data.sheetOnly.total) return data.sheetOnly;
        const groupIndex = $("raGroup").value;
        if (groupIndex !== "" && data.groups[Number(groupIndex)]) return data.groups[Number(groupIndex)];
        return data.overall;
    }

    function renderTable() {
        const table = currentTable();
        const categories = (data.exam && data.exam.categories) || [];
        const pick = $("raCategory").value;
        $("raHeadRow").innerHTML = `<th scope="col">Marks at or above</th><th scope="col">All</th>`
            + categories.map((c) => `<th scope="col" class="${c === pick ? "is-picked" : ""}">${esc(c)}</th>`).join("");
        const marks = parseFloat($("raMarks").value);
        let mineIndex = -1;
        if (Number.isFinite(marks)) {
            table.rows.forEach((row, index) => {
                if (mineIndex < 0 && row.atLeast <= marks + 1e-9) mineIndex = index;
            });
        }
        $("raBody").innerHTML = table.rows.map((row, index) => `<tr class="${index === mineIndex ? "is-mine" : ""}">
            <th scope="row">${marksText(row.atLeast)}+</th>
            <td>${nf.format(row.total)}</td>
            ${categories.map((c) => `<td class="${c === pick ? "is-picked" : ""}">${nf.format(row.byCategory[c] || 0)}</td>`).join("")}
        </tr>`).join("");
        const label = $("raSheetOnly").checked ? "sheet-verified candidates" : ($("raGroup").value !== "" ? `candidates in ${data.groups[Number($("raGroup").value)].name}` : "all candidates");
        $("raBoardNote").textContent = `${nf.format(table.total)} ${label}, step of ${marksText(data.step)} marks.`;
        renderStand(table, marks, pick);
        if (mineIndex >= 0) {
            const row = $("raBody").children[mineIndex];
            const wrap = row && row.closest(".ra-table-wrap");
            if (wrap) wrap.scrollTop = Math.max(0, row.offsetTop - wrap.clientHeight / 2);
        }
    }

    function renderStand(table, marks, pick) {
        const out = $("raStandResult");
        if (!Number.isFinite(marks)) {
            out.innerHTML = "Type your marks to see how many candidates are at or above you.";
            out.className = "ra-stand-result";
            return;
        }
        // Rows are "at or above X" in steps, so count from the row at or below the typed marks.
        const row = table.rows.find((r) => r.atLeast <= marks + 1e-9);
        if (!row) {
            out.innerHTML = "No candidate in this table scored that low yet.";
            out.className = "ra-stand-result";
            return;
        }
        const top = table.rows[0];
        if (marks >= top.atLeast + data.step) {
            out.innerHTML = `<strong>Nobody</strong> in this table has reached ${esc(marksText(marks))} marks yet. You would be at the very top.`;
            out.className = "ra-stand-result is-top";
            return;
        }
        const count = pick ? row.byCategory[pick] || 0 : row.total;
        const who = pick ? `${esc(pick)} candidates` : "candidates";
        out.innerHTML = `<strong>${nf.format(count)}</strong> ${who} scored <b>${esc(marksText(row.atLeast))} or more</b>`
            + `<span>Out of ${nf.format(pick ? (table.rows[table.rows.length - 1].byCategory[pick] || 0) : table.total)} ${who} in this table. Your exact rank comes from the rank predictor form.</span>`;
        out.className = "ra-stand-result is-filled";
    }

    function bind() {
        // Region and "only sheet-verified" are separate views: picking one clears the other first.
        $("raGroup").addEventListener("change", () => { if ($("raGroup").value !== "") $("raSheetOnly").checked = false; });
        $("raSheetOnly").addEventListener("change", () => { if ($("raSheetOnly").checked) $("raGroup").value = ""; });
        ["raMarks", "raCategory", "raGroup", "raSheetOnly"].forEach((id) => {
            const el = $(id);
            if (el) el.addEventListener(id === "raMarks" ? "input" : "change", () => data && data.ready && renderTable());
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        bind();
        if (examId) renderExam();
        else renderExamList();
    });
}());
