using System;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private bool guideOpen, guideIsTutorial;
    private string[] guidePages = Array.Empty<string>();
    private int guidePage, guideSalvageBaseline, guideBuildBaseline, guideStartNight;
    private Vector2 guideMoveOrigin;
    private Action guideFinished;

    private static string CollectorHelp => InfiniteEnabled ? " Collector brings in more supplies in Infinite." : "";

    private string NightFireHelp(bool mobile)
    {
        if (!pilotJournal.ManualAim) return "Your Blaster and Towers shoot automatically.";
        return mobile ? "Aim and fire with the right stick. Towers fire on their own."
            : "Aim with the mouse and hold left click to fire. Towers fire on their own.";
    }

    private string NightMovementHelp(bool mobile) => mobile
        ? "Move with the left stick. Tap Boost or Blast."
        : "Move with WASD. Shift to boost. Space to Blast.";

    private string NightControlsHelp => NightMovementHelp(Application.isMobilePlatform) + " " + NightFireHelp(Application.isMobilePlatform);

    private void InitializeGuide()
    {
        learningProfile.GuideStep = Mathf.Clamp(learningProfile.GuideStep, 0, 9);
        guideMoveOrigin = pilotPosition;
        guideSalvageBaseline = pilotJournal.Salvage;
        guideBuildBaseline = InstalledRanks;
        guideStartNight = night;
    }

    private void OpenBot(string[] pages, Action finished = null, bool tutorial = false)
    {
        guidePages = pages; guidePage = 0; guideFinished = finished;
        guideIsTutorial = tutorial; guideOpen = true;
        touchMove = Vector2.zero; touchBoost = touchNova = false; pilotWalking = false;
        collectionDrag = collectionDragged = false;
    }

    private void FinishBot()
    {
        Action callback = guideFinished;
        guideOpen = false; guideFinished = null; guideIsTutorial = false;
        callback?.Invoke();
    }

    private void GuideAdvance(int step)
    {
        learningProfile.GuideStep = step;
        if (step == 1) guideMoveOrigin = pilotPosition;
        if (step == 2) guideSalvageBaseline = pilotJournal.Salvage;
        if (step == 5) guideBuildBaseline = InstalledRanks;
        if (step == 7) guideStartNight = night;
        if (step >= 9) learningProfile.GuideVersion = 1;
        SaveLearningProfile();
    }

    private void TutorialBot(int next, params string[] pages) => OpenBot(pages, () => GuideAdvance(next), true);

    private bool UpdateGuide()
    {
        if (guideOpen)
        {
            if (Input.GetKeyDown(KeyCode.Return)) { if (guidePage + 1 < guidePages.Length) guidePage++; else FinishBot(); }
            // Closing a tutorial explanation keeps its task; skipping the whole tutorial is explicit.
            else if (Input.GetKeyDown(KeyCode.Escape)) FinishBot();
            return true;
        }
        if (learningProfile.GuideVersion >= 1 || studySession || menuOpen || pauseOpen) return false;
        switch (learningProfile.GuideStep)
        {
            case 0:
                TutorialBot(1, "Hi! I'm Bot, your floating guide. Tap me whenever you need help with your ship, tools or maths. You stay in control of the astronaut.",
                    Application.isMobilePlatform ? (pilotJournal.ManualAim
                        ? "Use the left stick to move and the right stick to aim and fire. Shots get a little aim assist near an enemy. Try moving a little now."
                        : "Use the left stick to move. Your Blaster automatically aims at the nearest enemy and fires.")
                        : pilotJournal.ManualAim ? "Use WASD to walk. Aim with your mouse and hold left click to fire. Try moving and aiming now."
                        : "Use WASD to walk. Your Blaster aims and shoots by itself. Try walking a little now."); break;
            case 1:
                if (Vector2.Distance(pilotPosition, guideMoveOrigin) < 90) break;
                if (IsLessonExpedition)
                    TutorialBot(3, "Metal from defeated enemies flies straight to you. Solve questions to create crystals.",
                        "Open Build & upgrade. Start by building a Tower to protect your ship.");
                else
                    TutorialBot(2, "Nice! Metal and crystals are the two resources. Answer questions for crystals; enemy metal caches fly to you.",
                        "Tap Solve for crystals (or press Q), then open Build & upgrade. Every upgrade needs both resources.");
                break;
            case 2:
                if (crystal > 0 || pilotJournal.Salvage > guideSalvageBaseline)
                    TutorialBot(3, "Now open Build & upgrade. Every tool shows its job, level and cost. You decide what to spend your Metal and Crystal on.",
                        "Tower and Blaster shoot meteors. Repair heals the ship during a raid." + CollectorHelp);
                break;
            case 3:
                if (buildPanelOpen) TutorialBot(4, "Compare the cost with your counters. Start with a Tower if you do not have one. You can build more Towers as you earn supplies.",
                    "Choose Solve & build for a new Tower or Solve & upgrade for an improvement. You only spend supplies when you solve the puzzle.");
                break;
            case 4:
                if (phase == Phase.Quiz) TutorialBot(5, "This is an energy puzzle. Read the sign, use the cells or groups, then enter your answer. There is no timer.",
                    "A hint or a worked example can help. Your ship waits safely while you learn. Finish this puzzle to power up the tool.");
                break;
            case 5:
                if (phase == Phase.UpgradeReveal || InstalledRanks > guideBuildBaseline)
                    TutorialBot(6, "Your tool is ready! The Core bar shows how much damage the ship can take.",
                        "Health carries over between raids. The ship recovers up to 10 Health at dawn.");
                break;
            case 6:
                if (raidBriefOpen) TutorialBot(7, "Each night brings more meteors. This guide compares your tools with the next shower. Upgrading before it gets too hard is your choice.",
                    "Preparation has no time limit. Check your resources, improve a tool if you can, then start the night when you are ready.");
                break;
            case 7:
                if (phase == Phase.Night) TutorialBot(8, "Here they come! " + NightControlsHelp,
                    IsLessonExpedition ? "Blast clears nearby meteors when it reaches 100%. It recharges as you fight." : "Blast clears nearby meteors when its energy reaches 100%. Collect energy to recharge it.");
                break;
            case 8:
                if (phase == Phase.Dawn || night > guideStartNight)
                    TutorialBot(9, "You made it! Enemy metal caches are pulled to you, and solved questions make crystals. Your ship recovers up to 10 Health at dawn.",
                        "Use your supplies to build or upgrade before the next night.",
                        "You can practise in Play new, see your progress and earn colors. My tutorial is finished. Tap the floating Bot any time you need me.");
                break;
        }
        return guideOpen;
    }

    private void OpenResourceHelp(Upgrade kind)
    {
        UpgradeCost(kind, out int metal, out int gems);
        OpenBot(new[] { UpgradeName(kind) + " costs " + metal + " Metal and " + gems + " Crystal. You have " + alloy + " Metal and " + crystal + " Crystal.",
            "Solve a question for crystals. Defeated enemies drop metal that is pulled straight to you." + (InfiniteEnabled ? " Collector upgrades increase metal from each cache." : "") });
    }

    private void OpenContextHelp()
    {
        if (guideOpen) return;
        if (menuOpen && phase != Phase.Quiz)
        {
            if (hubPage == HubPage.Account) OpenBot(new[] { "Sign in with the username and password from your teacher or parent. Adults can open the Learning Portal to set up a student login.", "Your parent chooses who can see your progress and whether your nickname appears in private group comparisons. You can also play on this device without an account." });
            else if (hubPage == HubPage.Difficulty) OpenBot(new[] { "Choose Easy or Medium. The examples show the kinds of numbers you will see. You can change your choice any time, and there is no timer." });
            else if (hubPage == HubPage.Galaxy) OpenBot(new[] { "Pick a group and choose any of the 25 topics. Make ten finds a missing part that makes exactly ten. Make zero takes a whole amount away from itself.", "Look at the short example, then choose a difficulty before you start." });
            else if (hubPage == HubPage.Achievements)
                OpenBot(collectionTab == 0 ? new[] { "These goals are progression tracks. Scroll to see them all. When a goal is ready, collect its credits. That same card then shows your next goal.", "For example: survive 1 night, collect the reward, then work toward 5 nights. Your progress and claimed rewards are saved." }
                    : new[] { "Scroll to see all eight colors. Earn color credits from goals and daily practice. Unlock a color once, then wear it whenever you like. Astronaut and tower colors are separate." });
            else if (hubPage == HubPage.Progress) OpenBot(new[] { "Statistics shows your adventure, learning and activity. The tabs let you see what you have achieved and which maths to revisit." });
            else if (hubPage == HubPage.Settings) OpenBot(new[] { "Choose sound, answer style and calmer motion here. Calmer motion also keeps me still so I am easier to tap." });
            else OpenBot(new[] { (CanContinueMission ? "Continue takes you back to your ship. " : HasAssignedWork ? "Play starts your next mission. " : "Play new lets you choose a maths mission or practise. ") + (InfiniteEnabled ? "Infinite is for longer adventures. " : "") + "Pick colors in Unlockables, or see your progress in Stats. Change your name under the astronaut.", "I am Bot. I float nearby on every screen. Tap me when you need an explanation; I pause when you point at me." });
            return;
        }
        if (phase == Phase.Quiz)
        {
            OpenBot(new[] { StarfallCurriculum.Teachings[question.Lesson],
                "Use the answer pad or choices. For help with this exact puzzle, choose Show a hint or Let's do it together. There is no timer, and the ship is paused." }); return;
        }
        if (buildPanelOpen) { OpenResourceHelp(selectedUpgrade); return; }
        if (phase == Phase.UpgradeReveal) { OpenBot(new[] { UpgradeName(selectedUpgrade) + " has been upgraded. The new power is shown here. Choose Back to my spaceship to continue." }); return; }
        if (raidBriefOpen || phase == Phase.Warning)
        { OpenBot(new[] { "More meteors need stronger tools. Use the preparation guide to decide whether to upgrade before the next night. Your ship starts the raid with its current Health." }); return; }
        if (phase == Phase.Night)
        { OpenBot(new[] { NightControlsHelp + " Blast is ready at 100%.",
            "Meteors that reach the ship damage its Health. Repair heals the ship during the raid." }); return; }
        if (phase == Phase.Dawn)
        { OpenBot(new[] { "Collect these supplies once to start the next night. Health gains only 10. Tools, resources and learning continue into the next round." }); return; }
        if (phase == Phase.Defeat)
        { OpenBot(new[] { "You can prepare and try this night again. Your tools and completed maths are kept. The retry starts with the Health you had before this shower, not a free full heal.",
            "Build a Tower or upgrade your Blaster to stop more meteors. Repair helps heal the ship during the raid." }); return; }
        OpenBot(new[] { IsLessonExpedition ? "Your daily supplies arrive automatically. Tap a building's sign or Build & upgrade to use them."
                : "Walk over Metal and Crystal to collect them. Tap a building's sign or Build & upgrade to inspect tools.",
            "Tower and Blaster shoot meteors. Repair heals the ship during a raid.",
            "Health carries over with up to 10 restored at dawn." });
    }

    private void DrawBotPortrait(Rect box)
    {
        float bob = reducedMotion ? 0 : Mathf.Round(Mathf.Sin(corePulse * 1.8f) * 2);
        DrawTrimmedSprite(botArt, botArtUv, box.center + new Vector2(0, bob), box.height, Color.white);
    }

    private void DrawGuideTaskHint()
    {
        if (!FieldControlsAvailable || learningProfile.GuideVersion >= 1) return;
        string[] tasks = { "Meet Bot", "Try moving", "Collect a resource", "Open Build & upgrade", "Choose an upgrade", "Finish the puzzle", "Prepare for tonight", "Start the night", "Protect the ship", "Tutorial complete" };
        HudPanel(new Rect(24, 110, 284, 58), LightHud);
        Fill(37, 128, 4, 22, HudAmber);
        UiText(tasks[Mathf.Clamp(learningProfile.GuideStep, 0, 9)], new Rect(52, 110, 248, 58), 20, true, LightHud ? HudInk : HudWhite);
    }

    private void DrawGuideDialogue()
    {
        if (!guideOpen || guidePages.Length == 0) return;
        OverlayShade(.52f);
        Rect panel = new Rect(64, 404, 1152, 340);
        PixelPanel(panel, Cyan, false, true);
        PixelPanel(new Rect(84, 428, 195, 290), Gold, false, true);
        DrawBotPortrait(new Rect(100, 466, 163, 206));
        UiText("Bot", new Rect(306, 425, 800, 43), 30, true, Gold);
        UiText(guidePages[guidePage], new Rect(306, 481, 874, 160), 26, false, Hex("f4f8ff"));
        if (MenuButton("Back", new Rect(306, 664, 148, 60), Cyan, guidePage > 0)) guidePage--;
        bool math = phase == Phase.Quiz && !questionExplained && !questionResolved && !questionIntro;
        if (math)
        {
            if (MenuButton("Show hint", new Rect(470, 664, 228, 60), Cyan)) { ShowTeachingHint(); FinishBot(); }
            if (MenuButton("Work together", new Rect(714, 664, 228, 60), Gold)) { ExplainQuestion(); FinishBot(); }
        }
        else
        {
            UiText((guidePage + 1) + " / " + guidePages.Length, new Rect(470, 664, 320, 60), 20, false, Color.white, TextAnchor.MiddleCenter);
            if (!guideIsTutorial && MenuButton("Close", new Rect(804, 664, 138, 60), Cyan)) FinishBot();
        }
        if (MenuButton(guidePage + 1 < guidePages.Length ? "Next" : "Continue", new Rect(958, 664, 222, 60), Cyan, true, true))
        { if (guidePage + 1 < guidePages.Length) guidePage++; else FinishBot(); }
        if (guideIsTutorial && MenuButton("End tutorial", new Rect(1010, 346, 206, 46), Cyan)) { guideFinished = null; guideOpen = false; guideIsTutorial = false; GuideAdvance(9); }
    }
}
