using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int homeChoice;
    private string draftNickname = "";
    private bool focusName;
    private bool CanContinueMission => IsLessonExpedition && phase != Phase.Victory && phase != Phase.Defeat;

    private void NavigateHub(HubPage page)
    {
        // Practice pages wait until the child's teacher work is done; its questions are asked in Play.
        if (HasAssignedWork && IsPracticePage(page)) page = HubPage.Home;
        if (hubPage == HubPage.Settings && page != hubPage) SaveMenuPreferences();
        if (menuNameEditing) CancelNameEdit();
        if (page == HubPage.Account && hubPage != page && !HoldsAccount) SelectLogin(false);
        if (page == HubPage.Galaxy && hubPage == HubPage.Home) selectedLesson = learningProfile.SuggestedLesson();
        confirmNewMission = false;
        hubPage = page; menuNavPending = false;
        if (page == HubPage.Home) { homeChoice = 0; RequestQueueUpdate(); }
        menuClearFocus = true;
    }

    private HubPage MenuParent => hubPage == HubPage.Difficulty ? HubPage.Lesson
        : hubPage == HubPage.Lesson || hubPage == HubPage.Results || hubPage == HubPage.ClassActivities ? HubPage.Galaxy : HubPage.Home;

    private void DrawRelayMenuShell()
    {
        Fill(0, 0, 1280, 800, Hex("f2f6fa"));
        if (hubPage == HubPage.Home) return;
        if (MenuLink("<  Back", new Rect(207, 35, 180, 58)))
        {
            if (hubPage == HubPage.Account && HandleAccountBack()) return;
            if (hubPage == HubPage.Account && returnToClassActivities)
            {
                returnToClassActivities = false;
                OpenClassActivities();
            }
            else if (hubPage == HubPage.ClassActivities && currentActivity != null) OpenClassActivities();
            else { nicknamePrompt = false; NavigateHub(MenuParent); }
        }
    }

    private static readonly string[] WorkHome = { "Play", "Unlockables", "Stats", "Settings" };
    private static readonly string[] ResumeWork = { "Continue", "Unlockables", "Stats", "Settings" };
    private static readonly string[] UsualHome = { "Play new", "Unlockables", "Stats", "Settings" };
    private static readonly string[] ResumeHome = { "Continue", "Play new", "Unlockables", "Stats", "Settings" };
    private string[] HomeItems => HasAssignedWork ? CanContinueMission ? ResumeWork : WorkHome : CanContinueMission ? ResumeHome : UsualHome;

    private void OpenHomeItem(string item)
    {
        menuNavPending = false;
        if (item == "Play") StartAssignedPlay();
        else if (item == "Continue") ContinueAdventure();
        else NavigateHub(item == "Play new" ? HubPage.Galaxy : item == "Unlockables" ? HubPage.Achievements :
            item == "Stats" ? HubPage.Progress : HubPage.Settings);
    }

    private void CancelNameEdit()
    {
        menuNameEditing = focusName = false;
        menuClearFocus = true;
    }

    private void ConfirmNameEdit()
    {
        if (string.IsNullOrWhiteSpace(draftNickname)) return;
        learningProfile.CadetName = draftNickname.Trim();
        learningProfile.LocalNickname = studentAccount;
        CancelNameEdit();
        SaveNickname();
    }

    private void DrawHomeName()
    {
        if (!menuNameEditing)
        {
            UiText(learningProfile.CadetName, new Rect(268, 558, 356, 44), 25, true, UiInk, TextAnchor.MiddleCenter);
            if (MenuLink("Change name", new Rect(319, 608, 254, 54), false, TextAnchor.MiddleCenter))
            { draftNickname = learningProfile.CadetName; menuNameEditing = focusName = true; }
            return;
        }
        Rect box = new Rect(274, 564, 344, 54);
        UiRound(box, Color.white);
        GUIStyle style = UiStyle(24, UiInk);
        style.padding = new RectOffset(12, 12, 0, 0); style.wordWrap = false;
        var old = GUI.skin.settings.cursorColor; GUI.skin.settings.cursorColor = UiBlue;
        GUI.SetNextControlName("CadetName");
        draftNickname = GUI.TextField(box, draftNickname, 20, style);
        GUI.skin.settings.cursorColor = old;
        if (focusName) { GUI.FocusControl("CadetName"); focusName = false; }
        if (MenuButton("Cancel", new Rect(274, 628, 164, 54), Cyan)) CancelNameEdit();
        if (MenuButton("Save", new Rect(454, 628, 164, 54), Gold, !string.IsNullOrWhiteSpace(draftNickname), true)) ConfirmNameEdit();
        UiText(studentAccount ? "Game nickname only" : "Use a nickname, not your full name.", new Rect(232, 689, 424, 36), 19, false, UiMuted, TextAnchor.MiddleCenter);
    }

    private void DrawRelayHome()
    {
        DrawStarfallWordmark(new Vector2(530, 131));
        UiText("A maths space adventure", new Rect(350, 176, 580, 44), 24, false, UiMuted, TextAnchor.MiddleCenter);
        DrawHomeArtwork();
        DrawMenuPilot(new Vector2(446, 413), -8, 2.6f);
        DrawHomeName();
        bool enabled = GUI.enabled;
        GUI.enabled &= !menuNameEditing;
        if (MenuButton(HoldsAccount ? "Account" : "Log in", new Rect(40, 702, 184, 62), Cyan)) NavigateHub(HubPage.Account);
        string[] items = HomeItems;
        homeChoice = Mathf.Min(homeChoice, items.Length - 1);
        for (int i = 0; i < items.Length; i++)
        {
            float top = items.Length == 5 ? 254 : 292;
            Rect box = new Rect(656, top + i * 81 + (i == 0 ? 0 : 13), 350, i == 0 ? 78 : 65);
            if (MenuButton(items[i], box, i == 0 ? Gold : Cyan, true, menuNavPending ? homeChoice == i : i == 0)) OpenHomeItem(items[i]);
        }
        GUI.enabled = enabled;
    }

    private string OverviewUrl()
    {
        if (online != null && System.Uri.TryCreate(online.dashboard, System.UriKind.Absolute, out var url) &&
            (url.Scheme == "https" || url.IsLoopback && url.Scheme == "http") && url.UserInfo.Length == 0)
            return url.GetLeftPart(System.UriPartial.Path).TrimEnd('/') + "/#/home";
        return "https://starfall-plus.vercel.app/#/home";
    }

    private void DrawHomeArtwork()
    {
        // Keep the illustration confined to one side; the actions retain clear space.
        DrawPixelEllipse(new Vector2(437, 434), 147, 124, Hex("e1edf6"));
        DrawPixelEllipse(new Vector2(434, 423), 138, 115, Hex("e9f2f9"));
        DrawElementSprite(1, new Vector2(330, 291), 48, -14);
        DrawElementSprite(2, new Vector2(558, 341), 43, 12);
        DrawElementSprite(3, new Vector2(335, 532), 33, -8);
        PixelSpark(new Vector2(307, 381), 9, Hex("95bbd8"));
        PixelSpark(new Vector2(538, 493), 7, Hex("b4cddd"));
        PixelSpark(new Vector2(521, 285), 7, Hex("b4cddd"));
    }
}
