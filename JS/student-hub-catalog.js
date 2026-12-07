/* Student Hub catalog: topic groups, collections and card markup.
   Shared by the browser (HTML/student-hub.html) and scripts/hydrate-student-hub.js,
   so the static HTML and the JavaScript render exactly the same markup. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GJUStudentHub = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SITE = "https://govjobupdates.com/HTML/";
  const PAGE_SIZE = 18;

  const svg = (body) => `<svg class="sh-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

  const ICONS = {
    ssc: svg('<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>'),
    state: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.4"/>'),
    rank: svg('<path d="M4 20V13M10 20V8M16 20v-5M21 20H3"/><path d="m14 4 3 3 3-3"/><path d="M17 7V3"/>'),
    current: svg('<rect x="3.5" y="4.5" width="14" height="15" rx="2"/><path d="M17.5 8.5H20v9a2 2 0 0 1-2 2"/><path d="M7 8.5h7M7 12h7M7 15.5h4"/>'),
    career: svg('<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'),
    news: svg('<path d="M3 10v4l11 4V6L3 10z"/><path d="M14 9.5h2.5a2.5 2.5 0 0 1 0 5H14"/><path d="M6 14.5 7.5 20h2.5"/>'),
    tech: svg('<rect x="4" y="5" width="16" height="11" rx="1.6"/><path d="M2.5 19h19"/><path d="m10 9-2 1.8L10 12.6M14 9l2 1.8-2 1.8"/>'),
    services: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.6-1.5 1.7-2.2 3-2.2s2.4.7 3 2.2M14 10h4.5M14 13.5h3"/>'),
    papers: svg('<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/><path d="M9.5 12h6M9.5 15h6M9.5 18h3.5"/>'),
    syllabus: svg('<path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z"/><path d="M5 16.5a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>'),
    steps: svg('<path d="M4 19h5v-5h5V9h5V4"/><circle cx="4" cy="19" r=".6" fill="currentColor"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>'),
    pen: svg('<path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
    arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>')
  };

  // Article categories in JS/blog-data.js mapped onto eight topics a student would look for.
  const TOPICS = [
    { key: "ssc", label: "SSC exams", tone: "blue", cats: ["SSC"], blurb: "CGL, CHSL, CPO and MTS papers, syllabus and strategy" },
    { key: "state", label: "UP & state exams", tone: "orange", cats: ["UP Police", "UPSSSC", "State Exams"], blurb: "UP Police, UPSSSC, TET and other state recruitments" },
    { key: "rank", label: "Rank predictors", tone: "violet", cats: ["Rank Predictor", "Rank Prediction"], blurb: "Expected rank, safe score and cut-off chances" },
    { key: "current", label: "Current affairs", tone: "red", cats: ["Current Affairs"], blurb: "Issues explained for GS, essays and interviews" },
    { key: "career", label: "Career & study", tone: "green", cats: ["Career Guidance", "Guidance", "Fitness"], blurb: "Choosing exams, study plans and careers compared" },
    { key: "news", label: "Education news", tone: "amber", cats: ["Education News", "NEET"], blurb: "Results, counselling and changes in exams" },
    { key: "tech", label: "Technology", tone: "teal", cats: ["Technology", "Platform Guide"], blurb: "AI, apps and online learning for students" },
    { key: "services", label: "Student services", tone: "slate", cats: ["Student Services", "Citizen Services", "Student Safety"], blurb: "PAN, voter ID, forms and staying safe online" }
  ];
  const OTHER = { key: "more", label: "More reading", tone: "slate", cats: [], blurb: "Other useful articles" };

  const COLLECTIONS = [
    { key: "papers", label: "Previous year papers", icon: "papers", test: /previous year|pyq|question paper/i, blurb: "Year-wise papers with answer keys and the exam pattern of each cycle." },
    { key: "syllabus", label: "Syllabus & exam pattern", icon: "syllabus", test: /syllabus|exam pattern/i, blurb: "What is asked, how it is marked and what changed this year." },
    { key: "rank", label: "Rank predictors", icon: "rank", test: /rank predict/i, blurb: "Read how each predictor works, then check your expected rank." },
    { key: "steps", label: "Step-by-step guides", icon: "steps", test: /how to (read|download|apply|fill|check|link|correct)|apply online|download online|step[- ]by[- ]step|online apply/i, blurb: "Online forms and documents, explained one screen at a time." }
  ];

  const topicByCat = new Map();
  TOPICS.forEach((t) => t.cats.forEach((c) => topicByCat.set(c.toLowerCase(), t)));

  function topicOf(blog) {
    return topicByCat.get(String(blog && blog.category || "").toLowerCase()) || OTHER;
  }
  function topicByKey(key) {
    return TOPICS.find((t) => t.key === key) || (key === OTHER.key ? OTHER : null);
  }
  function collectionByKey(key) {
    return COLLECTIONS.find((c) => c.key === key) || null;
  }
  function inCollection(blog, collection) {
    return Boolean(collection && collection.test.test(`${blog.title} ${blog.category}`));
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // Fixed month names so Node (hydrate) and every browser print the same date.
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function formatDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return String(value || "");
    return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  }

  /** Newest first; articles with the same date keep their order in blog-data.js. */
  function sortBlogs(blogs) {
    return (Array.isArray(blogs) ? blogs : [])
      .filter((b) => b && b.url && b.title)
      .map((b, i) => ({ b, i }))
      .sort((x, y) => String(y.b.date || "").localeCompare(String(x.b.date || "")) || x.i - y.i)
      .map((x) => x.b);
  }

  function searchText(blog) {
    return `${blog.title} ${blog.category} ${topicOf(blog).label} ${blog.excerpt || ""}`.toLowerCase().replace(/\s+/g, " ");
  }

  const DEVANAGARI = new RegExp("[" + String.fromCharCode(0x0900) + "-" + String.fromCharCode(0x097f) + "]");
  function hasDevanagari(text) {
    return DEVANAGARI.test(String(text || ""));
  }

  function cardHtml(blog) {
    const t = topicOf(blog);
    const lang = hasDevanagari(blog.title) ? ' lang="hi"' : "";
    return `<article class="sh-card" data-topic="${t.key}">
  <div class="sh-card-media"><img src="${esc(blog.image)}" alt="" width="1000" height="500" loading="lazy" decoding="async"></div>
  <div class="sh-card-body">
    <p class="sh-meta"><span class="sh-tag" data-tone="${t.tone}">${esc(blog.category)}</span><time datetime="${esc(blog.date)}">${esc(formatDate(blog.date))}</time></p>
    <h3${lang}><a href="${esc(blog.url)}">${esc(blog.title)}</a></h3>
    <p class="sh-excerpt"${hasDevanagari(blog.excerpt) ? ' lang="hi"' : ""}>${esc(blog.excerpt)}</p>
  </div>
</article>`;
  }

  function counts(blogs) {
    const out = {};
    sortBlogs(blogs).forEach((b) => { const k = topicOf(b).key; out[k] = (out[k] || 0) + 1; });
    return out;
  }

  function topicsHtml(blogs) {
    const n = counts(blogs);
    return TOPICS.filter((t) => n[t.key]).map((t) => `<a class="sh-topic" data-tone="${t.tone}" data-topic-link="${t.key}" href="?topic=${t.key}#articles">
  <span class="sh-topic-icon">${ICONS[t.key]}</span>
  <span class="sh-topic-text"><strong>${esc(t.label)}</strong><small>${esc(t.blurb)}</small></span>
  <span class="sh-topic-count">${n[t.key]}</span>
</a>`).join("\n");
  }

  function latestHtml(blogs) {
    // Newest first, but a series that shares one cover (e.g. five UP Police paper pages) shows once.
    const list = [];
    const seen = new Set();
    sortBlogs(blogs).forEach((b) => {
      if (list.length >= 5 || seen.has(b.image)) return;
      seen.add(b.image);
      list.push(b);
    });
    const lead = list[0];
    if (!lead) return "";
    const t = topicOf(lead);
    const rest = list.slice(1, 5).map((b) => {
      const bt = topicOf(b);
      return `<li><p class="sh-meta"><span class="sh-tag" data-tone="${bt.tone}">${esc(b.category)}</span><time datetime="${esc(b.date)}">${esc(formatDate(b.date))}</time></p><a${hasDevanagari(b.title) ? ' lang="hi"' : ""} href="${esc(b.url)}">${esc(b.title)}</a></li>`;
    }).join("\n");
    return `<article class="sh-lead">
  <div class="sh-lead-media"><img src="${esc(lead.image)}" alt="" width="1000" height="500" decoding="async" fetchpriority="high"></div>
  <div class="sh-lead-body">
    <p class="sh-meta"><span class="sh-tag" data-tone="${t.tone}">${esc(lead.category)}</span><time datetime="${esc(lead.date)}">${esc(formatDate(lead.date))}</time></p>
    <h3${hasDevanagari(lead.title) ? ' lang="hi"' : ""}><a href="${esc(lead.url)}">${esc(lead.title)}</a></h3>
    <p class="sh-excerpt">${esc(lead.excerpt)}</p>
  </div>
</article>
<ol class="sh-latest-list">
${rest}
</ol>`;
  }

  function collectionsHtml(blogs) {
    const list = sortBlogs(blogs);
    return COLLECTIONS.map((c) => {
      const items = list.filter((b) => inCollection(b, c));
      if (!items.length) return "";
      return `<section class="sh-collection" aria-labelledby="shc-${c.key}">
  <div class="sh-collection-head"><span class="sh-collection-icon">${ICONS[c.icon]}</span><h3 id="shc-${c.key}">${esc(c.label)}</h3></div>
  <p>${esc(c.blurb)}</p>
  <ul>
${items.slice(0, 4).map((b) => `    <li><a${hasDevanagari(b.title) ? ' lang="hi"' : ""} href="${esc(b.url)}">${esc(b.title)}</a></li>`).join("\n")}
  </ul>
  <a class="sh-collection-all" data-collection-link="${c.key}" href="?collection=${c.key}#articles">${items.length > 4 ? `See all ${items.length}` : `Show ${items.length === 1 ? "it" : `these ${items.length}`} in the list`}</a>
</section>`;
    }).join("\n");
  }

  function gridHtml(blogs) {
    return sortBlogs(blogs).slice(0, PAGE_SIZE).map(cardHtml).join("\n");
  }

  function countText(shown, total) {
    return total ? `Showing ${shown} of ${total} article${total === 1 ? "" : "s"}` : "No articles match";
  }

  function statsHtml(blogs) {
    const list = sortBlogs(blogs);
    const newest = list[0] ? formatDate(list[0].date) : "";
    return `<span><strong>${list.length}</strong> articles</span><span><strong>${TOPICS.filter((t) => counts(blogs)[t.key]).length}</strong> topics</span>${newest ? `<span>Updated <strong>${esc(newest)}</strong></span>` : ""}`;
  }

  function chipsHtml(blogs) {
    const n = counts(blogs);
    const total = sortBlogs(blogs).length;
    const chips = [`<button type="button" class="sh-chip" data-filter-topic="all" aria-pressed="true">All <span>${total}</span></button>`]
      .concat(TOPICS.filter((t) => n[t.key]).map((t) => `<button type="button" class="sh-chip" data-filter-topic="${t.key}" aria-pressed="false">${esc(t.label)} <span>${n[t.key]}</span></button>`));
    if (n[OTHER.key]) chips.push(`<button type="button" class="sh-chip" data-filter-topic="${OTHER.key}" aria-pressed="false">${OTHER.label} <span>${n[OTHER.key]}</span></button>`);
    return chips.join("");
  }

  function indexHtml(blogs, isIndexable) {
    const list = sortBlogs(blogs).filter((b) => (isIndexable ? isIndexable(b) : true));
    return TOPICS.concat([OTHER]).map((t) => {
      const items = list.filter((b) => topicOf(b).key === t.key);
      if (!items.length) return "";
      return `<div class="sh-index-group">
<h3>${esc(t.label)}</h3>
<ul>
${items.map((b) => `<li><a${hasDevanagari(b.title) ? ' lang="hi"' : ""} href="${esc(b.url)}">${esc(b.title)}</a></li>`).join("\n")}
</ul>
</div>`;
    }).filter(Boolean).join("\n");
  }

  function schemaJson(blogs) {
    const list = sortBlogs(blogs);
    const data = [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Student Hub: Government Exam Preparation Articles",
        url: `${SITE}student-hub.html`,
        description: "Previous year papers, syllabus and exam pattern guides, rank predictors, career guidance and current affairs for Indian government exam aspirants.",
        isPartOf: { "@type": "WebSite", name: "GovJobUpdates", url: "https://govjobupdates.com/" },
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: list.length,
          itemListElement: list.slice(0, PAGE_SIZE).map((b, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${b.url}`, name: b.title }))
        }
      },
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://govjobupdates.com/" },
          { "@type": "ListItem", position: 2, name: "Student Hub", item: `${SITE}student-hub.html` }
        ]
      }
    ];
    return JSON.stringify(data).replace(/</g, "\\u003c");
  }

  return {
    PAGE_SIZE, TOPICS, OTHER, COLLECTIONS, ICONS,
    topicOf, topicByKey, collectionByKey, inCollection, sortBlogs, searchText, formatDate,
    cardHtml, topicsHtml, latestHtml, collectionsHtml, gridHtml, countText, statsHtml, chipsHtml, indexHtml, schemaJson, esc
  };
});
