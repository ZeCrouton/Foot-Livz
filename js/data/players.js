/* Fiche joueur : identité (ESPN, via l'effectif) + parcours en club et en sélection (Wikidata).
   Wikidata (Wikimédia) : gratuit, sans clé, sans compte, autorisé depuis le navigateur (origin=*).
   Le bon joueur est retrouvé par son nom ET sa date de naissance (±1 jour), pour éviter les homonymes. */
(function () {
    var FL = window.FL = window.FL || {};
    var WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";

    async function wd(q) {
        var r = await fetch(WD + q);
        if (!r.ok) throw new Error("Wikidata HTTP " + r.status);
        var o = await r.json();
        if (o.error) throw new Error(o.error.info || "Wikidata");
        return o;
    }

    function claims(e, p) { return (e.claims && e.claims[p]) || []; }
    function val(st) { return st && st.mainsnak && st.mainsnak.datavalue ? st.mainsnak.datavalue.value : null; }
    function qid(st) { var v = val(st); return v && v.id ? v.id : null; }
    function qual(st, p) {
        var q = st.qualifiers && st.qualifiers[p] && st.qualifiers[p][0];
        return q && q.datavalue ? q.datavalue.value : null;
    }
    function year(t) { var m = t && t.time && t.time.match(/^[+-](\d{4})/); return m ? +m[1] : null; }
    function day(t) { var m = t && t.time && t.time.match(/^\+(\d{4}-\d{2}-\d{2})/); return m ? m[1] : null; }
    function num(v) { return v && v.amount !== undefined ? parseFloat(v.amount) : null; }

    function sameDay(a, b) {
        if (!a || !b) return false;
        return Math.abs(Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) <= 86400000;
    }

    var FOOT = /foot|soccer|calcio|fútbol|futebol|voetbal|fußball/i;
    var NATIONAL = /^(équipe|selección|national)|national|espoirs|olympique de football$|under-\d|u-?\d{2}\b|moins de \d+ ans/i;

    async function search(name, lang) {
        var o = await wd("action=wbsearchentities&type=item&limit=10&language=" + lang + "&uselang=fr&search=" + encodeURIComponent(name));
        return (o.search || []).filter(function (s) { return !s.description || FOOT.test(s.description); }).map(function (s) { return s.id; });
    }

    // Trouve l'entité Wikidata du joueur ; null si aucun candidat sûr.
    async function findEntity(name, dob) {
        if (!name || !dob) return null;   // sans date de naissance, risque d'homonyme : on ne devine pas
        var ids = await search(name, "fr");
        if (!ids.length) ids = await search(name, "en");
        if (!ids.length) {
            var parts = name.split(" ");
            if (parts.length > 2) ids = await search(parts[0] + " " + parts[parts.length - 1], "fr");
        }
        ids = ids.slice(0, 5);
        if (!ids.length) return null;
        var o = await wd("action=wbgetentities&props=claims|sitelinks&sitefilter=frwiki|enwiki&ids=" + ids.join("|"));
        var ents = ids.map(function (id) { return o.entities && o.entities[id]; }).filter(Boolean);
        return ents.find(function (e) { return claims(e, "P569").some(function (s) { return sameDay(day(val(s)), dob); }); }) || null;
    }

    async function labels(ids) {
        var out = {};
        for (var i = 0; i < ids.length; i += 50) {
            var o = await wd("action=wbgetentities&props=labels&languages=fr|en&languagefallback=1&ids=" + ids.slice(i, i + 50).join("|"));
            Object.keys(o.entities || {}).forEach(function (k) {
                var l = o.entities[k].labels || {};
                out[k] = (l.fr && l.fr.value) || (l.en && l.en.value) || "";
            });
        }
        return out;
    }

    function cleanClub(s) {
        return s.replace(/^(équipe|sélection) (de |d'|du |des )/i, "")
            .replace(/ (de football|football club)$/i, "")
            .replace(/^(.)/, function (c) { return c.toUpperCase(); });
    }

    async function career(name, dob) {
        var e = await findEntity(name, dob);
        if (!e) return { found: false };
        var stints = claims(e, "P54").filter(function (s) { return s.rank !== "deprecated" && qid(s); }).map(function (s) {
            var start = year(qual(s, "P580")), end = year(qual(s, "P582"));
            return { club: qid(s), start: start, end: end, apps: num(qual(s, "P1350")), goals: num(qual(s, "P1351")) };
        });
        var birthPlace = qid(claims(e, "P19")[0]);
        var nats = claims(e, "P27").map(qid).filter(Boolean);
        var h = val(claims(e, "P2048")[0]);
        var height = null;
        if (h && h.amount) {
            var a = parseFloat(h.amount);
            height = /Q174728$/.test(h.unit || "") ? Math.round(a) : Math.round(a * 100);
            if (height < 140 || height > 220) height = null;
        }
        var ids = stints.map(function (s) { return s.club; }).concat(nats, birthPlace ? [birthPlace] : [])
            .filter(function (v, i, a) { return a.indexOf(v) === i; });
        var lb = await labels(ids);
        var rows = stints.map(function (s) {
            var raw = lb[s.club] || "";
            return { name: cleanClub(raw), national: NATIONAL.test(raw), start: s.start, end: s.end, apps: s.apps, goals: s.goals };
        }).filter(function (r) { return r.name; });
        rows.sort(function (a, b) {
            return (b.end === null ? 9999 : b.end) - (a.end === null ? 9999 : a.end) || (b.start || 0) - (a.start || 0);
        });
        var sl = e.sitelinks || {};
        var wiki = sl.frwiki ? "https://fr.wikipedia.org/wiki/" + encodeURIComponent(sl.frwiki.title.replace(/ /g, "_"))
            : sl.enwiki ? "https://en.wikipedia.org/wiki/" + encodeURIComponent(sl.enwiki.title.replace(/ /g, "_")) : null;
        return {
            found: true, qid: e.id, wiki: wiki, height: height,
            birthPlace: birthPlace ? lb[birthPlace] || null : null,
            nationalities: nats.map(function (n) { return lb[n]; }).filter(Boolean),
            clubs: rows.filter(function (r) { return !r.national; }),
            nations: rows.filter(function (r) { return r.national; })
        };
    }

    FL.players = {
        // Parcours mis en cache 7 jours (les transferts ne changent pas tous les jours)
        career: function (key, name, dob, force) {
            return FL.espn.cached("wd:v1:" + key, 7 * 86400, force, function () { return career(name, dob); });
        },
        heightCm: function (s) {   // "6' 3\"" → 191
            var m = String(s || "").match(/(\d+)'\s*(\d+)?/);
            return m ? Math.round((+m[1] * 12 + (+m[2] || 0)) * 2.54) : null;
        },
        weightKg: function (s) {   // "174 lbs" → 79
            var m = String(s || "").match(/([\d.]+)\s*lbs?/i);
            if (m) return Math.round(+m[1] * 0.4536);
            m = String(s || "").match(/([\d.]+)\s*kg/i);
            return m ? Math.round(+m[1]) : null;
        },
        posFr: function (name, abbr) {
            var t = {
                "goalkeeper": "Gardien", "defender": "Défenseur", "center back": "Défenseur central", "centre-back": "Défenseur central",
                "left back": "Latéral gauche", "right back": "Latéral droit", "midfielder": "Milieu", "defensive midfielder": "Milieu défensif",
                "central midfielder": "Milieu central", "attacking midfielder": "Milieu offensif", "left midfielder": "Milieu gauche",
                "right midfielder": "Milieu droit", "forward": "Attaquant", "striker": "Avant-centre", "center forward": "Avant-centre",
                "left wing": "Ailier gauche", "right wing": "Ailier droit", "winger": "Ailier"
            };
            var k = String(name || "").toLowerCase();
            if (t[k]) return t[k];
            return ["Gardien", "Défenseur", "Milieu", "Attaquant"][FL.espn.posGroup(abbr)];
        }
    };
})();
