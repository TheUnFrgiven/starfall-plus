using System;
using System.Collections.Generic;

// Data the server sends about work adults set for a learner. Field names match the server's JSON,
// which JsonUtility reads into these classes, so they stay lower case.

[Serializable]
public sealed class StarfallActivityQuestion
{
    public int left, right;
    public string op;

    public int Answer => op switch { "+" => left + right, "-" => left - right, "*" => left * right, "/" => left / right, _ => 0 };
    public int Topic => op switch { "-" => 1, "*" => 3, "/" => 4, _ => 0 };
    public string Equation => left + " " + (op switch { "-" => "−", "*" => "×", "/" => "÷", _ => "+" }) + " " + right;
    public bool IsValid => left >= 0 && left <= 999 && right >= 0 && right <= 999 && (op switch
    {
        "+" => left + right <= 999,
        "-" => left >= right,
        "*" => left * right <= 999,
        "/" => right != 0 && left % right == 0,
        _ => false
    });

    // The equation as an adventure question, with four different choices, a hint and a worked example.
    // The same seed always gives the same choices.
    public StarfallQuestion ToQuestion(int seed)
    {
        char operation = op == "-" ? '-' : op == "*" ? '*' : op == "/" ? '/' : '+';
        int answer = Answer;
        string sign = operation == '*' ? "×" : operation == '/' ? "÷" : operation == '-' ? "−" : "+";
        string hint = operation == '+' ? "Start at " + left + ". Count on " + right + "." :
            operation == '-' ? "Start with " + left + ". Take away " + right + " and count what remains." :
            operation == '*' ? "Make " + left + " equal groups of " + right + "." : "Share " + left + " equally into " + right + " groups.";
        var random = new Random(left * 7919 + right * 104729 + seed);
        int[] choices = new int[4];
        int slot = random.Next(4);
        var used = new HashSet<int> { answer };
        for (int i = 0; i < 4; i++)
        {
            if (i == slot) { choices[i] = answer; continue; }
            int candidate = Math.Max(0, answer + random.Next(-5, 6));
            while (!used.Add(candidate)) candidate = (candidate + 1) % (Math.Max(10, answer + 5) + 1);
            choices[i] = candidate;
        }
        return new StarfallQuestion
        {
            Lesson = Topic, First = left, Second = right, Answer = answer, Result = answer, Operation = operation,
            Key = Topic + ":" + left + operation + right, Prompt = left + " " + sign + " " + right + " = ?", Hint = hint,
            Explanation = left + " " + sign + " " + right + " = " + answer, Choices = choices
        };
    }
}

[Serializable] public sealed class StarfallActivity { public string id, title, room; public StarfallActivityQuestion[] questions; }
[Serializable] public sealed class StarfallActivityList { public StarfallActivity[] activities; }

// Quiet focus chosen by a teacher or parent: a share of regular questions comes from one topic.
[Serializable]
public sealed class StarfallFocusPlan
{
    public string id = "", ends_on = "";
    public int topic, difficulty, intensity, remaining;

    public bool IsValid => !string.IsNullOrEmpty(id) && id.Length <= 40 && topic >= 0 && topic < StarfallCurriculum.Names.Length &&
        difficulty >= 0 && difficulty <= 2 && intensity >= 1 && intensity <= 3 && remaining > 0;

    public float Share => ShareFor(intensity);

    // Light, medium and strong focus: the share of questions that come from the focus topic.
    public static float ShareFor(int intensity) => intensity == 1 ? .25f : intensity == 3 ? .6f : .4f;
}

// One waiting piece of work in the learner's queue: a question set, topic work or quiet focus.
// The learner's copy carries no adult names or titles.
[Serializable]
public sealed class StarfallQueueItem
{
    public string kind = "", id = "", run = "";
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
    public float Share => StarfallFocusPlan.ShareFor(intensity);
}

[Serializable] public sealed class StarfallQueue { public StarfallQueueItem[] items; }

// The queue and its progress as kept on a device for offline play.
[Serializable]
public sealed class StarfallSavedQueue
{
    public StarfallQueueItem[] items;
    public string[] finished;
    public int done;
    public string run = "";
}

// The oldest game version the server still accepts for online play.
[Serializable] public sealed class StarfallGameSupport { public string min_version = ""; }
