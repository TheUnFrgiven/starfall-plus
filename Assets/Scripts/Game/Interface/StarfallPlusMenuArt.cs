using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private int homeChoice, moreChoice;

    private void NavigateHub(HubPage page)
    {
        // Practice pages wait until the child's teacher work is done; its questions are asked in Play.
        if (HasAssignedWork && IsPracticePage(page)) page = HubPage.Home;
        hubPage = page; menuNavPending = false;
        if (page == HubPage.Home) homeChoice = 0;
        menuClearFocus = true;
    }

    private HubPage MenuParent => hubPage == HubPage.Progress || hubPage == HubPage.Achievements || hubPage == HubPage.Armory ? HubPage.More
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
            else NavigateHub(MenuParent);
        }
    }

    // Teacher work replaces Learn maths with one Play button until the queue is empty.
    // Nothing on screen tells the child that the questions were set by an adult.
    private static readonly string[] WorkHome = { "Play", "Collection", "Settings" }, UsualHome = InfiniteEnabled
        ? new[] { "Learn maths", "Infinite", "Collection", "Settings" } : new[] { "Learn maths", "Collection", "Settings" };
    private string[] HomeItems => HasAssignedWork ? WorkHome : UsualHome;

    private void OpenHomeItem(string item)
    {
        menuNavPending = false;
        if (item == "Play") StartAssignedPlay();
        else if (item == "Infinite") PlayExpedition(InfiniteExpedition);
        else NavigateHub(item == "Learn maths" ? HubPage.Galaxy : item == "Collection" ? HubPage.More : HubPage.Settings);
    }

    private void DrawRelayHome()
    {
        DrawStarfallWordmark(new Vector2(530, 131));
        UiText("A maths space adventure", new Rect(350, 176, 580, 44), 24, false, UiMuted, TextAnchor.MiddleCenter);
        DrawHomeArtwork();
        DrawMenuPilot(new Vector2(446, 413), -8, 2.6f);
        UiText(learningProfile.CadetName, new Rect(316, 562, 260, 40), 26, true, UiInk, TextAnchor.MiddleCenter);
        UiText("Level " + astronautLevel, new Rect(316, 606, 260, 30), 20, false, UiMuted, TextAnchor.MiddleCenter);
        string[] items = HomeItems;
        homeChoice = Mathf.Min(homeChoice, items.Length - 1);
        for (int i = 0; i < items.Length; i++)
        {
            Rect box = i == 0 ? new Rect(650, 295, 330, 82) : new Rect(650, 324 + i * 80, 330, 64);
            if (MenuButton(items[i], box, Cyan, true, i == 0 || menuNavPending && homeChoice == i)) OpenHomeItem(items[i]);
        }
        if (menuNavPending && homeChoice == 0) Fill(634, 327, 5, 18, UiBlue);
    }

    private void DrawMoreMenu()
    {
        HubHeading("Collection", "");
        string[] labels = { "Unlockables", "Statistics", "Tools" };
        HubPage[] pages = { HubPage.Achievements, HubPage.Progress, HubPage.Armory };
        for (int i = 0; i < labels.Length; i++)
        {
            Rect row = new Rect(454, 274 + i * 118, 626, 82);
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
