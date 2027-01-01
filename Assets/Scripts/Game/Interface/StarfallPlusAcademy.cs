using System;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private enum HubPage { Home, Galaxy, Progress, Achievements, Settings, Lesson, Results, Difficulty, Account, ClassActivities }
    private bool menuOpen, studySession, studyResult, reducedMotion;
    private HubPage hubPage;
    private Phase studyReturnPhase;
    private int selectedLesson, studyIndex, studyIndependent, studySupported, studyXp;
    private string typedAnswer = "";
    private Font academyFont;
    private readonly System.Collections.Generic.HashSet<string> studyFacts = new System.Collections.Generic.HashSet<string>();
    private GUIStyle hubTitle, hubCopy, hubLabel;
    private Color LearnerAccent => LiveryEnergy(learningProfile.Accent);

    private void InitializeAcademyMenu()
    {
        learningProfile.Validate();
        reducedMotion = learningProfile.ReducedMotion;
        academyFont = Resources.Load<Font>("Fonts/Nunito");
        academyBodyFont = Resources.Load<Font>("Fonts/NunitoRegular");
        if (academyBodyFont == null) academyBodyFont = academyFont;
        selectedLesson = learningProfile.SuggestedLesson();
        menuOpen = true;
        hubPage = HubPage.Home;
        RefreshPracticeDate();
    }

    private void OpenAcademyMenu(HubPage page)
    {
        if (phase == Phase.Quiz)
        {
            if (studySession) EndStudySession(false);
            else { phase = Phase.Day; questionResolved = false; resourceQuestion = false; }
        }
        SaveExpedition();
        menuOpen = true; NavigateHub(page);
        selectedLesson = learningProfile.SuggestedLesson();
        pauseOpen = buildPanelOpen = learningPanelOpen = false;
        pilotWalking = false;
    }

    private void ResumeExpedition()
    {
        menuOpen = false; pauseOpen = false;
        learningProfile.CadetName = learningProfile.CadetName.Trim(); learningProfile.Validate();
        SaveLearningProfile();
        SavePilotJournal();
    }

    // Leaving the menu goes back into the game. With no mission under way and Infinite switched off,
    // it opens the topics instead.
    private void ContinueAdventure()
    {
        if (HasAssignedWork) StartAssignedPlay();
        else if (CanContinueMission || InfiniteEnabled && !IsLessonExpedition) ResumeExpedition();
        else NavigateHub(HubPage.Galaxy);
    }

    private bool UpdateAcademyNavigation()
    {
        if (menuOpen && hubPage == HubPage.Account)
        {
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (HandleAccountBack()) return true;
                if (nicknamePrompt) nicknamePrompt = false;
                else if (returnToClassActivities)
                {
                    returnToClassActivities = false;
                    OpenClassActivities();
                }
                else NavigateHub(HubPage.Home);
                return true;
            }
            if (Input.GetKeyDown(KeyCode.Return) && !guideOpen && !accountBusy)
            {
                if (nicknamePrompt) SaveNickname();
                else if (!OnlineConfigured) nicknamePrompt = true;
                else if (!HoldsAccount && AccountFormHint().Length == 0) StartCoroutine(Authenticate());
            }
            return true;
        }
        if (menuOpen && hubPage == HubPage.ClassActivities) return HandleClassActivityInput();
        // Text-entry keys belong to IMGUI while its field owns keyboard focus.
        if (menuOpen && menuNameEditing)
        {
            if (Input.GetKeyDown(KeyCode.Escape)) CancelNameEdit();
            else if (Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter)) ConfirmNameEdit();
            return true;
        }
        if (Input.GetKeyDown(KeyCode.M) && !raidBriefOpen)
        {
            if (menuOpen && hubPage == HubPage.Settings) SaveMenuPreferences();
            if (studySession) EndStudySession(false);
            else { if (menuOpen && phase != Phase.Quiz) ContinueAdventure(); else OpenAcademyMenu(HubPage.Home); }
            return true;
        }
        if (phase == Phase.Quiz && studySession && Input.GetKeyDown(KeyCode.Escape))
        { EndStudySession(false); return true; }
        if (!menuOpen || phase == Phase.Quiz) return false;
        if (Input.GetKeyDown(KeyCode.Escape)) { if (hubPage == HubPage.Home) ContinueAdventure(); else NavigateHub(MenuParent); return true; }
        if (hubPage == HubPage.Home)
        {
            int direction = Input.GetKeyDown(KeyCode.DownArrow) || Input.GetKeyDown(KeyCode.S) ? 1 : Input.GetKeyDown(KeyCode.UpArrow) || Input.GetKeyDown(KeyCode.W) ? -1 : 0;
            if (direction != 0)
            {
                homeChoice = (homeChoice + direction + HomeItems.Length) % HomeItems.Length;
                menuNavPending = true;
            }
            if (Input.GetKeyDown(KeyCode.Return))
            {
                OpenHomeItem(HomeItems[Mathf.Min(homeChoice, HomeItems.Length - 1)]);
            }
            return true;
        }
        if (hubPage == HubPage.Settings)
        {
            if ((Input.GetKey(KeyCode.LeftControl) || Input.GetKey(KeyCode.RightControl) || Input.GetKey(KeyCode.LeftCommand) || Input.GetKey(KeyCode.RightCommand)) && Input.GetKeyDown(KeyCode.S))
            { SaveMenuPreferences(); return true; }
            if (Input.GetKeyDown(KeyCode.R)) { reducedMotion = !reducedMotion; learningProfile.ReducedMotion = reducedMotion; SaveLearningProfile(); }
            if (Input.GetKeyDown(KeyCode.Q)) { learningProfile.TypedAnswers = !learningProfile.TypedAnswers; SaveLearningProfile(); }
            if (Input.GetKeyDown(KeyCode.F)) Screen.fullScreen = !Screen.fullScreen;
            if (Input.GetKeyDown(KeyCode.Alpha1)) pilotJournal.MusicVolume = ToggleMenuVolume(pilotJournal.MusicVolume, ref menuMusicRestore);
            if (Input.GetKeyDown(KeyCode.Alpha2)) pilotJournal.SoundVolume = ToggleMenuVolume(pilotJournal.SoundVolume, ref menuEffectsRestore);
        }
        if (hubPage == HubPage.Galaxy)
        {
            if (Input.GetKeyDown(KeyCode.Tab)) { OpenClassActivities(); return true; }
            int step = Input.GetKeyDown(KeyCode.RightArrow) ? 5 : Input.GetKeyDown(KeyCode.LeftArrow) ? -5 :
                Input.GetKeyDown(KeyCode.DownArrow) ? 1 : Input.GetKeyDown(KeyCode.UpArrow) ? -1 : 0;
            int[] path = StarfallCurriculum.Path;
            selectedLesson = path[(Array.IndexOf(path, selectedLesson) + step + path.Length) % path.Length];
            if (Input.GetKeyDown(KeyCode.Return)) { NavigateHub(HubPage.Lesson); return true; }
        }
        if (hubPage == HubPage.Lesson && Input.GetKeyDown(KeyCode.Return)) { NavigateHub(HubPage.Difficulty); return true; }
        if (hubPage == HubPage.Difficulty)
        {
            if (Input.GetKeyDown(KeyCode.Return)) { RequestNewMission(); return true; }
            if (confirmNewMission) return true;
            if (Input.GetKeyDown(KeyCode.P)) { StartStudySession(selectedLesson); return true; }
        }
        if (hubPage == HubPage.Progress && Input.GetKeyDown(KeyCode.Tab)) profileTab = (profileTab + 1) % 3;
        if (hubPage == HubPage.Achievements)
        {
            UpdateCollectionNavigation();
        }
        if (hubPage == HubPage.Results && Input.GetKeyDown(KeyCode.Return)) { ContinueAdventure(); return true; }
        return true;
    }

    private void DrawAcademyMenu()
    {
        if (menuClearFocus) { GUIUtility.keyboardControl = 0; GUI.FocusControl(""); menuClearFocus = false; }
        hubTitle = MenuType(30, Cream, true);
        hubCopy = MenuType(20, Hex("becddd"));
        hubLabel = MenuType(22, Cream, true);
        DrawRelayMenuShell();
        Matrix4x4 menuMatrix = GUI.matrix;
        if (hubPage != HubPage.Home) GUI.matrix *= Matrix4x4.Translate(new Vector3(-127, 0, 0));
        switch (hubPage)
        {
            case HubPage.Home: DrawHubHome(); break;
            case HubPage.Galaxy: DrawGalaxyRoute(); break;
            case HubPage.Lesson: DrawLessonBrief(); break;
            case HubPage.Progress: DrawLearningProgress(); break;
            case HubPage.Achievements: DrawAchievements(); break;
            case HubPage.Settings: DrawLearningSettings(); break;
            case HubPage.Results: DrawStudyResults(); break;
            case HubPage.Difficulty: DrawDifficultyChoice(); break;
            case HubPage.Account: DrawAccountScreen(); break;
            case HubPage.ClassActivities: DrawClassActivities(); break;
        }
        GUI.matrix = menuMatrix;
    }

    private void HubHeading(string title, string description)
    {
        UiText(title, new Rect(334, 135, 866, 45), 32, true);
        UiText(description, new Rect(334, 184, 866, 42), 21, false, UiMuted);
    }

    private void DrawHubHome()
    {
        DrawRelayHome();
    }

    private static readonly int[] StarWidths = { 1, 3, 3, 9, 7, 5, 5, 7 };
    private void DrawTopicStar(float x, float y, bool filled)
    {
        Color color = filled ? Hex("f3a120") : Hex("b7c8da");
        for (int row = 0; row < 8; row++)
        {
            float width = StarWidths[row] * 3;
            Fill(x + (27 - width) / 2, y + row * 3, width, 3, color);
        }
        Fill(x + 3, y + 24, 6, 3, color); Fill(x + 18, y + 24, 6, 3, color);
    }

    private void DrawGalaxyRoute()
    {
        int[] path = StarfallCurriculum.Path;
        int stage = Array.IndexOf(path, selectedLesson) / 5;
        int next = learningProfile.SuggestedLesson();
        HubHeading("Learn maths", "Choose any topic. Next up: " + StarfallCurriculum.Names[next]);
        if (MenuButton("Group activities", new Rect(954, 139, 246, 60), Gold)) OpenClassActivities();
        for (int i = 0; i < 5; i++)
        {
            float y = 247 + i * 87;
            if (MenuTab((i + 1) + ". " + StarfallCurriculum.Stages[i], new Rect(334, y, 300, 74), stage == i))
                selectedLesson = path[i * 5];
            int id = path[stage * 5 + i];
            Rect card = new Rect(654, y, 546, 74);
            UiCard(card, Cyan, id == selectedLesson);
            UiText(StarfallCurriculum.Names[id], new Rect(674, y + 3, 390, 35), 23, true);
            UiText(StarfallCurriculum.CreateSkill(id, 0, 271 + id).Prompt, new Rect(674, y + 37, 390, 31), 19, false, UiMuted);
            for (int j = 0; j < 3; j++)
                DrawTopicStar(1054 + j * 34, y + 24, j < learningProfile.TopicStars[id]);
            UiText("›", new Rect(1165, y, 30, 74), 34, true, UiBlue);
            if (GUI.Button(card, GUIContent.none, GUIStyle.none))
            { selectedLesson = id; PlayRelaySound(4, .5f); NavigateHub(HubPage.Lesson); }
        }
        UiText("Earn a star for 5 puzzles. Get 4 right on your own for two stars.\nDo it again another day for three.", new Rect(334, 693, 866, 76), 21, false, UiMuted, TextAnchor.MiddleCenter);
    }

    private void DrawLessonBrief()
    {
        int lesson = selectedLesson;
        HubHeading(StarfallCurriculum.Names[lesson], "Read the idea. Look at the example. Then have a go!");
        UiCard(new Rect(334, 240, 866, 182), Cyan);
        UiText("Think about it this way", new Rect(358, 252, 818, 38), 24, true, UiBlue);
        UiText(StarfallCurriculum.Teachings[lesson], new Rect(358, 298, 818, 105), 26);
        UiCard(new Rect(334, 440, 866, 160), Gold);
        UiText("An example", new Rect(358, 451, 818, 36), 24, true);
        UiText(StarfallCurriculum.Example(lesson), new Rect(358, 493, 818, 88), 48, true, UiBlue, TextAnchor.MiddleCenter);
        if (MenuButton("Choose difficulty", new Rect(334, 630, 866, 74), Cyan, true, true)) NavigateHub(HubPage.Difficulty);
        UiText("Play a five-night mission or practise five questions.", new Rect(334, 721, 866, 55), 20, false, UiMuted);
    }

    private void DrawLearningProgress()
    {
        DrawPilotProfile();
    }

    private void DrawAchievements()
    {
        DrawCollection();
    }

    private void DrawLearningSettings() => DrawPolishedSettings();

    private void DrawMenuPilot(Vector2 position, float angle, float zoom = 1.25f)
    {
        Vector2 previousPosition = pilotPosition; float previousAngle = pilotAimAngle;
        int previousFacing = pilotFacing; bool previousWalk = pilotWalking; float previousKick = pilotWeaponKick, flash = pilotMuzzleFlash;
        Matrix4x4 matrix = GUI.matrix;
        GUI.matrix *= Matrix4x4.TRS(new Vector3(position.x, position.y, 0), Quaternion.identity, new Vector3(zoom, zoom, 1));
        pilotPosition = Vector2.zero; pilotAimAngle = angle; pilotWalking = false; pilotWeaponKick = pilotMuzzleFlash = 0;
        Vector2 direction = AimDirection(angle);
        pilotFacing = Mathf.Abs(direction.x) > Mathf.Abs(direction.y) ? direction.x < 0 ? 2 : 3 : direction.y < 0 ? 1 : 0;
        DrawPilot();
        GUI.matrix = matrix; pilotPosition = previousPosition; pilotAimAngle = previousAngle; pilotFacing = previousFacing;
        pilotWalking = previousWalk; pilotWeaponKick = previousKick; pilotMuzzleFlash = flash;
    }

    private void RefreshPracticeDate()
    {
        string today = DateTime.Now.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        if (learningProfile.PracticeDate != today) { learningProfile.PracticeDate = today; learningProfile.DailySolved = 0; }
    }

    private void StartStudySession(int lesson)
    {
        FinishPlaySession();
        studyReturnPhase = phase;
        studyFacts.Clear(); studySession = true; studyIndex = studyIndependent = studySupported = studyXp = 0;
        selectedLesson = lesson; learningProfile.LessonSeen[lesson] = true;
        NewStudyQuestion(); SaveLearningProfile();
    }

    private void NewStudyQuestion()
    {
        string previous = studyIndex == 0 ? learningProfile.RoundOpening[selectedLesson] : previousFactKey;
        learningQuestion = StarfallCurriculum.NextPractice(learningProfile, selectedLesson, learningProfile.PracticeDifficulty, UnityEngine.Random.Range(0, int.MaxValue), previous, studyFacts);
        if (studyIndex == 0) learningProfile.RoundOpening[selectedLesson] = learningQuestion.Key;
        previousFactKey = learningQuestion.Key; studyFacts.Add(previousFactKey);
        AssignLearningQuestion(learningQuestion, learningProfile.PracticeDifficulty);
        ResetLearningQuestion(true); studyResult = false; typedAnswer = "";
        phase = Phase.Quiz; answerFeedback = "Take your time. Ask for help whenever you need it.";
    }

    private void CompleteStudyQuestion(bool independent)
    {
        int xp = independent ? 10 : 4;
        studyXp += xp;
        if (independent) studyIndependent++; else studySupported++;
        studyIndex++;
        if (studyIndex == 5) learningProfile.CompleteRound(selectedLesson, studyIndependent, LocalDay);
        studyResult = true; visualSteps = VisualStepTarget; SaveLearningProfile();
    }

    private void ContinueStudy()
    {
        if (studyIndex < 5) NewStudyQuestion(); else EndStudySession(true);
    }

    private void EndStudySession(bool completed)
    {
        if (!studySession) return;
        FinishPlaySession();
        phase = studyReturnPhase; studySession = false; studyResult = false;
        menuOpen = true; NavigateHub(completed ? HubPage.Results : HubPage.Galaxy);
        questionResolved = false; SaveLearningProfile(); SaveExpedition();
    }

    private void DrawStudyResults()
    {
        HubHeading(StarfallCurriculum.Names[selectedLesson] + " practice complete!", "Nice work, " + learningProfile.CadetName + "! You finished five puzzles.");
        UiCard(new Rect(334, 240, 866, 372), Gold);
        DrawClearIcon(5, new Vector2(1023, 283), 10, Hex("c99129"));
        UiText("+" + studyXp + " maths points", new Rect(364, 269, 570, 66), 38, true, UiBlue);
        UiText(studyIndependent + " worked out yourself", new Rect(364, 362, 570, 45), 27, true);
        UiText(studySupported + " learned together", new Rect(364, 420, 570, 45), 27, true);
        UiText(StarfallCurriculum.Names[selectedLesson] + "  ·  " + learningProfile.TopicStars[selectedLesson] + " of 3 stars", new Rect(364, 506, 806, 65), 24, true, UiBlue);
        if (MenuButton("Try more puzzles", new Rect(334, 650, 415, 76), Cyan)) NavigateHub(HubPage.Difficulty);
        if (MenuButton(CanContinueMission ? "Continue mission" : "Back to lessons", new Rect(767, 650, 433, 76), Gold, true, true)) ContinueAdventure();
        UiText("Learning with help counts too. Keep going at your own pace.", new Rect(334, 740, 866, 38), 20, false, UiMuted);
    }

    private int VisualStepTarget => StarfallCurriculum.UsesButtons(question.Lesson) ? 0 : question.Operation == '*' ? question.First : question.Operation == '/' ? question.Answer : question.Second;

    private void DismissQuestionIntro()
    {
        questionIntro = false; learningProfile.LessonSeen[question.Lesson] = true; SaveLearningProfile();
    }

    private string introKey, introText;
    private void DrawQuestionIntroduction()
    {
        TeachingBackdrop("Let's learn it first", "A little practice can give your spaceship a lot of power.");
        UiCard(new Rect(32, 128, 790, 516), Cyan);
        UiText(StarfallCurriculum.Topics[question.Lesson], new Rect(64, 154, 726, 60), 32, true, UiBlue);
        UiText(StarfallCurriculum.Teachings[question.Lesson], new Rect(64, 234, 726, 142), 27);
        if (introKey != question.FactKey)
        {
            introKey = question.FactKey;
            var example = StarfallCurriculum.NextPractice(learningProfile, question.Lesson, question.Difficulty, 271 + question.Lesson, question.FactKey);
            introText = example.Prompt.Replace("?", StarfallCurriculum.Label(example.Lesson, example.Answer));
        }
        UiRound(new Rect(64, 402, 726, 206), Hex("eaf4fc"));
        UiText("Try thinking about this", new Rect(86, 417, 680, 41), 25, true);
        UiText(introText, new Rect(86, 475, 680, 112), 48, true, UiBlue, TextAnchor.MiddleCenter);
        DrawMenuPilot(new Vector2(1030, 369), 0, 2.5f);
        UiText("I'll wait while you think!", new Rect(867, 515, 337, 64), 26, true, UiBlue, TextAnchor.MiddleCenter);
        if (MenuButton("I'm ready to try", new Rect(32, 684, 790, 80), Cyan, true, true)) DismissQuestionIntro();
        UiText("No timer. We can work together.", new Rect(866, 684, 338, 80), 22, false, UiMuted, TextAnchor.MiddleCenter);
    }

    private void DrawEqualGroupModel() => DrawFriendlyGroups(new Rect(56, 242, 612, 290));

    private void DrawStudyAnswerResult()
    {
        TeachingBackdrop("Good thinking!", "Question " + studyIndex + " of 5 complete. Every step is practice.");
        UiText(SolvedPrompt, new Rect(32, 112, 660, 96), SolvedPrompt.Length > 17 ? 43 : 58, true, UiBlue, TextAnchor.MiddleCenter);
        UiCard(new Rect(32, 224, 660, 388), Cyan);
        DrawFriendlyModel(new Rect(56, 242, 612, 290), false);
        UiText(question.Explanation, new Rect(56, 541, 612, 56), 22, true);
        UiCard(new Rect(720, 112, 528, 540), Gold);
        DrawClearIcon(5, new Vector2(919, 153), 9, Hex("d59a2d"));
        UiText("+" + (questionSupported ? 4 : 10) + " maths points", new Rect(748, 288, 472, 66), 35, true, UiBlue, TextAnchor.MiddleCenter);
        UiText(questionSupported ? "We worked it out together.\nThat is learning too!" : "You worked it out yourself!", new Rect(758, 381, 452, 100), 27, false, UiInk, TextAnchor.MiddleCenter);
        UiText("Your spaceship is waiting safely.", new Rect(752, 546, 464, 53), 22, false, UiMuted, TextAnchor.MiddleCenter);
        if (MenuButton(studyIndex < 5 ? "Next question" : "See my progress", new Rect(720, 686, 528, 80), Cyan, true, true)) ContinueStudy();
    }
}
