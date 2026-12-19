(function () {
    var demoMode = new URLSearchParams(window.location.search).get("demo") === "1";

    new Vue({
        el: "#app",
        data: {
            demoMode: demoMode,
            settingsOpen: false,
            isBattle: false,
            inBattle: false,
            connected: false,
            loading: false,
            pollingNow: false,
            pollTimer: null,
            battle: null,
            battleKey: "",
            allies: [],
            enemies: [],
            completed: 0,
            totalRows: 0,
            loadErrors: 0,
            rekisi: 0,
            lastUpdated: "",
            errorMessage: "",
            settings: {
                shipWr: true,
                shipBattles: true,
                shipDmg: true,
                shipKill: true,
                shipSurvive: true,
                shipKd: true,
                shipGun: true,
                shipTorp: true,
                shipAa: true,
                ttlBattles: true,
                ttlDmg: true,
                ttlKill: true,
                ttlKd: true,
                soloWr: true,
                soloRatio: true,
                divWr: true,
                darkTheme: false,
                retainLastBattle: false
            },
            columns: [
                { key: "shipWr", label: "艦勝率", short: "艦WR", group: "ship" },
                { key: "shipBattles", label: "艦戦闘数", short: "艦戦", group: "ship" },
                { key: "shipDmg", label: "艦平均ダメージ", short: "艦DMG", group: "ship" },
                { key: "shipKill", label: "艦平均撃沈", short: "艦撃沈", group: "ship" },
                { key: "shipSurvive", label: "艦生存率", short: "艦生存", group: "ship" },
                { key: "shipKd", label: "艦K/D", short: "艦K/D", group: "ship" },
                { key: "shipGun", label: "主砲命中率", short: "主砲", group: "ship" },
                { key: "shipTorp", label: "魚雷命中率", short: "魚雷", group: "ship" },
                { key: "shipAa", label: "平均撃墜数", short: "撃墜", group: "ship" },
                { key: "ttlBattles", label: "総戦闘数", short: "総戦", group: "total" },
                { key: "ttlDmg", label: "全体平均ダメージ", short: "全DMG", group: "total" },
                { key: "ttlKill", label: "全体平均撃沈", short: "全撃沈", group: "total" },
                { key: "ttlKd", label: "全体K/D", short: "全K/D", group: "total" },
                { key: "soloWr", label: "ソロ勝率", short: "ソロWR", group: "total" },
                { key: "soloRatio", label: "ソロ比率", short: "ソロ率", group: "total" },
                { key: "divWr", label: "分隊勝率", short: "分隊WR", group: "total" }
            ]
        },
        computed: {
            connectionLabel: function () {
                if (!this.connected) return this.errorMessage ? "接続エラー" : "接続中";
                if (!this.inBattle) return "港で待機中";
                return this.loading ? "戦闘データ取得中" : "戦闘情報取得済み";
            },
            connectionClass: function () {
                if (!this.connected) return "offline";
                if (this.loading) return "loading";
                return "connected";
            },
            battleTitle: function () {
                if (!this.battle) return "BATTLE STANDBY";
                return this.battle.mapDisplayName || this.battle.mapName || this.battle.name || "戦闘中";
            },
            battleMode: function () {
                if (!this.battle) return "試合開始を待機中";
                return this.battle.gameLogic || this.battle.logic || this.battle.matchGroup || "—";
            },
            battleSize: function () {
                if (!this.battle) return "—";
                return this.battle.name || (this.battle.playersPerTeam ? this.battle.playersPerTeam + " vs " + this.battle.playersPerTeam : "—");
            },
            battleTime: function () {
                return this.battle && this.battle.dateTime ? this.battle.dateTime : "—";
            },
            progressPercent: function () {
                if (!this.totalRows) return 0;
                return Math.round((this.completed / this.totalRows) * 100);
            }
        },
        mounted: function () {
            if (this.demoMode) {
                this.connected = true;
                this.loadArena(this.demoArena());
                return;
            }

            this.loadSettings();
            this.loadRekisi();
            this.pollArena();
            this.pollTimer = window.setInterval(this.pollArena, 2000);
        },
        beforeDestroy: function () {
            if (this.pollTimer) window.clearInterval(this.pollTimer);
        },
        methods: {
            loadSettings: function () {
                var self = this;
                axios.get("/api/settings")
                    .then(function (response) {
                        Object.keys(self.settings).forEach(function (key) {
                            if (typeof response.data[key] === "boolean") {
                                self.settings[key] = response.data[key];
                            }
                        });
                    })
                    .catch(function (error) {
                        console.error("Settings could not be loaded:", error);
                    });
            },
            saveSettings: function () {
                var self = this;
                if (!this.settings.retainLastBattle && !this.inBattle && this.isBattle) {
                    this.clearBattleDisplay();
                }
                axios.put("/api/settings", this.settings)
                    .catch(function (error) {
                        self.errorMessage = "表示設定を保存できませんでした。";
                        console.error("Settings could not be saved:", error);
                    });
            },
            loadRekisi: function () {
                var self = this;
                axios.get("/api/rekisi")
                    .then(function (response) {
                        if (response.data && Number.isFinite(Number(response.data.battles))) {
                            self.rekisi = Number(response.data.battles);
                        }
                    })
                    .catch(function (error) {
                        console.error("Battle threshold could not be loaded:", error);
                    });
            },
            pollArena: function () {
                var self = this;
                if (this.pollingNow) return;
                this.pollingNow = true;

                axios.get("/api/arena")
                    .then(function (response) {
                        var arena = response.data;
                        self.connected = true;
                        self.errorMessage = "";
                        self.lastUpdated = new Date().toLocaleTimeString("ja-JP");

                        if (!arena || arena.matchGroup === "notInBattle" || !arena.vehicles) {
                            self.inBattle = false;
                            self.battleKey = "";
                            self.loading = false;
                            if (!self.settings.retainLastBattle) {
                                self.clearBattleDisplay();
                            }
                            return;
                        }

                        self.inBattle = true;
                        self.battle = arena;
                        var key = arena.dateTime || JSON.stringify(arena.vehicles);
                        if (key !== self.battleKey) {
                            self.battleKey = key;
                            self.loadArena(arena);
                        }
                    })
                    .catch(function (error) {
                        self.connected = false;
                        self.errorMessage = "試合情報APIに接続できません。サーバーとリプレイ保存先を確認してください。";
                        console.error("Arena polling failed:", error);
                    })
                    .finally(function () {
                        self.pollingNow = false;
                    });
            },
            clearBattleDisplay: function () {
                this.isBattle = false;
                this.battle = null;
                this.battleKey = "";
                this.allies = [];
                this.enemies = [];
                this.completed = 0;
                this.totalRows = 0;
                this.loadErrors = 0;
                this.loading = false;
            },
            loadArena: function (arena) {
                var self = this;
                this.battle = arena;
                this.isBattle = true;
                this.inBattle = true;
                this.loading = true;
                this.completed = 0;
                this.loadErrors = 0;

                var vehicles = Array.isArray(arena.vehicles) ? arena.vehicles : Object.values(arena.vehicles || {});
                var rows = vehicles.filter(function (vehicle) {
                    return vehicle && Number(vehicle.id) > 0;
                }).map(function (vehicle) {
                    return {
                        vehicle: vehicle,
                        ship: null,
                        player: null,
                        shipStats: null,
                        error: "",
                        loaded: false
                    };
                });

                this.totalRows = rows.length;
                this.allies = rows.filter(function (row) {
                    return row.vehicle.relation === 0 || row.vehicle.relation === 1;
                });
                this.enemies = rows.filter(function (row) {
                    return row.vehicle.relation !== 0 && row.vehicle.relation !== 1;
                });

                if (this.demoMode) {
                    this.fillDemoRows(rows);
                    return;
                }

                if (rows.length === 0) {
                    this.loading = false;
                    return;
                }

                Promise.all(rows.map(function (row) {
                    return self.loadVehicle(row);
                })).then(function () {
                    self.sortTeam(self.allies);
                    self.sortTeam(self.enemies);
                }).finally(function () {
                    self.loading = false;
                });
            },
            loadVehicle: function (row) {
                var self = this;
                var shipRequest = axios.get("/api/shipWiki", {
                    params: { shipid: row.vehicle.shipId }
                }).then(function (response) {
                    row.ship = response.data;
                }).catch(function (error) {
                    self.recordRowError(row, error);
                });

                var playerRequest = axios.get("/api/player", {
                    params: { name: row.vehicle.name }
                }).then(function (response) {
                    row.player = response.data;
                    if (row.player && row.player.id != null) {
                        return axios.get("/api/ships", {
                            params: {
                                playerid: row.player.id,
                                shipid: row.vehicle.shipId
                            }
                        }).then(function (shipResponse) {
                            row.shipStats = shipResponse.data;
                        }).catch(function (error) {
                            self.recordRowError(row, error);
                        });
                    }
                }).catch(function (error) {
                    self.recordRowError(row, error);
                });

                return Promise.all([shipRequest, playerRequest]).then(function () {
                    row.loaded = true;
                    self.completed++;
                });
            },
            recordRowError: function (row, error) {
                row.error = error && error.response && error.response.data && error.response.data.message
                    ? error.response.data.message
                    : (error && error.message ? error.message : "情報を取得できませんでした");
                this.loadErrors++;
            },
            fillDemoRows: function (rows) {
                var fixtures = [
                    {
                        ship: { name: "Yamato", tier: 10, nation: "japan", type: "Battleship" },
                        player: { name: "Captain_A", clantag: "NORTH", totalwr: 56.4, battles: 8421, avgdmg: 68211, avgkill: 1.12, killdeath: 1.86, solowr: 54.2, soloratio: 38, div3wr: 60.1 },
                        shipStats: { wr: 58.2, battles: 224, avgdmg: 92111, avgkill: 1.43, survive: 42.8, killdeath: 2.5, gunaim: 34.2, torpaim: null, avgdown: 4.1 }
                    },
                    {
                        ship: { name: "Des Moines", tier: 10, nation: "usa", type: "Cruiser" },
                        player: { name: "Sea_Wolf", clantag: "NORTH", totalwr: 52.1, battles: 6138, avgdmg: 49720, avgkill: 0.78, killdeath: 1.29, solowr: 50.8, soloratio: 67, div3wr: 55.8 },
                        shipStats: { wr: 61.5, battles: 96, avgdmg: 74410, avgkill: 1.04, survive: 39.5, killdeath: 1.72, gunaim: 43.1, torpaim: null, avgdown: 2.3 }
                    },
                    {
                        ship: { name: "Shimakaze", tier: 10, nation: "japan", type: "Destroyer" },
                        player: { name: "Harbor_Zero", clantag: "BLUE", totalwr: 48.7, battles: 12933, avgdmg: 38102, avgkill: 0.59, killdeath: 0.94, solowr: 47.8, soloratio: 81, div3wr: 52.4 },
                        shipStats: { wr: 46.9, battles: 512, avgdmg: 51680, avgkill: 0.82, survive: 18.4, killdeath: 1.01, gunaim: 31.7, torpaim: 8.2, avgdown: 0.4 }
                    },
                    {
                        ship: { name: "Midway", tier: 10, nation: "usa", type: "AirCarrier" },
                        player: { name: "Aqua_Line", clantag: null, totalwr: 63.8, battles: 2750, avgdmg: 85114, avgkill: 1.38, killdeath: 2.16, solowr: 61.1, soloratio: 24, div3wr: 68.2 },
                        shipStats: { wr: 66.7, battles: 81, avgdmg: 117200, avgkill: 1.74, survive: 53.1, killdeath: 3.2, gunaim: null, torpaim: null, avgdown: 8.8 }
                    }
                ];

                rows.forEach(function (row, index) {
                    var fixture = fixtures[index % fixtures.length];
                    row.ship = fixture.ship;
                    row.player = fixture.player;
                    row.shipStats = fixture.shipStats;
                    row.loaded = true;
                });
                this.completed = rows.length;
                this.loading = false;
                this.sortTeam(this.allies);
                this.sortTeam(this.enemies);
            },
            demoArena: function () {
                return {
                    matchGroup: "pvp",
                    dateTime: "DEMO",
                    mapDisplayName: "Fault Line",
                    gameLogic: "Domination",
                    name: "12 vs 12",
                    playersPerTeam: 12,
                    vehicles: [
                        { id: 1, shipId: 1, name: "Captain_A", relation: 0 },
                        { id: 2, shipId: 2, name: "Sea_Wolf", relation: 0 },
                        { id: 3, shipId: 3, name: "Harbor_Zero", relation: 1 },
                        { id: 4, shipId: 4, name: "Aqua_Line", relation: 2 }
                    ]
                };
            },
            sortTeam: function (team) {
                var rank = { AirCarrier: 10, Battleship: 8, Cruiser: 6, Destroyer: 4, Submarine: 2 };
                team.sort(function (a, b) {
                    var aType = a.ship ? rank[a.ship.type] || 0 : 0;
                    var bType = b.ship ? rank[b.ship.type] || 0 : 0;
                    if (aType !== bType) return bType - aType;
                    var aTier = a.ship ? Number(a.ship.tier) : 0;
                    var bTier = b.ship ? Number(b.ship.tier) : 0;
                    if (aTier !== bTier) return bTier - aTier;
                    return String(a.vehicle.name).localeCompare(String(b.vehicle.name));
                });
            },
            loadedCount: function (team) {
                return team.filter(function (row) { return row.loaded; }).length;
            },
            averageWinRate: function (team) {
                var values = team.map(function (row) {
                    return row.player && row.player.hidden !== "yes" ? Number(row.player.totalwr) : NaN;
                }).filter(function (value) { return Number.isFinite(value); });
                if (!values.length) return "—";
                return (values.reduce(function (sum, value) { return sum + value; }, 0) / values.length).toFixed(1) + "%";
            },
            playerWinRate: function (row) {
                if (!row.player) return row.loaded ? "—" : "…";
                if (row.player.hidden === "yes") return "非公開";
                return this.formatValue(row.player.totalwr, 2);
            },
            cellValue: function (row, key) {
                var ship = row.shipStats || {};
                var player = row.player || {};
                var values = {
                    shipWr: ship.wr,
                    shipBattles: ship.battles,
                    shipDmg: ship.avgdmg,
                    shipKill: ship.avgkill,
                    shipSurvive: ship.survive,
                    shipKd: ship.killdeath,
                    shipGun: ship.gunaim,
                    shipTorp: ship.torpaim,
                    shipAa: ship.avgdown,
                    ttlBattles: player.battles,
                    ttlDmg: player.avgdmg,
                    ttlKill: player.avgkill,
                    ttlKd: player.killdeath,
                    soloWr: player.solowr,
                    soloRatio: player.soloratio,
                    divWr: player.div3wr
                };
                return this.formatValue(values[key], this.metricDigits(key));
            },
            metricDigits: function (key) {
                if (key === "shipKill" || key === "shipKd" || key === "ttlKill" || key === "ttlKd" || key === "shipAa") return 2;
                if (key === "shipWr" || key === "shipSurvive" || key === "shipGun" || key === "shipTorp" ||
                    key === "soloWr" || key === "soloRatio" || key === "divWr") return 1;
                return 0;
            },
            formatValue: function (value, digits) {
                if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
                return Number(value).toFixed(digits || 0);
            },
            metricClass: function (row, key) {
                var value;
                if (key === "shipWr") value = row.shipStats && row.shipStats.wr;
                if (key === "soloWr") value = row.player && row.player.solowr;
                if (key === "divWr") value = row.player && row.player.div3wr;
                if (value !== undefined) return this.winClass(value);

                if (key === "shipSurvive" && row.shipStats &&
                    row.shipStats.battles >= 16 && row.shipStats.survive <= 12.5) return "warning-metric highlight";
                if (key === "shipGun" && row.shipStats && this.isAimHigh(row.shipStats.gunaim, row.ship)) return "highlight";
                if (key === "soloRatio" && row.player &&
                    (row.player.soloratio === 100 || row.player.soloratio <= 30)) return "highlight";
                if (key === "ttlBattles" && row.player && this.rekisi > 0 && row.player.battles >= this.rekisi) return "highlight";
                return "";
            },
            winClass: function (value) {
                if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
                value = Number(value);
                if (value < 47) return "win-1";
                if (value < 49) return "win-2";
                if (value < 52) return "win-3";
                if (value < 57) return "win-4";
                if (value < 65) return "win-5";
                if (value <= 100) return "win-6";
                return "";
            },
            isAimHigh: function (aim, ship) {
                if (!ship || aim == null) return false;
                if (ship.type === "Battleship") return aim >= 32.5;
                if (ship.type === "Cruiser") return aim >= 40;
                if (ship.type === "Destroyer") return aim >= 51;
                return false;
            },
            typeLabel: function (type) {
                var labels = {
                    Battleship: "戦",
                    Cruiser: "巡",
                    Destroyer: "駆",
                    AirCarrier: "空",
                    Submarine: "潜"
                };
                return labels[type] || "·";
            },
            nationLabel: function (nation) {
                var labels = {
                    japan: "日",
                    usa: "米",
                    ussr: "ソ",
                    germany: "独",
                    uk: "英",
                    france: "仏",
                    europe: "欧",
                    pan_asia: "亜",
                    italy: "伊",
                    pan_america: "汎",
                    commonwealth: "共"
                };
                return labels[nation] || "·";
            }
        }
    });
})();
