using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Vector2 touchMove;
    private Vector2 touchAim;
    private int moveFinger = -1;
    private int aimFinger = -1;
    private bool mouseMoveStick, touchBoost, touchNova;
    private static readonly Vector2 StickCenter = new Vector2(124, 586);
    private static readonly Vector2 AimStickCenter = new Vector2(1156, 388);
    private bool FieldControlsAvailable => !guideOpen && !menuOpen && !pauseOpen && !raidBriefOpen && !buildPanelOpen && !learningPanelOpen && (phase == Phase.Day || phase == Phase.Night);

    private Vector2 InterfacePoint(Vector2 screen)
    {
        Rect safe = Screen.safeArea;
        float scale = SafeCanvasScale;
        Vector2 margin = new Vector2(safe.x + (safe.width - DesignWidth * scale) * .5f,
            Screen.height - safe.yMax + (safe.height - DesignHeight * scale) * .5f);
        return (new Vector2(screen.x, Screen.height - screen.y) - margin) / scale;
    }

    private void UpdateTouchMovement()
    {
        if (!FieldControlsAvailable)
        { moveFinger = aimFinger = -1; mouseMoveStick = false; touchMove = touchAim = Vector2.zero; touchBoost = touchNova = false; return; }
        bool foundMove = false, foundAim = false;
        foreach (Touch touch in Input.touches)
        {
            Vector2 at = InterfacePoint(touch.position);
            Vector2 hudAt = GameHudPoint(touch.position);
            if (touch.phase == TouchPhase.Began)
            {
                if (BoostAction.Contains(at)) touchBoost = true;
                if (phase == Phase.Night && NovaAction.Contains(at)) touchNova = true;
                if (phase == Phase.Day && BuildAction.Contains(hudAt)) { OpenEquipmentBay(RecommendedUpgrade); break; }
                if (phase == Phase.Day && QuestionAction.Contains(hudAt)) { StartResourceQuestion(); break; }
                if (phase == Phase.Day && LaunchAction.Contains(hudAt)) { RequestNightLaunch(); break; }
                if (MenuAction.Contains(hudAt)) { pauseOpen = true; break; }
            }
            if (Application.isMobilePlatform && (phase == Phase.Day || pilotJournal.ManualAim) && aimFinger < 0 && touch.phase == TouchPhase.Began
                && (at - AimStickCenter).sqrMagnitude < 105 * 105) aimFinger = touch.fingerId;
            if (moveFinger < 0 && touch.phase == TouchPhase.Began && (at - StickCenter).sqrMagnitude < 105 * 105) moveFinger = touch.fingerId;
            if (touch.fingerId == aimFinger)
            {
                foundAim = true;
                if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled) { aimFinger = -1; touchAim = Vector2.zero; }
                else touchAim = StickDirection(at, AimStickCenter);
            }
            if (touch.fingerId == moveFinger)
            {
                foundMove = true;
                if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled) { moveFinger = -1; touchMove = Vector2.zero; }
                else touchMove = StickDirection(at, StickCenter);
            }
        }
        if (Input.touchCount > 0)
        {
            if (!foundMove) { moveFinger = -1; touchMove = Vector2.zero; }
            if (!foundAim) { aimFinger = -1; touchAim = Vector2.zero; }
            return;
        }
        moveFinger = -1;
        aimFinger = -1;
        // Desktop movement is handled by WASD / arrow keys. The virtual stick is touch-only.
        mouseMoveStick = false;
        touchMove = touchAim = Vector2.zero;
    }

    private Vector2 StickDirection(Vector2 point, Vector2 center)
    {
        Vector2 delta = (point - center) / 58;
        return delta.sqrMagnitude < .025f ? Vector2.zero : Vector2.ClampMagnitude(delta, 1);
    }

    private void OnApplicationFocus(bool focused)
    {
        if (focused) RequestQueueUpdate();
        else
        {
            ClearTouchControls();
            if (Application.isMobilePlatform) PauseForMobileInterruption();
        }
    }

    private void ClearTouchControls()
    { touchMove = touchAim = Vector2.zero; moveFinger = aimFinger = -1; mouseMoveStick = touchBoost = touchNova = false; }

    private void PauseForMobileInterruption()
    {
        ClearTouchControls();
        if (!menuOpen && (phase == Phase.Day || phase == Phase.Night || phase == Phase.Warning)) pauseOpen = true;
    }

    private void DrawTouchControls()
    {
        if (!FieldControlsAvailable) return;
        if (!Application.isMobilePlatform)
        {
            return;
        }
        DrawGhostJoystick(StickCenter, touchMove);
        if (phase == Phase.Day || pilotJournal.ManualAim) DrawGhostJoystick(AimStickCenter, touchAim);
        UiText("Move", new Rect(70, 711, 108, 40), 23, true, UiInk, TextAnchor.MiddleCenter);
        UiText(phase == Phase.Day ? "Test fire" : pilotJournal.ManualAim ? "Aim / fire" : "Auto aim / fire",
            new Rect(1089, 476, 134, 30), 18, true, UiInk, TextAnchor.MiddleCenter);
        if (MenuButton(dashCooldown <= 0 ? "Boost" : dashCooldown.ToString("0.0") + "s", BoostAction, Cyan, dashCooldown <= 0)) touchBoost = true;
        if (phase == Phase.Night && MenuButton(pulseCharge >= 100 ? "Blast!" : Mathf.FloorToInt(pulseCharge) + "%", NovaAction, Gold, pulseCharge >= 100, pulseCharge >= 100)) touchNova = true;
        if (phase == Phase.Night) UiText("Blast", new Rect(1148, 652, 108, 26), 19, true, Color.white, TextAnchor.MiddleCenter);
    }

    private void DrawGhostJoystick(Vector2 center, Vector2 direction)
    {
        UiDot(center, 83, new Color(.06f, .16f, .29f, .26f));
        UiDot(center, 71, new Color(.84f, .92f, .97f, .20f));
        for (int i = 0; i < 4; i++)
        {
            float angle = i * Mathf.PI / 2;
            UiDot(center + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * 56, 4, new Color(.16f, .42f, .62f, .40f));
        }
        UiDot(center + direction * 39 + new Vector2(0, 4), 29, new Color(.61f, .74f, .85f, .36f));
        UiDot(center + direction * 39, 28, new Color(.16f, .43f, .67f, .58f));
    }
}
