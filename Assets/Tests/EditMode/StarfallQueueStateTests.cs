using NUnit.Framework;
using UnityEngine;

public sealed class StarfallQueueStateTests
{
    private static StarfallQueueItem Set(string id, int stage = 0, string run = "") => new StarfallQueueItem
    {
        kind = "set", id = id, run = run, stage = stage, remaining = 3 - stage,
        questions = new[]
        {
            new StarfallActivityQuestion { left = 9, op = "-", right = 4 },
            new StarfallActivityQuestion { left = 3, op = "*", right = 4 },
            new StarfallActivityQuestion { left = 12, op = "/", right = 3 }
        }
    };

    private static StarfallQueueItem Topic(string id, int remaining) => new StarfallQueueItem { kind = "topic", id = id, topic = 3, difficulty = 1, remaining = remaining };
    private static StarfallQueueItem Other(string id, int remaining) => new StarfallQueueItem { kind = "topic", id = id, topic = 1, difficulty = 0, remaining = remaining };
    // Quiet focus was removed; a queue saved by an older build may still hold one.
    private static StarfallQueueItem OldFocus(string id) => new StarfallQueueItem { kind = "focus", id = id, topic = 1, remaining = 3 };

    [Test]
    public void KeepsServerOrderAndDropsInvalidItems()
    {
        var state = new StarfallQueueState();
        var broken = new StarfallQueueItem { kind = "topic", id = "bad", topic = 99, remaining = 2 };
        state.Apply(new[] { Other("o", 4), null, broken, OldFocus("f"), Set("s"), Topic("t", 2) });
        Assert.AreEqual(new[] { "o", "s", "t" }, System.Array.ConvertAll(state.Items, i => i.id));
        Assert.AreEqual(4 + 3 + 2, state.QuestionsLeft);
    }

    [Test]
    public void QuestionSetMovesStageByStageThenHandsOverToTheNextItem()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Set("s"), Topic("t", 2) });
        Assert.AreEqual(32, state.Run.Length, "A new set run needs a 32-character id for the server.");
        string run = state.Run;
        Assert.IsFalse(state.Advance("s"));
        Assert.AreEqual(1, state.FrontStage);
        Assert.AreEqual(run, state.Run, "One set keeps one run.");
        Assert.IsFalse(state.Advance("t"), "Only the front item counts answers.");
        state.Advance("s");
        Assert.IsTrue(state.Advance("s"));
        Assert.AreEqual("t", state.Front.id);
        Assert.AreEqual("", state.Run, "Topic work has no set run.");
        state.Advance("t");
        Assert.IsTrue(state.Advance("t"));
        Assert.IsTrue(state.IsEmpty);
        Assert.AreEqual(0, state.QuestionsLeft);
    }

    [Test]
    public void ResumesTheServerRunOfAStartedSet()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Set("s", 1, new string('a', 32)) });
        Assert.AreEqual(new string('a', 32), state.Run);
        Assert.AreEqual(1, state.FrontStage);
        Assert.AreEqual(2, state.FrontLeft);
    }

    [Test]
    public void KeepsLocalProgressWhileAnswersAreStillUploading()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Topic("t", 5) });
        state.Advance("t"); state.Advance("t");
        state.Apply(new[] { Topic("t", 5) });
        Assert.AreEqual(3, state.FrontLeft, "A copy fetched before the uploads arrived must not undo them.");
        state.Apply(new[] { Topic("t", 4) });
        Assert.AreEqual(3, state.FrontLeft, "One upload arrived; the other is still counted here.");
        state.Apply(new[] { Topic("t", 3) });
        Assert.AreEqual(0, state.LocalDone);
        Assert.AreEqual(3, state.FrontLeft);

        var set = new StarfallQueueState();
        set.Apply(new[] { Set("s") });
        string run = set.Run;
        set.Advance("s");
        set.Apply(new[] { Set("s") });
        Assert.AreEqual(1, set.FrontStage);
        Assert.AreEqual(run, set.Run, "The run made here is kept until the server knows it.");
    }

    [Test]
    public void FinishedWorkDoesNotComeBackFromAStaleCopy()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Topic("t", 1), Other("f", 2) });
        Assert.IsTrue(state.Advance("t"));
        state.Apply(new[] { Topic("t", 1), Other("f", 2) });
        Assert.AreEqual("f", state.Front.id);
        state.Apply(new[] { Other("f", 2) });
        state.Apply(new[] { Topic("t", 1), Other("f", 2) });
        Assert.AreEqual("t", state.Front.id, "Once the server has dropped an item, a new item with that id is shown again.");
    }

    [Test]
    public void PlayUsesTheTopicOfTheNextQuestion()
    {
        var state = new StarfallQueueState();
        Assert.AreEqual(0, state.PlayTopic);
        state.Apply(new[] { Set("s"), Other("f", 2) });
        Assert.AreEqual(1, state.PlayTopic, "9 - 4 is subtraction.");
        state.Advance("s");
        Assert.AreEqual(3, state.PlayTopic, "3 x 4 is multiplication.");
        state.Advance("s"); state.Advance("s");
        Assert.AreEqual(1, state.PlayTopic, "The topic item's own topic.");
    }

    [Test]
    public void ProgressMadeOfflineSurvivesARestart()
    {
        var before = new StarfallQueueState();
        before.Apply(new[] { Topic("t", 1), Set("s"), Other("f", 2) });
        before.Advance("t"); before.Advance("s");
        string json = JsonUtility.ToJson(before.Save());

        var after = new StarfallQueueState();
        after.Restore(JsonUtility.FromJson<StarfallSavedQueue>(json));
        Assert.AreEqual("s", after.Front.id);
        Assert.AreEqual(1, after.FrontStage, "The answered question must not be asked again.");
        Assert.AreEqual(before.Run, after.Run, "Answers to one set stay in one run.");
        Assert.AreEqual(before.QuestionsLeft, after.QuestionsLeft);
        after.Apply(new[] { Topic("t", 1), Set("s"), Other("f", 2) });
        Assert.AreEqual("s", after.Front.id, "Finished work stays finished until its answers arrive.");
        Assert.AreEqual(1, after.FrontStage);
    }

    [Test]
    public void ADamagedSavedQueueIsIgnored()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Topic("t", 3) });
        state.Restore(null);
        Assert.IsTrue(state.IsEmpty);
        state.Restore(new StarfallSavedQueue { items = new[] { null, new StarfallQueueItem { kind = "other", id = "x", remaining = 1 }, Topic("t", 2) }, done = 9 });
        Assert.AreEqual(2, state.FrontLeft, "Progress counted for another item must not be used here.");
        state.Restore(new StarfallSavedQueue { items = new[] { Topic("t", 2) }, done = 9 });
        Assert.IsTrue(state.IsEmpty);
    }

    [Test]
    public void ClearForgetsEverything()
    {
        var state = new StarfallQueueState();
        state.Apply(new[] { Set("s") });
        state.Advance("s");
        state.Clear();
        Assert.IsTrue(state.IsEmpty);
        Assert.AreEqual(0, state.LocalDone);
        Assert.AreEqual("", state.Run);
    }

    [Test]
    public void ReadsTheServerReply()
    {
        // The shape public.student_queue returns; the learner's copy has no adult names or titles.
        const string reply = "{\"items\":[{\"kind\":\"set\",\"id\":\"0b1c\",\"topic\":0,\"difficulty\":0,\"intensity\":0,\"remaining\":2," +
            "\"questions\":[{\"left\":9,\"op\":\"-\",\"right\":4},{\"left\":3,\"op\":\"+\",\"right\":4}],\"run\":\"\",\"stage\":0}," +
            "{\"kind\":\"topic\",\"id\":\"9f2e\",\"topic\":4,\"difficulty\":2,\"intensity\":0,\"remaining\":5,\"questions\":[],\"run\":\"\",\"stage\":0}," +
            "{\"kind\":\"focus\",\"id\":\"77aa\",\"topic\":1,\"difficulty\":0,\"intensity\":2,\"remaining\":5,\"questions\":[],\"run\":\"\",\"stage\":0}]}";
        var parsed = JsonUtility.FromJson<StarfallQueue>(reply);
        var state = new StarfallQueueState();
        state.Apply(parsed.items);
        Assert.AreEqual(2, state.Items.Length);
        Assert.AreEqual(5, state.Items[0].questions[0].Answer);
        Assert.AreEqual(4, state.Items[1].topic);
        Assert.AreEqual(2, state.Items[1].difficulty);
        Assert.AreEqual("0.2.0", JsonUtility.FromJson<StarfallGameSupport>("{\"min_version\":\"0.2.0\"}").min_version);
    }
}
