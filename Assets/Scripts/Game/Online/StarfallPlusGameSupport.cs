using System;
using UnityEngine;

// When the server needs a newer game, an older build keeps playing offline: sign-in, uploads and the
// teacher queue pause, answers wait on the device until the game is updated, and the Account page
// asks for an update. Anything unexpected from the server leaves the game online as before.
public sealed partial class StarfallPlusGame
{
    private const string GameSupportPath = "/rest/v1/rpc/game_support";
    private const string UpdateNote = "A new version of Starfall+ is ready. Update the game to keep saving your progress online.";
    private bool gameOutdated;

    private string AccountNoteText => gameOutdated ? UpdateNote : accountNote;

    private void CheckGameSupport()
    {
        if (!OnlineConfigured) return;
        StartCoroutine(OnlineRequest(GameSupportPath, "{}", text =>
        {
            StarfallGameSupport support = null;
            try { support = JsonUtility.FromJson<StarfallGameSupport>(text); } catch (ArgumentException) { }
            gameOutdated = support != null && StarfallGameVersion.IsOlder(Application.version, support.min_version);
        }, authenticated: false, failed: _ => { }));
    }

    // While outdated, only this check and keeping or ending a session may reach the server.
    private bool OnlineBlocked(string path) => gameOutdated && path != GameSupportPath && path != "/auth/v1/logout" &&
        !path.StartsWith("/auth/v1/settings", StringComparison.Ordinal) &&
        !path.StartsWith("/auth/v1/token?grant_type=refresh_token", StringComparison.Ordinal);
}
