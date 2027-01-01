#if UNITY_EDITOR
using System;
using System.Linq;
using UnityEditor;
using UnityEngine;

internal static class StarfallPlusLearningUpgradeChecks
{
    private static void Require(bool yes, string why) { if (!yes) throw new Exception(why); }
    public static void Run()
    {
        try
        {
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                p.Call("PlayExpedition", 24);
                p.Set("night", 3); p.Set("crystal", 16); p.Call("SaveExpedition");
                string saved = JsonUtility.ToJson(p.Get("learningProfile"));
                p.Set("learningProfile", new StarfallLearningProfile()); p.Call("RestoreProfileMission");
                Require(!(bool)p.Call("get_CanContinueMission"), "New learner inherited a mission.");
                p.Set("learningProfile", JsonUtility.FromJson<StarfallLearningProfile>(saved)); p.Call("RestoreProfileMission");
                Require((bool)p.Call("get_CanContinueMission") && p.Number("expeditionLesson") == 24 &&
                    p.Number("night") == 3 && p.Number("crystal") == 16, "Continue lost a saved mission.");
                p.Set("selectedLesson", 24); p.Call("RequestNewMission"); p.Call("RequestNewMission");
                Require(p.Number("night") == 1 && p.Number("crystal") == 5, "Play new kept the old mission.");
            }
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                var family = new StarfallAccountState { learners = new[] {
                    new StarfallLearner { id = "first", nickname = "One" },
                    new StarfallLearner { id = "second", nickname = "Two" } } };
                p.Enum("hubPage", "Account"); p.Set("profileChoices", family);
                p.Set("accountToken", "test"); p.Set("accountExpires", float.MaxValue);
                Require((string)p.Get("accountLearner") == "", "A child was selected before the parent chose.");
                p.Call("OpenLearner", family.Resolve("second"));
                Require((string)p.Get("accountLearner") == "second" && p.Get("profileChoices") == null &&
                    p.Get("hubPage").ToString() == "Home", "The chosen child did not reach Home.");
                Require(((StarfallLearningProfile)p.Get("learningProfile")).CadetName == "Two" &&
                    ((string)p.Call("get_LearningSavePath")).EndsWith("-second.json") &&
                    ((string)p.Call("get_AttemptOutboxPath")).EndsWith("-second.json"),
                    "Profile, save and queued answers must belong to the same child.");
                p.Call("OpenLearner", family.Resolve("first"));
                Require((string)p.Get("accountLearner") == "second", "A second click changed the child.");
                p.Call("ClearAccountSession");
                Require((string)p.Get("accountLearner") == "" && !(bool)p.Call("get_HoldsAccount"), "Sign-out left a child selected.");
            }
            for (int topic = 0; topic < 14; topic++) for (int level = 0; level < 3; level++) for (int seed = 0; seed < 500; seed++)
            {
                var q = StarfallCurriculum.CreateSkill(topic, level, seed);
                int result = q.Operation == '+' ? q.First + q.Second : q.Operation == '-' ? q.First - q.Second : q.Operation == '*' ? q.First * q.Second : q.First / q.Second;
                Require(result == q.Result && q.Answer >= 0, "Invalid arithmetic.");
                Require(q.Answer == (q.MissingNumber ? q.Second : q.Result), "Wrong missing part.");
                Require(q.Choices.Distinct().Count() == 4 && q.Choices.Count(x => x == q.Answer) == 1, "Invalid choices.");
                if (topic == 2 || topic == 6) Require(q.MissingNumber && q.Result == (topic == 2 ? 10 : 20), "Make target changed.");
                if (topic == 7) Require(q.Operation == '-' && q.First == q.Answer && q.Result == 0, "Make zero is not zero.");
                if (topic == 8) Require(q.First == q.Second, "Double is not a double.");
                if (topic == 9) Require(q.Second == q.First + 1, "Near double is incorrect.");
            }
            var profile = JsonUtility.FromJson<StarfallLearningProfile>("{\"Version\":1,\"Independent\":[4,3,2,1,0,0],\"Accent\":7}"); profile.Validate();
            Require(profile.Independent.Length == 25 && profile.Independent[0] == 4 && profile.Accent == 7, "Old learning progress changed.");
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                p.Set("online", new StarfallOnlineConfig { url = "https://example.test", publishableKey = "public-test-key", emailReady = true });
                Require(!(bool)p.Get("adultLogin"), "Students should see Sign in first.");
                p.Set("accountUsername", "student_1");
                Require(((string)p.Call("AccountFormHint")).Contains("password"), "Missing password was accepted.");
                p.Set("accountPassword", "test-only");
                Require((string)p.Call("AccountFormHint") == "", "Student login blocked.");
                p.Set("accountUsername", "parent@example.test");
                Require(((string)p.Call("AccountFormHint")).Contains("Parent"), "Email should direct users to adult sign in.");
                p.Call("SelectLogin", true);
                Require((string)p.Get("accountPassword") == "", "Password carried across tabs.");
                p.Set("accountUsername", "parent@example.test"); p.Set("accountPassword", "test-only");
                Require((string)p.Call("AccountFormHint") == "", "Adult sign in blocked.");
                p.Set("queueCheckedAt", 123f);
                p.Call("OnApplicationFocus", true);
                Require((float)p.Get("queueCheckedAt") < 0, "Returning to the game should check for new work.");
                var invalid = new Vector2(float.NaN, float.NaN);
                var spawn = (Vector2)p.Call("NearestDeckPosition", invalid);
                Require((bool)p.Call("CanStandOnDeck", spawn), "Expanded map fallback is off the floor.");
                p.Set("pilotPosition", spawn); p.Call("MoveOnDeck", new Vector2(10000, 0));
                Require((bool)p.Call("CanStandOnDeck", (Vector2)p.Get("pilotPosition")), "Expanded map movement crossed an edge.");
                var deck = (Rect)typeof(StarfallPlusGame).GetProperty("DeckRect", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic).GetValue(null);
                // The map art may change size; it must stay at least twice the 2240x1400 design and cover the
                // whole walkable floor, including the far ends of the four bridges.
                Require(deck.width >= 4480 && deck.height >= 2800, "The map is smaller than twice the design size.");
                foreach (var corner in new[] { new Vector2(298, 147), new Vector2(986, 613), new Vector2(-118, 315), new Vector2(1394, 397), new Vector2(602, -118), new Vector2(679, 922) })
                    Require(deck.Contains((Vector2)typeof(StarfallPlusGame).GetMethod("DeckPoint", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic).Invoke(null, new object[] { corner.x, corner.y })),
                        "The map art does not cover the floor at " + corner + ".");
                p.Set("alloy", 20); p.Set("crystal", 20); p.StartUpgrade("IonTurret");
                var original = (StarfallQuestion)p.Get("learningQuestion");
                p.Call("SubmitLearningValue", original.Answer + 1);
                p.Call("SubmitLearningValue", original.Answer + 1);
                Require((bool)p.Get("questionExplained"), "Two incorrect answers must open a worked example.");
                p.Call("FinishLearningResolution");
                Require(p.Number("turretCount") == 0 && p.Number("alloy") == 20, "A demonstration granted an upgrade.");
                p.Set("visualSteps", 100); p.Call("TrySimilarQuestion");
                Require(((StarfallQuestion)p.Get("learningQuestion")).Key != original.Key, "Worked example must lead to a different fact.");
                Require(!(bool)p.Get("questionExplained") && p.Phase == "Quiz" && p.Number("alloy") == 20, "Similar practice did not replace demonstration safely.");
                p.Call("SubmitLearningValue", ((StarfallQuestion)p.Get("learningQuestion")).Answer);
                Require(p.Number("turretCount") == 1, "Solving the replacement did not authorize the upgrade.");
                var retry = ((StarfallLearningProfile)p.Get("learningProfile")).Attempts.Last();
                Require(!retry.Independent && retry.Model && retry.Assignment == "free", "Worked retry became independent work.");
            }
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                // Without teacher work, regular questions use the mission topic and the learner's practice difficulty.
                var learning = (StarfallLearningProfile)p.Get("learningProfile"); learning.PracticeDifficulty = 0; learning.Validate();
                for (int i = 0; i < 100; i++)
                {
                    object q = p.Call("NextLearningQuestion"); Type type = q.GetType();
                    Require((int)type.GetField("Difficulty").GetValue(q) == 0 && string.IsNullOrEmpty((string)type.GetField("QueueItem").GetValue(q)),
                        "A regular question used the wrong difficulty or carried a queue tag.");
                }
            }
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                // Teacher work: Play replaces Play new and Infinite, questions come from the front of the queue,
                // a question set gives one graded try per question, and the usual menu returns when the queue is empty.
                p.Set("accountToken", "test-token"); p.Set("accountExpires", Time.unscaledTime + 3600f); p.Set("accountLearner", "learner-check");
                var set = new StarfallQueueItem { kind = "set", id = "set-check", remaining = 2, stage = 0,
                    questions = new[] { new StarfallActivityQuestion { left = 9, op = "-", right = 4 }, new StarfallActivityQuestion { left = 3, op = "*", right = 4 } } };
                var topicWork = new StarfallQueueItem { kind = "topic", id = "topic-check", topic = 3, difficulty = 1, remaining = 2 };
                Require(set.IsValid && topicWork.IsValid && !new StarfallQueueItem { kind = "topic", id = "x", topic = 25, remaining = 1 }.IsValid &&
                    !new StarfallQueueItem { kind = "focus", id = "y", topic = 1, remaining = 1 }.IsValid, "Queue item validation changed.");
                string Home() => string.Join(",", (string[])p.Call("get_HomeItems"));
                const string usualHome = "Play new,Unlockables,Stats,Settings";
                Require(Home() == usualHome, "Home menu without teacher work changed, or Infinite is still offered.");
                // Leaving the menu with no mission under way must not open Infinite.
                p.Set("menuOpen", true); p.Call("ContinueAdventure");
                Require((bool)p.Get("menuOpen") && p.Get("hubPage").ToString() == "Galaxy", "Leaving the menu opened Infinite.");
                // The child starts an ordinary mission first; work that arrives later must still reach the game.
                p.Call("PlayExpedition", 0);
                p.Set("alloy", 17); p.Set("night", 3);
                p.Call("OpenHomeItem", "Continue");
                Require(!(bool)p.Get("menuOpen") && p.Number("alloy") == 17 && p.Number("night") == 3, "Continue reset mission progress.");
                Require((float)p.Call("get_SuitScale") == 1.5f, "Field suit lost its scale.");
                p.Set("pauseOpen", true); p.Set("pauseSettingsOpen", true);
                p.Call("ClosePauseSettings");
                Require((bool)p.Get("pauseOpen") && !(bool)p.Get("pauseSettingsOpen"), "Settings resumed play.");
                p.Set("pauseOpen", false);
                p.Call("OpenHomeItem", "Play new");
                p.Call("RequestNewMission");
                Require((bool)p.Get("confirmNewMission") && p.Number("night") == 3, "Play new skipped confirmation.");
                p.Set("confirmNewMission", false);
                p.Call("ApplyAssignedQueue", new[] { set, topicWork }, Array.Empty<StarfallAttempt>());
                Require((bool)p.Call("get_HasAssignedWork") && Home() == "Continue,Unlockables,Stats,Settings" && (int)p.Call("get_QueueQuestionsLeft") == 4,
                    "Teacher work did not switch the home menu to Play.");
                p.Set("gameOutdated", true);
                Require(!(bool)p.Call("get_HasAssignedWork") && Home() == "Continue," + usualHome, "An outdated game offered teacher work.");
                p.Set("gameOutdated", false);
                for (int stage = 0; stage < 2; stage++)
                {
                    object q = p.Call("NextLearningQuestion"); Type type = q.GetType();
                    int answer = set.questions[stage].Answer; var choices = (int[])type.GetField("Choices").GetValue(q);
                    Require((string)type.GetField("Activity").GetValue(q) == "set-check" && (int)type.GetField("Stage").GetValue(q) == stage, "Question set did not come in order.");
                    Require((int)type.GetField("Answer").GetValue(q) == answer && choices.Distinct().Count() == 4 && choices.Count(x => x == answer) == 1, "Question set choices are wrong.");
                    p.Set("question", q); p.Set("questionAttempts", 0);
                    p.Call("RecordAttempt", answer + 1, false, "answer", "keypad");
                    if (stage == 0)
                    {
                        // A second try is ordinary practice, so it neither counts again nor skips a question.
                        p.Set("questionAttempts", 1); p.Call("RecordAttempt", answer, true, "answer", "keypad");
                        Require((int)p.Call("get_QueueQuestionsLeft") == 3, "A retry changed the question set count.");
                    }
                }
                Require(((StarfallQueueItem)p.Call("get_QueueFront")).id == "topic-check", "A finished question set stayed at the front.");
                for (int i = 0; i < 2; i++)
                {
                    object q = p.Call("NextLearningQuestion"); Type type = q.GetType();
                    Require((string)type.GetField("QueueItem").GetValue(q) == "topic-check" && (int)type.GetField("Lesson").GetValue(q) == 3 &&
                        (int)type.GetField("Difficulty").GetValue(q) == 1, "Topic work used the wrong topic or difficulty.");
                    p.Set("question", q); p.Set("questionAttempts", 0);
                    p.Call("RecordAttempt", 1, true, "answer", "keypad");
                }
                Require(!(bool)p.Call("get_HasAssignedWork") && Home() == "Continue," + usualHome,
                    "The usual menu did not return after the teacher's questions.");
                // A server copy fetched before the last answers uploaded cannot bring finished work back.
                p.Call("ApplyAssignedQueue", new[] { topicWork }, Array.Empty<StarfallAttempt>());
                Require(!(bool)p.Call("get_HasAssignedWork"), "Finished work came back from a stale queue.");
                object free = p.Call("NextLearningQuestion");
                Require(string.IsNullOrEmpty((string)free.GetType().GetField("QueueItem").GetValue(free)) &&
                    string.IsNullOrEmpty((string)free.GetType().GetField("Activity").GetValue(free)), "A question outside teacher work was tagged.");
                p.Call("ApplyAssignedQueue", new[] { new StarfallQueueItem { kind = "topic", id = "new-work", topic = 0, remaining = 1 } }, Array.Empty<StarfallAttempt>());
                p.Call("ClearAssignedQueue");
                Require(!(bool)p.Call("get_HasAssignedWork"), "Signing out kept the teacher's queue.");

                // Work that arrives on a practice page goes to Play, which runs a mission on the work's topic.
                Type page = typeof(StarfallPlusGame).GetNestedType("HubPage", System.Reflection.BindingFlags.NonPublic);
                var more = new StarfallQueueItem { kind = "topic", id = "more-work", topic = 4, difficulty = 2, remaining = 2 };
                foreach (string name in new[] { "Galaxy", "Lesson", "Difficulty", "ClassActivities" })
                {
                    p.Call("ClearAssignedQueue"); p.Set("menuOpen", true); p.Call("NavigateHub", Enum.Parse(page, name));
                    Require(p.Get("hubPage").ToString() == name, "Practice pages must open when no work waits.");
                    p.Call("ApplyAssignedQueue", new[] { more }, Array.Empty<StarfallAttempt>());
                    Require(p.Get("hubPage").ToString() == "Home", name + " stayed open while work waits.");
                    p.Call("NavigateHub", Enum.Parse(page, name));
                    Require(p.Get("hubPage").ToString() == "Home", name + " can be opened while work waits.");
                }
                p.Enum("phase", "Victory"); p.Call("OpenHomeItem", "Play");
                Require(p.Number("expeditionLesson") == 4 && p.Phase == "Day" && !(bool)p.Get("menuOpen"), "Play must start a mission on the work's topic, not Infinite.");
                // Both ways of asking a question in the game use the teacher's work.
                p.Set("night", 2); p.Call("StartResourceQuestion");
                object asked = p.Get("question"); Type askedType = asked.GetType();
                Require(p.Phase == "Quiz" && (string)askedType.GetField("QueueItem").GetValue(asked) == "more-work" && (int)askedType.GetField("Difficulty").GetValue(asked) == 2,
                    "A crystal question did not come from the teacher's work.");
                p.Call("SubmitLearningValue", (int)askedType.GetField("Answer").GetValue(asked));
                Require((int)p.Call("get_QueueQuestionsLeft") == 1 && p.Phase == "Day", "A crystal question was not counted for the teacher's work.");
                p.Set("menuOpen", true); p.Call("ContinueAdventure");
                Require(p.Number("night") == 2 && !(bool)p.Get("menuOpen"), "Returning from the menu must continue the mission under way.");
                p.Call("StartResourceQuestion");
                p.Call("RequestTeachingSupport", true); p.Set("visualSteps", 100); p.Call("TrySimilarQuestion");
                int before = p.Number("crystal");
                p.Call("SubmitLearningValue", ((StarfallQuestion)p.Get("learningQuestion")).Answer);
                var supported = ((StarfallLearningProfile)p.Get("learningProfile")).Attempts.Last();
                Require(supported.Assignment == "more-work" && !supported.Independent && supported.Model &&
                    p.Number("crystal") == before + 1 && (int)p.Call("get_QueueQuestionsLeft") == 0,
                    "A worked example must advance the assigned topic once, as supported practice.");
                more.id = "upgrade-work";
                p.Call("ApplyAssignedQueue", new[] { more }, Array.Empty<StarfallAttempt>());
                p.Set("alloy", 9); p.Set("crystal", 5); p.StartUpgrade("IonTurret");
                Require((string)askedType.GetField("QueueItem").GetValue(p.Get("question")) == "upgrade-work", "An upgrade question did not come from the teacher's work.");
            }
            using (var p = new StarfallPlusEconomyChecks.Probe())
            {
                var profileData = (StarfallLearningProfile)p.Get("learningProfile"); profileData.Validate();
                var journal = (StarfallPilotJournal)p.Get("pilotJournal");
                p.Call("PlayExpedition", 14);
                int prior = journal.NightsSurvived;
                for (int i = 0; i < 2; i++)
                {
                    p.Enum("phase", "Night"); p.Call("BeginDawn"); p.Call("BeginDawn");
                }
                Require(journal.NightsSurvived == prior + 2, "Distinct nights with the same number must each count once.");
                p.Call("StartStudySession", 23);
                p.Call("RequestTeachingSupport", true); p.Call("TrySimilarQuestion");
                for (int i = 0; i < 5; i++)
                {
                    var q = (StarfallQuestion)p.Get("learningQuestion");
                    p.Call("SubmitLearningValue", q.Answer); p.Call("ContinueStudy");
                }
                Require(profileData.TopicStars[23] == 2 && p.Number("studyIndependent") == 4 && p.Number("studySupported") == 1,
                    "Supported practice was counted as independent.");
                p.Set("draftNickname", "  Nova  "); p.Call("ConfirmNameEdit");
                Require(profileData.CadetName == "Nova" && !(bool)p.Get("menuNameEditing"), "Home nickname did not save.");
                p.Set("online", new StarfallOnlineConfig { dashboard = "https://example.test/portal/?foo=x#/old" });
                Require((string)p.Call("OverviewUrl") == "https://example.test/portal/#/home", "Stats did not open the portal overview.");
            }
            Debug.Log("STARFALL LEARNING UPGRADE CHECKS PASSED: 21,000 generated questions, target bonds, choices, save expansion, demonstrate-then-retry purchase guard, regular question difficulty and the teacher work queue.");
            if (Application.isBatchMode) EditorApplication.Exit(0);
        }
        catch (Exception e) { Debug.LogException(e); if (Application.isBatchMode) EditorApplication.Exit(1); else throw; }
    }
}
#endif
