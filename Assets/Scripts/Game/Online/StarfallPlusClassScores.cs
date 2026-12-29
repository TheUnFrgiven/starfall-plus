using System;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private void DrawCloudComparison()
    {
        if (studentAccount)
        {
            if (!SignedIn || string.IsNullOrEmpty(accountLearner))
            {
                UiText("Sign in with your student account to see your class scores.", new Rect(334, 330, 866, 60), 22, false, UiMuted);
                return;
            }
            if (MenuButton(boardLoading ? "Loading scores..." : "Show scores", new Rect(334, 330, 866, 58), Cyan, !boardLoading, false, true))
            {
                boardLoading = true;
                boardMessage = "";
                classBoard = null;
                string learner = accountLearner;
                StartCoroutine(OnlineRequest("/rest/v1/rpc/student_class_board", "{\"learner\":" + JsonValue(learner) + "}", text =>
                {
                    boardLoading = false;
                    try { classBoard = JsonUtility.FromJson<StarfallBoard>(text); }
                    catch (ArgumentException) { boardMessage = "Scores could not be read. Please try again."; }
                    if (classBoard == null) boardMessage = "Scores could not be read. Please try again.";
                }, failed: status =>
                {
                    boardLoading = false;
                    boardMessage = status == 404
                        ? "Scoreboard service is not available yet. The game database needs its update."
                        : status == 401 ? "Please sign in again to see class scores."
                        : "Could not load scores. Check your connection and try again.";
                }));
            }
            if (boardLoading) UiText("Loading scores...", new Rect(334, 408, 866, 34), 20, false, UiMuted);
            else if (!string.IsNullOrEmpty(boardMessage)) UiText(boardMessage, new Rect(334, 408, 866, 68), 20, false, UiMuted);
            if (classBoard != null && classBoard.rows != null)
            {
                for (int i = 0; i < Mathf.Min(8, classBoard.rows.Length); i++)
                {
                    StarfallBoardRow row = classBoard.rows[i];
                    UiText((i + 1) + ".  " + row.nickname + "     " + row.points + " points", new Rect(334, 408 + i * 42, 866, 38), 20, true, UiBlue);
                }
                if (classBoard.rows.Length == 0) UiText("No class scores yet.", new Rect(334, 408, 866, 50), 22, false, UiMuted);
            }
            return;
        }
        if (!SignedIn) { UiText("A parent connects your account and approves your group. Scores use private nicknames.", new Rect(334, 330, 866, 110), 25, false, UiMuted); if (MenuButton("Parent account", new Rect(334, 478, 866, 68), Cyan)) NavigateHub(HubPage.Account); return; }
        classCode = AccountField("Group code (approved by your parent)", classCode, new Rect(334, 380, 566, 88));
        if (MenuButton("Show group", new Rect(928, 416, 272, 50), Cyan))
            StartCoroutine(OnlineRequest("/rest/v1/rpc/class_board", "{\"room\":" + JsonValue(classCode.Trim()) + ",\"topic\":0,\"difficulty\":0}", text => classBoard = JsonUtility.FromJson<StarfallBoard>(text)));
        if (classBoard != null && classBoard.rows != null)
        {
            UiText("All subjects · Hard 3 · Medium 2 · Easy 1", new Rect(334, 485, 866, 34), 18, false, UiMuted);
            for (int i = 0; i < Mathf.Min(3, classBoard.rows.Length); i++)
            {
                StarfallBoardRow row = classBoard.rows[i];
                UiText((i + 1) + ". " + row.nickname + "     Easy " + row.easy_questions + "  ·  Medium " + row.medium_questions + "  ·  Hard " + row.hard_questions + "     Total " + row.points,
                    new Rect(334, 526 + i * 42, 866, 38), 19, true, UiBlue);
            }
            if (classBoard.rows.Length == 0) UiText("No opted-in group mates yet.", new Rect(334, 526, 866, 50), 22, false, UiMuted);
        }
        if (MenuButton("Parent & teacher dashboard", new Rect(334, 682, 866, 58), Cyan, OnlineConfigured && !string.IsNullOrEmpty(online.dashboard), true)) Application.OpenURL(online.dashboard);
        UiText("This week · Private nicknames", new Rect(334, 751, 866, 30), 18, false, UiMuted);

    }
}
