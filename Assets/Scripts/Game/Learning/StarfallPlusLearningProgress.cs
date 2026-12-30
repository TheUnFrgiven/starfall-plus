using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private float questionStarted, demonstrationNextStep;
    private bool modelUsed, demonstrationPending;
    private Vector2 learningStatsScroll;
    private bool listDragging, listMoved;
    private float listStartY, listStartScroll, listBlockedUntil;
    private int listDragFrame = -1;
    private bool ListScrollBlocked => listMoved || Time.unscaledTime < listBlockedUntil;

    private void HandleListDrag(ref Vector2 scroll, Rect area, float contentHeight)
    {
        if (listDragFrame == Time.frameCount) return;
        listDragFrame = Time.frameCount;
        bool touch = Input.touchCount > 0;
        Vector2 at = InterfacePoint(touch ? Input.GetTouch(0).position : (Vector2)Input.mousePosition);
        bool began = touch ? Input.GetTouch(0).phase == TouchPhase.Began : Input.GetMouseButtonDown(0);
        bool held = touch ? Input.GetTouch(0).phase != TouchPhase.Ended && Input.GetTouch(0).phase != TouchPhase.Canceled : Input.GetMouseButton(0);
        if (began) { listDragging = area.Contains(at); listMoved = false; listStartY = at.y; listStartScroll = scroll.y; }
        if (listDragging && held && Mathf.Abs(at.y - listStartY) > 8)
        { listMoved = true; listBlockedUntil = Time.unscaledTime + .2f; scroll.y = Mathf.Clamp(listStartScroll + listStartY - at.y, 0, Mathf.Max(0, contentHeight - area.height)); }
        if (!held) { if (listMoved) listBlockedUntil = Time.unscaledTime + .2f; listDragging = listMoved = false; }
    }

    private void DrawFriendlyScrollRail(Rect view, ref Vector2 scroll, float height)
    {
        float max = Mathf.Max(0, height - view.height); if (max <= 0) return;
        Rect rail = new Rect(view.xMax - 10, view.y, 10, view.height);
        float thumb = Mathf.Max(50, view.height * view.height / height);
        var track = new GUIStyle(GUIStyle.none) { fixedWidth = 10 };
        var handle = new GUIStyle(GUIStyle.none) { fixedWidth = 10, fixedHeight = thumb };
        scroll.y = GUI.VerticalSlider(rail, scroll.y, 0, max, track, handle);
        UiRound(rail, Hex("dce6ee"), 3);
        UiRound(new Rect(rail.x, rail.y + (rail.height - thumb) * scroll.y / max, rail.width, thumb), Hex("839eb6"), 3);
    }

    private bool confirmNewMission;
    private void RequestNewMission()
    {
        if (HasAssignedWork) { NavigateHub(HubPage.Home); return; }
        if (CanContinueMission && !confirmNewMission) { confirmNewMission = true; return; }
        confirmNewMission = false;
        PlayExpedition(selectedLesson);
    }

    private void DrawDifficultyChoice()
    {
        if (confirmNewMission)
        {
            HubHeading("Start a new mission?", StarfallCurriculum.Names[selectedLesson]);
            UiText("Your current mission will end. You keep your stars and colors.", new Rect(334, 300, 866, 130), 27, true, UiInk, TextAnchor.MiddleCenter);
            if (MenuButton("Go back", new Rect(334, 480, 420, 76), Cyan)) confirmNewMission = false;
            if (MenuButton("Start new mission", new Rect(780, 480, 420, 76), Gold, true, true)) RequestNewMission();
            return;
        }
        HubHeading("Where should we start?", StarfallCurriculum.Names[selectedLesson] + " · You can change this any time.");
        string[] names = { "Easy", "Medium" };
        string[] descriptions = { "Small steps. Visual help is always here.", "A wider range. Build on what you know." };
        if (selectedLesson == 2 || selectedLesson == 6 || selectedLesson == 7) descriptions = new[] { "Small missing parts, with visual clues.", "Practise all the number partners." };
        for (int i = 0; i < names.Length; i++)
        {
            Rect card = new Rect(334 + i * 446, 252, 420, 360); UiCard(card, Cyan, learningProfile.PracticeDifficulty == i);
            UiText(names[i], new Rect(card.x + 18, card.y + 20, 384, 46), 29, true);
            UiText(descriptions[i], new Rect(card.x + 18, card.y + 87, 384, 90), 23, false, UiMuted);
            UiText(StarfallCurriculum.Example(selectedLesson, i), new Rect(card.x + 18, card.y + 194, 384, 72), 30, true, UiBlue, TextAnchor.MiddleCenter);
            if (MenuButton(learningProfile.PracticeDifficulty == i ? "Selected" : "Choose", new Rect(card.x + 18, card.y + 284, 384, 56), Cyan, true, learningProfile.PracticeDifficulty == i))
            { learningProfile.PracticeDifficulty = i; SaveLearningProfile(); }
        }
        if (MenuButton("Practise 5 questions", new Rect(334, 658, 420, 76), Cyan)) StartStudySession(selectedLesson);
        if (MenuButton("Play maths mission", new Rect(780, 658, 420, 76), Gold, true, true)) RequestNewMission();
    }

    private void RecordAttempt(int value, bool correct, string kind = "answer", string inputMode = "")
    {
        if (kind == "answer" && RecordQueueActivityAnswer(value, correct, inputMode)) return;
        var record = new StarfallAttempt { Fact = question.FactKey, Topic = question.Lesson, Difficulty = question.Difficulty,
            Value = value, Correct = correct, FirstTry = questionAttempts == 0, Hint = questionHintVisible, Model = modelUsed,
            Demonstrated = demonstrationPending, Independent = correct && questionAttempts == 0 && !questionSupported,
            Seconds = Mathf.Round(Mathf.Clamp(Time.unscaledTime - questionStarted, 0, 3600) * 10) / 10,
            Assignment = string.IsNullOrEmpty(question.QueueItem) ? "free" : question.QueueItem,
            Kind = kind, InputMode = inputMode, Session = playSessionId, Mode = playSessionMode };
        if (kind == "answer") CountQueueAnswer(question, record.FirstTry);
        learningProfile.Attempts.Add(record);
        if (learningProfile.Attempts.Count > 5000) learningProfile.Attempts.RemoveAt(0);
        QueueCloudAttempt(record);
    }

    private void UpdateWorkedExample()
    {
        if (!questionExplained || guideOpen || visualSteps >= VisualStepTarget || Time.unscaledTime < demonstrationNextStep) return;
        visualSteps = Mathf.Min(VisualStepTarget, visualSteps + Mathf.Max(1, Mathf.CeilToInt(VisualStepTarget / 12f)));
        demonstrationNextStep = Time.unscaledTime + .45f;
    }

    private void TrySimilarQuestion()
    {
        if (!questionExplained || visualSteps < VisualStepTarget) return;
        int lesson = question.Lesson, level = question.Difficulty; string old = question.FactKey;
        // Demonstration is useful evidence of support, never a completed answer or a purchase.
        // An example requested before the first answer still leaves one assigned question.
        // After a graded miss the original already counted. Never grade the substitute as a set item.
        string waiting = questionAttempts == 0 ? question.QueueItem : null;
        RecordAttempt(0, false, "demonstration");
        var fact = learningProfile.Fact(old); fact.Supported++; fact.LastAnsweredDay = LocalDay; fact.ReviewOn = DateTime.Now.AddDays(1).ToString("yyyy-MM-dd");
        learningQuestion = StarfallCurriculum.NextPractice(learningProfile, lesson, level, UnityEngine.Random.Range(0, int.MaxValue), old, studySession ? studyFacts : null);
        if (studySession) studyFacts.Add(learningQuestion.Key);
        previousFactKey = learningQuestion.Key; AssignLearningQuestion(learningQuestion, level);
        bool practice = learningPractice; ResetLearningQuestion(practice);
        question.QueueItem = waiting;
        questionSupported = modelUsed = true;
        answerFeedback = "Your turn! Try this similar question. Help is here if you need it."; SaveLearningProfile();
    }

    private void DrawLearningDashboard()
    {
        var attempts = learningProfile.Attempts.Where(a => a.Kind == "answer").ToList();
        var first = attempts.Where(a => a.FirstTry).ToList();
        var timed = first.Where(a => a.Correct && a.Seconds > 0 && a.Seconds <= 180).Select(a => a.Seconds).OrderBy(x => x).ToList();
        int due = learningProfile.Facts.Count(f => StarfallCurriculum.ReviewDue(f));
        string[] values = { first.Count == 0 ? "—" : Mathf.RoundToInt(100f * first.Count(a => a.Correct) / first.Count) + "%", first.Count == 0 ? "—" : Mathf.RoundToInt(100f * first.Count(a => a.Hint || a.Model) / first.Count) + "%", timed.Count == 0 ? "—" : timed[timed.Count / 2].ToString("0.0") + "s", due.ToString() };
        string[] labels = { "Correct on first check", "Used a hint or model", "Typical correct time", "Facts due to revisit" };
        for (int i = 0; i < 4; i++)
        {
            Rect card = new Rect(334 + i * 219, 320, 209, 110); UiCard(card, Cyan);
            UiText(values[i], new Rect(card.x + 14, card.y + 6, 181, 48), 34, true, UiBlue);
            UiText(labels[i], new Rect(card.x + 14, card.y + 57, 181, 46), 18, false, UiMuted);
        }
        UiText("Recorded answers on this device · " + MenuCount(first.Count, "question") + " · Times over 3 minutes excluded", new Rect(334, 437, 866, 36), 18, false, UiMuted);
        Rect view = new Rect(334, 482, 866, 263);
        learningStatsScroll = GUI.BeginScrollView(view, learningStatsScroll, new Rect(0, 0, 842, StarfallCurriculum.Names.Length * 96), false, false, GUIStyle.none, GUIStyle.none);
        for (int position = 0; position < StarfallCurriculum.Path.Length; position++)
        {
            int i = StarfallCurriculum.Path[position];
            var topic = first.Where(a => a.Topic == i).ToList(); int correct = topic.Count(a => a.Correct);
            Rect row = new Rect(0, position * 96, 842, 84); UiCard(row, Cyan);
            UiText(StarfallCurriculum.Names[i], new Rect(16, row.y + 8, 240, 31), 22, true);
            UiText(topic.Count == 0 ? "No new checks yet" : correct + "/" + topic.Count + " first checks correct", new Rect(280, row.y + 8, 540, 31), 20, true, UiBlue);
            int strong = learningProfile.Facts.Count(f => f.Key.StartsWith(i + ":") && f.IndependentDays >= 3);
            UiText(learningProfile.Independent[i] + " independent · " + learningProfile.Supported[i] + " supported · " + strong + " facts recalled on 3+ days", new Rect(16, row.y + 46, 810, 30), 18, false, UiMuted);
        }
        GUI.EndScrollView(); DrawFriendlyScrollRail(view, ref learningStatsScroll, StarfallCurriculum.Names.Length * 96); HandleListDrag(ref learningStatsScroll, new Rect(view.x - 127, view.y, view.width, view.height), StarfallCurriculum.Names.Length * 96);
    }
}
