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
// The sign-in a player asked this device to remember. The password is never part of it.
[Serializable]
public sealed class StarfallRememberedSession
{
    public string server = "", learner = "", username = "", refresh = "";
    public bool student;

    public bool IsFor(string url) => !string.IsNullOrEmpty(url) && server == url && !string.IsNullOrEmpty(learner) && !string.IsNullOrEmpty(refresh);

    // Server answers that end a session. Anything else, such as 0 for no connection, is tried again.
    public static bool Ended(long status) => status == 400 || status == 401 || status == 403;
}
[Serializable] public sealed class StarfallBoardRow { public string nickname; public int points, questions; }
[Serializable] public sealed class StarfallGroupScores { public string name; public StarfallBoardRow[] rows; }
[Serializable] public sealed class StarfallBoard { public StarfallBoardRow[] rows; public StarfallGroupScores[] groups; public string message; }
[Serializable] public sealed class StarfallGameSnapshot { public int Night, Level, Kills, Upgrades, Health, Shield, Metal, Crystals; }
[Serializable] public sealed class StarfallChallenge { public string id, prompt; }
[Serializable] public sealed class StarfallGrade { public bool correct; public int answer, points; }
