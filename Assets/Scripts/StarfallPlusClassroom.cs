using System;
using UnityEngine;

[Serializable]
public sealed class StarfallActivityQuestion
{
    public int left, right;
    public string op;

    public int Answer => op switch { "+" => left + right, "-" => left - right, "*" => left * right, "/" => left / right, _ => 0 };
    public int Topic => op switch { "-" => 1, "*" => 3, "/" => 4, _ => 0 };
    public string Equation => left + " " + (op switch { "-" => "−", "*" => "×", "/" => "÷", _ => "+" }) + " " + right;
    public bool IsValid => left >= 0 && left <= 999 && right >= 0 && right <= 999 && (op switch
    {
        "+" => left + right <= 999,
        "-" => left >= right,
        "*" => left * right <= 999,
        "/" => right != 0 && left % right == 0,
        _ => false
    });
}

[Serializable] public sealed class StarfallActivity { public string id, title, room; public StarfallActivityQuestion[] questions; }
[Serializable] public sealed class StarfallActivityList { public StarfallActivity[] activities; }

public sealed partial class StarfallPlusGame
{
    private StarfallActivity[] classActivities;
    private StarfallActivity currentActivity;
    private string activityMessage = "", activityValue = "", activityRunId = "";
    private int activityStage, activityCorrect, selectedActivity;
    private float activityQuestionStarted;
    private bool loadingActivities;
    private Vector2 activityScroll;

    private string playSessionId = "", playSessionMode = "";
    private float playSessionSeconds;
    private bool activityComplete => currentActivity != null && activityStage >= currentActivity.questions.Length;

    private void OpenClassActivities()
    {
        if (currentActivity != null) FinishPlaySession();
        currentActivity = null;
        selectedActivity = 0;
        activityScroll = Vector2.zero;
        NavigateHub(HubPage.ClassActivities);
        LoadClassActivities();
    }

    private void LoadClassActivities()
    {
        if (!SignedIn || accountLearner.Length == 0 || loadingActivities) return;
        loadingActivities = true;
        activityMessage = "Looking for your activities…";
        StartCoroutine(FetchClassActivities());
    }

    private System.Collections.IEnumerator FetchClassActivities()
    {
        string learner = accountLearner;
        bool received = false;
        yield return OnlineRequest("/rest/v1/rpc/student_activities", Body("learner", learner), text =>
        {
            if (learner != accountLearner) return;
            var list = JsonUtility.FromJson<StarfallActivityList>(text);
            classActivities = Array.FindAll(list?.activities ?? Array.Empty<StarfallActivity>(), a =>
                a?.questions != null && a.questions.Length >= 1 && a.questions.Length <= 20 &&
                Array.TrueForAll(a.questions, q => q != null && q.IsValid));
            selectedActivity = Mathf.Clamp(selectedActivity, 0, Mathf.Max(0, classActivities.Length - 1));
            received = true;
        });
        if (learner == accountLearner) activityMessage = received ? "" : "Couldn't load your activities. Check your connection and try again.";
        loadingActivities = false;
    }

    private void StartClassActivity(StarfallActivity activity)
    {
        FinishPlaySession();
        currentActivity = activity;
        activityRunId = Guid.NewGuid().ToString("N");
        activityStage = activityCorrect = 0;
        activityValue = "";
        activityQuestionStarted = Time.unscaledTime;
    }

    private void SubmitClassActivityValue()
    {
        if (currentActivity == null || activityComplete || !int.TryParse(activityValue, out int value)) return;
        var item = currentActivity.questions[activityStage];
        bool correct = value == item.Answer;
        QueueCloudAttempt(new StarfallAttempt {
            Kind = "activity_answer", Activity = currentActivity.id, Session = activityRunId, Stage = activityStage,
            // Question sets give one try with no hint or worked example, so every right answer is independent.
            Mode = "activity", Topic = item.Topic, Fact = item.Equation, FirstTry = true, Correct = correct, Independent = correct, Value = value,
            InputMode = "keypad", Seconds = Mathf.Clamp(Time.unscaledTime - activityQuestionStarted, 0, 3600)
        });
        if (correct) activityCorrect++;
        activityStage++;
        activityValue = "";
        activityQuestionStarted = Time.unscaledTime;
        if (activityComplete) FinishPlaySession();
    }

    private void ClearClassActivities()
    {
        currentActivity = null;
        classActivities = null;
        activityMessage = "";
    }

    private bool HandleClassActivityInput()
    {
        if (Input.GetKeyDown(KeyCode.Escape))
        {
            if (currentActivity != null) OpenClassActivities();
            else NavigateHub(HubPage.Galaxy);
            return true;
        }
        if (guideOpen) return true;
        bool confirm = Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter);
        if (currentActivity == null)
        {
            if (!SignedIn || accountLearner.Length == 0)
            {
                if (confirm) OpenStudentSignIn();
                return true;
            }
            if (!loadingActivities && classActivities?.Length > 0)
            {
                if (Input.GetKeyDown(KeyCode.DownArrow)) SelectClassActivity(selectedActivity + 1);
                if (Input.GetKeyDown(KeyCode.UpArrow)) SelectClassActivity(selectedActivity - 1);
                if (confirm) StartClassActivity(classActivities[selectedActivity]);
            }
            return true;
        }
        if (activityComplete)
        {
            if (confirm) StartClassActivity(currentActivity);
            return true;
        }
        ReadNumberKeys(ref activityValue);
        if (confirm) SubmitClassActivityValue();
        return true;
    }

    private void SelectClassActivity(int index)
    {
        selectedActivity = Mathf.Clamp(index, 0, classActivities.Length - 1);
        activityScroll.y = Mathf.Clamp(activityScroll.y, Mathf.Max(0, (selectedActivity + 1) * 98 - 440), selectedActivity * 98);
    }

    private void OpenStudentSignIn()
    {
        accountCreate = false;
        returnToClassActivities = focusSignIn = true;
        NavigateHub(HubPage.Account);
    }

    private static void ReadNumberKeys(ref string digits)
    {
        for (int i = 0; i < 10; i++)
            if (digits.Length < 3 && (Input.GetKeyDown((KeyCode)((int)KeyCode.Alpha0 + i)) ||
                Input.GetKeyDown((KeyCode)((int)KeyCode.Keypad0 + i)))) digits += i.ToString();
        if (digits.Length > 0 && Input.GetKeyDown(KeyCode.Backspace)) digits = digits.Substring(0, digits.Length - 1);
    }

    private void DrawClassActivities()
    {
        if (currentActivity != null)
        {
            DrawClassActivity();
            return;
        }
        HubHeading("Group activities", "Play the questions your teacher picked for you.");
        if (!SignedIn || accountLearner.Length == 0)
        {
            UiText("Sign in with the username and password your grown-up gave you.", new Rect(334, 300, 866, 75), 26, true);
            if (MenuButton("Sign in", new Rect(334, 409, 420, 72), Cyan, true, true)) OpenStudentSignIn();
            return;
        }
        if (MenuButton("Refresh activities", new Rect(334, 240, 310, 54), Cyan, !loadingActivities)) LoadClassActivities();
        if (!string.IsNullOrEmpty(activityMessage) || classActivities == null || classActivities.Length == 0)
        {
            string message = string.IsNullOrEmpty(activityMessage) ? "No activities yet. Check with your teacher." : activityMessage;
            UiText(message, new Rect(334, 324, 866, 80), 24, false, UiMuted);
            return;
        }
        Rect view = new Rect(334, 314, 866, 440);
        float height = classActivities.Length * 98;
        activityScroll = GUI.BeginScrollView(view, activityScroll, new Rect(0, 0, 842, height), false, false, GUIStyle.none, GUIStyle.none);
        for (int i = 0; i < classActivities.Length; i++)
        {
            var activity = classActivities[i];
            float y = i * 98;
            UiCard(new Rect(0, y, 842, 88), Cyan, i == selectedActivity);
            UiText(activity.title, new Rect(17, y + 6, 630, 42), 25, true);
            UiText(activity.room + " · " + MenuCount(activity.questions.Length, "question"), new Rect(18, y + 47, 630, 30), 19, false, UiMuted);
            if (MenuButton("Play", new Rect(665, y + 15, 157, 57), Cyan, true, i == selectedActivity) && !ListScrollBlocked) StartClassActivity(activity);
        }
        GUI.EndScrollView();
        DrawFriendlyScrollRail(view, ref activityScroll, height);
        HandleListDrag(ref activityScroll, new Rect(view.x - 127,view.y,view.width,view.height), height);
    }

    private void DrawClassActivity()
    {
        var activity = currentActivity;
        if (activityComplete)
        {
            HubHeading("Activity complete!", activity.title);
            UiCard(new Rect(334, 242, 866, 334), Gold);
            DrawClearIcon(5,new Vector2(1023,283),10,Hex("c99129"));
            UiText(activityCorrect + " of " + activity.questions.Length + " correct", new Rect(368, 343, 786, 96), 50, true, UiBlue);
            if (MenuButton("Play again", new Rect(334, 627, 418, 72), Cyan, true, true)) StartClassActivity(activity);
            if (MenuButton("My activities", new Rect(778, 627, 422, 72), Cyan)) OpenClassActivities();
            return;
        }
        HubHeading(activity.title, "Question " + (activityStage + 1) + " of " + activity.questions.Length + " · Take your time.");
        var item = activity.questions[activityStage];
        UiCard(new Rect(334, 252, 422, 376), Gold);
        UiText(item.Equation + " = ?", new Rect(353, 289, 384, 111), 48, true, UiBlue, TextAnchor.MiddleCenter);
        UiText(activityValue.Length == 0 ? "Your answer" : activityValue, new Rect(353, 449, 384, 100), 37, true, UiInk, TextAnchor.MiddleCenter);
        UiCard(new Rect(778, 252, 422, 452), Cyan);
        for (int i = 0; i < 9; i++)
            if (MenuButton((i + 1).ToString(), new Rect(799 + i % 3 * 126, 273 + i / 3 * 84, 116, 72), Cyan) && activityValue.Length < 3)
                activityValue += (i + 1).ToString();
        if (MenuButton("0", new Rect(799, 525, 116, 70), Cyan) && activityValue.Length < 3) activityValue += "0";
        if (MenuButton("Clear", new Rect(925, 525, 242, 70), Cyan)) activityValue = "";
        if (MenuButton(activityStage + 1 == activity.questions.Length ? "Finish" : "Next question", new Rect(799, 615, 368, 66), Gold,
            activityValue.Length > 0, true)) SubmitClassActivityValue();
    }

    private void UpdatePlaySession()
    {
        if (!CanPersistProgress || !SignedIn || string.IsNullOrEmpty(accountLearner)) return;
        string mode = studySession ? "topic" :
            menuOpen && hubPage == HubPage.ClassActivities && currentActivity != null && !activityComplete ? "activity" :
            !menuOpen && phase != Phase.Victory && phase != Phase.Defeat ? (IsLessonExpedition ? "topic" : "expedition") : "";
        if (mode != playSessionMode) FinishPlaySession();
        if (mode.Length == 0 || !Application.isFocused || pauseOpen) return;
        if (playSessionId.Length == 0)
        {
            playSessionId = mode == "activity" ? activityRunId : Guid.NewGuid().ToString("N");
            playSessionMode = mode;
        }
        playSessionSeconds += Mathf.Min(Time.unscaledDeltaTime, .25f);
        if (playSessionSeconds >= 30) FlushPlaySessionTime();
    }

    private void FlushPlaySessionTime()
    {
        if (playSessionSeconds < .1f || playSessionId.Length == 0) return;
        QueueCloudAttempt(new StarfallAttempt { Kind = "session", Session = playSessionId, Mode = playSessionMode, Seconds = playSessionSeconds });
        playSessionSeconds = 0;
    }

    private void FinishPlaySession()
    {
        FlushPlaySessionTime();
        playSessionId = playSessionMode = "";
        playSessionSeconds = 0;
    }
}
