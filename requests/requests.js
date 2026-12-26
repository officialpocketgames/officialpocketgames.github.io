// Game requests (spec 41 Part F): builds the table from the community server's
// GET /v1/leaderboard. Every value goes in as text, never as HTML. Without the server, the page
// says the list couldn't load and stays whole.
(function () {
  "use strict";

  var PROBLEMS = {
    doesnt_start: "Doesn't start",
    crashes: "Crashes",
    visual: "Visual glitches",
    audio: "No sound or broken sound",
    slow: "Slow or low frame rate",
    controls: "Controls or input",
    other: "Other"
  };
  var STATUSES = { working: "Working", in_progress: "Being worked on", known: "Known problem", fixed: "Fixed" };
  var STORES = [
    ["steam", "Steam"],
    ["gog", "GOG"],
    ["itch", "itch.io"],
    ["local", "from the phone"]
  ];

  var main = document.getElementById("requests");
  var state = document.getElementById("state");
  var table = document.getElementById("table");
  var rows = document.getElementById("rows");
  var none = document.getElementById("none");
  var search = document.getElementById("search");
  var localLine = document.getElementById("local");
  var updatedLine = document.getElementById("updated");

  function apiBase() {
    var api = (main.getAttribute("data-api") || "").trim();
    // For trying the page locally against `wrangler dev`: ?api=… only on localhost.
    var host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      var override = new URLSearchParams(location.search).get("api");
      if (override) api = override;
    }
    return /^https?:\/\//.test(api) ? api.replace(/\/+$/, "") : "";
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function text(v, max) {
    return typeof v === "string" ? v.slice(0, max) : "";
  }

  function el(tag, cls, content) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (content !== undefined) e.textContent = content;
    return e;
  }

  function fold(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function plural(n, one, many) {
    return n.toLocaleString("en") + " " + (n === 1 ? one : many);
  }

  function failed() {
    state.textContent = "Couldn't load the list right now.";
    state.hidden = false;
    table.hidden = true;
  }

  function topProblem(problems) {
    var best = null;
    var most = 0;
    Object.keys(PROBLEMS).forEach(function (k) {
      var n = num(problems && problems[k]);
      if (n > most) {
        most = n;
        best = k;
      }
    });
    return best ? PROBLEMS[best] : "";
  }

  function storeBar(byStore) {
    var counts = STORES.map(function (s) {
      return num(byStore && byStore[s[0]]);
    });
    var total = counts.reduce(function (a, b) { return a + b; }, 0);
    var bar = el("div", "store-bar");
    bar.setAttribute("role", "img");
    if (total === 0) {
      bar.setAttribute("aria-label", "No verified votes yet");
      bar.title = "No verified votes yet";
      return bar;
    }
    var label = [];
    STORES.forEach(function (s, i) {
      if (!counts[i]) return;
      var seg = el("span", "seg " + (s[0] === "local" ? "phone" : s[0]));
      seg.style.width = (100 * counts[i] / total).toFixed(2) + "%";
      bar.appendChild(seg);
      label.push(s[1] + " " + counts[i].toLocaleString("en"));
    });
    bar.setAttribute("aria-label", label.join(", "));
    bar.title = label.join(", ");
    return bar;
  }

  function statusBadge(status, fixedIn) {
    if (!STATUSES.hasOwnProperty(status)) return null;
    var label = STATUSES[status];
    var version = text(fixedIn, 20);
    if (status === "fixed" && /^[0-9.]+$/.test(version)) label = "Fixed in " + version;
    return el("span", "badge status-" + status.replace("_", "-"), label);
  }

  function row(game, rank) {
    var tr = el("tr");
    var title = text(game.title, 120);
    tr.setAttribute("data-search", fold(title));
    tr.appendChild(el("td", "rank", String(rank)));
    tr.appendChild(el("td", "title", title));

    var votes = el("td", "votes");
    votes.appendChild(el("span", "count", num(game.votes).toLocaleString("en")));
    var unverified = num(game.unverified);
    if (unverified) votes.appendChild(el("span", "unverified", "+" + unverified.toLocaleString("en") + " unverified"));
    tr.appendChild(votes);

    var stores = el("td", "stores");
    stores.appendChild(storeBar(game.by_store));
    tr.appendChild(stores);

    var problem = topProblem(game.problems);
    var problemCell = el("td", "problem", problem || "–");
    if (problem) problemCell.setAttribute("data-label", "Most common problem: ");
    tr.appendChild(problemCell);

    var statusCell = el("td", "status");
    var badge = statusBadge(game.status, game.fixed_in);
    if (badge) statusCell.appendChild(badge);
    tr.appendChild(statusCell);
    return tr;
  }

  function filter() {
    var q = fold(search.value.trim());
    var shown = 0;
    Array.prototype.forEach.call(rows.children, function (tr) {
      var match = !q || tr.getAttribute("data-search").indexOf(q) !== -1;
      tr.hidden = !match;
      if (match) shown++;
    });
    none.hidden = shown !== 0 || rows.children.length === 0;
  }

  function show(data) {
    var games = Array.isArray(data && data.games) ? data.games.slice(0, 200) : null;
    if (!games) return failed();
    rows.textContent = "";
    games.forEach(function (g, i) {
      if (g && typeof g === "object") rows.appendChild(row(g, i + 1));
    });
    state.hidden = rows.children.length !== 0;
    if (rows.children.length === 0) state.textContent = "No votes yet. Be the first: vote in the app.";
    table.hidden = rows.children.length === 0;
    search.disabled = rows.children.length === 0;

    var local = num(data.local_votes);
    var localUnverified = num(data.local_unverified);
    localLine.textContent =
      "Games added from the phone: " + plural(local, "vote", "votes") +
      (localUnverified ? " (+" + localUnverified.toLocaleString("en") + " unverified)" : "") + ".";
    localLine.hidden = false;

    var updated = new Date(text(data.updated, 40));
    if (!isNaN(updated.getTime())) {
      updatedLine.textContent = "Updated " + updated.toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) + ".";
      updatedLine.hidden = false;
    }
    filter();
  }

  function load() {
    var base = apiBase();
    if (!base || !window.fetch) return failed();
    var controller = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, 10000);
    fetch(base + "/v1/leaderboard", { signal: controller ? controller.signal : undefined, credentials: "omit" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(show)
      .catch(failed)
      .then(function () {
        clearTimeout(timer);
      });
  }

  search.addEventListener("input", filter);
  try {
    load();
  } catch (e) {
    failed();
  }
})();
