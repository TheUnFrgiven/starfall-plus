using System;
using UnityEngine;

// Quiet focus mixed into regular questions from the one plan student_focus returns. While the learner
// plays teacher work, the queue (StarfallPlusQueue.cs) supplies focus questions instead.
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
