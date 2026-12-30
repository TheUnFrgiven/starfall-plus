using System;
using System.Collections.Generic;

[Serializable]
public sealed class StarfallFactRecord
{
    public string Key;
    public int Independent, Supported, Mistakes;
    public bool CheckEvidence;
    public string LastAnsweredDay = "", LastIndependentDay = "", ReviewOn = "";
    public int IndependentDays;
}

[Serializable]
public sealed class StarfallLearningProfile
{
    public int Version = 1;
    public int ActiveLesson, UnlockedLesson;
    // An optional snapshot scoped to this learner. Older profiles have no active mission.
    public string MissionCheckpoint;
    public bool TutorialComplete;
    public int GuideVersion, GuideStep;
    public int[] Independent = new int[3], Supported = new int[3], Evidence = new int[3], Wins = new int[3];
    public List<StarfallFactRecord> Facts = new List<StarfallFactRecord>();
    public string CadetName = "Aria", PracticeDate = "", LastPracticeStarDate = "";
    public int LearningXp, Stars, DailySolved, PracticeDifficulty, Accent;
    public bool WelcomeComplete, LocalNickname;
    public int[] TopicStars = new int[0];
    public string[] StrongDay = new string[0], RoundOpening = new string[0];

    public void CompleteRound(int lesson, int independent, string day)
    {
        Validate();
        int stars = 1;
        if (independent >= 4)
        {
            if (string.IsNullOrEmpty(StrongDay[lesson])) StrongDay[lesson] = day;
            stars = string.CompareOrdinal(day, StrongDay[lesson]) > 0 ? 3 : 2;
        }
        TopicStars[lesson] = Math.Max(TopicStars[lesson], stars);
    }

    public int SuggestedLesson()
    {
        if (TopicStars == null || TopicStars.Length != StarfallCurriculum.Names.Length) Validate();
        foreach (int id in StarfallCurriculum.Path)
            if (TopicStars[id] < 2) return id;
        foreach (int id in StarfallCurriculum.Path)
            if (TopicStars[id] < 3) return id;
        return 5;
    }
    public List<StarfallAttempt> Attempts = new List<StarfallAttempt>();
    public bool ReducedMotion, TypedAnswers = true;
    public bool[] LessonSeen = new bool[6];

    public void Validate()
    {
        Array.Resize(ref Independent, StarfallCurriculum.Names.Length);
        Array.Resize(ref Supported, StarfallCurriculum.Names.Length);
        Array.Resize(ref Evidence, StarfallCurriculum.Names.Length);
        Array.Resize(ref Wins, StarfallCurriculum.Names.Length);
        Array.Resize(ref LessonSeen, StarfallCurriculum.Names.Length);
        Array.Resize(ref TopicStars, StarfallCurriculum.Names.Length);
        Array.Resize(ref StrongDay, StarfallCurriculum.Names.Length);
        Array.Resize(ref RoundOpening, StarfallCurriculum.Names.Length);
        PracticeDifficulty = Math.Max(0, Math.Min(1, PracticeDifficulty));
        Accent = Math.Max(0, Math.Min(StarfallCosmetics.Count - 1, Accent));
        Stars = Math.Max(0, Stars); LearningXp = Math.Max(0, LearningXp); DailySolved = Math.Max(0, DailySolved);
        if (string.IsNullOrWhiteSpace(CadetName)) CadetName = "Aria";
        if (CadetName.Length > 20) CadetName = CadetName.Substring(0, 20);
        if (Attempts == null) Attempts = new List<StarfallAttempt>();
        if (Facts == null) Facts = new List<StarfallFactRecord>();
        Facts.RemoveAll(f => f == null || string.IsNullOrEmpty(f.Key));
        UnlockedLesson = Math.Max(0, Math.Min(StarfallCurriculum.Names.Length - 1, UnlockedLesson));
        ActiveLesson = Math.Max(0, Math.Min(UnlockedLesson, ActiveLesson));
        for (int i = 0; i < Independent.Length; i++)
        {
            Independent[i] = Math.Max(0, Independent[i]); Supported[i] = Math.Max(0, Supported[i]);
            Evidence[i] = Math.Max(0, Evidence[i]); Wins[i] = Math.Max(0, Wins[i]);
        }
    }

    public StarfallFactRecord Fact(string key)
    {
        StarfallFactRecord record = Facts.Find(f => f.Key == key);
        if (record != null) return record;
        record = new StarfallFactRecord { Key = key }; Facts.Add(record); return record;
    }

    public void Record(StarfallQuestion question, bool supported, bool countsForCheck)
    {
        Validate();
        StarfallFactRecord fact = Fact(question.Key);
        if (supported) { Supported[question.Lesson]++; fact.Supported++; }
        else
        {
            Independent[question.Lesson]++; fact.Independent++;
            if (countsForCheck && !fact.CheckEvidence) { fact.CheckEvidence = true; Evidence[question.Lesson]++; }
        }
        string today = DateTime.Now.ToString("yyyy-MM-dd");
        fact.LastAnsweredDay = today;
        if (!supported && fact.LastIndependentDay != today)
        { fact.LastIndependentDay = today; fact.IndependentDays++; }
        fact.ReviewOn = DateTime.Now.Date.AddDays(supported ? 1 : fact.IndependentDays >= 3 ? 7 : 3).ToString("yyyy-MM-dd");
        UpdateUnlocks();
    }

    public void UpdateUnlocks()
    {
        for (int i = 0; i < StarfallCurriculum.Names.Length - 1; i++)
            if (i <= UnlockedLesson && Wins[i] > 0 && Evidence[i] >= 2) UnlockedLesson = Math.Max(UnlockedLesson, i + 1);
    }
}

public sealed class StarfallQuestion
{
    public int Lesson, First, Second, Answer;
    public bool MissingNumber;
    public int Result;
    public char Operation;
    public string Key, Prompt, Hint, Explanation;
    public int[] Choices;
}

public static class StarfallCurriculum
{
    public static bool ReviewDue(StarfallFactRecord fact)
        => !string.IsNullOrEmpty(fact.ReviewOn) && string.CompareOrdinal(fact.ReviewOn, DateTime.Now.ToString("yyyy-MM-dd")) <= 0;
    public static int ReviewWeight(StarfallFactRecord fact)
        => Math.Max(1, 5 + Math.Min(8, Math.Max(0, fact.Mistakes + fact.Supported - fact.Independent)) * 3 - Math.Min(4, fact.Independent) + (ReviewDue(fact) ? 8 : 0));
    // Existing lesson IDs stay stable so old saves keep their original topic totals.
    public static readonly string[] Names = { "Addition", "Subtraction", "Make ten", "Multiplication", "Division", "Mixed maths", "Make twenty", "Make zero", "Doubles", "Near doubles", "Count by twos", "Count by fives", "Count by tens", "Missing number",
        "Counting", "Bigger or smaller", "Count backwards", "Odd or even", "Equal groups", "Halves",
        "Missing factor", "Add or subtract", "Multiply or divide", "Choose the sign", "True or false" };
    public static readonly string[] Stages = { "Number basics", "Number tricks", "Patterns", "Groups and sharing", "Mixed practice" };
    public static readonly int[] Path = { 14,15,0,1,7, 2,8,9,6,13, 10,11,12,16,17, 18,3,4,19,20, 21,22,23,24,5 };
    public static bool UsesButtons(int id) => id == 15 || id == 17 || id == 23 || id == 24;
    public static string Label(int id, int value)
    {
        if (id == 17) return value == 0 ? "Even" : "Odd";
        if (id == 23 && value >= 0 && value <= 3) return "+−×÷"[value].ToString();
        if (id == 24) return value == 0 ? "False" : "True";
        return value.ToString();
    }
    public static readonly string[] Topics = { "Join amounts", "Take away", "Number bonds to 10", "Equal groups", "Equal shares", "Read the sign", "Number bonds to 20", "Take it all away", "Two equal amounts", "One more than a double", "Steps of 2", "Steps of 5", "Steps of 10", "Find the missing part",
        "Count on", "Compare two numbers", "Count back", "Look for pairs", "Add equal groups", "Split in two",
        "Find the group size", "Join or take away", "Group or share", "Find the operation", "Check the equation" };
    public static readonly string[] MissionNames = Names;
    public static readonly string[] Teachings = {
        "Addition joins two amounts. Start at the first number and count on.",
        "Subtraction takes an amount away. Count what remains.",
        "Find the missing part that makes exactly ten.",
        "Multiplication counts equal groups.",
        "Division shares a total into equal groups.",
        "Look at the sign. Decide whether to join, take away, group or share.",
        "Find the missing part that makes exactly twenty.",
        "Taking a whole amount away from itself leaves zero.",
        "A double adds the same number twice.",
        "Use a double, then add one more.",
        "Each number is two more than the one before.",
        "Each number is five more than the one before.",
        "Each number is ten more than the one before.",
        "Find the part that is missing from the total.",
        "Count forward by one. Which number fills the gap?",
        "Read bigger or smaller first. Then compare the two numbers.",
        "Count back by one each time.",
        "Even numbers make pairs. Odd numbers leave one over.",
        "Add the same amount once for each group.",
        "Share the number between two equal groups.",
        "Which number goes in each group to make the total?",
        "Look for + to join or − to take away.",
        "Multiply to join equal groups. Divide to share equally.",
        "Which sign makes both sides equal?",
        "Work out the left side. Does it match the right side?" };
    public static string Example(int lesson, int level = 0)
    {
        var q = CreateSkill(lesson, level, 271 + lesson);
        return q.Prompt.Replace("?", Label(lesson, q.Answer));
    }
    public static StarfallQuestion Create(int lesson, int factIndex, int salt)
        => CreateSkill(lesson, 0, (salt ^ factIndex * 7919) & int.MaxValue);

    public static StarfallQuestion Next(StarfallLearningProfile profile, int salt, string previousKey)
    {
        profile.Validate();
        return NextPractice(profile, profile.ActiveLesson, profile.PracticeDifficulty, salt, previousKey);
    }

    public static StarfallQuestion NextPractice(StarfallLearningProfile profile, int lesson, int level, int salt, string previousKey, ISet<string> exclude = null)
    {
        var random = new Random(salt & int.MaxValue);
        var candidates = new List<StarfallQuestion>(); var weights = new List<int>();
        var seen = new HashSet<string>(); int total = 0;
        for (int i = 0; i < 32; i++)
        {
            StarfallQuestion candidate = CreateSkill(lesson, level, random.Next());
            if (candidate.Key == previousKey || (exclude != null && exclude.Contains(candidate.Key)) || !seen.Add(candidate.Key)) continue;
            StarfallFactRecord fact = profile.Facts.Find(f => f.Key == candidate.Key);
            int weight = fact == null ? 6 : ReviewWeight(fact);
            candidates.Add(candidate); weights.Add(weight); total += weight;
        }
        if (candidates.Count == 0)
        {
            for (int i = 0; i < 512; i++)
            {
                var next = CreateSkill(lesson, level, random.Next());
                if (next.Key != previousKey && (exclude == null || !exclude.Contains(next.Key))) return next;
            }
            // Every fact in a small bank may have been seen after several worked examples.
            // Keep the new question different from the one just demonstrated.
            for (int seed = 0; seed < 256; seed++)
            {
                var next = CreateSkill(lesson, level, seed);
                if (next.Key != previousKey) return next;
            }
            throw new InvalidOperationException("The selected topic needs at least two distinct puzzles.");
        }
        int pick = random.Next(Math.Max(1, total));
        for (int i = 0; i < candidates.Count; i++) { if (pick < weights[i]) return candidates[i]; pick -= weights[i]; }
        return candidates[0];
    }

    private static StarfallQuestion ChoicePuzzle(int lesson, int limit, Random random)
    {
        int a = random.Next(1, limit + 1), b = random.Next(1, limit + 1);
        int answer, result = 0;
        string prompt, explanation, hint;
        int[] choices = { 0, 1 };
        if (lesson == 15)
        {
            if (b == a) b = b % limit + 1;
            bool bigger = random.Next(2) == 1;
            prompt = (bigger ? "Bigger" : "Smaller") + " of " + a + " and " + b + " = ?";
            choices = new[] { a, b }; answer = bigger ? Math.Max(a, b) : Math.Min(a, b);
            explanation = Math.Min(a, b) + " is smaller than " + Math.Max(a, b) + ".";
            hint = "The bigger number comes later when you count.";
        }
        else if (lesson == 17)
        {
            answer = a % 2; prompt = a + " is ?";
            explanation = a / 2 + " pairs" + (answer == 1 ? " and one left over." : " with none left over.");
            hint = "Check the last digit. 0, 2, 4, 6 and 8 are even.";
        }
        else if (lesson == 23)
        {
            choices = new[] { 0, 1, 2, 3 };
            answer = random.Next(4);
            // Reject equations that can be solved with two signs, such as 4 ? 2 = 2.
            do
            {
                b = random.Next(2, limit / 2 + 1);
                a = answer == 3 ? b * random.Next(2, limit / 2 + 1) : random.Next(2, limit + 1);
                result = answer == 0 ? a + b : answer == 1 ? a - b : answer == 2 ? a * b : a / b;
            } while (result < 0 || result > limit || a > limit || a == 2 && b == 2 || a - b == result && result * b == a);
            prompt = a + " ? " + b + " = " + result;
            explanation = prompt.Replace("?", Label(lesson, answer));
            hint = "Try joining, taking away, multiplying or sharing.";
        }
        else
        {
            answer = random.Next(2);
            bool add = random.Next(2) == 1;
            if (a == limit) add = false;
            b = random.Next(1, (add ? limit - a : a) + 1);
            result = add ? a + b : a - b;
            string left = a + (add ? " + " : " − ") + b + " = ";
            prompt = left + (answer == 1 ? result : result + (result > 0 && random.Next(2) == 0 ? -1 : 1)) + "   ?";
            explanation = left + result;
            hint = "Calculate the answer first. Then compare it with the number shown.";
        }
        return new StarfallQuestion { Lesson = lesson, First = a, Second = b, Answer = answer, Result = result,
            Operation = '?', Choices = choices, Prompt = prompt, Explanation = explanation, Hint = hint, Key = lesson + ":" + prompt };
    }

    public static StarfallQuestion CreateSkill(int lesson, int level, int seed)
    {
        lesson = Math.Max(0, Math.Min(Names.Length - 1, lesson)); level = Math.Max(0, Math.Min(2, level));
        var r = new Random(seed & int.MaxValue);
        int limit = level == 0 ? 10 : level == 1 ? 20 : 100;
        int a = 0, b = 0, answer = 0, result = 0; char op = '+'; bool missing = false;
        int family = lesson == 21 ? r.Next(2) : lesson == 22 ? r.Next(2, 4) : lesson == 5 ? r.Next(4) : lesson == 1 ? 1 : lesson == 3 ? 2 : lesson == 4 ? 3 : 0;
        if (lesson == 14 || lesson == 16)
        {
            a = r.Next(1, limit - 1); b = 1;
            if (lesson == 16) { a++; op = '-'; }
            answer = result = lesson == 14 ? a + 1 : a - 1;
        }
        else if (lesson == 15 || lesson == 17 || lesson == 23 || lesson == 24)
            return ChoicePuzzle(lesson, limit, r);
        else if (lesson == 18 || lesson == 20)
        {
            a = r.Next(2, level == 0 ? 4 : 5); b = r.Next(1, level == 0 ? 6 : 11);
            op = '*'; missing = lesson == 20; result = a * b; answer = missing ? b : result;
        }
        else if (lesson == 19)
        {
            op = '/'; b = 2; result = answer = r.Next(1, limit / 2 + 1); a = answer * 2;
        }
        else if (lesson == 2 || lesson == 6 || lesson == 7 || lesson == 13)
        {
            missing = true;
            result = lesson == 2 ? 10 : lesson == 6 ? 20 : lesson == 7 ? 0 : r.Next(2, limit + 1);
            if (lesson == 7) { a = r.Next(1, (level == 0 ? 5 : level == 1 ? 10 : 20) + 1); b = a; op = '-'; }
            else { a = r.Next(level == 0 ? Math.Max(0, result - 5) : 0, result + 1); b = result - a; }
            answer = b;
        }
        else if (lesson == 8 || lesson == 9)
        {
            a = r.Next(level == 2 ? 6 : 1, (level == 0 ? 5 : level == 1 ? 10 : 20) + 1);
            b = a + (lesson == 9 ? 1 : 0); answer = result = a + b;
        }
        else if (lesson >= 10 && lesson <= 12)
        {
            b = lesson == 10 ? 2 : lesson == 11 ? 5 : 10;
            a = r.Next(1, (level == 0 ? 5 : level == 1 ? 10 : 20) + 1) * b;
            answer = result = a + b;
        }
        else if (family == 0) { a = r.Next(0, limit); b = r.Next(0, limit - a + 1); answer = result = a + b; }
        else if (family == 1) { a = r.Next(1, limit + 1); b = r.Next(0, a + 1); answer = result = a - b; op = '-'; }
        else if (family == 2) { a = r.Next(1, (level == 0 ? 5 : level == 1 ? 10 : 12) + 1); b = r.Next(1, (level == 0 ? 3 : level == 1 ? 10 : 12) + 1); answer = result = a * b; op = '*'; }
        else { b = r.Next(1, (level == 0 ? 5 : level == 1 ? 10 : 12) + 1); answer = r.Next(1, (level == 0 ? 3 : level == 1 ? 10 : 12) + 1); a = b * answer; result = answer; op = '/'; }
        string sign = op == '*' ? "×" : op == '/' ? "÷" : op == '-' ? "−" : "+";
        string prompt = missing ? a + " " + sign + " ? = " + result : a + " " + sign + " " + b + " = ?";
        if (lesson >= 10 && lesson <= 12) prompt = (a - b) + ", " + a + ", ?";
        if (lesson == 14) prompt = (a - 1) + ", " + a + ", ?, " + (a + 2);
        if (lesson == 16) prompt = (a + 1) + ", " + a + ", ?, " + (a - 2);
        if (lesson == 18) prompt = b + " + " + b + (a >= 3 ? " + " + b : "") + (a == 4 ? " + " + b : "") + " = ?";
        if (lesson == 19) prompt = "Half of " + a + " = ?";
        string hint = op == '+' ? "Start at " + a + ". Count on to " + result + "." : op == '-' ? "Start with " + a + ". Take away cells and count what remains." : op == '*' ? "Make " + a + " equal groups of " + b + "." : "Share " + a + " equally into " + b + " groups.";
        if (lesson == 14 || lesson == 16) hint = lesson == 14 ? "Add one to " + a + "." : "Take one away from " + a + ".";
        if (op == '+' && !missing && lesson != 14) hint = "Start at " + a + ". Count on " + b + ".";
        if (lesson == 20) hint = "Share " + result + " between " + a + " groups.";
        string explanation = a + " " + sign + " " + b + " = " + result;
        int[] choices = new int[4]; int slot = r.Next(4), maximum = Math.Max(10, answer + 5);
        var used = new HashSet<int> { answer };
        for (int i = 0; i < 4; i++)
        {
            if (i == slot) { choices[i] = answer; continue; }
            int candidate = Math.Max(0, answer + r.Next(-5, 6));
            while (!used.Add(candidate)) candidate = (candidate + 1) % (maximum + 1);
            choices[i] = candidate;
        }
        return new StarfallQuestion { Lesson = lesson, First = a, Second = b, Answer = answer, Result = result, MissingNumber = missing, Operation = op,
            Key = lesson + ":" + a + op + b + (missing ? "=?" + result : ""), Prompt = prompt, Hint = hint, Explanation = explanation, Choices = choices };
    }
}
