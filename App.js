require('dotenv').config();
var apikey = process.env.APIKEY;
var apiurl = process.env.APIURL;
var wowspath = process.env.WOWSPATH;

var express = require("express");
var bodyParser = require('body-parser');

var fs = require("fs");
var path = require("path");
var request = require('request');

var app = express();
var replayPath = process.env.REPLAYSPATH || (wowspath ? path.join(wowspath, "replays") : null);

app.use(bodyParser.urlencoded({
    extended: true
}));
app.use(bodyParser.json());

// static endpoint
app.use(express.static(__dirname + '/static'));

var port = Number(process.env.PORT) || 10080;
var server = app.listen(port, function () {
    var actualPort = server.address().port;
    console.log("XVM is listening to PORT:" + actualPort);

    if (process.env.AUTO_OPEN_BROWSER === "1") {
        var browser = require("child_process").spawn("cmd.exe", [
            "/c",
            "start",
            "",
            "http://localhost:" + actualPort
        ], {
            detached: true,
            stdio: "ignore"
        });
        browser.on("error", function (err) {
            console.error("Unable to open the dashboard browser:", err.message);
        });
        browser.unref();
    }
});

function fixing00(num) {
    return Math.round(num * 100) / 100;
}

function fixing0(num) {
    return Math.round(num * 10) / 10;
}

function fixing(num) {
    return Math.round(num);
}

function getApiErrorMessage(body) {
    var error = body && body.error;
    if (!error) {
        return "invalid API response";
    }

    return (error.code ? error.code + ": " : "") + (error.message || error.value || "API error");
}

var apiRequestQueue = [];
var apiRequestTimer = null;
var nextApiRequestAt = 0;
var apiRequestInterval = 250;

function processApiRequestQueue() {
    if (apiRequestTimer || apiRequestQueue.length === 0) {
        return;
    }

    apiRequestTimer = setTimeout(function () {
        apiRequestTimer = null;

        var delay = nextApiRequestAt - Date.now();
        if (delay > 0) {
            processApiRequestQueue();
            return;
        }

        var queuedRequest = apiRequestQueue.shift();
        nextApiRequestAt = Date.now() + apiRequestInterval;

        request(queuedRequest.options, function (err, response, body) {
            if (body && body.status === "error" && body.error &&
                (body.error.code === 407 || body.error.code === "407")) {
                nextApiRequestAt = Math.max(nextApiRequestAt, Date.now() + 1000);
            }

            queuedRequest.callback(err, response, body);
        });

        processApiRequestQueue();
    }, Math.max(0, nextApiRequestAt - Date.now()));
}

function requestApi(options, callback) {
    apiRequestQueue.push({
        options: options,
        callback: callback
    });
    processApiRequestQueue();
}

var shipWikiCache = Object.create(null);

app.get("/api/player", function (req, res, next) {
    var name = req.query.name;
    // console.log(name);

    var options_getid = {
        url: apiurl + "/wows/account/list/?application_id=" + apikey + "&search=" + name,
        method: 'get',
        json: true,
    }

    var player = {};

    requestApi(options_getid, function (err, response, body) {

        var pid = null;

        if (err || !body || body.status !== "ok" || !Array.isArray(body.data)) {
            console.error("WoWS account lookup failed:",
                err ? err.message : getApiErrorMessage(body));
            res.status(502).json({
                status: "error",
                message: "Unable to retrieve player data from the WoWS API."
            });
            return;
        }

        for (var i = 0; i < body.data.length; i++) {
            if (body.data[i].nickname == name) {
                player.name = body.data[i].nickname;

                player.id = body.data[i].account_id;
                pid = body.data[i].account_id.toString();
            }
        }

        if (pid === null) {
            res.status(404).json({
                status: "error",
                message: "Player not found."
            });
            return;
        }

            var options_getstats = {
                url: apiurl + "/wows/account/info/?application_id=" + apikey + "&account_id=" + pid + "&extra=statistics.pvp_div3%2C+statistics.pvp_solo",
                method: "get",
                json: true,
            }

            var options_getclan = {
                url: apiurl + "/wows/clans/accountinfo/?application_id=" + apikey + "&account_id=" + pid + "&extra=clan",
                method: "get",
                json: true,
            }

            requestApi(options_getstats, function (statserr, statsresponse, statsbody) {

                if (statserr || !statsbody || statsbody.status !== "ok" ||
                    !statsbody.data || !statsbody.data[pid]) {
                    console.error("WoWS account statistics request failed:",
                        statserr ? statserr.message : getApiErrorMessage(statsbody));
                    res.status(502).json({
                        status: "error",
                        message: "Unable to retrieve player statistics from the WoWS API."
                    });
                    return;
                }
                // console.log(statsbody);

                var stats = statsbody.data[pid];

                    if (stats && stats.statistics != null) {
                        player.hidden = "no";
                        player.battles = stats.statistics.pvp.battles;
                        player.totalwr = fixing00((stats.statistics.pvp.wins / stats.statistics.pvp.battles) * 100);
                        player.solowr = fixing00((stats.statistics.pvp_solo.wins / stats.statistics.pvp_solo.battles) * 100);
                        player.div3wr = fixing00((stats.statistics.pvp_div3.wins / stats.statistics.pvp_div3.battles) * 100);
                        player.soloratio = fixing0((stats.statistics.pvp_solo.battles / stats.statistics.pvp.battles) * 100);
                        player.avgdmg = fixing(stats.statistics.pvp.damage_dealt / stats.statistics.pvp.battles);
                        player.avgkill = fixing00(stats.statistics.pvp.frags / stats.statistics.pvp.battles);
                        player.survive = fixing0((stats.statistics.pvp.survived_battles / stats.statistics.pvp.battles) * 100);
                        player.killdeath = fixing00(stats.statistics.pvp.frags / (stats.statistics.pvp.battles - stats.statistics.pvp.survived_battles));
                    } else {
                        player.hidden = "yes";
                    }

                    requestApi(options_getclan, function (clanerr, clanres, clanbody) {

                        player.clantag = null;
                        if (clanerr || !clanres || clanres.statusCode < 200 || clanres.statusCode >= 300 ||
                            !clanbody || clanbody.status !== "ok" || !clanbody.data ||
                            !Object.prototype.hasOwnProperty.call(clanbody.data, pid)) {
                            console.error("WoWS clan information request failed:",
                                clanerr ? clanerr.message : getApiErrorMessage(clanbody));
                        } else {
                            var clanInfo = clanbody.data[pid];
                            if (clanInfo && clanInfo.clan_id != null) {
                                if (clanInfo.clan && clanInfo.clan.tag) {
                                    player.clantag = clanInfo.clan.tag;
                                } else {
                                    console.error("WoWS clan information is missing clan details for account " + pid);
                                }
                            }
                        }

                        player.status = 'ok';
                        res.json(player);
                    });
            });

    });

});

app.get("/api/arena", function (req, res, next) {
    // var jsonfile = "sampleData/randomSample.json";
    // var jsonfile = "sampleData/coopSample.json";
    // var jsonfile = "sampleData/newCoop.json";
    // var jsonfile = "sampleData/senarioSample.json";
    // var jsonfile = "sampleData/ErrortempArenaInfo.json";
    var jsonfile = replayPath ? path.join(replayPath, "tempArenaInfo.json") : "";
    // console.log(jsonfile);

    var arenajson = {};
    try {
        arenajson = JSON.parse(fs.readFileSync(jsonfile, 'utf8'));
    } catch {
        arenajson.matchGroup = "notInBattle";
    }
    res.json(arenajson);
    // console.log(arenajson);
});

app.get("/api/ships", function (req, res, next) {
    var playerid = req.query.playerid;
    var shipid = req.query.shipid;

    console.log("playerId : " + playerid);
    console.log("shipId : " + shipid);
    console.log();

    // var playerid = "2013880375"; //l_nq__9
    // var shipid = "4181669712"; //Richelieu

    var options = {
        url: apiurl + "/wows/ships/stats/?application_id=" + apikey + "&account_id=" + playerid + "&ship_id=" + shipid,
        method: "get",
        json: true,
    }

    var ships = {};

    requestApi(options, function (err, response, body) {

        if (err || !response || response.statusCode < 200 || response.statusCode >= 300 ||
            !body || body.status !== "ok" || !body.data) {
            console.error("WoWS ship statistics request failed:",
                err ? err.message : getApiErrorMessage(body));
            res.status(502).json({
                status: "error",
                message: "Unable to retrieve ship statistics from the WoWS API."
            });
            return;
        }

        console.log(playerid);
        if (body.data[playerid] != null) {
            var shipStats = body.data[playerid][0];
            if (!shipStats || !shipStats.pvp) {
                res.json(ships);
                return;
            }
            var stats = shipStats.pvp;

            if (stats.battles > 0) {
                ships.shipid = Number(shipid);
                ships.battles = stats.battles;
                ships.wr = fixing00((stats.wins / stats.battles) * 100);
                ships.avgdmg = fixing(stats.damage_dealt / stats.battles);
                ships.avgkill = fixing00(stats.frags / stats.battles);
                ships.killdeath = fixing00(stats.frags / (stats.battles - stats.survived_battles));

                if (stats.main_battery && stats.main_battery.shots > 0) {
                    ships.gunaim = fixing0((stats.main_battery.hits / stats.main_battery.shots) * 100);
                } else {
                    ships.gunaim = null;
                }

                if (stats.torpedoes && stats.torpedoes.shots > 0) {
                    ships.torpaim = fixing0((stats.torpedoes.hits / stats.torpedoes.shots) * 100);
                } else {
                    ships.torpaim = null;
                }

                ships.survive = fixing0((stats.survived_battles / stats.battles) * 100);
                ships.avgdown = fixing0(stats.planes_killed / stats.battles);
            }
        }

        res.json(ships);

    });
});

app.get("/api/shipWiki", function (req, res, next) {
    var shipid = req.query.shipid;

    if (shipWikiCache[shipid]) {
        res.json(shipWikiCache[shipid]);
        return;
    }

    var options_base = {
        url: apiurl + "/wows/encyclopedia/ships/?application_id=" + apikey + "&ship_id=" + shipid + "&language=en",
        method: "get",
        json: true,
    }

    var ships = {};

    requestApi(options_base, function (error, responsebase, base_body) {

        if (error) {
            console.error("WoWS ship encyclopedia request failed:", error.message);
            res.status(502).json({
                status: "error",
                message: "Unable to retrieve ship data from the WoWS API."
            });
            return;
        }

        if (!responsebase || responsebase.statusCode < 200 || responsebase.statusCode >= 300 ||
            !base_body || base_body.status !== "ok" || !base_body.data) {
            var apiError = base_body && base_body.error;
            var errorMessage = apiError ? getApiErrorMessage(base_body) : null;
            console.error("WoWS ship encyclopedia API returned an invalid response:",
                errorMessage || (responsebase ? "HTTP " + responsebase.statusCode : "empty response"));
            res.status(502).json({
                status: "error",
                message: "Unable to retrieve ship data from the WoWS API."
            });
            return;
        }

        if (base_body.data[shipid] == null) {
            ships.name = null;
            shipWikiCache[shipid] = ships;
            res.json(ships);
            return;
        }

        ships.name = base_body.data[shipid].name;
        ships.tier = base_body.data[shipid].tier;
        ships.nation = base_body.data[shipid].nation;
        ships.type = base_body.data[shipid].type;
        ships.shipId = shipid;

        shipWikiCache[shipid] = ships;
        res.json(ships);

    });

});

app.get("/api/rekisi", function (req, res, next) {
    var options_getRekisi = {
        url: apiurl + "/wows/account/info/?application_id=" + apikey + "&account_id=2004758555",
        method: "get",
        json: true,
    }

    var rekisi = {};

    requestApi(options_getRekisi, function (err, response, body) {
        if (err || !response || response.statusCode < 200 || response.statusCode >= 300 ||
            !body || body.status !== "ok" || !body.data ||
            !body.data[2004758555] || !body.data[2004758555].statistics ||
            !body.data[2004758555].statistics.pvp) {
            console.error("WoWS rekisi request failed:",
                err ? err.message : getApiErrorMessage(body));
            var rekisiFile = "data/rekisi.json";
            var rekisiJson = JSON.parse(fs.readFileSync(rekisiFile, 'utf8'));
            res.json(rekisiJson);
            return;
        }

        rekisi.battles = body.data[2004758555].statistics.pvp.battles;
        res.json(rekisi);
    });

});

app.put("/api/rekisi", function (req, res, next) {
    var settingFile = "data/rekisi.json";
    var settingJson = JSON.parse(fs.readFileSync(settingFile, 'utf8'));

    settingJson.rekisi = req.body.rekisi;

    fs.writeFile(settingFile, JSON.stringify(settingJson, null, 2), function writeJSON(err) {
        if (err) return console.log(err);
    });

    res.end();
});

app.get("/api/settings", function (req, res, next) {
    var settingFile = "data/settings.json";

    var settingJson = {};
    try {
        settingJson = JSON.parse(fs.readFileSync(settingFile, 'utf8'));
    } catch {

    }
    res.json(settingJson);
});

app.put("/api/settings", function (req, res, next) {
    // console.log(req.body);

    var settingFile = "data/settings.json";

    var settingJson = JSON.parse(fs.readFileSync(settingFile, 'utf8'));

    settingJson.shipWr = req.body.shipWr;
    settingJson.shipBattles = req.body.shipBattles;
    settingJson.shipDmg = req.body.shipDmg;
    settingJson.shipKill = req.body.shipKill;
    settingJson.shipSurvive = req.body.shipSurvive;
    settingJson.shipKd = req.body.shipKd;
    settingJson.shipGun = req.body.shipGun;
    settingJson.shipTorp = req.body.shipTorp;
    settingJson.shipAa = req.body.shipAa;
    settingJson.ttlBattles = req.body.ttlBattles;
    settingJson.ttlDmg = req.body.ttlDmg;
    settingJson.ttlKill = req.body.ttlKill;
    settingJson.ttlKd = req.body.ttlKd;
    settingJson.soloWr = req.body.soloWr;
    settingJson.soloRatio = req.body.soloRatio;
    settingJson.divWr = req.body.divWr;
    settingJson.darkTheme = req.body.darkTheme;
    if (typeof req.body.retainLastBattle === "boolean") {
        settingJson.retainLastBattle = req.body.retainLastBattle;
    }

    fs.writeFile(settingFile, JSON.stringify(settingJson, null, 2), function writeJSON(err) {
        if (err) return console.log(err);
    });

    res.end();
});
// var apikey = "";
// var apiurl = "https://api.worldofwarships.asia";
// var wowspath = "C:/Games/World_of_Warships_Asia";