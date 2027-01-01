using System;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private StarfallGroupScores[] scoreGroups;
    private int scoreGroup, scorePage, scoreRequest;
    private string scoreMessage = "";
    private bool loadingScores;
    private const int ScorePageSize = 5;

    private void ResetLeaderboard()
    {
        scoreRequest++;
        loadingScores = false;
        scoreGroup = scorePage = 0;
        scoreGroups = null;
        scoreMessage = "";
    }

    private void LoadLeaderboard()
    {
        ResetLeaderboard();
        int request = scoreRequest;
        string learner = accountLearner;
        loadingScores = true;
        scoreMessage = "Loading scores…";
        void Fail()
        {
            if (request != scoreRequest || learner != accountLearner) return;
            loadingScores = false;
            scoreMessage = "Scores are unavailable. Check your connection and try again.";
        }
        StartCoroutine(OnlineRequest("/rest/v1/rpc/student_class_board", Body("learner", learner), text =>
        {
            if (request != scoreRequest || learner != accountLearner) return;
            StarfallBoard board;
            try { board = JsonUtility.FromJson<StarfallBoard>(text); }
            catch (ArgumentException) { Fail(); return; }
            if (board?.rows == null) { Fail(); return; }
            loadingScores = false;
            scoreGroups = board.groups ?? new[] { new StarfallGroupScores { name = "My group", rows = board.rows } };
            scoreMessage = scoreGroups.Length == 0 ? "Your teacher or parent can add you to a group." : "";
        }, failed: _ => Fail()));
    }

    private void DrawCloudComparison()
    {
        if (!SignedIn || gameOutdated || string.IsNullOrEmpty(accountLearner))
        {
            UiText(gameOutdated ? "Update the game to see scores." : "Sign in with your student account to see this week’s group scores.",
                new Rect(334, 350, 866, 90), 24, false, UiInk);
            if (MenuButton("Account", new Rect(334, 476, 414, 62), Cyan)) NavigateHub(HubPage.Account);
            return;
        }
        if (scoreGroups == null && !loadingScores && scoreMessage.Length == 0) LoadLeaderboard();
        var group = scoreGroups?.Length > 0 ? scoreGroups[scoreGroup] : null;
        if (scoreGroups?.Length > 1)
        {
            if (MenuButton(group.name + "  >", new Rect(334, 320, 584, 54), Cyan))
            {
                scoreGroup = (scoreGroup + 1) % scoreGroups.Length;
                scorePage = 0;
                group = scoreGroups[scoreGroup];
            }
        }
        else UiText(group?.name ?? "This week", new Rect(334, 320, 584, 54), 25, true);
        if (MenuButton("Refresh", new Rect(938, 320, 262, 54), Cyan, !loadingScores)) { LoadLeaderboard(); return; }
        var rows = group?.rows;
        if (rows == null || rows.Length == 0)
        {
            UiText(rows == null ? scoreMessage : "No scores shared yet. A parent or teacher can turn on sharing.",
                new Rect(334, 398, 866, 100), 23, false, UiMuted);
            return;
        }
        int start = scorePage * ScorePageSize;
        for (int i = start; i < Math.Min(rows.Length, start + ScorePageSize); i++)
        {
            int rank = i;
            while (rank > 0 && rows[rank - 1].points == rows[i].points) rank--;
            float y = 386 + (i - start) * 50;
            UiText((rank + 1).ToString(), new Rect(344, y, 65, 45), 22, true, UiBlue);
            UiText(rows[i].nickname, new Rect(418, y, 540, 45), 22, true);
            UiText(rows[i].points + " pts", new Rect(970, y, 210, 45), 22, true, UiInk, TextAnchor.MiddleRight);
        }
        if (rows.Length > ScorePageSize)
        {
            if (MenuButton("Previous", new Rect(334, 646, 230, 48), Cyan, scorePage > 0)) scorePage--;
            if (MenuButton("Next", new Rect(970, 646, 230, 48), Cyan, start + ScorePageSize < rows.Length)) scorePage++;
        }
        UiText("This week · Correct first tries without help · Up to 20 different questions a day",
            new Rect(334, 704, 866, 58), 19, false, UiMuted);
    }
}
