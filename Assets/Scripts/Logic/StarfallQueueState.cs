using System;
using System.Collections.Generic;
using System.Linq;

// Keep progress by item so a server refresh can insert work ahead of a question already in play.
public sealed class StarfallQueueState
{
    private sealed class Progress
    {
        // Left is the length of the suffix, including any stages already uploaded out of order.
        public int Left;
        public readonly HashSet<int> Received = new HashSet<int>();
        public string Run = "";
    }

    private readonly Dictionary<string, Progress> progress = new Dictionary<string, Progress>();

    public StarfallQueueItem[] Items { get; private set; } = Array.Empty<StarfallQueueItem>();
    public StarfallQueueItem Front => Items.Length > 0 ? Items[0] : null;
    public bool IsEmpty => Items.Length == 0;
    public int FrontLeft => Front == null ? 0 : progress[Front.id].Left;
    public int LocalDone => Front == null ? 0 : Front.remaining - FrontLeft;
    public int FrontStage => Front == null ? 0 : Front.stage + LocalDone;
    public string Run => Front == null ? "" : progress[Front.id].Run;
    public int PlayTopic => Front == null ? 0 : Front.kind == "set" ? Front.questions[FrontStage].Topic : Front.topic;
    public int QuestionsLeft => Items.Sum(item => progress[item.id].Left - progress[item.id].Received.Count);

    public void Apply(StarfallQueueItem[] items, IEnumerable<StarfallAttempt> pending = null)
    {
        var waiting = (items ?? Array.Empty<StarfallQueueItem>()).Where(item => item != null && item.IsValid).ToArray();
        var pendingByActivity = (pending ?? Enumerable.Empty<StarfallAttempt>())
            .Where(answer => answer.Kind == "activity_answer" && !string.IsNullOrEmpty(answer.Activity) && answer.Session?.Length == 32)
            .ToLookup(answer => answer.Activity);

        foreach (var id in progress.Keys.Except(waiting.Select(item => item.id)).ToArray()) progress.Remove(id);
        foreach (var item in waiting)
        {
            progress.TryGetValue(item.id, out var previous);
            if (previous?.Left == 0 && (string.IsNullOrEmpty(item.run) || string.IsNullOrEmpty(previous.Run) || item.run == previous.Run)) continue;
            var current = new Progress { Left = item.remaining };
            if (item.kind == "set")
            {
                current.Run = string.IsNullOrEmpty(item.run) ? previous?.Run ?? "" : item.run;
                RestoreSetProgress(item, current, pendingByActivity[item.id]);
            }
            if (previous != null && previous.Run == current.Run)
                current.Left = Math.Min(current.Left, previous.Left);
            if (item.kind == "set")
            {
                if (previous != null && previous.Run == current.Run) current.Received.UnionWith(previous.Received);
                current.Received.UnionWith(item.answeredStages ?? Array.Empty<int>());
                SkipReceived(item, current);
            }
            progress[item.id] = current;
        }
        Items = waiting.Where(item => progress[item.id].Left > 0).ToArray();
    }

    private static void RestoreSetProgress(StarfallQueueItem item, Progress current, IEnumerable<StarfallAttempt> pending)
    {
        foreach (var run in pending.GroupBy(answer => answer.Session))
        {
            if (current.Run.Length > 0 && current.Run != run.Key) continue;
            var stages = new HashSet<int>(run.Select(answer => answer.Stage));
            int next = item.stage;
            while (next < item.questions.Length && stages.Contains(next)) next++;
            if (next == item.stage) continue;
            current.Run = run.Key;
            current.Received.UnionWith(stages);
            current.Left = item.questions.Length - next;
        }
        if (current.Run.Length == 0) current.Run = Guid.NewGuid().ToString("N");
    }

    // Only the front item can supply a new question. A served question can be answered after a reorder.
    public bool AdvanceServedTopic(string itemId)
    {
        var item = Array.Find(Items, candidate => candidate.id == itemId && candidate.kind != "set");
        return item != null && AdvanceItem(item);
    }

    public bool AdvanceServedSet(string itemId, string run, int stage)
    {
        var item = Array.Find(Items, candidate => candidate.id == itemId && candidate.kind == "set");
        return item != null && progress[itemId].Run == run &&
            item.questions.Length - progress[itemId].Left == stage && AdvanceItem(item);
    }

    private static void SkipReceived(StarfallQueueItem item, Progress current)
    {
        int length = item.questions.Length;
        current.Received.RemoveWhere(n => n < length - current.Left || n >= length);
        while (current.Left > 0 && current.Received.Remove(length - current.Left)) current.Left--;
    }

    private bool AdvanceItem(StarfallQueueItem item)
    {
        var current = progress[item.id];
        current.Left--;
        if (item.kind == "set") SkipReceived(item, current);
        if (current.Left > 0) return false;
        Items = Array.FindAll(Items, candidate => candidate.id != item.id);
        return true;
    }

    // Store effective counts and run IDs on each item, even if a refresh moved it back.
    // Older readers still understand this shape, with no extra progress to add to the front.
    public StarfallSavedQueue Save()
    {
        return new StarfallSavedQueue {
            items = Items.Select(item => new StarfallQueueItem {
                id = item.id, kind = item.kind, topic = item.topic, difficulty = item.difficulty,
                answeredStages = progress[item.id].Received.ToArray(),
                questions = item.questions, run = progress[item.id].Run, remaining = progress[item.id].Left,
                stage = item.kind == "set" ? item.questions.Length - progress[item.id].Left : 0
            }).ToArray(),
            finished = progress.Where(pair => pair.Value.Left == 0).Select(pair => pair.Key).ToArray()
        };
    }

    public void Restore(StarfallSavedQueue saved)
    {
        Clear();
        if (saved?.items == null) return;
        Apply(saved.items);
        foreach (string id in saved.finished ?? Array.Empty<string>())
            if (!string.IsNullOrEmpty(id)) progress[id] = new Progress();
        // Pre-update saves recorded progress separately and only for the original front.
        if (Front != null && Front == saved.items[0] && FrontLeft > 0)
        {
            var current = progress[Front.id];
            current.Left -= Math.Clamp(saved.done, 0, current.Left);
            if (Front.kind == "set" && saved.run?.Length == 32) current.Run = saved.run;
        }
        Items = Array.FindAll(Items, item => progress[item.id].Left > 0);
    }

    public void Clear()
    {
        Items = Array.Empty<StarfallQueueItem>();
        progress.Clear();
    }
}
