using System;
using UnityEngine;

// Quiet focus practice chosen by a teacher or parent in the Learning Portal.
// A share of regular adventure and lesson-mission questions comes from the focus topic.
// The learner sees ordinary questions; nothing in the game announces an assignment.
[Serializable]
public sealed class StarfallFocusPlan
{
    public string id = "", ends_on = "";
    public int topic, difficulty, intensity, remaining;

    public bool IsValid => !string.IsNullOrEmpty(id) && id.Length <= 40 && topic >= 0 && topic < StarfallCurriculum.Names.Length &&
        difficulty >= 0 && difficulty <= 2 && intensity >= 1 && intensity <= 3 && remaining > 0;

    // Light, medium and strong focus.
    public float Share => intensity == 1 ? .25f : intensity == 3 ? .6f : .4f;
}

public sealed partial class StarfallPlusGame
{
    private const float FocusRefreshSeconds = 300f;
    private StarfallFocusPlan focusPlan;
    private float focusCheckedAt = -FocusRefreshSeconds;
    private bool loadingFocus;
    private int focusAnswered;

    private void RefreshFocusPlan(bool force = false)
    {
        if (!CanPersistProgress || !SignedIn || accountLearner.Length == 0 || loadingFocus) return;
        if (!force && Time.unscaledTime - focusCheckedAt < FocusRefreshSeconds) return;
        loadingFocus = true;
        focusCheckedAt = Time.unscaledTime;
        StartCoroutine(FetchFocusPlan());
    }

    private System.Collections.IEnumerator FetchFocusPlan()
    {
        string learner = accountLearner;
        // Failures keep the last known plan and never show an account message to the learner.
        yield return OnlineRequest("/rest/v1/rpc/student_focus", Body("learner", learner), text =>
        {
            if (learner != accountLearner) return;
            StarfallFocusPlan plan = null;
            try { plan = JsonUtility.FromJson<StarfallFocusPlan>(text); } catch (ArgumentException) { }
            focusPlan = plan != null && plan.IsValid ? plan : null;
            focusAnswered = 0;
        }, failed: _ => { });
        loadingFocus = false;
    }

    // Decide whether the next regular question should come from the focus topic.
    private bool TakeFocusTurn()
    {
        if (focusPlan == null || focusAnswered >= focusPlan.remaining) return false;
        return UnityEngine.Random.value < focusPlan.Share;
    }

    private void CountFocusAnswer(MathQuestion answered, bool firstTry)
    {
        if (focusPlan != null && firstTry && answered.Focus == focusPlan.id) focusAnswered++;
    }

    private void ClearFocusPlan()
    {
        focusPlan = null;
        focusAnswered = 0;
        focusCheckedAt = -FocusRefreshSeconds;
    }
}
