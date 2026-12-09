/* Fiche joueur : identité, mensurations, parcours en club et en sélection. */
(async function () {
    var FL = window.FL, app = document.getElementById("app");
    var P = FL.params(), league = P.league, teamId = P.team, id = P.id;
    if (!league || !teamId || !id) { app.innerHTML = FL.notice("Joueur introuvable.", "error"); return; }

    app.innerHTML = '<p class="loading">Chargement du joueur…</p>';

    var roster = [], team = null;
    try { roster = await FL.espn.roster(league, teamId, false); } catch (e) { /* on retente en forçant */ }
    var p = roster.find(function (x) { return String(x.id) === String(id); });
    if (!p) {
        try { roster = await FL.espn.roster(league, teamId, true); p = roster.find(function (x) { return String(x.id) === String(id); }); } catch (e) { /* hors ligne */ }
    }
    if (!p) { app.innerHTML = FL.notice("Joueur introuvable (connexion ou effectif indisponible).", "error"); return; }
    try { team = await FL.espn.team(league, teamId, false); } catch (e) { /* facultatif */ }

    document.title = p.name + " - FootLivz";
    var h1 = document.getElementById("page-title");
    if (h1) h1.textContent = p.name;

    function fmtDate(iso) {
        var d = new Date(iso + "T12:00:00Z");
        return isNaN(d) ? "" : new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(d);
    }
    function row(label, value) {
        return value ? '<div class="list-row"><span class="list-main muted">' + FL.esc(label) + "</span><strong>" + FL.esc(value) + "</strong></div>" : "";
    }
    function stintRows(list) {
        return list.map(function (r) {
            var period = (r.start || "?") + " – " + (r.end === null ? "auj." : r.end);
            var stats = [];
            if (r.apps !== null) stats.push(r.apps + " m");
            if (r.goals !== null) stats.push(r.goals + " b");
            return '<div class="list-row"><span class="period">' + FL.esc(period) + '</span><span class="list-main">' + FL.esc(r.name) +
                "</span>" + (stats.length ? "<small>" + FL.esc(stats.join(" · ")) + "</small>" : "") + "</div>";
        }).join("");
    }

    function render(c) {
        var height = (c && c.height) || FL.players.heightCm(p.height);
        var weight = FL.players.weightKg(p.weight);
        var nat = c && c.nationalities && c.nationalities.length ? c.nationalities.join(", ") : p.nat;
        var born = p.dob ? fmtDate(p.dob) + (p.age !== null && p.age !== undefined ? " (" + p.age + " ans)" : "") : (p.age ? p.age + " ans" : "");
        var place = (c && c.birthPlace) || p.birthPlace;

        var photo = p.photo ? '<img class="player-photo" src="' + FL.esc(p.photo) + '" alt="" onerror="this.remove()">' : "";
        var head = '<div class="card team-header player-header">' + photo + "<div><h2>" + FL.esc(p.name) + "</h2>" +
            '<p class="muted">' + FL.esc(FL.players.posFr(p.posName, p.pos)) + (p.jersey ? " · n°" + FL.esc(p.jersey) : "") + "</p>" +
            (team ? '<a class="player-team" href="' + FL.teamUrl(league, teamId) + '">' + FL.logo(team.logo) + "<span>" + FL.esc(team.name) + "</span></a>" : "") +
            (p.injury ? '<p class="muted">⚠ ' + FL.esc(p.injury) + "</p>" : "") + "</div></div>";

        var info = '<h3 class="day-title">Profil</h3><div class="card">' +
            row("Né le", born) + row("Lieu de naissance", place) + row("Nationalité", nat) +
            row("Taille", height ? (height / 100).toFixed(2).replace(".", ",") + " m" : "") +
            row("Poids", weight ? weight + " kg" : "") + "</div>";

        var career;
        if (c === undefined) career = '<h3 class="day-title">Parcours</h3><p class="loading">Recherche du parcours…</p>';
        else if (!c || !c.found || (!c.clubs.length && !c.nations.length)) {
            career = '<h3 class="day-title">Parcours</h3><div class="card pad"><p class="muted">Parcours introuvable pour ce joueur.</p>' +
                '<a class="btn small" target="_blank" rel="noopener" href="https://fr.wikipedia.org/w/index.php?search=' +
                encodeURIComponent(p.name + " footballeur") + '">Chercher sur Wikipédia</a></div>';
        } else {
            career = (c.clubs.length ? '<h3 class="day-title">Clubs</h3><div class="card">' + stintRows(c.clubs) + "</div>" : "") +
                (c.nations.length ? '<h3 class="day-title">Sélections</h3><div class="card">' + stintRows(c.nations) + "</div>" : "") +
                '<p class="muted source">m = matchs · b = buts (quand connus). Parcours : Wikidata' +
                (c.wiki ? ' · <a target="_blank" rel="noopener" href="' + FL.esc(c.wiki) + '">Wikipédia</a>' : "") + "</p>";
        }
        app.innerHTML = head + info + career;
    }

    render(undefined);
    try {
        var f = await FL.players.career(league + ":" + id, p.name, p.dob, false);
        render(f.data);
    } catch (e) {
        render(null);
    }
})();
