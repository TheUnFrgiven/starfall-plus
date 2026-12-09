using System;

// Replies from the account service and the database. Field names match the server's JSON.

[Serializable] public sealed class StarfallOnlineConfig { public string url = "", publishableKey = "", redirect = "starfallplus://auth", dashboard = ""; public bool emailReady; }
[Serializable] public sealed class StarfallProviders { public bool google; }
[Serializable] public sealed class StarfallAuthSettings { public StarfallProviders external; }
[Serializable] public sealed class StarfallAuthUser { public string email; }
[Serializable] public sealed class StarfallSession { public string access_token, refresh_token; public int expires_in; public StarfallAuthUser user; }
[Serializable] public sealed class StarfallAccountReply { public StarfallSession session; public string message, error; }
[Serializable] public sealed class StarfallLearner { public string id, nickname; public bool comparisons; }
[Serializable] public sealed class StarfallAccountState { public string username; public bool student; public StarfallLearner[] learners; }
[Serializable] public sealed class StarfallBoardRow { public string nickname; public int points, questions; }
[Serializable] public sealed class StarfallBoard { public StarfallBoardRow[] rows; public string message; }
[Serializable] public sealed class StarfallGameSnapshot { public int Night, Level, Kills, Upgrades, Health, Shield, Metal, Crystals; }
[Serializable] public sealed class StarfallChallenge { public string id, prompt; }
[Serializable] public sealed class StarfallGrade { public bool correct; public int answer, points; }
