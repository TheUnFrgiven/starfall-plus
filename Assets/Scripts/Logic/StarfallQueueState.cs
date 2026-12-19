using System;
using System.Collections.Generic;

// The learner's queue of teacher work and the progress made on its front item since the queue was
// last fetched. The game owns fetching, menus and questions; this class only keeps the order and counts.
public sealed class StarfallQueueState
{
    // Items finished on this device whose last answers may not have reached the server yet.
    private readonly HashSet<string> finished = new HashSet<string>();

    public StarfallQueueItem[] Items { get; private set; } = Array.Empty<StarfallQueueItem>();
    // Answers given to the front item since the last fetch.
    public int LocalDone { get; private set; }
    // The question-set run in use, so answers to one set join one run on the server.
    public string Run { get; private set; } = "";

    public StarfallQueueItem Front => Items.Length > 0 ? Items[0] : null;
    public bool IsEmpty => Items.Length == 0;
    public int FrontLeft => Front == null ? 0 : Math.Max(0, Front.remaining - LocalDone);
    public int FrontStage => Front == null ? 0 : Front.stage + LocalDone;
    // The maths mission that suits the front item: its topic, or the topic of a set's next question.
    public int PlayTopic => Front == null ? 0 : Front.kind == "set" ? Front.questions[Math.Min(FrontStage, Front.questions.Length - 1)].Topic : Front.topic;

    public int QuestionsLeft
    {
        get
        {
            int total = 0;
            for (int i = 0; i < Items.Length; i++) total += i == 0 ? FrontLeft : Items[i].remaining;
            return total;
        }
    }

    // Takes a fresh copy from the server. Answers still on their way must not be asked again, so
    // progress on the same front item is kept and items finished here stay finished.
    public void Apply(StarfallQueueItem[] items)
    {
        items = Array.FindAll(items ?? Array.Empty<StarfallQueueItem>(), item => item != null && item.IsValid);
        var old = Front;
        int oldLeft = FrontLeft, oldStage = FrontStage;
        string oldRun = Run;
        finished.RemoveWhere(id => !Array.Exists(items, item => item.id == id));
        Items = Array.FindAll(items, item => !finished.Contains(item.id));
        LocalDone = 0;
        var front = Front;
        if (front == null) { Run = ""; return; }
        if (old != null && old.id == front.id)
        {
            LocalDone = front.kind == "set" ? Math.Max(0, oldStage - front.stage) : Math.Max(0, front.remaining - oldLeft);
            Run = front.kind == "set" && string.IsNullOrEmpty(front.run) ? oldRun : front.run;
        }
        else Run = front.run;
        if (front.kind == "set" && string.IsNullOrEmpty(Run)) Run = NewRun();
        if (FrontLeft <= 0) FinishFront();
    }

    // Counts one answer to the front item. Returns true when that answer finished it.
    public bool Advance(string itemId)
    {
        if (Front == null || Front.id != itemId) return false;
        LocalDone++;
        if (FrontLeft > 0) return false;
        FinishFront();
        return true;
    }

    public StarfallSavedQueue Save()
    {
        var done = new string[finished.Count];
        finished.CopyTo(done);
        return new StarfallSavedQueue { items = Items, finished = done, done = LocalDone, run = Run };
    }

    // Brings back a queue kept on the device, so questions answered offline are not asked again.
    public void Restore(StarfallSavedQueue saved)
    {
        Clear();
        if (saved?.items == null) return;
        foreach (string id in saved.finished ?? Array.Empty<string>()) finished.Add(id);
        Items = Array.FindAll(saved.items, item => item != null && item.IsValid && !finished.Contains(item.id));
        if (Front == null) return;
        bool sameFront = Front == saved.items[0];
        LocalDone = sameFront ? Math.Max(0, saved.done) : 0;
        Run = sameFront && !string.IsNullOrEmpty(saved.run) ? saved.run : Front.run;
        if (Front.kind == "set" && string.IsNullOrEmpty(Run)) Run = NewRun();
        if (FrontLeft <= 0) FinishFront();
    }

    public void Clear()
    {
        Items = Array.Empty<StarfallQueueItem>();
        LocalDone = 0;
        Run = "";
        finished.Clear();
    }

    private void FinishFront()
    {
        if (Items.Length == 0) return;
        finished.Add(Items[0].id);
        var rest = new StarfallQueueItem[Items.Length - 1];
        Array.Copy(Items, 1, rest, 0, rest.Length);
        Items = rest;
        LocalDone = 0;
        var front = Front;
        Run = front?.kind == "set" ? (string.IsNullOrEmpty(front.run) ? NewRun() : front.run) : "";
    }

    private static string NewRun() => Guid.NewGuid().ToString("N");
}
