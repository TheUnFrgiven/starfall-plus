using System;
using UnityEngine;

// Work that teachers or a parent set for this learner: question sets, topic work and quiet focus,
// in one queue ordered by the server. While anything waits, the home menu offers Play instead of
// Learn maths and Infinite. Play runs the adventure and its questions come from the front of the
// queue; when the queue is empty the usual menu returns. The child is never told the questions are
// homework: no teacher names, counts or completion messages are shown in the game.
[Serializable]
public sealed class StarfallQueueItem
{
    public string kind = "", id = "", title = "", teacher = "", run = "";
    public int topic, difficulty, intensity, remaining, stage;
    public StarfallActivityQuestion[] questions;

    public bool IsValid
    {
        get
        {
            if (string.IsNullOrEmpty(id) || id.Length > 40 || remaining <= 0) return false;
            if (kind == "set")
                return questions != null && questions.Length >= 1 && questions.Length <= 20 && stage >= 0 && stage < questions.Length &&
                    Array.TrueForAll(questions, q => q != null && q.IsValid) && (string.IsNullOrEmpty(run) || run.Length == 32);
            if (kind == "topic" || kind == "focus")
                return topic >= 0 && topic < StarfallCurriculum.Names.Length && difficulty >= 0 && difficulty <= 2 &&
                    (kind == "topic" || intensity >= 1 && intensity <= 3);
            return false;
        }
    }

    // Quiet focus keeps its light, medium or strong share of questions while it is at the front.
    public float Share => intensity == 1 ? .25f : intensity == 3 ? .6f : .4f;
}

[Serializable] public sealed class StarfallQueue { public StarfallQueueItem[] items; }

public sealed partial class StarfallPlusGame
{
    private const float QueueRefreshSeconds = 60f;
    private StarfallQueueItem[] assignedQueue = Array.Empty<StarfallQueueItem>();
    private float queueCheckedAt = -QueueRefreshSeconds;
    private bool loadingQueue, assignedPlay;
    // Answers given to the front item since the queue was last fetched, and the question-set run in use.
    private int queueLocalDone;
    private string queueRun = "";
    // Items finished here whose last answers may not have reached the server yet.
    private readonly System.Collections.Generic.HashSet<string> queueFinished = new System.Collections.Generic.HashSet<string>();

    private bool HasAssignedWork => SignedIn && accountLearner.Length > 0 && assignedQueue.Length > 0;
    private StarfallQueueItem QueueFront => assignedQueue.Length > 0 ? assignedQueue[0] : null;
    private bool PlayingAssignedWork => assignedPlay && !menuOpen && QueueFront != null;
    private int QueueFrontLeft => QueueFront == null ? 0 : Mathf.Max(0, QueueFront.remaining - queueLocalDone);

    private int QueueQuestionsLeft
    {
        get
        {
            int total = 0;
            for (int i = 0; i < assignedQueue.Length; i++) total += i == 0 ? QueueFrontLeft : assignedQueue[i].remaining;
            return total;
        }
    }

    private void RefreshAssignedQueue(bool force = false)
    {
        if (!CanPersistProgress || !SignedIn || accountLearner.Length == 0 || loadingQueue) return;
        if (!force && Time.unscaledTime - queueCheckedAt < QueueRefreshSeconds) return;
        loadingQueue = true;
        queueCheckedAt = Time.unscaledTime;
        StartCoroutine(FetchAssignedQueue());
    }

    private System.Collections.IEnumerator FetchAssignedQueue()
    {
        string learner = accountLearner;
        // Failures keep the last known queue; the learner never sees a connection message for this.
        yield return OnlineRequest("/rest/v1/rpc/student_queue", Body("learner", learner), text =>
        {
            if (learner != accountLearner) return;
            StarfallQueue parsed = null;
            try { parsed = JsonUtility.FromJson<StarfallQueue>(text); } catch (ArgumentException) { }
            if (parsed?.items == null) return;
            ApplyAssignedQueue(Array.FindAll(parsed.items, item => item != null && item.IsValid));
        }, failed: _ => { });
        loadingQueue = false;
    }

    // Answers still on their way to the server must not be asked again, so progress on the same
    // front item is kept when a fresher copy of the queue arrives.
    private void ApplyAssignedQueue(StarfallQueueItem[] items)
    {
        var old = QueueFront;
        int oldLeft = QueueFrontLeft, oldStage = old == null ? 0 : old.stage + queueLocalDone;
        string oldRun = queueRun;
        queueFinished.RemoveWhere(id => !Array.Exists(items, item => item.id == id));
        assignedQueue = Array.FindAll(items, item => !queueFinished.Contains(item.id));
        queueLocalDone = 0;
        var front = QueueFront;
        if (front == null) { queueRun = ""; return; }
        if (old != null && old.id == front.id)
        {
            queueLocalDone = front.kind == "set" ? Mathf.Max(0, oldStage - front.stage) : Mathf.Max(0, front.remaining - oldLeft);
            queueRun = front.kind == "set" && string.IsNullOrEmpty(front.run) ? oldRun : front.run;
        }
        else queueRun = front.run;
        if (front.kind == "set" && string.IsNullOrEmpty(queueRun)) queueRun = Guid.NewGuid().ToString("N");
        if (QueueFrontLeft <= 0) FinishQueueFront();
    }

    private void ClearAssignedQueue()
    {
        assignedQueue = Array.Empty<StarfallQueueItem>();
        assignedPlay = false;
        queueLocalDone = 0;
        queueRun = "";
        queueFinished.Clear();
        queueCheckedAt = -QueueRefreshSeconds;
    }

    private void StartAssignedPlay()
    {
        PlayExpedition(InfiniteExpedition);
        assignedPlay = true;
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
            int stage = front.stage + queueLocalDone;
            if (stage >= front.questions.Length) return false;
            var source = ActivityQuestionData(front.questions[stage], stage);
            next = LearningQuestionData(source, 0);
            next.Activity = front.id; next.Run = queueRun; next.Stage = stage;
            learningQuestion = source;
            return true;
        }
        if (front.kind == "focus" && UnityEngine.Random.value >= front.Share) return false;
        learningQuestion = StarfallCurriculum.NextPractice(learningProfile, front.topic, front.difficulty, UnityEngine.Random.Range(0, int.MaxValue), previousFactKey);
        next = LearningQuestionData(learningQuestion, front.difficulty, front.kind == "focus" ? front.id : "");
        next.QueueItem = front.id;
        return true;
    }

    // A question-set equation shown with the adventure's usual choices, hint and worked example.
    private static StarfallQuestion ActivityQuestionData(StarfallActivityQuestion item, int seed)
    {
        char op = item.op == "-" ? '-' : item.op == "*" ? '*' : item.op == "/" ? '/' : '+';
        int a = item.left, b = item.right, answer = item.Answer;
        string sign = op == '*' ? "×" : op == '/' ? "÷" : op == '-' ? "−" : "+";
        string hint = op == '+' ? "Start at " + a + ". Count on " + b + "." : op == '-' ? "Start with " + a + ". Take away " + b + " and count what remains." :
            op == '*' ? "Make " + a + " equal groups of " + b + "." : "Share " + a + " equally into " + b + " groups.";
        var random = new System.Random(a * 7919 + b * 104729 + seed);
        int[] choices = new int[4]; int slot = random.Next(4);
        var used = new System.Collections.Generic.HashSet<int> { answer };
        for (int i = 0; i < 4; i++)
        {
            if (i == slot) { choices[i] = answer; continue; }
            int candidate = Math.Max(0, answer + random.Next(-5, 6));
            while (!used.Add(candidate)) candidate = (candidate + 1) % (Math.Max(10, answer + 5) + 1);
            choices[i] = candidate;
        }
        return new StarfallQuestion { Lesson = item.Topic, First = a, Second = b, Answer = answer, Result = answer, Operation = op,
            Key = item.Topic + ":" + a + op + b, Prompt = a + " " + sign + " " + b + " = ?", Hint = hint,
            Explanation = a + " " + sign + " " + b + " = " + answer, Choices = choices };
    }

    // A question-set question gets one graded try, like the Group activities screen. Later tries on
    // the same question are ordinary supported practice, so the purchase can still be finished.
    private bool RecordQueueActivityAnswer(int value, bool correct, string inputMode)
    {
        if (string.IsNullOrEmpty(question.Activity) || questionAttempts != 0) return false;
        QueueCloudAttempt(new StarfallAttempt {
            Kind = "activity_answer", Activity = question.Activity, Session = question.Run, Stage = question.Stage,
            Mode = playSessionMode, Topic = question.Lesson, Difficulty = 0, Fact = question.FactKey, FirstTry = true,
            Correct = correct, Independent = correct && !questionHintVisible && !modelUsed, Hint = questionHintVisible, Model = modelUsed,
            Value = value, InputMode = inputMode, Seconds = Mathf.Round(Mathf.Clamp(Time.unscaledTime - questionStarted, 0, 3600) * 10) / 10 });
        AdvanceQueue(question.Activity);
        return true;
    }

    // Topic work and focus count first-try answers to their own questions.
    private void CountQueueAnswer(MathQuestion answered, bool firstTry)
    {
        if (firstTry && !string.IsNullOrEmpty(answered.QueueItem)) AdvanceQueue(answered.QueueItem);
    }

    private void AdvanceQueue(string itemId)
    {
        var front = QueueFront;
        if (front == null || front.id != itemId) return;
        queueLocalDone++;
        if (QueueFrontLeft <= 0) FinishQueueFront();
    }

    private void FinishQueueFront()
    {
        if (assignedQueue.Length == 0) return;
        queueFinished.Add(assignedQueue[0].id);
        var rest = new StarfallQueueItem[assignedQueue.Length - 1];
        Array.Copy(assignedQueue, 1, rest, 0, rest.Length);
        assignedQueue = rest;
        queueLocalDone = 0;
        queueRun = QueueFront?.kind == "set" ? (string.IsNullOrEmpty(QueueFront.run) ? Guid.NewGuid().ToString("N") : QueueFront.run) : "";
        // The adventure simply carries on with ordinary questions; the child is not told work has ended.
        if (assignedQueue.Length == 0) assignedPlay = false;
        RefreshAssignedQueue(true);
    }
}
