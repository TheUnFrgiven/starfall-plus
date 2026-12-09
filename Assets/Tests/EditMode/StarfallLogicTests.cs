using System.Linq;
using NUnit.Framework;

public sealed class StarfallLogicTests
{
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
    public void FocusSharesStayLightMediumAndStrong()
    {
        Assert.AreEqual(.25f, StarfallFocusPlan.ShareFor(1), .0001f);
        Assert.AreEqual(.4f, StarfallFocusPlan.ShareFor(2), .0001f);
        Assert.AreEqual(.6f, StarfallFocusPlan.ShareFor(3), .0001f);
        Assert.IsFalse(new StarfallFocusPlan { id = "x", topic = 14, intensity = 2, remaining = 5 }.IsValid);
        Assert.IsFalse(new StarfallQueueItem { kind = "focus", id = "y", topic = 1, intensity = 0, remaining = 1 }.IsValid);
    }
}
