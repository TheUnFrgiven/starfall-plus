using UnityEngine;

public sealed partial class StarfallPlusGame
{
    private void DrawScreenBackdrop()
    {
        Matrix4x4 previous = GUI.matrix; GUI.matrix = Matrix4x4.identity;
        Color old = GUI.color; GUI.color = Color.white;
        if (menuOpen && phase != Phase.Quiz) GUI.DrawTexture(new Rect(0, 0, Screen.width, Screen.height), pixel, ScaleMode.StretchToFill, true, 0, Hex("f2f6fa"), 0, 0);
        else if (spaceSky != null)
        {
            float parallaxU = worldCamera.x * .00009f;
            float parallaxV = worldCamera.y * .00009f;
            GUI.DrawTextureWithTexCoords(new Rect(0, 0, Screen.width, Screen.height), spaceSky,
                new Rect(parallaxU, parallaxV, 1, 1), true);
        }
        else Fill(0, 0, Screen.width, Screen.height, Hex("071522"));
        GUI.color = old; GUI.matrix = previous;
    }
}
