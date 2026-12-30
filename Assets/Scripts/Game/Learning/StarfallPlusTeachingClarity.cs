using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private void TeachingBackdrop(string title, string subtitle)
    {
        // The puzzle covers the full screen even when the safe play area is letterboxed.
        Matrix4x4 canvas = GUI.matrix;
        GUI.matrix = Matrix4x4.identity;
        Fill(0, 0, Screen.width, Screen.height, Hex("eaf0f4"));
        GUI.matrix = canvas;
        if (MenuButton("Back", new Rect(24, 20, 126, 58), Ember)) LeaveTeaching();
        Fill(174, 24, 5, 48, Ember);
        UiText(title, new Rect(194, 13, 930, 40), 30, true);
        UiText(subtitle, new Rect(196, 57, 930, 28), 20, false, UiMuted);
    }

    private void LeaveTeaching()
    {
        if (studySession) EndStudySession(false);
        else if (resourceQuestion) { phase = Phase.Day; questionResolved = false; resourceQuestion = false; buildPanelOpen = false; }
        else { phase = Phase.Day; questionResolved = false; buildPanelOpen = true; }
    }

    private bool UseNumberPad => learningProfile.TypedAnswers && !StarfallCurriculum.UsesButtons(question.Lesson);
    private string AnswerText => StarfallCurriculum.Label(question.Lesson, question.Answer);
    private string SolvedPrompt => question.Text.Replace("?", AnswerText);

    private void DrawFriendlyQuestion()
    {
        TeachingBackdrop(learningPractice ? "Let's practise " + StarfallCurriculum.Names[question.Lesson] : resourceQuestion ? "Solve for crystals" : "Power up your " + FriendlyUpgrade(selectedUpgrade).ToLowerInvariant(),
            learningPractice ? "Question " + (studyIndex + 1) + " of 5 · Take your time. The spaceship can wait." : resourceQuestion ? "Solve correctly for 2 crystals. Use a hint to earn 1 crystal." : "Solve this energy puzzle to build. Your materials are safe until you finish.");
        string prompt = questionExplained ? SolvedPrompt : question.Text;
        UiText(prompt, new Rect(32, 112, 660, 96), prompt.Length > 17 ? 43 : 58, true, UiBlue, TextAnchor.MiddleCenter);
        UiCard(new Rect(32, 224, 660, 388), Cyan);
        DrawFriendlyModel(new Rect(56, 242, 612, 290), !questionExplained);
        if (questionExplained)
            UiText(question.Explanation, new Rect(56, 541, 612, 56), 21, true);
        else if (visualSteps < VisualStepTarget)
        {
            int step = question.Operation == '+' || question.Operation == '-' ? Mathf.Min(question.First + question.Second > 20 ? 10 : 1, VisualStepTarget - visualSteps) : 1;
            string action = question.Operation == '+' ? "Add " + step + " cell" + (step == 1 ? "" : "s") : question.Operation == '-' ? "Take away " + step : question.Operation == '*' ? "Fill one group" : "Give one to each group";
            if (question.MissingNumber && !questionSupported) action = "Explore with cells";
            if (MenuButton(action, new Rect(56, 545, 612, 52), Cyan))
            {
                if (!modelUsed) RequestTeachingSupport();
                else ShowTeachingHint();
                modelUsed = true;
                visualSteps += step;
            }
        }
        else if (!StarfallCurriculum.UsesButtons(question.Lesson)) UiText("Count what you made. What do you notice?", new Rect(56, 541, 612, 56), 22, true, UiBlue);
        UiCard(new Rect(720, 112, 528, 540), Gold);
        if (questionExplained)
        {
            DrawClearIcon(1, new Vector2(913, 150), 10, UiBlue);
            UiText("Let's work it out together", new Rect(744, 261, 480, 58), 29, true, UiInk, TextAnchor.MiddleCenter);
            UiText("The answer is " + AnswerText, new Rect(744, 335, 480, 70), 40, true, UiBlue, TextAnchor.MiddleCenter);
            UiText("Check the example. Then try a similar question.", new Rect(760, 431, 448, 66), 24, false, UiMuted, TextAnchor.MiddleCenter);
            if (MenuButton("Try a similar one", new Rect(752, 540, 464, 76), Cyan, visualSteps >= VisualStepTarget, true)) TrySimilarQuestion();
        }
        else if (UseNumberPad) DrawNumberPad();
        else
        {
            UiText("Choose your answer", new Rect(744, 143, 480, 46), 30, true);
            for (int i = 0; i < question.Choices.Length; i++)
                if (MenuButton(StarfallCurriculum.Label(question.Lesson, question.Choices[i]), new Rect(744 + i % 2 * 248, question.Choices.Length == 2 ? 300 : 223 + i / 2 * 154, 232, 132), Cyan, true, selectedAnswer == i)) { selectedAnswer = i; Answer(i); }
            UiText("Tap an answer to check it.", new Rect(744, 571, 480, 40), 22, false, UiMuted);
        }
        string guidance = questionHintVisible && !questionExplained ? question.Hint : answerFeedback;
        UiText(guidance, new Rect(40, 620, 644, 60), 20, false, UiBlue);
        if (!questionExplained)
        {
            if (MenuButton("Show a hint", new Rect(32, 696, 314, 72), Cyan)) RequestTeachingSupport();
            if (MenuButton("Let's do it together", new Rect(364, 696, 328, 72), Gold)) RequestTeachingSupport(true);
        }
        UiText("No timer. Help is always welcome.", new Rect(744, 686, 480, 70), 23, false, UiMuted, TextAnchor.MiddleCenter);
    }

    private void DrawFriendlyModel(Rect area, bool interactive)
    {
        if (StarfallCurriculum.UsesButtons(question.Lesson))
        {
            UiText(StarfallCurriculum.Topics[question.Lesson], new Rect(area.x, area.y + 32, area.width, 56), 30, true, UiBlue, TextAnchor.MiddleCenter);
            UiText(StarfallCurriculum.Teachings[question.Lesson], new Rect(area.x + 30, area.y + 97, area.width - 60, 106), 26, false, UiInk, TextAnchor.MiddleCenter);
            if (question.Lesson == 17)
                for (int i = 0; i < question.First; i++)
                    DrawEnergyCell(new Vector2(area.center.x + (i % 10 - 4.5f) * 41, area.y + 227 + i / 10 * 40), 30, Cyan);
            return;
        }
        bool subtract = question.Operation == '-';
        if (question.Lesson == 20 && !questionSupported && !questionResolved && !questionExplained)
        {
            UiText("How many in each of " + question.First + " equal groups?", area, 28, true, UiBlue, TextAnchor.MiddleCenter);
            return;
        }
        if (question.MissingNumber && !questionSupported && !questionResolved && !questionExplained)
        {
            UiText(subtract ? "What must you take away to leave " + question.Result + "?" : "What part is missing to make " + question.Result + "?", new Rect(area.x, area.y, area.width, 52), 24, true);
            if (question.First <= 20 && learningProfile.PracticeDifficulty < 2)
            {
                int knownSlots = Mathf.Max(10, Mathf.Max(question.First, question.Result));
                for (int i = 0; i < Mathf.Min(20, knownSlots); i++)
                {
                    Vector2 at = new Vector2(area.x + 24 + i % 10 * 53 + (i % 10 >= 5 ? 10 : 0), area.y + 96 + i / 10 * 48);
                    PixelSurface(new Rect(at.x - 19, at.y - 20, 38, 40), Hex("d3e0eb"), 4);
                    if (i < question.First) DrawEnergyCell(at, 32, Cyan);
                }
            }
            else UiText("Known: " + question.First, new Rect(area.x, area.y + 80, area.width, 90), 42, true, UiBlue, TextAnchor.MiddleCenter);
            UiText("Goal: " + question.Result, new Rect(area.x, area.y + 200, area.width, 54), 30, true, UiBlue, TextAnchor.MiddleCenter);
            return;
        }
        if (question.Operation == '*' || question.Operation == '/') { DrawFriendlyGroups(area); return; }
        bool large = question.First + question.Second > 20;
        if (large)
        {
            UiText("Break big numbers into smaller steps", new Rect(area.x, area.y, area.width, 38), 24, true);
            int current = subtract ? question.First - visualSteps : question.First + visualSteps;
            int maximum = Mathf.Max(1, subtract ? question.First : question.First + question.Second);
            string[] names = { "Start: " + question.First, (subtract ? "Take away: " : "Add: ") + question.Second, "Now: " + current };
            int[] values = { question.First, question.Second, current };
            for (int i = 0; i < 3; i++)
            {
                float y = area.y + 60 + i * 74;
                UiText(names[i], new Rect(area.x, y, area.width, 30), 23, true);
                UiRound(new Rect(area.x, y + 38, area.width, 16), Hex("e1eaf5"), 7);
                if (values[i] > 0) UiRound(new Rect(area.x, y + 38, Mathf.Max(8, area.width * values[i] / maximum), 16), i == 1 ? Gold : Cyan, 7);
            }
            return;
        }
        UiText(subtract ? "Start with " + question.First + ". Take away " + question.Second + "." : "Start with " + question.First + ". Add " + question.Second + ".", new Rect(area.x, area.y, area.width, 38), 24, true);
        int occupied = subtract ? question.First : question.First + visualSteps;
        int slots = question.First + question.Second > 10 ? 20 : 10;
        for (int i = 0; i < slots; i++)
        {
            Vector2 at = new Vector2(area.x + 24 + i % 10 * 53 + (i % 10 >= 5 ? 10 : 0), area.y + 77 + i / 10 * 48);
            bool removed = subtract && i < occupied && i >= question.First - visualSteps;
            PixelSurface(new Rect(at.x - 19, at.y - 20, 38, 40), Hex("d3e0eb"), 4);
            PixelSurface(new Rect(at.x - 16, at.y - 17, 32, 34), Hex("edf3f8"), 2);
            if (i < occupied && !removed)
                DrawEnergyCell(at, 32, i < question.First ? Cyan : Gold);
            if (removed)
            { UiStroke(at + new Vector2(-10, -10), at + new Vector2(10, 10), 3, UiMuted); UiStroke(at + new Vector2(10, -10), at + new Vector2(-10, 10), 3, UiMuted); }
        }
        int waiting = subtract ? visualSteps : question.Second - visualSteps;
        UiText(subtract ? "Taken away: " + waiting : "Waiting to join: " + waiting, new Rect(area.x, area.y + 151, area.width, 35), 22, true, UiMuted);
        for (int i = 0; i < waiting; i++)
        {
            Vector2 at = new Vector2(area.x + 24 + i % 10 * 53 + (i % 10 >= 5 ? 10 : 0), area.y + 212 + i / 10 * 45);
            DrawEnergyCell(at, 32, Gold);
        }
    }

    private void DrawFriendlyGroups(Rect area)
    {
        bool share = question.Operation == '/'; int groups = share ? question.Second : question.First;
        if (groups == 0)
        {
            UiText("There are no groups to fill.", area, 26, true, UiBlue, TextAnchor.MiddleCenter);
            return;
        }
        int each = share ? question.Answer : question.Second;
        UiText(share ? "Share " + question.First + " cells between " + groups + " groups." : groups + " equal groups. Put " + each + " in each.", new Rect(area.x, area.y, area.width, 45), 24, true);
        int shown = Mathf.Min(12, groups);
        for (int i = 0; i < shown; i++)
        {
            float width = (area.width - 24) / 3, x = area.x + i % 3 * (width + 12), y = area.y + 59 + i / 3 * 53;
            UiRound(new Rect(x, y, width, 45), Hex("e5edf9"), 8);
            int filled = share ? visualSteps : i < visualSteps ? each : 0;
            for (int dot = 0; dot < Mathf.Min(12, filled); dot++) DrawEnergyCell(new Vector2(x + 13 + dot % 6 * 19, y + 14 + dot / 6 * 17), 13, Cyan);
            UiText(filled.ToString(), new Rect(x + width - 52, y + 1, 43, 43), 23, true, UiInk, TextAnchor.MiddleCenter);
        }
        if (each > 12) UiText("Each group shows up to 12 dots. Read the number for the full count.", new Rect(area.x, area.y + 271, area.width, 32), 18, false, UiMuted);
        else if (groups > shown) UiText(shown + " of " + groups + " groups shown. Each group follows the same rule.", new Rect(area.x, area.y + 271, area.width, 32), 18, false, UiMuted);
    }

    private void DrawFriendlyNumberPad()
    {
        UiText("Your answer", new Rect(744, 130, 480, 34), 27, true);
        UiRound(new Rect(744, 178, 480, 60), Hex("edf4ff"), 10);
        UiText(typedAnswer.Length == 0 ? "?" : typedAnswer, new Rect(760, 180, 448, 56), 38, true, UiBlue, TextAnchor.MiddleCenter);
        string[] keys = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "Delete", "0", "Check" };
        for (int i = 0; i < keys.Length; i++)
        {
            bool check = i == 11;
            if (!MenuButton(keys[i], new Rect(744 + i % 3 * 164, 254 + i / 3 * 84, 152, 72), check ? Mint : Cyan, !check || typedAnswer.Length > 0, check)) continue;
            if (i == 9) { if (typedAnswer.Length > 0) typedAnswer = typedAnswer.Substring(0, typedAnswer.Length - 1); }
            else if (check) { if (int.TryParse(typedAnswer, out int value)) SubmitLearningValue(value); }
            else if (typedAnswer.Length < 3) typedAnswer += keys[i];
        }
        UiText("Tap numbers, then Check.", new Rect(744, 595, 480, 32), 21, false, UiMuted);
    }
}
