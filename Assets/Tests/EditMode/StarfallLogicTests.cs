using System.Linq;
using NUnit.Framework;

public sealed class StarfallLogicTests
{
    [Test]
    public void EveryStageHasFiveDistinctTopicsAndValidQuickPuzzles()
    {
        CollectionAssert.AreEquivalent(Enumerable.Range(0, 25), StarfallCurriculum.Path);
        Assert.AreEqual(5, StarfallCurriculum.Stages.Length);
        var profile = new StarfallLearningProfile { PracticeDifficulty = 2 };
        profile.Validate();
        Assert.AreEqual(1, profile.PracticeDifficulty);
        Assert.AreEqual(14, profile.SuggestedLesson());
        foreach (int topic in StarfallCurriculum.Path)
        for (int difficulty = 0; difficulty <= 1; difficulty++)
        {
            var facts = new System.Collections.Generic.HashSet<string>();
            for (int i = 0; i < 5; i++)
            {
                var q = StarfallCurriculum.NextPractice(profile, topic, difficulty, 121 + i, "", facts);
                Assert.IsTrue(facts.Add(q.Key), "Duplicate in round " + topic);
            }
            for (int seed = 0; seed < 200; seed++)
            {
                var q = StarfallCurriculum.CreateSkill(topic, difficulty, seed);
                Assert.AreEqual(1, q.Choices.Count(c => c == q.Answer));
                Assert.AreEqual(q.Choices.Length, q.Choices.Distinct().Count());
                Assert.IsTrue(q.Key.StartsWith(topic + ":") && q.Prompt.Contains("?"));
                int a = q.First, b = q.Second;
                if (topic == 23)
                {
                    var values = new[] { a + b, a - b, a * b, a % b == 0 ? a / b : -1 };
                    Assert.AreEqual(1, values.Count(v => v == q.Result));
                    Assert.AreEqual(q.Result, values[q.Answer]);
                }
                else if (topic == 24) Assert.AreEqual(q.Answer == 1, q.Prompt.Contains("= " + q.Result + " "));
                else if (topic == 17) Assert.AreEqual(a % 2, q.Answer);
                else if (topic == 15) Assert.AreEqual(q.Prompt.StartsWith("Bigger") ? System.Math.Max(a, b) : System.Math.Min(a, b), q.Answer);
                else
                {
                    int result = q.Operation == '+' ? a + b : q.Operation == '-' ? a - b : q.Operation == '*' ? a * b : a / b;
                    Assert.AreEqual(result, q.Result);
                    Assert.AreEqual(q.MissingNumber ? b : result, q.Answer);
                }
            }
        }
    }

    [Test]
    public void TopicStarsRequireIndependentWorkOnSeparateDays()
    {
        var p = new StarfallLearningProfile();
        p.CompleteRound(14, 3, "2026-01-01"); Assert.AreEqual(1, p.TopicStars[14]);
        p.CompleteRound(14, 4, "2026-01-02");
        p.CompleteRound(14, 5, "2026-01-02"); Assert.AreEqual(2, p.TopicStars[14]);
        Assert.AreEqual(15, p.SuggestedLesson());
        p.CompleteRound(14, 4, "2026-01-03");
        p.CompleteRound(14, 0, "2026-01-04"); Assert.AreEqual(3, p.TopicStars[14]);
    }

    [Test]
    public void TowerColorsRetainEarlierPurchasesAndSpendOnce()
    {
        var p = new StarfallLearningProfile { Accent = 1 };
        var journal = new StarfallPilotJournal { Tokens = 4, HighestNight = 4 };
        journal.Liveries.Add(1); StarfallUnlocks.Migrate(journal);
        StarfallUnlocks.StartCareer(journal, 1, 23, 3, 5, 1, 4);
        Assert.AreEqual(1, journal.TowerColor); Assert.AreEqual(4, journal.NightsSurvived);
        Assert.IsFalse(StarfallCosmetics.Equip(journal, p, true, 3));
        Assert.IsTrue(StarfallCosmetics.Equip(journal, p, true, 2));
        Assert.IsTrue(StarfallCosmetics.Equip(journal, p, true, 1));
        Assert.IsTrue(StarfallCosmetics.Equip(journal, p, true, 2));
        Assert.IsFalse(StarfallCosmetics.Equip(journal, p, false, 2));
        Assert.IsFalse(StarfallCosmetics.Equip(journal, p, true, -1));
        StarfallUnlocks.StartCareer(journal, 1, 23, 3, 5, 1, 4);
        Assert.AreEqual(2, journal.TowerColor); Assert.AreEqual(1, p.Accent);
        Assert.AreEqual(0, journal.Tokens); Assert.AreEqual(23, journal.MeteorsStopped);
    }

    [TestCase("0.1.1", "0.2.0", true)]
    [TestCase("0.2.0", "0.2.0", false)]
    [TestCase("0.10.0", "0.9.9", false)]
    [TestCase("1.0.0", "0.9.9", false)]
    [TestCase("0.2", "0.2.1", true)]
    [TestCase("0.2.0", "0.2", false)]
    public void ComparesGameVersions(string current, string minimum, bool older)
    {
        Assert.AreEqual(older, StarfallGameVersion.IsOlder(current, minimum));
    }

    [TestCase(null, "0.2.0")]
    [TestCase("0.1.1", null)]
    [TestCase("0.1.1", "latest")]
    [TestCase("0.1.1-beta", "0.2.0")]
    [TestCase("0.1.1", "1.2.3.4")]
    [TestCase("0.1.1", "-1.0.0")]
    public void AnUnreadableVersionNeverLocksTheGame(string current, string minimum)
    {
        Assert.IsFalse(StarfallGameVersion.IsOlder(current, minimum));
    }

    [Test]
    public void QuestionSetEquationsBecomeFairAdventureQuestions()
    {
        foreach (string op in new[] { "+", "-", "*", "/" })
        for (int left = 0; left <= 60; left += 3)
        for (int right = 0; right <= 30; right++)
        {
            var item = new StarfallActivityQuestion { left = left, op = op, right = right };
            if (!item.IsValid) continue;
            var question = item.ToQuestion(right);
            Assert.AreEqual(item.Answer, question.Answer, item.Equation);
            Assert.AreEqual(4, question.Choices.Distinct().Count(), item.Equation);
            Assert.AreEqual(1, question.Choices.Count(choice => choice == item.Answer), item.Equation);
            Assert.IsTrue(question.Choices.All(choice => choice >= 0), item.Equation);
            Assert.AreEqual(item.Topic, question.Lesson);
            Assert.AreEqual(question.Choices, item.ToQuestion(right).Choices, "The same seed must give the same choices.");
            StringAssert.EndsWith("= ?", question.Prompt);
            Assert.IsNotEmpty(question.Hint);
        }
    }

    [Test]
    public void QueueItemsAreQuestionSetsOrTopicWorkOnly()
    {
        Assert.IsTrue(new StarfallQueueItem { kind = "topic", id = "y", topic = 1, difficulty = 2, remaining = 1 }.IsValid);
        Assert.IsFalse(new StarfallQueueItem { kind = "topic", id = "y", topic = 25, remaining = 1 }.IsValid);
        Assert.IsFalse(new StarfallQueueItem { kind = "focus", id = "y", topic = 1, remaining = 1 }.IsValid, "Quiet focus was removed.");
    }
}
