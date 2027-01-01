using System;
using UnityEngine;

// Work that teachers or a parent set for this learner: question sets and topic work,
// in one queue ordered by the server. While anything waits, the home menu offers Play instead of
// Learn maths, and every question inside the game comes from the front of the queue, however the
// child got into the game. Play runs a maths mission. Practice pages stay closed until the queue is
// empty; then the usual menu returns. The child is never told the questions are
// homework: no teacher names, counts or completion messages are shown in the game.
// Order and counting live in StarfallQueueState (Logic); this file connects it to the game.
public sealed partial class StarfallPlusGame
{
    private const float QueueRefreshSeconds = 60f;
    private readonly StarfallQueueState queueState = new StarfallQueueState();
    private float queueCheckedAt = -QueueRefreshSeconds;
    private bool loadingQueue;
    private int queueSession, attemptSequence;

    private bool HasAssignedWork => !gameOutdated && accountLearner.Length > 0 && !queueState.IsEmpty;
    private StarfallQueueItem QueueFront => queueState.Front;
    private bool PlayingAssignedWork => HasAssignedWork && !menuOpen && !studySession;
    private int QueueQuestionsLeft => queueState.QuestionsLeft;

    // Focus and resume can fire together. Let the usual cloud update start one request.
    private void RequestQueueUpdate()
    {
        if (!loadingQueue) queueCheckedAt = -QueueRefreshSeconds;
    }

    private void RefreshAssignedQueue(bool force = false)
    {
        if (!CanPersistProgress || gameOutdated || signingOut || !SignedIn || accountLearner.Length == 0 || loadingQueue) return;
        if (!force && Time.unscaledTime - queueCheckedAt < QueueRefreshSeconds) return;
        loadingQueue = true;
        queueCheckedAt = Time.unscaledTime;
        StartCoroutine(FetchAssignedQueue());
    }

    private System.Collections.IEnumerator FetchAssignedQueue()
    {
        string learner = accountLearner;
        int session = queueSession;
        int sequence = attemptSequence;
        var pendingAtRequest = cloudAttempts.ToArray();
        // Failures keep the last known queue, also without internet; the learner never sees a connection message for this.
        yield return OnlineRequest("/rest/v1/rpc/student_queue", Body("learner", learner), text =>
        {
            if (session != queueSession || learner != accountLearner || gameOutdated || signingOut) return;
            StarfallQueue parsed = null;
            try { parsed = JsonUtility.FromJson<StarfallQueue>(text); } catch (ArgumentException) { }
            if (parsed?.items == null) return;
            // Trust the server after uploads settle. Preserve the run of any question already on screen.
            if (pendingAtRequest.Length == 0 && sequence == attemptSequence && menuOpen && !studySession && currentActivity == null)
                queueState.Clear();
            ApplyAssignedQueue(parsed.items, pendingAtRequest);
        }, failed: _ => { });
        if (session == queueSession) loadingQueue = false;
    }

    private void ApplyAssignedQueue(StarfallQueueItem[] items, StarfallAttempt[] pendingAtRequest)
    {
        queueState.Apply(items, pendingAtRequest);
        SaveAssignedQueue();
        // Work that arrives while the child browses practice pages brings them back to Play. A practice
        // round or activity already under way may finish first.
        if (HasAssignedWork && menuOpen && !studySession && currentActivity == null && IsPracticePage(hubPage)) NavigateHub(HubPage.Home);
    }

    private void ClearAssignedQueue()
    {
        queueSession++;
        loadingQueue = false;
        queueState.Clear();
        queueCheckedAt = -QueueRefreshSeconds;
    }

    private static bool IsPracticePage(HubPage page) => page == HubPage.Galaxy || page == HubPage.Lesson ||
        page == HubPage.Difficulty || page == HubPage.ClassActivities;

    // Continues the mission under way, or starts one on the topic of the next question.
    private void StartAssignedPlay()
    {
        if (CanContinueMission) ResumeExpedition();
        else PlayExpedition(queueState.PlayTopic);
        RefreshAssignedQueue(true);
    }

    // The next adventure question from the front of the queue, if it supplies one.
    private bool TakeQueueQuestion(out MathQuestion next)
    {
        next = default;
        var front = QueueFront;
        if (!PlayingAssignedWork) return false;
        if (front.kind == "set")
        {
            int stage = queueState.FrontStage;
            if (stage >= front.questions.Length) return false;
            var source = front.questions[stage].ToQuestion(stage);
            next = LearningQuestionData(source, 0);
            next.Activity = front.id; next.Run = queueState.Run; next.Stage = stage;
            learningQuestion = source;
            return true;
        }
        learningQuestion = StarfallCurriculum.NextPractice(learningProfile, front.topic, front.difficulty, UnityEngine.Random.Range(0, int.MaxValue), previousFactKey);
        next = LearningQuestionData(learningQuestion, front.difficulty);
        next.QueueItem = front.id;
        return true;
    }

    // A question-set question gets one graded try, like the Group activities screen. Later tries on
    // the same question are ordinary supported practice, so the purchase can still be finished.
    private bool RecordQueueActivityAnswer(int value, bool correct, string inputMode)
    {
        if (string.IsNullOrEmpty(question.Activity) || questionAttempts != 0) return false;
        QueueCloudAttempt(new StarfallAttempt {
            Kind = "activity_answer", Activity = question.Activity, Session = question.Run, Stage = question.Stage,
            Mode = playSessionMode, Topic = question.Lesson, Difficulty = 0, Fact = question.FactKey, FirstTry = true,
            Correct = correct, Independent = correct && !questionSupported && !questionHintVisible && !modelUsed, Hint = questionHintVisible, Model = modelUsed,
            Value = value, InputMode = inputMode, Seconds = Mathf.Round(Mathf.Clamp(Time.unscaledTime - questionStarted, 0, 3600) * 10) / 10 });
        SaveQueueProgress(queueState.AdvanceServedSet(question.Activity, question.Run, question.Stage));
        return true;
    }

    // Topic work counts first-try answers to its own questions.
    private void CountQueueAnswer(MathQuestion answered, bool firstTry)
    {
        if (firstTry && !string.IsNullOrEmpty(answered.QueueItem)) SaveQueueProgress(queueState.AdvanceServedTopic(answered.QueueItem));
    }

    // When an item finishes, the adventure simply carries on; the child is not told work has ended.
    private void SaveQueueProgress(bool finishedItem)
    {
        SaveAssignedQueue();
        if (finishedItem) RefreshAssignedQueue(true);
    }
}
