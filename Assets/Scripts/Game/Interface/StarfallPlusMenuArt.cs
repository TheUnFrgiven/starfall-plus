using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int homeChoice, moreChoice;

    private void NavigateHub(HubPage page)
    {
        hubPage = page; menuNavPending = false;
        if (page == HubPage.Home) homeChoice = 0;
        menuClearFocus = true;
    }

    private HubPage MenuParent => hubPage == HubPage.Progress ? HubPage.Home
        : hubPage == HubPage.Achievements || hubPage == HubPage.Armory ? HubPage.More
        : hubPage == HubPage.Difficulty ? HubPage.Lesson : hubPage == HubPage.Account ? HubPage.Settings
        : hubPage == HubPage.Lesson || hubPage == HubPage.Results || hubPage == HubPage.ClassActivities ? HubPage.Galaxy : HubPage.Home;

    private void DrawRelayMenuShell()
    {
        Fill(0, 0, 1280, 800, Hex("f2f6fa"));
        if (hubPage == HubPage.Home || hubPage == HubPage.Account && !learningProfile.WelcomeComplete) return;
        if (MenuLink("<  Back", new Rect(207, 35, 180, 58)))
        {
            if (hubPage == HubPage.Account && returnToClassActivities)
            {
                returnToClassActivities = false;
                OpenClassActivities();
            }
            else if (hubPage == HubPage.ClassActivities && currentActivity != null) OpenClassActivities();
            else if (hubPage == HubPage.Settings && settingsFromPause) { settingsFromPause = false; ResumeExpedition(); }
            else NavigateHub(MenuParent);
        }
    }

    private static readonly string[] HomeItems = { "New level", "Continue level", "Collection", "Settings", "Scoreboards" };

    private void OpenHomeItem(string item)
    {
        menuNavPending = false;
        if (item == "New level") NavigateHub(HubPage.Galaxy);
        else if (item == "Continue level") { if (IsLessonExpedition || HasAssignedWork) ContinueAdventure(); }
        else if (item == "Scoreboards") OpenScoreboards();
        else if (item == "Collection") NavigateHub(HubPage.More);
        else if (item == "Settings") { settingsFromPause = false; NavigateHub(HubPage.Settings); }
    }

    private void OpenScoreboards()
    {
        NavigateHub(HubPage.Progress);
    }

    private void DrawRelayHome()
    {
        DrawStarfallWordmark(new Vector2(530, 131));
        UiText("A maths space adventure", new Rect(350, 176, 580, 44), 24, false, UiMuted, TextAnchor.MiddleCenter);
        DrawHomeArtwork();
        DrawMenuPilot(new Vector2(446, 413), -8, 2.6f);
        UiText(learningProfile.CadetName, new Rect(316, 562, 260, 40), 26, true, UiInk, TextAnchor.MiddleCenter);
        homeChoice = Mathf.Clamp(homeChoice, 0, HomeItems.Length - 1);
        for (int i = 0; i < HomeItems.Length; i++)
        {
            Rect box = i == 0 ? new Rect(650, 295, 330, 82) : i == 1 ? new Rect(650, 388, 330, 76) : new Rect(650, 480 + (i - 2) * 68, 330, 58);
            bool enabled = i != 1 || IsLessonExpedition || HasAssignedWork;
            if (MenuButton(HomeItems[i], box, Cyan, enabled, i == homeChoice, i == 1 && enabled)) OpenHomeItem(HomeItems[i]);
        }
        if (menuNavPending && homeChoice == 0) Fill(634, 327, 5, 18, UiBlue);
    }

    private void DrawMoreMenu()
    {
        HubHeading("Collection", "");
        string[] labels = { "Unlockables", "Tools" };
        HubPage[] pages = { HubPage.Achievements, HubPage.Armory };
        moreChoice = Mathf.Clamp(moreChoice, 0, labels.Length - 1);
        for (int i = 0; i < labels.Length; i++)
        {
            Rect row = new Rect(454, 330 + i * 118, 626, 82);
            if (MenuButton(labels[i], row, Cyan, true, menuNavPending && moreChoice == i)) NavigateHub(pages[i]);
        }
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
