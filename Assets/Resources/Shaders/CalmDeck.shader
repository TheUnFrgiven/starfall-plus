Shader "Hidden/Starfall/CalmDeck"
{
    Properties { _MainTex ("Deck", 2D) = "white" {} }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment frag
            #include "UnityCG.cginc"
            sampler2D _MainTex;
            fixed4 frag(v2f_img input) : SV_Target
            {
                fixed4 source = tex2D(_MainTex, input.uv);
                // Keep the new silver hull bright and preserve the map's colorful resource beds.
                half3 color = lerp(source.rgb, half3(.91, .95, .98), .06);
                // Feather the painting into a full-screen sky instead of repeating a cropped strip.
                half2 edge = min(input.uv, 1 - input.uv);
                half fade = smoothstep(0, .025, min(edge.x, edge.y));
                return fixed4(color, source.a * fade);
            }
            ENDCG
        }
    }
}
