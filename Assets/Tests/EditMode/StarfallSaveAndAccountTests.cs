using System.Linq;
using NUnit.Framework;
using UnityEngine;

// Saves and server replies are read with JsonUtility, so these tests guard the field names.
public sealed class StarfallSaveAndAccountTests
{
    [Test]
    public void OnlyAnUnambiguousStudentLoginOpensAutomatically()
    {
        var first = new StarfallLearner { id = "first" };
        var other = new StarfallLearner { id = "other" };
        var state = new StarfallAccountState { learners = new[] { first, other } };
        Assert.IsNull(state.Resolve());
        Assert.IsNull(state.Resolve("removed"));
        Assert.AreSame(other, state.Resolve("other"));
        state.learners = new[] { first, first };
        Assert.IsNull(state.Resolve("first"));
        state.student = true;
        Assert.IsNull(state.Resolve());
        state.learners = new[] { other };
        Assert.AreSame(other, state.Resolve());
        Assert.IsNull(state.Resolve("first"));
        state.student = false;
        Assert.IsNull(state.Resolve());
        Assert.AreSame(other, state.Resolve("other"));
    }

    [Test]
    public void LegacyAdultSignInRequiresChoosingAChildAgain()
    {
        var saved = new StarfallRememberedSession { server = "https://a.test", learner = "other", refresh = "test" };
        Assert.IsFalse(saved.IsFor(saved.server));
        saved.chosen = true;
        Assert.IsTrue(JsonUtility.FromJson<StarfallRememberedSession>(JsonUtility.ToJson(saved)).IsFor(saved.server));
    }

    [Test]
    public void AnOldLearningSaveKeepsItsProgress()
    {
        var profile = JsonUtility.FromJson<StarfallLearningProfile>("{\"Version\":1,\"Independent\":[4,3,2,1,0,0],\"Accent\":7," +
            "\"Attempts\":[{\"Id\":\"a1\",\"Kind\":\"answer\",\"Topic\":1,\"Correct\":true,\"FirstTry\":true}]}");
        profile.Validate();
        Assert.AreEqual(StarfallCurriculum.Names.Length, profile.Independent.Length);
        Assert.AreEqual(4, profile.Independent[0]);
        Assert.AreEqual(7, profile.Accent);
        StarfallAttempt attempt = profile.Attempts.Single();
        Assert.AreEqual("a1", attempt.Id);
        Assert.IsTrue(attempt.Correct && attempt.FirstTry);
    }

    [Test]
    public void ANewAttemptHasAnIdAndTime()
    {
        var first = new StarfallAttempt();
        Assert.AreEqual(32, first.Id.Length);
        Assert.AreNotEqual(first.Id, new StarfallAttempt().Id);
        StringAssert.EndsWith("Z", first.At);
    }

    [Test]
    public void JournalUnlocksPayOnceAndOldRewardsAreNotPaidAgain()
    {
        var journal = JsonUtility.FromJson<StarfallPilotJournal>("{\"Tokens\":5,\"Achievements\":[\"relay-0\"],\"Days\":[{\"Date\":\"2026-12-01\",\"Solved\":3}]}");
        Assert.AreEqual(3, journal.Days.Single().Solved);
        StarfallUnlocks.Migrate(journal);
        StarfallUnlockTrack build = StarfallUnlocks.Tracks[0];
        Assert.AreEqual(1, StarfallUnlocks.Stage(journal, build), "The legacy first-build reward counts as claimed.");
        Assert.AreEqual(5, journal.Tokens, "Migration never pays a reward twice.");
        Assert.IsFalse(StarfallUnlocks.Claim(journal, build, 4));
        Assert.IsTrue(StarfallUnlocks.Claim(journal, build, 5));
        Assert.AreEqual(5 + build.Rewards[1], journal.Tokens);
        Assert.AreEqual(StarfallCosmetics.Count, StarfallCosmetics.Prices.Length);
    }

    [Test]
    public void ReadsAccountReplies()
    {
        var reply = JsonUtility.FromJson<StarfallAccountReply>("{\"session\":{\"access_token\":\"t\",\"refresh_token\":\"r\",\"expires_in\":3600,\"user\":{\"email\":\"e\"}}}");
        StarfallSession session = reply.session;
        Assert.AreEqual(3600, session.expires_in);
        Assert.AreEqual("e", session.user.email);
        var state = JsonUtility.FromJson<StarfallAccountState>("{\"username\":\"ada_1\",\"student\":true,\"learners\":[{\"id\":\"l1\",\"nickname\":\"Ada\"}]}");
        Assert.IsTrue(state.student);
        Assert.AreEqual("Ada", state.learners.Single().nickname);
    }

    [Test]
    public void ARememberedSessionBelongsToOneServerAndEndsOnlyWhenRefused()
    {
        var saved = JsonUtility.FromJson<StarfallRememberedSession>(JsonUtility.ToJson(
            new StarfallRememberedSession { server = "https://a.test", learner = "l1", refresh = "r", student = true }));
        Assert.IsTrue(saved.IsFor("https://a.test") && saved.student);
        Assert.IsFalse(saved.IsFor("https://b.test"));
        Assert.IsFalse(saved.IsFor(""));
        Assert.IsFalse(new StarfallRememberedSession { server = "https://a.test", learner = "l1" }.IsFor("https://a.test"));
        foreach (long status in new long[] { 400, 401, 403 }) Assert.IsTrue(StarfallRememberedSession.Ended(status));
        foreach (long status in new long[] { 0, 408, 429, 500, 503 }) Assert.IsFalse(StarfallRememberedSession.Ended(status));
    }

    [Test]
    public void GeneratedQuestionsAreCorrectAndFair()
    {
        for (int topic = 0; topic < StarfallCurriculum.Names.Length; topic++)
        for (int level = 0; level < 3; level++)
        for (int seed = 0; seed < 60; seed++)
        {
            StarfallQuestion q = StarfallCurriculum.CreateSkill(topic, level, seed);
            if (StarfallCurriculum.UsesButtons(topic))
            {
                Assert.AreEqual(topic == 23 ? 4 : 2, q.Choices.Distinct().Count(), q.Prompt);
                Assert.AreEqual(1, q.Choices.Count(choice => choice == q.Answer), q.Prompt);
                Assert.AreEqual(q.Choices.Length, q.Choices.Select(v => StarfallCurriculum.Label(topic, v)).Distinct().Count());
                continue;
            }
            int result = q.Operation == '+' ? q.First + q.Second : q.Operation == '-' ? q.First - q.Second : q.Operation == '*' ? q.First * q.Second : q.First / q.Second;
            Assert.AreEqual(result, q.Result, q.Prompt);
            Assert.AreEqual(q.MissingNumber ? q.Second : q.Result, q.Answer, q.Prompt);
            Assert.AreEqual(4, q.Choices.Distinct().Count(), q.Prompt);
            Assert.AreEqual(1, q.Choices.Count(choice => choice == q.Answer), q.Prompt);
        }
    }
}
