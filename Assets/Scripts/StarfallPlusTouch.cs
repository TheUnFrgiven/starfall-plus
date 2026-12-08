using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private Vector2 touchMove;
    private int moveFinger = -1;
    private bool mouseMoveStick, touchBoost, touchNova;
    private static readonly Vector2 StickCenter = new Vector2(124, 586);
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
        { moveFinger = -1; mouseMoveStick = false; touchMove = Vector2.zero; touchBoost = touchNova = false; return; }
        bool found = false;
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
                if (MenuAction.Contains(hudAt)) { OpenAcademyMenu(HubPage.Home); break; }
            }
            if (moveFinger < 0 && touch.phase == TouchPhase.Began && (at - StickCenter).sqrMagnitude < 105 * 105) moveFinger = touch.fingerId;
            if (touch.fingerId != moveFinger) continue;
            found = true;
            if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled) { moveFinger = -1; touchMove = Vector2.zero; }
            else touchMove = StickDirection(at);
        }
        if (Input.touchCount > 0)
        { if (!found) { moveFinger = -1; touchMove = Vector2.zero; } return; }
        moveFinger = -1;
        // Desktop movement is handled by WASD / arrow keys. The virtual stick is touch-only.
        mouseMoveStick = false;
        touchMove = Vector2.zero;
    }

    private Vector2 StickDirection(Vector2 point)
    {
        Vector2 delta = (point - StickCenter) / 58;
        return delta.sqrMagnitude < .025f ? Vector2.zero : Vector2.ClampMagnitude(delta, 1);
    }

    private void OnApplicationFocus(bool focused)
    {
        if (!focused)
        {
            ClearTouchControls();
            if (Application.isMobilePlatform) PauseForMobileInterruption();
        }
    }

    private void ClearTouchControls()
    { touchMove = Vector2.zero; moveFinger = -1; mouseMoveStick = touchBoost = touchNova = false; }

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
        UiDot(StickCenter, 83, new Color(.06f, .16f, .29f, .8f));
        UiDot(StickCenter, 71, Hex("d7ecf9"));
        for (int i = 0; i < 4; i++)
        {
            float angle = i * Mathf.PI / 2;
            UiDot(StickCenter + new Vector2(Mathf.Cos(angle), Mathf.Sin(angle)) * 56, 4, UiBlue);
        }
        UiDot(StickCenter + touchMove * 39 + new Vector2(0, 4), 29, Hex("9bbbd9"));
        UiDot(StickCenter + touchMove * 39, 28, UiBlue);
        UiText("Move", new Rect(70, 711, 108, 40), 23, true, UiInk, TextAnchor.MiddleCenter);
        if (MenuButton(dashCooldown <= 0 ? "Boost" : dashCooldown.ToString("0.0") + "s", BoostAction, Cyan, dashCooldown <= 0)) touchBoost = true;
        if (phase == Phase.Night && MenuButton(pulseCharge >= 100 ? "Blast!" : Mathf.FloorToInt(pulseCharge) + "%", NovaAction, Gold, pulseCharge >= 100, pulseCharge >= 100)) touchNova = true;
        if (phase == Phase.Night) UiText("Blast", new Rect(1148, 652, 108, 26), 19, true, Color.white, TextAnchor.MiddleCenter);
    }
}
